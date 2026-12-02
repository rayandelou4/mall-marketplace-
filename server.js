import http from "node:http";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import express from "express";
import multer from "multer";
import bcrypt from "bcryptjs";
import { WebSocketServer } from "ws";

import { createStore, createUuid, DELIVERY_MODE_LABELS } from "./server/store.js";
import {
  attachAuth,
  issueTokens,
  requireAuth,
  requireStaff,
  serializeUser,
  verifyJwt,
} from "./server/auth.js";
import {
  computeCheckoutQuote,
  isProductAvailable,
  paginate,
  serializeConversation,
  serializeDispute,
  serializeMessage,
  serializeMessageReport,
  serializeNegotiation,
  serializeOrder,
  serializeOrderItem,
  serializeProductDetail,
  serializeProductList,
  serializeProductReport,
  serializeVerificationRequest,
} from "./server/serializers.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const store = createStore();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
});

const app = express();
app.use(express.json({ limit: "4mb" }));
app.use(attachAuth(store));

// Map conversationId -> Set<WebSocket>
const wsRooms = new Map();

function broadcastToConversation(conversationId, payload) {
  const sockets = wsRooms.get(String(conversationId));
  if (!sockets) return;
  const raw = JSON.stringify(payload);
  for (const ws of sockets) {
    if (ws.readyState === 1) {
      ws.send(raw);
    }
  }
}

function createNotification(userId, notificationType, title, body = "", linkPath = "") {
  const note = {
    id: createUuid(),
    user_id: userId,
    notification_type: notificationType,
    title,
    body,
    link_path: linkPath,
    is_read: false,
    created_at: new Date().toISOString(),
  };
  store.notifications.unshift(note);
  return note;
}

function getNotificationPreferences(userId) {
  let prefs = store.notificationPreferences.get(userId);
  if (!prefs) {
    prefs = { price_drop_alerts: true, saved_search_alerts: true };
    store.notificationPreferences.set(userId, prefs);
  }
  return prefs;
}

function getOrCreateLoyaltyAccount(userId) {
  let acc = store.loyaltyAccounts.get(userId);
  if (!acc) {
    acc = { points_balance: 0, is_active: true, max_redemption_percent: 20 };
    store.loyaltyAccounts.set(userId, acc);
  }
  return acc;
}

function recalculateSellerRating(sellerId) {
  const userReviews = store.reviews.filter((r) => r.reviewed_id === sellerId);
  const seller = store.users.find((u) => u.id === sellerId);
  if (!seller) return;
  if (!userReviews.length) {
    seller.average_rating = "0.00";
    return;
  }
  const avg = userReviews.reduce((s, r) => s + Number(r.rating), 0) / userReviews.length;
  seller.average_rating = avg.toFixed(2);
}

// ============================================================================
// API Router (/api/v1)
// ============================================================================
const api = express.Router();

// --- Accounts ---
api.post("/accounts/login/", (req, res) => {
  const identifier = String(req.body.email || req.body.username || "").trim().toLowerCase();
  const password = String(req.body.password || "");
  if (!identifier || !password) {
    return res.status(400).json({ detail: "E-mail et mot de passe requis." });
  }
  const user = store.users.find(
    (u) => u.email.toLowerCase() === identifier || u.username.toLowerCase() === identifier
  );
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ detail: "Identifiants invalides." });
  }
  if (user.is_suspended) {
    return res.status(403).json({ detail: "Ce compte est actuellement suspendu." });
  }
  if (!user.is_email_verified) {
    return res.status(403).json({
      detail: "Veuillez vérifier votre adresse e-mail avant de pouvoir vous connecter.",
    });
  }
  const tokens = issueTokens(user);
  return res.json({
    ...tokens,
    user: serializeUser(store, user, true),
  });
});

api.post("/accounts/login/refresh/", (req, res) => {
  const refresh = String(req.body.refresh || "");
  if (!refresh || store.blacklistedRefreshTokens.has(refresh)) {
    return res.status(401).json({ detail: "Session expirée, reconnectez-vous." });
  }
  const payload = verifyJwt(refresh);
  if (!payload || payload.token_type !== "refresh") {
    return res.status(401).json({ detail: "Token de rafraîchissement invalide." });
  }
  const user = store.users.find((u) => u.id === payload.user_id && !u.is_suspended);
  if (!user) {
    return res.status(401).json({ detail: "Compte introuvable." });
  }
  const { access } = issueTokens(user);
  return res.json({ access });
});

api.post("/accounts/register/", (req, res) => {
  const email = String(req.body.email || "").trim().toLowerCase();
  const username = String(req.body.username || "").trim();
  const password = String(req.body.password || "");
  if (!email || !username || !password) {
    return res.status(400).json({ detail: "E-mail, nom d'utilisateur et mot de passe requis." });
  }
  if (password.length < 8) {
    return res.status(400).json({ detail: "Le mot de passe doit contenir au moins 8 caractères." });
  }
  if (store.users.some((u) => u.email.toLowerCase() === email)) {
    return res.status(400).json({ email: ["Un compte utilise déjà cette adresse e-mail."] });
  }
  if (store.users.some((u) => u.username.toLowerCase() === username.toLowerCase())) {
    return res.status(400).json({ username: ["Ce nom d'utilisateur est déjà pris."] });
  }

  const newUser = {
    id: createUuid(),
    username,
    email,
    password_hash: bcrypt.hashSync(password, 8),
    first_name: String(req.body.first_name || "").trim(),
    last_name: String(req.body.last_name || "").trim(),
    phone_number: String(req.body.phone_number || "").trim(),
    avatar_url: "",
    bio: "",
    city: String(req.body.city || "").trim(),
    country: String(req.body.country || "République démocratique du Congo").trim(),
    seller_type: req.body.seller_type === "professional" ? "professional" : "individual",
    shop_name: String(req.body.shop_name || "").trim(),
    shop_description: "",
    shop_logo_url: "",
    shop_cover_url: "",
    average_rating: "0.00",
    total_sales: 0,
    total_purchases: 0,
    theme_preference: "light",
    is_staff: false,
    is_active: true,
    is_email_verified: false,
    show_phone_on_listings: Boolean(req.body.show_phone_on_listings),
    is_suspended: false,
    date_joined: new Date().toISOString(),
  };

  store.users.push(newUser);
  store.locationPreferences.set(newUser.id, {
    show_country: true,
    show_admin_area: true,
    show_locality: true,
    show_public_note: false,
  });

  if (req.body.street_address) {
    const countryMatch = store.countries.find(
      (c) =>
        c.name.toLowerCase() === newUser.country.toLowerCase() ||
        c.code === req.body.country_code
    );
    store.privateAddresses.push({
      id: createUuid(),
      user_id: newUser.id,
      label: String(req.body.address_label || "Adresse principale"),
      country_id: countryMatch?.id || null,
      country_name: newUser.country,
      administrative_area_id: null,
      administrative_area_name: newUser.city,
      street_address: String(req.body.street_address).trim(),
      landmark: String(req.body.landmark || "").trim(),
      phone_number: newUser.phone_number,
      is_default: true,
      created_at: new Date().toISOString(),
    });
  }

  const code = String(Math.floor(100000 + Math.random() * 900000));
  store.emailVerificationCodes.set(email, { code, expiresAt: Date.now() + 30 * 60_000 });
  console.info(`[Mall] Verification code for ${email}: ${code} (demo fallback: 123456)`);

  return res.status(201).json({ user: serializeUser(store, newUser, true) });
});

api.post("/accounts/email/verify/", (req, res) => {
  const email = String(req.body.email || req.user?.email || "").trim().toLowerCase();
  const code = String(req.body.code || "").trim();
  const user = store.users.find((u) => u.email.toLowerCase() === email);
  if (!user) {
    return res.status(404).json({ detail: "Utilisateur introuvable." });
  }
  const record = store.emailVerificationCodes.get(email);
  if (code !== "123456" && (!record || record.code !== code || record.expiresAt < Date.now())) {
    return res.status(400).json({ detail: "Code de vérification invalide ou expiré." });
  }
  user.is_email_verified = true;
  store.emailVerificationCodes.delete(email);
  return res.json({ detail: "E-mail vérifié avec succès." });
});

api.post("/accounts/email/resend/", (req, res) => {
  const email = String(req.body.email || req.user?.email || "").trim().toLowerCase();
  const user = store.users.find((u) => u.email.toLowerCase() === email);
  if (user) {
    const code = String(Math.floor(100000 + Math.random() * 900000));
    store.emailVerificationCodes.set(email, { code, expiresAt: Date.now() + 30 * 60_000 });
    console.info(`[Mall] Resent verification code for ${email}: ${code} (demo fallback: 123456)`);
  }
  return res.json({ detail: "Code renvoyé." });
});

api.post("/accounts/password/reset/request/", (req, res) => {
  const email = String(req.body.email || "").trim().toLowerCase();
  const user = store.users.find((u) => u.email.toLowerCase() === email);
  if (user) {
    const code = String(Math.floor(100000 + Math.random() * 900000));
    store.passwordResetCodes.set(email, { code, expiresAt: Date.now() + 30 * 60_000 });
    console.info(`[Mall] Password reset code for ${email}: ${code} (demo fallback: 123456)`);
  }
  return res.json({ detail: "Si cet e-mail existe, un code a été envoyé." });
});

api.post("/accounts/password/reset/verify/", (req, res) => {
  const email = String(req.body.email || "").trim().toLowerCase();
  const code = String(req.body.code || "").trim();
  const record = store.passwordResetCodes.get(email);
  if (code !== "123456" && (!record || record.code !== code || record.expiresAt < Date.now())) {
    return res.status(400).json({ detail: "Code invalide ou expiré." });
  }
  return res.json({ detail: "Code valide." });
});

api.post("/accounts/password/reset/confirm/", (req, res) => {
  const email = String(req.body.email || "").trim().toLowerCase();
  const code = String(req.body.code || "").trim();
  const newPassword = String(req.body.new_password || "");
  if (newPassword.length < 8) {
    return res.status(400).json({ detail: "Le nouveau mot de passe doit contenir au moins 8 caractères." });
  }
  const user = store.users.find((u) => u.email.toLowerCase() === email);
  const record = store.passwordResetCodes.get(email);
  if (!user || (code !== "123456" && (!record || record.code !== code || record.expiresAt < Date.now()))) {
    return res.status(400).json({ detail: "Code invalide ou expiré." });
  }
  user.password_hash = bcrypt.hashSync(newPassword, 8);
  store.passwordResetCodes.delete(email);
  return res.json({ detail: "Mot de passe réinitialisé." });
});

api.post("/accounts/password/change/", requireAuth, (req, res) => {
  const oldPassword = String(req.body.old_password || "");
  const newPassword = String(req.body.new_password || "");
  if (!bcrypt.compareSync(oldPassword, req.user.password_hash)) {
    return res.status(400).json({ detail: "Mot de passe actuel incorrect." });
  }
  if (newPassword.length < 8) {
    return res.status(400).json({ detail: "Le nouveau mot de passe doit contenir au moins 8 caractères." });
  }
  req.user.password_hash = bcrypt.hashSync(newPassword, 8);
  return res.json({ detail: "Mot de passe mis à jour." });
});

api.post("/accounts/logout/", (req, res) => {
  if (req.body?.refresh) {
    store.blacklistedRefreshTokens.add(String(req.body.refresh));
  }
  return res.json({ detail: "Déconnecté." });
});

api.get("/accounts/me/", requireAuth, (req, res) => {
  return res.json(serializeUser(store, req.user, true));
});

api.patch("/accounts/me/", requireAuth, (req, res) => {
  const editable = [
    "first_name",
    "last_name",
    "bio",
    "avatar_url",
    "city",
    "country",
    "seller_type",
    "shop_name",
    "shop_description",
    "shop_logo_url",
    "shop_cover_url",
    "show_phone_on_listings",
    "phone_number",
    "theme_preference",
  ];
  for (const field of editable) {
    if (req.body[field] !== undefined) {
      req.user[field] = req.body[field];
    }
  }
  return res.json(serializeUser(store, req.user, true));
});

api.get("/accounts/users/:username/", (req, res) => {
  const target = store.users.find(
    (u) => u.username.toLowerCase() === String(req.params.username).toLowerCase()
  );
  if (!target) {
    return res.status(404).json({ detail: "Utilisateur introuvable." });
  }
  return res.json(serializeUser(store, target, false));
});

// --- Catalog ---
api.get("/catalog/categories/", (_req, res) => {
  const sorted = [...store.categories].sort((a, b) => (a.order || 0) - (b.order || 0));
  return res.json(sorted);
});

api.get("/catalog/products/", (req, res) => {
  let items = store.products.filter(
    (p) => p.status === "published" && p.moderation_status === "approved" && !p.is_suspended
  );

  const {
    search,
    category,
    city,
    condition,
    item_type,
    price_min,
    price_max,
    currency,
    seller_type,
    available,
    seller,
    ordering,
    page,
    page_size,
  } = req.query;

  if (seller) {
    const sellerLower = String(seller).toLowerCase();
    items = items.filter((p) => {
      const u = store.users.find((usr) => usr.id === p.seller_id);
      return u && u.username.toLowerCase() === sellerLower;
    });
  }
  if (search) {
    const q = String(search).trim().toLowerCase();
    items = items.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.city.toLowerCase().includes(q)
    );
  }
  if (category) {
    items = items.filter((p) => {
      if (p.category_id === category) return true;
      const cat = store.categories.find((c) => c.id === p.category_id);
      return cat?.slug === category;
    });
  }
  if (city) {
    const cityLower = String(city).trim().toLowerCase();
    items = items.filter((p) => (p.city || "").toLowerCase().includes(cityLower));
  }
  if (condition) {
    items = items.filter((p) => p.condition === condition);
  }
  if (item_type) {
    items = items.filter((p) => p.item_type === item_type);
  }
  if (currency) {
    items = items.filter((p) => p.currency === currency);
  }
  if (price_min !== undefined && price_min !== "") {
    items = items.filter((p) => Number(p.price) >= Number(price_min));
  }
  if (price_max !== undefined && price_max !== "") {
    items = items.filter((p) => Number(p.price) <= Number(price_max));
  }
  if (seller_type) {
    items = items.filter((p) => {
      const u = store.users.find((usr) => usr.id === p.seller_id);
      return u?.seller_type === seller_type;
    });
  }
  if (available === "true" || available === "1") {
    items = items.filter(isProductAvailable);
  }

  if (ordering === "price") {
    items.sort((a, b) => Number(a.price) - Number(b.price));
  } else if (ordering === "-price") {
    items.sort((a, b) => Number(b.price) - Number(a.price));
  } else if (ordering === "-views_count") {
    items.sort((a, b) => (b.views_count || 0) - (a.views_count || 0));
  } else {
    items.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }

  const serialized = items.map((p) => serializeProductList(store, p));
  return res.json(paginate(serialized, page, page_size || 20, req.originalUrl));
});

api.get("/catalog/products/mine/", requireAuth, (req, res) => {
  const mine = store.products
    .filter((p) => p.seller_id === req.user.id)
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .map((p) => serializeProductList(store, p));
  return res.json(mine);
});

api.post("/catalog/products/", requireAuth, (req, res) => {
  const {
    item_type = "product",
    title,
    description = "",
    category,
    price,
    currency = "USD",
    price_unit = "fixed",
    condition = "",
    city = "",
    country = "République démocratique du Congo",
    stock_quantity = 1,
    pending_expiration_hours = 48,
    shipping_cost = 0,
    sale_method = "delivery",
    status = "draft",
    images = [],
    variants = [],
  } = req.body;

  if (!title || price === undefined || price === "" || !category) {
    return res.status(400).json({ detail: "Titre, catégorie et prix sont obligatoires." });
  }

  const normalizedVariants = Array.isArray(variants)
    ? variants.map((v) => ({
        id: v.id || createUuid(),
        label: String(v.label || "").trim(),
        attributes: v.attributes || {},
        stock_quantity: Math.max(0, Number(v.stock_quantity) || 0),
      }))
    : [];

  const computedStock =
    item_type === "service"
      ? 1
      : normalizedVariants.length
      ? normalizedVariants.reduce((sum, v) => sum + v.stock_quantity, 0)
      : Math.max(0, Number(stock_quantity) || 0);

  const now = new Date().toISOString();
  const product = {
    id: createUuid(),
    seller_id: req.user.id,
    category_id: category,
    comparison_identity_id: null,
    item_type,
    title: String(title).trim(),
    description: String(description).trim(),
    price: Number(price).toFixed(2),
    currency,
    price_unit,
    condition: item_type === "product" ? condition || "bon_etat" : "",
    city: String(city).trim(),
    country: String(country).trim(),
    stock_quantity: computedStock,
    pending_expiration_hours: Number(pending_expiration_hours) || 48,
    shipping_cost: item_type === "product" && sale_method === "delivery" ? Number(shipping_cost || 0).toFixed(2) : "0.00",
    sale_method: item_type === "product" ? sale_method : "delivery",
    status,
    moderation_status: "approved",
    is_suspended: false,
    views_count: 0,
    favorites_count: 0,
    images: (Array.isArray(images) ? images : [])
      .filter(Boolean)
      .slice(0, 3)
      .map((image_url, idx) => ({
        id: createUuid(),
        image_url,
        order: idx,
        is_primary: idx === 0,
      })),
    variants: normalizedVariants,
    created_at: now,
    updated_at: now,
  };

  store.products.unshift(product);
  if (item_type === "product") {
    store.stockMovements.unshift({
      id: createUuid(),
      product_id: product.id,
      product_title: product.title,
      variant_label: "",
      actor_username: req.user.username,
      order: null,
      movement_type: "opening",
      quantity_delta: computedStock,
      created_at: now,
    });
  }

  // Notify saved search subscribers when published
  if (product.status === "published") {
    for (const saved of store.savedSearches) {
      if (saved.user_id === req.user.id) continue;
      const prefs = getNotificationPreferences(saved.user_id);
      if (!prefs.saved_search_alerts) continue;
      const qp = saved.query_params || {};
      const matchSearch = !qp.search || product.title.toLowerCase().includes(String(qp.search).toLowerCase());
      const matchCategory = !qp.category || product.category_id === qp.category;
      if (matchSearch && matchCategory) {
        createNotification(
          saved.user_id,
          "saved_search_match",
          `Nouvelle annonce : ${product.title}`,
          `Correspond à votre recherche « ${saved.name} ».`,
          `/produit/${product.id}`
        );
      }
    }
  }

  return res.status(201).json(serializeProductDetail(store, product, req.user));
});

api.get("/catalog/products/:id/", (req, res) => {
  const product = store.products.find((p) => p.id === req.params.id);
  if (!product) {
    return res.status(404).json({ detail: "Annonce introuvable." });
  }
  const isOwnerOrStaff = req.user && (req.user.id === product.seller_id || req.user.is_staff);
  if (!isOwnerOrStaff && (product.status === "draft" || product.is_suspended || product.moderation_status !== "approved")) {
    return res.status(404).json({ detail: "Annonce introuvable." });
  }
  return res.json(serializeProductDetail(store, product, req.user));
});

api.patch("/catalog/products/:id/", requireAuth, (req, res) => {
  const product = store.products.find((p) => p.id === req.params.id);
  if (!product) return res.status(404).json({ detail: "Annonce introuvable." });
  if (product.seller_id !== req.user.id && !req.user.is_staff) {
    return res.status(403).json({ detail: "Action non autorisée." });
  }

  if (
    req.body.expected_stock_quantity !== undefined &&
    req.body.expected_stock_quantity !== null &&
    Number(req.body.expected_stock_quantity) !== Number(product.stock_quantity)
  ) {
    return res.status(409).json({
      detail: "Le stock a changé pendant votre modification. Rechargez la page avant d'enregistrer.",
    });
  }

  const prevPrice = Number(product.price);
  const prevStock = Number(product.stock_quantity);

  const fields = [
    "item_type",
    "title",
    "description",
    "price_unit",
    "condition",
    "city",
    "country",
    "pending_expiration_hours",
    "sale_method",
    "status",
    "currency",
  ];
  for (const field of fields) {
    if (req.body[field] !== undefined) product[field] = req.body[field];
  }
  if (req.body.category !== undefined) product.category_id = req.body.category;
  if (req.body.price !== undefined) product.price = Number(req.body.price).toFixed(2);
  if (req.body.shipping_cost !== undefined) {
    product.shipping_cost = Number(req.body.shipping_cost || 0).toFixed(2);
  }
  if (Array.isArray(req.body.images)) {
    product.images = req.body.images.filter(Boolean).slice(0, 3).map((image_url, idx) => ({
      id: createUuid(),
      image_url,
      order: idx,
      is_primary: idx === 0,
    }));
  }
  if (Array.isArray(req.body.variants)) {
    product.variants = req.body.variants.map((v) => ({
      id: v.id || createUuid(),
      label: String(v.label || "").trim(),
      attributes: v.attributes || {},
      stock_quantity: Math.max(0, Number(v.stock_quantity) || 0),
    }));
    product.stock_quantity = product.variants.reduce((sum, v) => sum + v.stock_quantity, 0);
  } else if (req.body.stock_quantity !== undefined) {
    product.stock_quantity = Math.max(0, Number(req.body.stock_quantity) || 0);
  }

  const now = new Date().toISOString();
  product.updated_at = now;

  const stockDelta = Number(product.stock_quantity) - prevStock;
  if (stockDelta !== 0 && product.item_type === "product") {
    store.stockMovements.unshift({
      id: createUuid(),
      product_id: product.id,
      product_title: product.title,
      variant_label: "",
      actor_username: req.user.username,
      order: null,
      movement_type: "manual_adjustment",
      quantity_delta: stockDelta,
      created_at: now,
    });
  }

  // Trigger price drop alerts if price decreased
  const newPrice = Number(product.price);
  if (newPrice < prevPrice) {
    for (const fav of store.favorites) {
      if (fav.product_id !== product.id || fav.target_price == null) continue;
      if (newPrice <= Number(fav.target_price)) {
        const prefs = getNotificationPreferences(fav.user_id);
        if (prefs.price_drop_alerts) {
          createNotification(
            fav.user_id,
            "price_drop",
            `Baisse de prix : ${product.title}`,
            `Nouveau prix : ${product.price} ${product.currency}`,
            `/produit/${product.id}`
          );
        }
      }
    }
  }

  return res.json(serializeProductDetail(store, product, req.user));
});

api.delete("/catalog/products/:id/", requireAuth, (req, res) => {
  const index = store.products.findIndex((p) => p.id === req.params.id);
  if (index === -1) return res.status(404).json({ detail: "Annonce introuvable." });
  const product = store.products[index];
  if (product.seller_id !== req.user.id && !req.user.is_staff) {
    return res.status(403).json({ detail: "Action non autorisée." });
  }
  store.products.splice(index, 1);
  return res.status(204).end();
});

api.post("/catalog/products/:id/track_activity/", (req, res) => {
  const product = store.products.find((p) => p.id === req.params.id);
  if (!product) return res.status(404).json({ detail: "Annonce introuvable." });
  const { activity_type, visitor_id, event_id } = req.body;
  if (activity_type === "view") {
    const viewKey = `${product.id}:${visitor_id || "anon"}`;
    if (!store.viewedSet.has(viewKey)) {
      store.viewedSet.add(viewKey);
      product.views_count = (product.views_count || 0) + 1;
    }
  }
  store.productActivities.push({
    id: event_id || createUuid(),
    product_id: product.id,
    activity_type,
    visitor_id: visitor_id || null,
    created_at: new Date().toISOString(),
  });
  return res.json({ status: "ok" });
});

api.get("/catalog/products/:id/comparisons/", (req, res) => {
  const product = store.products.find((p) => p.id === req.params.id);
  if (!product) return res.status(404).json({ detail: "Annonce introuvable." });

  let exact = null;
  if (product.comparison_identity_id) {
    const identity = store.productIdentities.find((i) => i.id === product.comparison_identity_id) || null;
    const offers = store.products
      .filter(
        (p) =>
          p.comparison_identity_id === product.comparison_identity_id &&
          p.currency === product.currency &&
          p.status === "published" &&
          p.moderation_status === "approved" &&
          !p.is_suspended
      )
      .sort((a, b) => Number(a.price) - Number(b.price));
    const mappedOffers = offers.map((o) => {
      const seller = store.users.find((u) => u.id === o.seller_id);
      return {
        ...serializeProductList(store, o),
        is_available: isProductAvailable(o),
        shipping_cost: String(o.shipping_cost ?? "0.00"),
        shipping_cost_known: true,
        seller_rating: seller?.average_rating ?? "0.00",
      };
    });
    const paged = paginate(mappedOffers, req.query.page || 1, 10, req.originalUrl);
    const sellers = new Set(offers.map((o) => o.seller_id));
    exact = {
      identity,
      offer_count: offers.length,
      seller_count: sellers.size,
      currency: product.currency,
      lowest_price: offers.length ? Math.min(...offers.map((o) => Number(o.price))).toFixed(2) : null,
      ...paged,
    };
  }

  const similar = store.products
    .filter(
      (p) =>
        p.id !== product.id &&
        p.category_id === product.category_id &&
        p.item_type === "product" &&
        p.status === "published" &&
        p.moderation_status === "approved" &&
        !p.is_suspended &&
        (!product.comparison_identity_id || p.comparison_identity_id !== product.comparison_identity_id)
    )
    .slice(0, 6)
    .map((p) => serializeProductList(store, p));

  return res.json({ exact, similar });
});

api.get("/catalog/products/:id/stock_history/", requireAuth, (req, res) => {
  const product = store.products.find((p) => p.id === req.params.id);
  if (!product) return res.status(404).json({ detail: "Annonce introuvable." });
  if (product.seller_id !== req.user.id && !req.user.is_staff) {
    return res.status(403).json({ detail: "Accès refusé." });
  }
  const items = store.stockMovements.filter((m) => m.product_id === product.id);
  return res.json(items);
});

api.post("/catalog/products/:id/toggle_favorite/", requireAuth, (req, res) => {
  const product = store.products.find((p) => p.id === req.params.id);
  if (!product) return res.status(404).json({ detail: "Annonce introuvable." });
  const existingIdx = store.favorites.findIndex(
    (f) => f.user_id === req.user.id && f.product_id === product.id
  );
  if (existingIdx !== -1) {
    store.favorites.splice(existingIdx, 1);
    product.favorites_count = Math.max(0, (product.favorites_count || 0) - 1);
    return res.json({ favorited: false, favorites_count: product.favorites_count });
  }
  store.favorites.unshift({
    id: createUuid(),
    user_id: req.user.id,
    product_id: product.id,
    target_price: null,
    created_at: new Date().toISOString(),
  });
  product.favorites_count = (product.favorites_count || 0) + 1;
  return res.json({ favorited: true, favorites_count: product.favorites_count });
});

api.get("/catalog/favorites/", requireAuth, (req, res) => {
  const list = store.favorites
    .filter((f) => f.user_id === req.user.id)
    .map((f) => {
      const product = store.products.find((p) => p.id === f.product_id);
      if (!product) return null;
      return {
        id: f.id,
        product: f.product_id,
        target_price: f.target_price,
        product_detail: serializeProductList(store, product),
        created_at: f.created_at,
      };
    })
    .filter(Boolean);
  return res.json(list);
});

api.patch("/catalog/favorites/:id/", requireAuth, (req, res) => {
  const fav = store.favorites.find((f) => f.id === req.params.id && f.user_id === req.user.id);
  if (!fav) return res.status(404).json({ detail: "Favori introuvable." });
  fav.target_price = req.body.target_price === null || req.body.target_price === ""
    ? null
    : Number(req.body.target_price).toFixed(2);
  const product = store.products.find((p) => p.id === fav.product_id);
  return res.json({
    id: fav.id,
    product: fav.product_id,
    target_price: fav.target_price,
    product_detail: product ? serializeProductList(store, product) : null,
    created_at: fav.created_at,
  });
});

api.delete("/catalog/favorites/:id/", requireAuth, (req, res) => {
  const idx = store.favorites.findIndex((f) => f.id === req.params.id && f.user_id === req.user.id);
  if (idx === -1) return res.status(404).json({ detail: "Favori introuvable." });
  const [removed] = store.favorites.splice(idx, 1);
  const product = store.products.find((p) => p.id === removed.product_id);
  if (product) product.favorites_count = Math.max(0, (product.favorites_count || 0) - 1);
  return res.status(204).end();
});

api.get("/catalog/seller-favorites/", requireAuth, (req, res) => {
  const list = store.sellerFavorites
    .filter((sf) => sf.user_id === req.user.id)
    .map((sf) => {
      const seller = store.users.find((u) => u.id === sf.seller_id);
      if (!seller) return null;
      return {
        id: sf.id,
        seller: seller.id,
        seller_username: seller.username,
        seller_full_name: [seller.first_name, seller.last_name].filter(Boolean).join(" ").trim() || seller.username,
        seller_avatar_url: seller.avatar_url || "",
        city: seller.city || "",
        country: seller.country || "",
        average_rating: seller.average_rating ?? "0.00",
        created_at: sf.created_at,
      };
    })
    .filter(Boolean);
  return res.json(list);
});

api.post("/catalog/seller-favorites/", requireAuth, (req, res) => {
  const seller = store.users.find((u) => u.id === req.body.seller);
  if (!seller) return res.status(404).json({ detail: "Vendeur introuvable." });
  if (seller.id === req.user.id) return res.status(400).json({ detail: "Action impossible sur votre propre compte." });
  let existing = store.sellerFavorites.find((sf) => sf.user_id === req.user.id && sf.seller_id === seller.id);
  if (!existing) {
    existing = {
      id: createUuid(),
      user_id: req.user.id,
      seller_id: seller.id,
      created_at: new Date().toISOString(),
    };
    store.sellerFavorites.unshift(existing);
  }
  return res.status(201).json({
    id: existing.id,
    seller: seller.id,
    seller_username: seller.username,
    seller_full_name: [seller.first_name, seller.last_name].filter(Boolean).join(" ").trim() || seller.username,
    seller_avatar_url: seller.avatar_url || "",
    city: seller.city || "",
    country: seller.country || "",
    average_rating: seller.average_rating ?? "0.00",
    created_at: existing.created_at,
  });
});

api.delete("/catalog/seller-favorites/:id/", requireAuth, (req, res) => {
  const idx = store.sellerFavorites.findIndex((sf) => sf.id === req.params.id && sf.user_id === req.user.id);
  if (idx === -1) return res.status(404).json({ detail: "Favori introuvable." });
  store.sellerFavorites.splice(idx, 1);
  return res.status(204).end();
});

api.get("/catalog/saved-searches/", requireAuth, (req, res) => {
  return res.json(store.savedSearches.filter((s) => s.user_id === req.user.id));
});

api.post("/catalog/saved-searches/", requireAuth, (req, res) => {
  const item = {
    id: createUuid(),
    user_id: req.user.id,
    name: String(req.body.name || "Recherche enregistrée").trim(),
    query_params: req.body.query_params || {},
    created_at: new Date().toISOString(),
  };
  store.savedSearches.unshift(item);
  return res.status(201).json(item);
});

api.delete("/catalog/saved-searches/:id/", requireAuth, (req, res) => {
  const idx = store.savedSearches.findIndex((s) => s.id === req.params.id && s.user_id === req.user.id);
  if (idx === -1) return res.status(404).json({ detail: "Recherche introuvable." });
  store.savedSearches.splice(idx, 1);
  return res.status(204).end();
});

// --- Localization ---
api.get("/localization/countries/", (_req, res) => {
  return res.json(store.countries);
});

api.post("/localization/countries/resolve/", (req, res) => {
  const code = String(req.body.code || "").trim().toUpperCase();
  const name = String(req.body.name || "").trim();
  let match = store.countries.find(
    (c) =>
      c.code.toUpperCase() === code ||
      (code === "CD" && c.code === "COD") ||
      (name && c.name.toLowerCase() === name.toLowerCase())
  );
  if (!match) {
    match = {
      id: createUuid(),
      code: code || "UNK",
      name: name || code,
      local_name: name || code,
      phone_code: "",
      is_active: true,
    };
    store.countries.push(match);
  }
  return res.json(match);
});

api.get("/localization/areas/", (req, res) => {
  let list = [...store.areas];
  if (req.query.country) list = list.filter((a) => a.country === req.query.country);
  if (req.query.level) list = list.filter((a) => a.level === req.query.level);
  if (req.query.parent) list = list.filter((a) => a.parent === req.query.parent);
  if (req.query.search) {
    const q = String(req.query.search).trim().toLowerCase();
    list = list.filter((a) => a.name.toLowerCase().includes(q));
  }
  return res.json(list);
});

function serializeSellerLoc(loc) {
  if (!loc) return null;
  const country = store.countries.find((c) => c.id === loc.country_id) || null;
  const administrative_area = store.areas.find((a) => a.id === loc.administrative_area_id) || null;
  const locality = store.areas.find((a) => a.id === loc.locality_id) || null;
  return {
    id: loc.id,
    country,
    administrative_area,
    locality,
    precision: loc.precision,
    public_note: loc.public_note || "",
    is_active: loc.is_active,
  };
}

api.get("/localization/seller-location/me/", requireAuth, (req, res) => {
  const loc = store.sellerLocations.get(req.user.id);
  if (!loc) return res.status(404).json({ detail: "Localisation non configurée." });
  return res.json(serializeSellerLoc(loc));
});

api.put("/localization/seller-location/me/", requireAuth, (req, res) => {
  const { country_id, administrative_area_id, administrative_area_name, locality_id, precision, public_note } = req.body;
  let areaId = administrative_area_id || null;
  if (!areaId && administrative_area_name && country_id) {
    let area = store.areas.find(
      (a) => a.country === country_id && a.name.toLowerCase() === String(administrative_area_name).trim().toLowerCase()
    );
    if (!area) {
      area = {
        id: createUuid(),
        country: country_id,
        parent: null,
        level: "province",
        level_label: "Province",
        name: String(administrative_area_name).trim(),
      };
      store.areas.push(area);
    }
    areaId = area.id;
  }
  const existing = store.sellerLocations.get(req.user.id);
  const saved = {
    id: existing?.id || createUuid(),
    user_id: req.user.id,
    country_id: country_id || existing?.country_id || null,
    administrative_area_id: areaId,
    locality_id: locality_id || null,
    precision: precision || "city",
    public_note: String(public_note || "").trim(),
    is_active: true,
  };
  store.sellerLocations.set(req.user.id, saved);
  return res.json(serializeSellerLoc(saved));
});

api.get("/localization/seller-location/preferences/", requireAuth, (req, res) => {
  return res.json(
    store.locationPreferences.get(req.user.id) || {
      show_country: true,
      show_admin_area: true,
      show_locality: false,
      show_public_note: false,
    }
  );
});

api.patch("/localization/seller-location/preferences/", requireAuth, (req, res) => {
  const cur = store.locationPreferences.get(req.user.id) || {
    show_country: true,
    show_admin_area: true,
    show_locality: false,
    show_public_note: false,
  };
  const updated = { ...cur, ...req.body };
  store.locationPreferences.set(req.user.id, updated);
  return res.json(updated);
});

api.get("/localization/delivery-options/", requireAuth, (req, res) => {
  return res.json(
    store.deliveryOptions
      .filter((d) => d.seller_id === req.user.id)
      .map((d) => ({ ...d, mode_display: DELIVERY_MODE_LABELS[d.mode] || d.mode }))
  );
});

api.post("/localization/delivery-options/", requireAuth, (req, res) => {
  const item = {
    id: createUuid(),
    seller_id: req.user.id,
    country_id: req.body.country_id || null,
    mode: req.body.mode || "pickup",
    conditions: String(req.body.conditions || "").trim(),
    fees: String(req.body.fees ?? "0"),
    estimated_delivery_days: Number(req.body.estimated_delivery_days || 0),
    is_active: true,
  };
  store.deliveryOptions.push(item);
  return res.status(201).json(item);
});

api.patch("/localization/delivery-options/:id/", requireAuth, (req, res) => {
  const item = store.deliveryOptions.find((d) => d.id === req.params.id && d.seller_id === req.user.id);
  if (!item) return res.status(404).json({ detail: "Option introuvable." });
  Object.assign(item, req.body);
  return res.json(item);
});

api.delete("/localization/delivery-options/:id/", requireAuth, (req, res) => {
  const idx = store.deliveryOptions.findIndex((d) => d.id === req.params.id && d.seller_id === req.user.id);
  if (idx === -1) return res.status(404).json({ detail: "Option introuvable." });
  store.deliveryOptions.splice(idx, 1);
  return res.status(204).end();
});

api.get("/localization/pickup-locations/", requireAuth, (req, res) => {
  return res.json(store.pickupLocations.filter((p) => p.seller_id === req.user.id));
});

api.post("/localization/pickup-locations/", requireAuth, (req, res) => {
  const item = {
    id: createUuid(),
    seller_id: req.user.id,
    country_id: req.body.country_id || null,
    administrative_area_id: req.body.administrative_area_id || null,
    locality_id: req.body.locality_id || null,
    name: String(req.body.name || "").trim(),
    location_type: req.body.location_type || "public",
    description: String(req.body.description || "").trim(),
    instructions: String(req.body.instructions || "").trim(),
    is_active: true,
  };
  store.pickupLocations.push(item);
  return res.status(201).json(item);
});

api.patch("/localization/pickup-locations/:id/", requireAuth, (req, res) => {
  const item = store.pickupLocations.find((p) => p.id === req.params.id && p.seller_id === req.user.id);
  if (!item) return res.status(404).json({ detail: "Lieu introuvable." });
  Object.assign(item, req.body);
  return res.json(item);
});

api.delete("/localization/pickup-locations/:id/", requireAuth, (req, res) => {
  const idx = store.pickupLocations.findIndex((p) => p.id === req.params.id && p.seller_id === req.user.id);
  if (idx === -1) return res.status(404).json({ detail: "Lieu introuvable." });
  store.pickupLocations.splice(idx, 1);
  return res.status(204).end();
});

function serializePrivateAddress(addr) {
  const country = store.countries.find((c) => c.id === addr.country_id);
  const area = store.areas.find((a) => a.id === addr.administrative_area_id);
  return {
    id: addr.id,
    label: addr.label || "",
    country: country || (addr.country_name ? { id: null, name: addr.country_name, code: addr.country_code || "" } : null),
    administrative_area: area || (addr.administrative_area_name ? { id: null, name: addr.administrative_area_name } : null),
    administrative_area_name: addr.administrative_area_name || area?.name || "",
    locality: addr.locality || null,
    street_address: addr.street_address,
    landmark: addr.landmark || "",
    phone_number: addr.phone_number || "",
    is_default: Boolean(addr.is_default),
  };
}

api.get("/localization/addresses/", requireAuth, (req, res) => {
  const list = store.privateAddresses
    .filter((a) => a.user_id === req.user.id)
    .map(serializePrivateAddress);
  return res.json(list);
});

api.post("/localization/addresses/", requireAuth, (req, res) => {
  const {
    label = "",
    country_id = null,
    country_code = "",
    country_name = "",
    administrative_area_id = null,
    administrative_area_name = "",
    street_address = "",
    landmark = "",
    phone_number = "",
    is_default = false,
  } = req.body;
  if (!String(street_address).trim()) {
    return res.status(400).json({ detail: "L'adresse détaillée est requise." });
  }
  if (is_default) {
    store.privateAddresses
      .filter((a) => a.user_id === req.user.id)
      .forEach((a) => { a.is_default = false; });
  }
  const addr = {
    id: createUuid(),
    user_id: req.user.id,
    label: String(label).trim(),
    country_id,
    country_code,
    country_name,
    administrative_area_id,
    administrative_area_name,
    street_address: String(street_address).trim(),
    landmark: String(landmark).trim(),
    phone_number: String(phone_number).trim(),
    is_default: Boolean(is_default || !store.privateAddresses.some((a) => a.user_id === req.user.id)),
    created_at: new Date().toISOString(),
  };
  store.privateAddresses.unshift(addr);
  return res.status(201).json(serializePrivateAddress(addr));
});

api.patch("/localization/addresses/:id/", requireAuth, (req, res) => {
  const addr = store.privateAddresses.find((a) => a.id === req.params.id && a.user_id === req.user.id);
  if (!addr) return res.status(404).json({ detail: "Adresse introuvable." });
  if (req.body.is_default) {
    store.privateAddresses
      .filter((a) => a.user_id === req.user.id)
      .forEach((a) => { a.is_default = false; });
  }
  Object.assign(addr, req.body);
  return res.json(serializePrivateAddress(addr));
});

api.delete("/localization/addresses/:id/", requireAuth, (req, res) => {
  const idx = store.privateAddresses.findIndex((a) => a.id === req.params.id && a.user_id === req.user.id);
  if (idx === -1) return res.status(404).json({ detail: "Adresse introuvable." });
  store.privateAddresses.splice(idx, 1);
  return res.status(204).end();
});

// --- Promotions & Loyalty ---
api.get("/promotions/mine/", requireAuth, (req, res) => {
  return res.json(store.promotions.filter((p) => p.seller_id === req.user.id));
});

api.post("/promotions/mine/", requireAuth, (req, res) => {
  const {
    name,
    discount_type = "percentage",
    value = "0",
    min_quantity = 1,
    min_customer_purchases = 0,
    free_shipping = false,
    starts_at = null,
    ends_at = null,
    products = [],
    currency = "",
  } = req.body;
  if (!name || !Array.isArray(products) || !products.length) {
    return res.status(400).json({ detail: "Nom et au moins une annonce requis." });
  }
  const promo = {
    id: createUuid(),
    seller_id: req.user.id,
    name: String(name).trim(),
    discount_type,
    value: String(value),
    currency,
    min_quantity: Math.max(1, Number(min_quantity) || 1),
    min_customer_purchases: Math.max(0, Number(min_customer_purchases) || 0),
    free_shipping: Boolean(free_shipping),
    starts_at,
    ends_at,
    products,
    is_active: true,
    created_at: new Date().toISOString(),
  };
  store.promotions.unshift(promo);
  return res.status(201).json(promo);
});

api.patch("/promotions/mine/:id/", requireAuth, (req, res) => {
  const promo = store.promotions.find((p) => p.id === req.params.id && p.seller_id === req.user.id);
  if (!promo) return res.status(404).json({ detail: "Promotion introuvable." });
  Object.assign(promo, req.body);
  return res.json(promo);
});

api.delete("/promotions/mine/:id/", requireAuth, (req, res) => {
  const idx = store.promotions.findIndex((p) => p.id === req.params.id && p.seller_id === req.user.id);
  if (idx === -1) return res.status(404).json({ detail: "Promotion introuvable." });
  store.promotions.splice(idx, 1);
  return res.status(204).end();
});

api.post("/promotions/checkout-quote/", requireAuth, (req, res) => {
  const quote = computeCheckoutQuote(store, req.user, req.body.items || [], req.body.points_to_redeem || 0);
  return res.json(quote);
});

api.get("/promotions/loyalty/me/", requireAuth, (req, res) => {
  return res.json(getOrCreateLoyaltyAccount(req.user.id));
});

// --- Orders & Payments ---
api.get("/orders/orders/", requireAuth, (req, res) => {
  const hidden = store.hiddenOrderIds.get(req.user.id) || new Set();
  const list = store.orders
    .filter((o) => o.buyer_id === req.user.id && !hidden.has(o.id))
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .map((o) => serializeOrder(store, o));
  return res.json(list);
});

api.post("/orders/orders/", requireAuth, (req, res) => {
  const rawItems = Array.isArray(req.body.items) ? req.body.items : [];
  if (!rawItems.length) {
    return res.status(400).json({ detail: "Aucun article dans la commande." });
  }

  let shippingAddressText = String(req.body.shipping_address || "").trim();
  if (req.body.private_address_id) {
    const addr = store.privateAddresses.find(
      (a) => a.id === req.body.private_address_id && a.user_id === req.user.id
    );
    if (!addr) {
      return res.status(400).json({ detail: "Adresse de livraison introuvable." });
    }
    const serialized = serializePrivateAddress(addr);
    shippingAddressText = [
      serialized.street_address,
      serialized.landmark,
      serialized.administrative_area?.name,
      serialized.country?.name,
      serialized.phone_number,
    ]
      .filter(Boolean)
      .join(", ");
  }

  // Validate products & stock before mutating
  const resolvedLines = [];
  for (const raw of rawItems) {
    const product = store.products.find((p) => p.id === raw.product_id);
    if (!product || !isProductAvailable(product)) {
      return res.status(400).json({ detail: "Un article du panier n'est plus disponible." });
    }
    if (product.seller_id === req.user.id) {
      return res.status(400).json({ detail: "Vous ne pouvez pas commander votre propre annonce." });
    }
    const qty = Math.max(1, Number(raw.quantity) || 1);
    let variant = null;
    if (product.variants?.length) {
      variant = product.variants.find((v) => v.id === raw.variant_id);
      if (!variant || variant.stock_quantity < qty) {
        return res.status(400).json({ detail: `Stock insuffisant pour ${product.title}.` });
      }
    } else if (product.item_type === "product" && product.stock_quantity < qty) {
      return res.status(400).json({ detail: `Stock insuffisant pour ${product.title}.` });
    }
    resolvedLines.push({ raw, product, variant, qty });
  }

  const quote = computeCheckoutQuote(store, req.user, rawItems, req.body.points_to_redeem || 0);
  if (quote.points_redeemed > 0) {
    const loyalty = getOrCreateLoyaltyAccount(req.user.id);
    loyalty.points_balance = Math.max(0, loyalty.points_balance - quote.points_redeemed);
  }

  // Group into one order per seller (matching Django multi-seller checkout)
  const bySeller = new Map();
  resolvedLines.forEach((line, index) => {
    const sellerId = line.product.seller_id;
    if (!bySeller.has(sellerId)) bySeller.set(sellerId, []);
    bySeller.get(sellerId).push({ ...line, quoteLine: quote.items[index] });
  });

  const createdOrders = [];
  const now = new Date().toISOString();

  for (const [sellerId, lines] of bySeller.entries()) {
    const orderId = createUuid();
    let orderTotal = 0;
    const currency = lines[0].product.currency || "USD";

    for (const { raw, product, variant, qty, quoteLine } of lines) {
      const unitPrice = quoteLine ? quoteLine.unit_price : Number(product.price);
      const shippingCost = quoteLine ? quoteLine.shipping_cost : Number(product.shipping_cost || 0);
      const loyaltyDisc = quoteLine ? quoteLine.loyalty_discount : 0;
      const subtotal = Math.max(0, unitPrice * qty + shippingCost - loyaltyDisc);
      orderTotal += subtotal;

      if (variant) {
        variant.stock_quantity -= qty;
        product.stock_quantity = product.variants.reduce((s, v) => s + v.stock_quantity, 0);
      } else if (product.item_type === "product") {
        product.stock_quantity -= qty;
      }

      if (product.item_type === "product") {
        store.stockMovements.unshift({
          id: createUuid(),
          product_id: product.id,
          product_title: product.title,
          variant_label: variant?.label || "",
          actor_username: req.user.username,
          order: orderId,
          movement_type: "order_reserved",
          quantity_delta: -qty,
          created_at: now,
        });
      }

      if (raw.negotiation_id) {
        const neg = store.negotiations.find((n) => n.id === raw.negotiation_id);
        if (neg) {
          neg.status = "completed";
          neg.events.push({
            id: createUuid(),
            kind: "checkout",
            actor_username: req.user.username,
            amount: unitPrice.toFixed(2),
            created_at: now,
          });
        }
      }

      const seller = store.users.find((u) => u.id === sellerId);
      store.orderItems.push({
        id: createUuid(),
        order_id: orderId,
        product_id: product.id,
        seller_id: sellerId,
        seller_username: seller?.username || "",
        product_title: product.title,
        variant_label: variant?.label || "",
        quantity: qty,
        unit_price: unitPrice.toFixed(2),
        shipping_cost: shippingCost.toFixed(2),
        subtotal: subtotal.toFixed(2),
        currency,
        sale_method: product.sale_method || "delivery",
        is_shipped: false,
        created_at: now,
      });
    }

    const order = {
      id: orderId,
      buyer_id: req.user.id,
      status: "pending",
      payment_method: "cash",
      total_amount: orderTotal.toFixed(2),
      currency,
      shipping_address: shippingAddressText,
      created_at: now,
    };
    store.orders.unshift(order);
    createdOrders.push(serializeOrder(store, order));

    createNotification(
      sellerId,
      "new_sale",
      "Nouvelle commande reçue",
      `${req.user.username} a passé une commande (#${orderId.slice(0, 8)}).`,
      "/vendeur?section=sales"
    );
  }

  const allItems = createdOrders.flatMap((o) => o.items);
  const grandTotal = createdOrders.reduce((s, o) => s + Number(o.total_amount), 0).toFixed(2);
  return res.status(201).json({
    ...createdOrders[0],
    total_amount: grandTotal,
    items: allItems,
    orders: createdOrders,
  });
});

api.get("/orders/orders/:id/", requireAuth, (req, res) => {
  const order = store.orders.find((o) => o.id === req.params.id && (o.buyer_id === req.user.id || req.user.is_staff));
  if (!order) return res.status(404).json({ detail: "Commande introuvable." });
  return res.json(serializeOrder(store, order));
});

api.delete("/orders/orders/:id/", requireAuth, (req, res) => {
  const order = store.orders.find((o) => o.id === req.params.id && o.buyer_id === req.user.id);
  if (!order) return res.status(404).json({ detail: "Commande introuvable." });
  if (!["delivered", "cancelled"].includes(order.status)) {
    return res.status(400).json({ detail: "Seules les commandes livrées ou annulées peuvent être retirées." });
  }
  if (!store.hiddenOrderIds.has(req.user.id)) store.hiddenOrderIds.set(req.user.id, new Set());
  store.hiddenOrderIds.get(req.user.id).add(order.id);
  return res.status(204).end();
});

api.post("/orders/orders/:id/cancel/", requireAuth, (req, res) => {
  const order = store.orders.find((o) => o.id === req.params.id && o.buyer_id === req.user.id);
  if (!order) return res.status(404).json({ detail: "Commande introuvable." });
  if (order.status !== "pending") {
    return res.status(400).json({ detail: "Cette commande ne peut plus être annulée." });
  }
  order.status = "cancelled";
  const now = new Date().toISOString();
  const items = store.orderItems.filter((i) => i.order_id === order.id);
  for (const item of items) {
    const product = store.products.find((p) => p.id === item.product_id);
    if (product && product.item_type === "product") {
      if (item.variant_label && product.variants?.length) {
        const v = product.variants.find((vt) => vt.label === item.variant_label);
        if (v) v.stock_quantity += item.quantity;
        product.stock_quantity = product.variants.reduce((s, vt) => s + vt.stock_quantity, 0);
      } else {
        product.stock_quantity += item.quantity;
      }
      store.stockMovements.unshift({
        id: createUuid(),
        product_id: product.id,
        product_title: product.title,
        variant_label: item.variant_label || "",
        actor_username: req.user.username,
        order: order.id,
        movement_type: "order_cancelled",
        quantity_delta: item.quantity,
        created_at: now,
      });
    }
  }
  return res.json(serializeOrder(store, order));
});

api.post("/orders/orders/:id/confirm_receipt/", requireAuth, (req, res) => {
  const order = store.orders.find((o) => o.id === req.params.id && o.buyer_id === req.user.id);
  if (!order) return res.status(404).json({ detail: "Commande introuvable." });
  if (!["pending", "shipped", "paid"].includes(order.status)) {
    return res.status(400).json({ detail: "Réception impossible pour ce statut." });
  }
  order.status = "delivered";
  req.user.total_purchases = (req.user.total_purchases || 0) + 1;
  const loyalty = getOrCreateLoyaltyAccount(req.user.id);
  loyalty.points_balance += Math.max(1, Math.floor(Number(order.total_amount) / 10));

  const items = store.orderItems.filter((i) => i.order_id === order.id);
  const sellerIds = new Set(items.map((i) => i.seller_id));
  for (const sid of sellerIds) {
    const seller = store.users.find((u) => u.id === sid);
    if (seller) seller.total_sales = (seller.total_sales || 0) + 1;
    createNotification(
      sid,
      "delivery",
      "Réception confirmée",
      `L'acheteur a confirmé la réception de la commande #${order.id.slice(0, 8)}.`,
      "/vendeur?section=sales"
    );
  }
  return res.json(serializeOrder(store, order));
});

api.get("/orders/my-sales/", requireAuth, (req, res) => {
  const hidden = store.hiddenSaleIds.get(req.user.id) || new Set();
  const list = store.orderItems
    .filter((i) => i.seller_id === req.user.id && !hidden.has(i.id))
    .map((i) => serializeOrderItem(store, i));
  return res.json(list);
});

api.get("/orders/my-sales/confirmed-count/", requireAuth, (req, res) => {
  const count = store.orderItems.filter((i) => {
    if (i.seller_id !== req.user.id) return false;
    const order = store.orders.find((o) => o.id === i.order_id);
    return order?.status === "delivered";
  }).length;
  return res.json({ count });
});

api.post("/orders/my-sales/:id/mark_shipped/", requireAuth, (req, res) => {
  const item = store.orderItems.find((i) => i.id === req.params.id && i.seller_id === req.user.id);
  if (!item) return res.status(404).json({ detail: "Vente introuvable." });
  item.is_shipped = true;
  const order = store.orders.find((o) => o.id === item.order_id);
  if (order && order.status === "pending") {
    order.status = "shipped";
    createNotification(
      order.buyer_id,
      "shipping",
      "Commande expédiée",
      `${item.product_title} a été marquée comme expédiée.`,
      "/mes-commandes"
    );
  }
  return res.json(serializeOrderItem(store, item));
});

api.delete("/orders/my-sales/:id/", requireAuth, (req, res) => {
  const item = store.orderItems.find((i) => i.id === req.params.id && i.seller_id === req.user.id);
  if (!item) return res.status(404).json({ detail: "Vente introuvable." });
  const order = store.orders.find((o) => o.id === item.order_id);
  if (order && !["delivered", "cancelled"].includes(order.status)) {
    return res.status(400).json({ detail: "Seules les ventes livrées ou annulées peuvent être retirées." });
  }
  if (!store.hiddenSaleIds.has(req.user.id)) store.hiddenSaleIds.set(req.user.id, new Set());
  store.hiddenSaleIds.get(req.user.id).add(item.id);
  return res.status(204).end();
});

api.get("/payments/config/", (_req, res) => {
  return res.json({ mode: process.env.PAYMENTS_MODE || "cash" });
});

api.get("/payments/wallet/", requireAuth, (_req, res) => {
  return res.json({ balance: "0.00", currency: "USD" });
});

// --- Negotiations ---
api.get("/negotiations/", requireAuth, (req, res) => {
  const list = store.negotiations
    .filter((n) => n.buyer_id === req.user.id || n.seller_id === req.user.id)
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .map((n) => serializeNegotiation(store, n));
  return res.json(list);
});

api.post("/negotiations/", requireAuth, (req, res) => {
  const product = store.products.find((p) => p.id === req.body.product_id);
  if (!product || !isProductAvailable(product)) {
    return res.status(404).json({ detail: "Annonce indisponible." });
  }
  if (product.seller_id === req.user.id) {
    return res.status(400).json({ detail: "Vous ne pouvez pas négocier votre propre annonce." });
  }
  const amount = Number(req.body.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    return res.status(400).json({ detail: "Montant invalide." });
  }
  const variant = req.body.variant_id
    ? product.variants?.find((v) => v.id === req.body.variant_id) || null
    : null;
  const now = new Date().toISOString();
  const neg = {
    id: createUuid(),
    product_id: product.id,
    product_title: product.title,
    variant_id: variant?.id || null,
    variant_label: variant?.label || "",
    currency: product.currency,
    buyer_id: req.user.id,
    seller_id: product.seller_id,
    status: "open",
    accepted_price: null,
    proposal_count: 1,
    max_proposals: 5,
    expires_at: new Date(Date.now() + 48 * 3600_000).toISOString(),
    reserved_until: null,
    events: [
      {
        id: createUuid(),
        kind: "proposal",
        actor_username: req.user.username,
        amount: amount.toFixed(2),
        created_at: now,
      },
    ],
    created_at: now,
  };
  store.negotiations.unshift(neg);
  createNotification(
    product.seller_id,
    "promotion",
    `Nouvelle offre sur ${product.title}`,
    `${req.user.username} propose ${amount.toFixed(2)} ${product.currency}.`,
    "/negociations"
  );
  return res.status(201).json(serializeNegotiation(store, neg));
});

api.post("/negotiations/:id/accept/", requireAuth, (req, res) => {
  const neg = store.negotiations.find(
    (n) => n.id === req.params.id && (n.buyer_id === req.user.id || n.seller_id === req.user.id)
  );
  if (!neg || neg.status !== "open") return res.status(400).json({ detail: "Négociation non modifiable." });
  const latest = neg.events.filter((e) => ["proposal", "counter_proposal"].includes(e.kind)).at(-1);
  if (latest?.actor_username === req.user.username) {
    return res.status(400).json({ detail: "En attente de la réponse de l'autre partie." });
  }
  const now = new Date().toISOString();
  neg.status = "accepted";
  neg.accepted_price = latest.amount;
  neg.reserved_until = new Date(Date.now() + 24 * 3600_000).toISOString();
  neg.events.push({
    id: createUuid(),
    kind: "accepted",
    actor_username: req.user.username,
    amount: latest.amount,
    created_at: now,
  });
  const otherId = req.user.id === neg.buyer_id ? neg.seller_id : neg.buyer_id;
  createNotification(
    otherId,
    "promotion",
    `Offre acceptée : ${neg.product_title}`,
    `Prix convenu : ${neg.accepted_price} ${neg.currency}.`,
    "/negociations"
  );
  return res.json(serializeNegotiation(store, neg));
});

api.post("/negotiations/:id/reject/", requireAuth, (req, res) => {
  const neg = store.negotiations.find(
    (n) => n.id === req.params.id && (n.buyer_id === req.user.id || n.seller_id === req.user.id)
  );
  if (!neg || neg.status !== "open") return res.status(400).json({ detail: "Négociation non modifiable." });
  neg.status = "rejected";
  neg.events.push({
    id: createUuid(),
    kind: "rejected",
    actor_username: req.user.username,
    amount: null,
    created_at: new Date().toISOString(),
  });
  return res.json(serializeNegotiation(store, neg));
});

api.post("/negotiations/:id/counter/", requireAuth, (req, res) => {
  const neg = store.negotiations.find(
    (n) => n.id === req.params.id && (n.buyer_id === req.user.id || n.seller_id === req.user.id)
  );
  if (!neg || neg.status !== "open") return res.status(400).json({ detail: "Négociation non modifiable." });
  const amount = Number(req.body.amount);
  if (!Number.isFinite(amount) || amount <= 0) return res.status(400).json({ detail: "Montant invalide." });
  if (neg.proposal_count >= (neg.max_proposals || 5)) {
    return res.status(400).json({ detail: "Nombre maximum de propositions atteint." });
  }
  neg.proposal_count += 1;
  neg.expires_at = new Date(Date.now() + 48 * 3600_000).toISOString();
  neg.events.push({
    id: createUuid(),
    kind: "counter_proposal",
    actor_username: req.user.username,
    amount: amount.toFixed(2),
    created_at: new Date().toISOString(),
  });
  return res.json(serializeNegotiation(store, neg));
});

// --- Messaging ---
api.get("/messaging/conversations/", requireAuth, (req, res) => {
  const list = store.conversations
    .filter(
      (c) =>
        c.participant_ids.includes(req.user.id) &&
        !(c.hidden_for_user_ids || []).includes(req.user.id)
    )
    .sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime())
    .map((c) => serializeConversation(store, c, req.user));
  return res.json(list);
});

api.post("/messaging/conversations/start/", requireAuth, (req, res) => {
  const recipientUsername = String(req.body.recipient_username || "").trim();
  const content = String(req.body.content || "").trim();
  const productId = req.body.product_id || null;
  const recipient = store.users.find(
    (u) => u.username.toLowerCase() === recipientUsername.toLowerCase()
  );
  if (!recipient) return res.status(404).json({ detail: "Destinataire introuvable." });
  if (recipient.id === req.user.id) return res.status(400).json({ detail: "Action invalide." });
  if (!content) return res.status(400).json({ detail: "Le message ne peut pas être vide." });

  const now = new Date().toISOString();
  let conv = store.conversations.find(
    (c) => c.participant_ids.includes(req.user.id) && c.participant_ids.includes(recipient.id)
  );
  if (!conv) {
    conv = {
      id: createUuid(),
      participant_ids: [req.user.id, recipient.id],
      product_ids: productId ? [productId] : [],
      hidden_for_user_ids: [],
      created_at: now,
      updated_at: now,
    };
    store.conversations.unshift(conv);
  } else {
    conv.hidden_for_user_ids = [];
    if (productId && !conv.product_ids.includes(productId)) {
      conv.product_ids.push(productId);
    }
    conv.updated_at = now;
  }

  const msg = {
    id: createUuid(),
    conversation_id: conv.id,
    sender_id: req.user.id,
    sender_username: req.user.username,
    content,
    image_url: null,
    voice_url: null,
    location_lat: null,
    location_lng: null,
    is_read: false,
    is_deleted_for_all: false,
    hidden_for_user_ids: [],
    edited_at: null,
    reply_to_id: null,
    created_at: now,
  };
  store.messages.push(msg);

  const serializedMsg = serializeMessage(store, msg);
  broadcastToConversation(conv.id, serializedMsg);
  createNotification(
    recipient.id,
    "new_message",
    `Nouveau message de ${req.user.username}`,
    content.slice(0, 120),
    `/messages/${conv.id}`
  );

  return res.status(201).json(serializeConversation(store, conv, req.user));
});

api.delete("/messaging/conversations/:id/hide/", requireAuth, (req, res) => {
  const conv = store.conversations.find(
    (c) => c.id === req.params.id && c.participant_ids.includes(req.user.id)
  );
  if (!conv) return res.status(404).json({ detail: "Conversation introuvable." });
  if (!conv.hidden_for_user_ids.includes(req.user.id)) {
    conv.hidden_for_user_ids.push(req.user.id);
  }
  return res.status(204).end();
});

api.get("/messaging/conversations/:id/messages/", requireAuth, (req, res) => {
  const conv = store.conversations.find(
    (c) => c.id === req.params.id && c.participant_ids.includes(req.user.id)
  );
  if (!conv) return res.status(404).json({ detail: "Conversation introuvable." });

  const newlyReadIds = [];
  for (const m of store.messages) {
    if (m.conversation_id === conv.id && m.sender_id !== req.user.id && !m.is_read) {
      m.is_read = true;
      newlyReadIds.push(m.id);
    }
  }
  if (newlyReadIds.length) {
    broadcastToConversation(conv.id, {
      type: "messages_read",
      message_ids: newlyReadIds,
      reader_username: req.user.username,
    });
  }

  const visible = store.messages
    .filter(
      (m) => m.conversation_id === conv.id && !(m.hidden_for_user_ids || []).includes(req.user.id)
    )
    .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());

  const pageSize = 30;
  const page = Math.max(1, Number(req.query.page) || 1);
  const end = Math.max(0, visible.length - (page - 1) * pageSize);
  const start = Math.max(0, end - pageSize);
  const results = visible.slice(start, end).map((m) => serializeMessage(store, m));

  return res.json({
    page,
    has_more: start > 0,
    results,
  });
});

api.post("/messaging/conversations/:id/messages/", requireAuth, upload.single("voice"), (req, res) => {
  const conv = store.conversations.find(
    (c) => c.id === req.params.id && c.participant_ids.includes(req.user.id)
  );
  if (!conv) return res.status(404).json({ detail: "Conversation introuvable." });

  const content = String(req.body.content || "").trim();
  let voiceUrl = req.body.voice_url || null;
  if (req.file) {
    const mime = req.file.mimetype || "audio/webm";
    voiceUrl = `data:${mime};base64,${req.file.buffer.toString("base64")}`;
  }
  if (!content && !voiceUrl && !req.body.image_url) {
    return res.status(400).json({ detail: "Message vide." });
  }

  const now = new Date().toISOString();
  const msg = {
    id: createUuid(),
    conversation_id: conv.id,
    sender_id: req.user.id,
    sender_username: req.user.username,
    content,
    image_url: req.body.image_url || null,
    voice_url: voiceUrl,
    location_lat: req.body.location_lat ?? null,
    location_lng: req.body.location_lng ?? null,
    is_read: false,
    is_deleted_for_all: false,
    hidden_for_user_ids: [],
    edited_at: null,
    reply_to_id: req.body.reply_to_id || null,
    created_at: now,
  };
  store.messages.push(msg);
  conv.updated_at = now;
  conv.hidden_for_user_ids = [];

  const serialized = serializeMessage(store, msg);
  broadcastToConversation(conv.id, serialized);
  const otherId = conv.participant_ids.find((id) => id !== req.user.id);
  if (otherId) {
    createNotification(
      otherId,
      "new_message",
      `Message de ${req.user.username}`,
      content || "Message vocal",
      `/messages/${conv.id}`
    );
  }
  return res.status(201).json(serialized);
});

api.patch("/messaging/conversations/:id/messages/:messageId/", requireAuth, (req, res) => {
  const msg = store.messages.find(
    (m) => m.id === req.params.messageId && m.conversation_id === req.params.id && m.sender_id === req.user.id
  );
  if (!msg || msg.is_deleted_for_all) {
    return res.status(404).json({ detail: "Message introuvable." });
  }
  if (Date.now() > new Date(msg.created_at).getTime() + 5 * 60_000) {
    return res.status(400).json({ detail: "Le délai de modification (5 minutes) est dépassé." });
  }
  msg.content = String(req.body.content || "").trim();
  msg.edited_at = new Date().toISOString();
  const serialized = serializeMessage(store, msg);
  broadcastToConversation(msg.conversation_id, { type: "message_updated", message: serialized });
  return res.json(serialized);
});

api.delete("/messaging/conversations/:id/messages/", requireAuth, (req, res) => {
  const msgId = String(req.query.message_id || "");
  const scope = String(req.query.scope || "me");
  const msg = store.messages.find((m) => m.id === msgId && m.conversation_id === req.params.id);
  if (!msg) return res.status(404).json({ detail: "Message introuvable." });

  if (scope === "all") {
    if (msg.sender_id !== req.user.id) {
      return res.status(403).json({ detail: "Vous ne pouvez supprimer pour tous que vos propres messages." });
    }
    msg.is_deleted_for_all = true;
    msg.content = "Ce message a été supprimé";
    msg.image_url = null;
    msg.voice_url = null;
    broadcastToConversation(msg.conversation_id, {
      type: "message_deleted",
      scope: "all",
      message_id: msg.id,
    });
    return res.status(204).end();
  }

  if (!msg.hidden_for_user_ids.includes(req.user.id)) {
    msg.hidden_for_user_ids.push(req.user.id);
  }
  broadcastToConversation(msg.conversation_id, {
    type: "messages_hidden",
    user_id: req.user.id,
    message_ids: [msg.id],
  });
  return res.status(204).end();
});

api.post("/messaging/conversations/:id/messages/clear/", requireAuth, (req, res) => {
  const conv = store.conversations.find(
    (c) => c.id === req.params.id && c.participant_ids.includes(req.user.id)
  );
  if (!conv) return res.status(404).json({ detail: "Conversation introuvable." });
  const hiddenIds = [];
  for (const msg of store.messages) {
    if (msg.conversation_id === conv.id && !msg.hidden_for_user_ids.includes(req.user.id)) {
      msg.hidden_for_user_ids.push(req.user.id);
      hiddenIds.push(msg.id);
    }
  }
  broadcastToConversation(conv.id, {
    type: "messages_hidden",
    user_id: req.user.id,
    message_ids: hiddenIds,
  });
  return res.json({ cleared: hiddenIds.length });
});

// --- Reviews ---
api.get("/reviews/reviews/", (req, res) => {
  let list = [...store.reviews];
  if (req.query.user) {
    const target = store.users.find(
      (u) => u.username.toLowerCase() === String(req.query.user).toLowerCase()
    );
    if (!target) return res.json([]);
    list = list.filter((r) => r.reviewed_id === target.id);
  }
  const serialized = list
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .map((r) => ({
      id: r.id,
      reviewer_username: store.users.find((u) => u.id === r.reviewer_id)?.username || "",
      reviewed_username: store.users.find((u) => u.id === r.reviewed_id)?.username || "",
      order: r.order_id,
      rating: r.rating,
      comment: r.comment,
      created_at: r.created_at,
    }));
  return res.json(serialized);
});

api.post("/reviews/reviews/", requireAuth, (req, res) => {
  const reviewed = store.users.find((u) => u.username === req.body.reviewed_username);
  if (!reviewed) return res.status(404).json({ detail: "Utilisateur introuvable." });
  if (reviewed.id === req.user.id) return res.status(400).json({ detail: "Auto-évaluation interdite." });
  const rating = Math.min(5, Math.max(1, Number(req.body.rating) || 5));
  const review = {
    id: createUuid(),
    reviewer_id: req.user.id,
    reviewed_id: reviewed.id,
    order_id: req.body.order_id || null,
    rating,
    comment: String(req.body.comment || "").trim(),
    created_at: new Date().toISOString(),
  };
  store.reviews.unshift(review);
  recalculateSellerRating(reviewed.id);
  return res.status(201).json({
    id: review.id,
    reviewer_username: req.user.username,
    reviewed_username: reviewed.username,
    order: review.order_id,
    rating: review.rating,
    comment: review.comment,
    created_at: review.created_at,
  });
});

// --- Notifications ---
api.get("/notifications/notifications/", requireAuth, (req, res) => {
  const list = store.notifications
    .filter((n) => n.user_id === req.user.id)
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  return res.json(list);
});

api.get("/notifications/notifications/unread_count/", requireAuth, (req, res) => {
  const unread_count = store.notifications.filter((n) => n.user_id === req.user.id && !n.is_read).length;
  return res.json({ unread_count });
});

api.post("/notifications/notifications/:id/mark_read/", requireAuth, (req, res) => {
  const note = store.notifications.find((n) => n.id === req.params.id && n.user_id === req.user.id);
  if (!note) return res.status(404).json({ detail: "Notification introuvable." });
  note.is_read = true;
  return res.json(note);
});

api.post("/notifications/notifications/mark_all_read/", requireAuth, (req, res) => {
  store.notifications
    .filter((n) => n.user_id === req.user.id)
    .forEach((n) => { n.is_read = true; });
  return res.json({ detail: "Toutes marquées comme lues." });
});

api.delete("/notifications/notifications/:id/", requireAuth, (req, res) => {
  const idx = store.notifications.findIndex((n) => n.id === req.params.id && n.user_id === req.user.id);
  if (idx === -1) return res.status(404).json({ detail: "Notification introuvable." });
  store.notifications.splice(idx, 1);
  return res.status(204).end();
});

api.get("/notifications/preferences/", requireAuth, (req, res) => {
  return res.json(getNotificationPreferences(req.user.id));
});

api.patch("/notifications/preferences/", requireAuth, (req, res) => {
  const cur = getNotificationPreferences(req.user.id);
  const updated = { ...cur, ...req.body };
  store.notificationPreferences.set(req.user.id, updated);
  return res.json(updated);
});

// --- Moderation ---
api.get("/moderation/reports/", requireStaff, (_req, res) => {
  return res.json(store.productReports.map((r) => serializeProductReport(store, r)));
});

api.post("/moderation/reports/", requireAuth, (req, res) => {
  const product = store.products.find((p) => p.id === req.body.product_id);
  if (!product) return res.status(404).json({ detail: "Annonce introuvable." });
  const report = {
    id: createUuid(),
    product_id: product.id,
    reporter_id: req.user.id,
    reason: req.body.reason || "other",
    description: String(req.body.description || "").trim(),
    status: "new",
    created_at: new Date().toISOString(),
  };
  store.productReports.unshift(report);
  return res.status(201).json(serializeProductReport(store, report));
});

api.post("/moderation/reports/:id/decide/", requireStaff, (req, res) => {
  const report = store.productReports.find((r) => r.id === req.params.id);
  if (!report) return res.status(404).json({ detail: "Signalement introuvable." });
  const decision = req.body.decision;
  report.status = decision === "reject" ? "rejected" : decision;
  if (decision === "valid") {
    const product = store.products.find((p) => p.id === report.product_id);
    if (product) product.is_suspended = true;
  }
  return res.json(serializeProductReport(store, report));
});

api.get("/moderation/disputes/", requireAuth, (req, res) => {
  const list = req.user.is_staff
    ? store.disputes
    : store.disputes.filter((d) => d.raised_by_id === req.user.id || d.seller_id === req.user.id);
  return res.json(list.map((d) => serializeDispute(store, d)));
});

api.post("/moderation/disputes/", requireAuth, (req, res) => {
  const order = store.orders.find((o) => o.id === req.body.order_id && o.buyer_id === req.user.id);
  if (!order) return res.status(404).json({ detail: "Commande introuvable." });
  const item = store.orderItems.find((i) => i.order_id === order.id);
  const sellerId = item?.seller_id || null;
  order.status = "disputed";
  const now = new Date().toISOString();
  const evidenceUrls = Array.isArray(req.body.evidence_urls) ? req.body.evidence_urls : [];
  const dispute = {
    id: createUuid(),
    order_id: order.id,
    raised_by_id: req.user.id,
    seller_id: sellerId,
    reason: req.body.reason || "Litige commande",
    description: String(req.body.description || "").trim(),
    status: "open",
    resolution: "",
    review_notes: "",
    refund_status: "not_applicable",
    refund_amount: null,
    refund_reference: "",
    evidence_view: evidenceUrls.map((url) => ({ message: url, source: url })),
    messages: [
      {
        id: createUuid(),
        kind: "opening",
        kind_display: "Ouverture",
        author_username: req.user.username,
        body: String(req.body.description || "").trim(),
        evidence: evidenceUrls.map((image_url) => ({ image_url })),
        created_at: now,
      },
    ],
    appeal_allowed: false,
    appeal_deadline: null,
    created_at: now,
  };
  store.disputes.unshift(dispute);
  if (sellerId) {
    createNotification(
      sellerId,
      "dispute_update",
      `Litige ouvert sur #${order.id.slice(0, 8)}`,
      dispute.description.slice(0, 120),
      "/litiges"
    );
  }
  return res.status(201).json(serializeDispute(store, dispute));
});

api.post("/moderation/disputes/:id/review/", requireStaff, (req, res) => {
  const dispute = store.disputes.find((d) => d.id === req.params.id);
  if (!dispute) return res.status(404).json({ detail: "Litige introuvable." });
  dispute.status = req.body.status || dispute.status;
  dispute.resolution = String(req.body.resolution || "").trim();
  dispute.review_notes = dispute.resolution;
  if (["resolved", "rejected"].includes(dispute.status)) {
    dispute.appeal_allowed = true;
    dispute.appeal_deadline = new Date(Date.now() + 7 * 86400_000).toISOString();
  }
  dispute.messages.push({
    id: createUuid(),
    kind: "decision",
    kind_display: "Décision",
    author_username: req.user.username,
    body: dispute.resolution || `Statut mis à jour : ${dispute.status}`,
    evidence: [],
    created_at: new Date().toISOString(),
  });
  return res.json(serializeDispute(store, dispute));
});

api.post("/moderation/disputes/:id/reply/", requireAuth, (req, res) => {
  const dispute = store.disputes.find(
    (d) =>
      d.id === req.params.id &&
      (d.raised_by_id === req.user.id || d.seller_id === req.user.id || req.user.is_staff)
  );
  if (!dispute) return res.status(404).json({ detail: "Litige introuvable." });
  const evidenceUrls = Array.isArray(req.body.evidence_urls) ? req.body.evidence_urls : [];
  dispute.messages.push({
    id: createUuid(),
    kind: "reply",
    kind_display: "Réponse",
    author_username: req.user.username,
    body: String(req.body.body || "").trim(),
    evidence: evidenceUrls.map((image_url) => ({ image_url })),
    created_at: new Date().toISOString(),
  });
  return res.json(serializeDispute(store, dispute));
});

api.post("/moderation/disputes/:id/appeal/", requireAuth, (req, res) => {
  const dispute = store.disputes.find(
    (d) => d.id === req.params.id && (d.raised_by_id === req.user.id || d.seller_id === req.user.id)
  );
  if (!dispute) return res.status(404).json({ detail: "Litige introuvable." });
  dispute.status = "under_review";
  dispute.appeal_allowed = false;
  const evidenceUrls = Array.isArray(req.body.evidence_urls) ? req.body.evidence_urls : [];
  dispute.messages.push({
    id: createUuid(),
    kind: "appeal",
    kind_display: "Contestation",
    author_username: req.user.username,
    body: String(req.body.body || "").trim(),
    evidence: evidenceUrls.map((image_url) => ({ image_url })),
    created_at: new Date().toISOString(),
  });
  return res.json(serializeDispute(store, dispute));
});

api.get("/moderation/message-reports/", requireStaff, (_req, res) => {
  return res.json(store.messageReports.map((r) => serializeMessageReport(store, r)));
});

api.post("/moderation/message-reports/", requireAuth, (req, res) => {
  const msg = store.messages.find((m) => m.id === req.body.message_id);
  if (!msg) return res.status(404).json({ detail: "Message introuvable." });
  const report = {
    id: createUuid(),
    message_id: msg.id,
    reporter_id: req.user.id,
    reported_user_id: msg.sender_id,
    reason: req.body.reason || "inappropriate",
    description: String(req.body.description || "").trim(),
    status: "new",
    review_notes: "",
    created_at: new Date().toISOString(),
  };
  store.messageReports.unshift(report);
  return res.status(201).json(serializeMessageReport(store, report));
});

api.post("/moderation/message-reports/:id/review/", requireStaff, (req, res) => {
  const report = store.messageReports.find((r) => r.id === req.params.id);
  if (!report) return res.status(404).json({ detail: "Signalement introuvable." });
  report.status = req.body.status || report.status;
  report.review_notes = String(req.body.review_notes || "").trim();
  return res.json(serializeMessageReport(store, report));
});

api.post("/moderation/accounts/:id/suspension/", requireStaff, (req, res) => {
  const target = store.users.find((u) => u.id === req.params.id);
  if (!target) return res.status(404).json({ detail: "Compte introuvable." });
  target.is_suspended = Boolean(req.body.suspended);
  return res.json({ account: serializeUser(store, target, false) });
});

// --- Seller Verification ---
const VERIFICATION_LEVELS = [
  { level: "level_0", title: "Profil créé" },
  { level: "level_1", title: "E-mail vérifié" },
  { level: "level_2", title: "Identité examinée" },
  { level: "level_3", title: "Commerçant vérifié" },
  {
    level: "level_4",
    title: "Historique commercial",
    requires_transaction_count: 10,
    requires_account_age_days: 90,
    requires_minimum_rating: "4.5",
    max_cancellation_rate: 5,
  },
];

api.get("/seller-verification/levels/", (_req, res) => {
  return res.json({ levels: VERIFICATION_LEVELS });
});

api.get("/seller-verification/status/", requireAuth, (req, res) => {
  const userCerts = store.certifications.filter((c) => c.user_id === req.user.id);
  const requests = store.verificationRequests
    .filter((r) => r.user_id === req.user.id)
    .map((r) => serializeVerificationRequest(store, r));
  const pending_requests = requests.filter((r) =>
    ["draft", "pending", "under_review", "needs_more_info"].includes(r.status)
  );
  const accountAgeDays = (Date.now() - new Date(req.user.date_joined).getTime()) / 86400_000;
  const level4Achieved =
    (req.user.total_sales || 0) >= 10 &&
    accountAgeDays >= 90 &&
    Number(req.user.average_rating || 0) >= 4.5;

  return res.json({
    is_email_verified: Boolean(req.user.is_email_verified),
    certifications: userCerts,
    pending_requests,
    requests,
    eligible_levels: [{ level: "level_4", is_achieved: level4Achieved }],
  });
});

api.post("/seller-verification/requests/", requireAuth, (req, res) => {
  const item = {
    id: createUuid(),
    user_id: req.user.id,
    verification_type: req.body.verification_type || "identity",
    target_level: req.body.target_level || "level_2",
    status: "draft",
    description: String(req.body.description || "").trim(),
    seller_message: "",
    rejection_reason: "",
    submitted_at: null,
    created_at: new Date().toISOString(),
  };
  store.verificationRequests.unshift(item);
  return res.status(201).json(serializeVerificationRequest(store, item));
});

api.post("/seller-verification/requests/:id/documents/", requireAuth, upload.single("file"), (req, res) => {
  const verReq = store.verificationRequests.find((r) => r.id === req.params.id && r.user_id === req.user.id);
  if (!verReq) return res.status(404).json({ detail: "Demande introuvable." });
  if (!req.file) return res.status(400).json({ detail: "Fichier requis." });

  const doc = {
    id: createUuid(),
    request_id: verReq.id,
    user_id: req.user.id,
    document_type: req.body.document_type || "identity",
    description: String(req.body.description || "").trim(),
    mimetype: req.file.mimetype || "application/octet-stream",
    originalname: req.file.originalname || "justificatif",
    buffer: req.file.buffer,
    file_size_mb: (req.file.size / (1024 * 1024)).toFixed(2),
    is_valid_format: true,
    created_at: new Date().toISOString(),
  };
  store.verificationDocuments.push(doc);
  return res.status(201).json({
    id: doc.id,
    document_type: doc.document_type,
    file_size_mb: doc.file_size_mb,
    is_valid_format: doc.is_valid_format,
    download_url: `/api/v1/seller-verification/documents/${doc.id}/download/`,
  });
});

api.post("/seller-verification/requests/:id/submit/", requireAuth, (req, res) => {
  const verReq = store.verificationRequests.find((r) => r.id === req.params.id && r.user_id === req.user.id);
  if (!verReq) return res.status(404).json({ detail: "Demande introuvable." });
  verReq.status = "pending";
  verReq.submitted_at = new Date().toISOString();
  return res.json(serializeVerificationRequest(store, verReq));
});

api.get("/seller-verification/admin/verification-requests/", requireStaff, (_req, res) => {
  const list = store.verificationRequests.map((r) => serializeVerificationRequest(store, r));
  return res.json(list);
});

api.post("/seller-verification/admin/verification-requests/:id/review/", requireStaff, (req, res) => {
  const verReq = store.verificationRequests.find((r) => r.id === req.params.id);
  if (!verReq) return res.status(404).json({ detail: "Demande introuvable." });
  const { decision, notes = "", rejection_reason = "", seller_message = "" } = req.body;
  if (decision === "approve") {
    verReq.status = "approved";
    store.certifications.push({
      id: createUuid(),
      user_id: verReq.user_id,
      level: verReq.target_level,
      is_active: true,
      expires_at: null,
      granted_at: new Date().toISOString(),
    });
  } else if (decision === "reject") {
    verReq.status = "rejected";
    verReq.rejection_reason = rejection_reason || notes;
  } else {
    verReq.status = "needs_more_info";
    verReq.seller_message = seller_message || notes;
  }
  return res.json(serializeVerificationRequest(store, verReq));
});

api.get("/seller-verification/documents/:id/download/", requireAuth, (req, res) => {
  const doc = store.verificationDocuments.find((d) => d.id === req.params.id);
  if (!doc) return res.status(404).json({ detail: "Document introuvable." });
  if (doc.user_id !== req.user.id && !req.user.is_staff) {
    return res.status(403).json({ detail: "Accès interdit." });
  }
  res.setHeader("Content-Type", doc.mimetype);
  res.setHeader("Content-Disposition", `attachment; filename="${doc.originalname}"`);
  return res.send(doc.buffer);
});

// --- Analytics ---
api.get("/analytics/stats/", requireStaff, (_req, res) => {
  const thirtyDaysAgo = Date.now() - 30 * 86400_000;
  const sellersWithListings = new Set(store.products.map((p) => p.seller_id));
  const sellerUsers = store.users.filter((u) => sellersWithListings.has(u.id));
  const byStatus = {};
  const gmvByCurrency = {};
  for (const o of store.orders) {
    byStatus[o.status] = (byStatus[o.status] || 0) + 1;
    if (o.status !== "cancelled") {
      gmvByCurrency[o.currency] = (gmvByCurrency[o.currency] || 0) + Number(o.total_amount);
    }
  }
  const catCounts = new Map();
  for (const p of store.products) {
    const cat = store.categories.find((c) => c.id === p.category_id);
    const key = cat?.name || "Sans catégorie";
    catCounts.set(key, (catCounts.get(key) || 0) + 1);
  }
  const top_categories = [...catCounts.entries()]
    .map(([category__name, count]) => ({ category__name, count }))
    .sort((a, b) => b.count - a.count);

  return res.json({
    users: {
      total: store.users.length,
      new_last_30_days: store.users.filter((u) => new Date(u.date_joined).getTime() >= thirtyDaysAgo).length,
    },
    sellers: {
      total: sellerUsers.length,
      individual: sellerUsers.filter((u) => u.seller_type !== "professional").length,
      professional: sellerUsers.filter((u) => u.seller_type === "professional").length,
    },
    products: {
      published: store.products.filter((p) => p.status === "published").length,
      active_listings: store.products.filter(isProductAvailable).length,
      pending_moderation: store.products.filter((p) => p.moderation_status === "pending").length,
      sold: store.products.filter((p) => p.status === "sold").length,
    },
    verification: {
      pending: store.verificationRequests.filter((r) => ["pending", "under_review"].includes(r.status)).length,
    },
    orders: {
      total: store.orders.length,
      by_status: byStatus,
    },
    moderation: {
      open_disputes: store.disputes.filter((d) => ["open", "waiting_seller", "waiting_buyer", "under_review"].includes(d.status)).length,
      open_product_reports: store.productReports.filter((r) => ["new", "under_review"].includes(r.status)).length,
      open_message_reports: store.messageReports.filter((r) => ["new", "under_review"].includes(r.status)).length,
      high_risk_product_reports: store.productReports.filter((r) => r.reason === "scam_suspected" || r.reason === "counterfeit_product").length,
      suspended_accounts: store.users.filter((u) => u.is_suspended).length,
    },
    reviews: {
      total: store.reviews.length,
    },
    revenue: {
      gmv_by_currency: gmvByCurrency,
      commissions_by_currency: {},
    },
    top_categories,
  });
});

api.get("/analytics/seller/", requireAuth, (req, res) => {
  const period = String(req.query.period || "weekly");
  const periodDays =
    period === "daily" ? 30 : period === "monthly" ? 365 : period === "yearly" ? 1825 : 84;
  const cutoff = Date.now() - periodDays * 86400_000;

  const myProducts = store.products.filter((p) => p.seller_id === req.user.id);
  const myProductIds = new Set(myProducts.map((p) => p.id));
  const mySales = store.orderItems.filter((i) => i.seller_id === req.user.id);
  const deliveredSales = mySales.filter((i) => {
    const o = store.orders.find((ord) => ord.id === i.order_id);
    return o?.status === "delivered";
  });
  const periodDelivered = deliveredSales.filter(
    (i) => new Date(i.created_at).getTime() >= cutoff
  );

  const revenueMap = new Map();
  for (const s of deliveredSales) {
    revenueMap.set(s.currency, (revenueMap.get(s.currency) || 0) + Number(s.subtotal));
  }
  const periodRevMap = new Map();
  for (const s of periodDelivered) {
    periodRevMap.set(s.currency, (periodRevMap.get(s.currency) || 0) + Number(s.subtotal));
  }

  const bucketMap = new Map();
  const revBucketMap = new Map();
  for (const s of periodDelivered) {
    const day = s.created_at.slice(0, 10);
    if (!bucketMap.has(day)) bucketMap.set(day, { date: day, units: 0, orders: new Set() });
    const b = bucketMap.get(day);
    b.units += s.quantity;
    b.orders.add(s.order_id);

    const revKey = `${day}:${s.currency}`;
    if (!revBucketMap.has(revKey)) revBucketMap.set(revKey, { date: day, currency: s.currency, revenue: 0 });
    revBucketMap.get(revKey).revenue += Number(s.subtotal);
  }

  const series = [...bucketMap.values()]
    .map((b) => ({ date: b.date, units: b.units, orders: b.orders.size }))
    .sort((a, b) => a.date.localeCompare(b.date));
  const revenue_series = [...revBucketMap.values()]
    .map((b) => ({ date: b.date, currency: b.currency, revenue: b.revenue.toFixed(2) }))
    .sort((a, b) => a.date.localeCompare(b.date));

  const unitsByProduct = new Map();
  for (const s of deliveredSales) {
    if (!unitsByProduct.has(s.product_id)) {
      unitsByProduct.set(s.product_id, { product_id: s.product_id, product_title: s.product_title, units: 0 });
    }
    unitsByProduct.get(s.product_id).units += s.quantity;
  }

  const myReviews = store.reviews.filter((r) => r.reviewed_id === req.user.id);
  const viewsTotal = myProducts.reduce((sum, p) => sum + (p.views_count || 0), 0);
  const cartAddsTotal = store.productActivities.filter(
    (a) => myProductIds.has(a.product_id) && a.activity_type === "cart_add"
  ).length;

  const lowStock = myProducts.filter(
    (p) => p.item_type === "product" && !p.variants?.length && p.stock_quantity > 0 && p.stock_quantity <= 3
  ).length;
  const lowStockVariants = myProducts.reduce(
    (sum, p) => sum + (p.variants || []).filter((v) => v.stock_quantity > 0 && v.stock_quantity <= 3).length,
    0
  );

  const pendingOrders = new Set(
    mySales
      .filter((s) => {
        const o = store.orders.find((ord) => ord.id === s.order_id);
        return o && ["pending", "paid", "shipped"].includes(o.status);
      })
      .map((s) => s.order_id)
  );

  return res.json({
    products: {
      total: myProducts.length,
      published: myProducts.filter((p) => p.status === "published").length,
      views: viewsTotal,
      favorites: myProducts.reduce((sum, p) => sum + (p.favorites_count || 0), 0),
      cart_adds: cartAddsTotal,
      low_stock: lowStock,
      low_stock_variants: lowStockVariants,
    },
    period_sales: {
      products_sold: new Set(periodDelivered.map((s) => s.product_id)).size,
      units: periodDelivered.reduce((sum, s) => sum + s.quantity, 0),
      orders_received: new Set(periodDelivered.map((s) => s.order_id)).size,
      revenue_by_currency: [...periodRevMap.entries()].map(([currency, amount]) => ({
        currency,
        amount: amount.toFixed(2),
      })),
    },
    sales: {
      orders: new Set(deliveredSales.map((s) => s.order_id)).size,
      orders_pending: pendingOrders.size,
      revenue_by_currency: [...revenueMap.entries()].map(([currency, amount]) => ({
        currency,
        amount: amount.toFixed(2),
      })),
      series,
      revenue_series,
      top_viewed: [...myProducts]
        .sort((a, b) => (b.views_count || 0) - (a.views_count || 0))
        .slice(0, 5)
        .map((p) => ({ id: p.id, title: p.title, views_count: p.views_count || 0 })),
      top_products: [...unitsByProduct.values()]
        .sort((a, b) => b.units - a.units)
        .slice(0, 5),
    },
    reviews: {
      average: Number(req.user.average_rating || 0),
      count: myReviews.length,
    },
    transactions: {
      successful: deliveredSales.length,
      pending: 0,
      pending_by_currency: [],
    },
    conversion_rate: viewsTotal > 0 ? Number(((deliveredSales.length / viewsTotal) * 100).toFixed(1)) : null,
  });
});

// --- AI / Visual Assistants (disabled cleanly unless configured) ---
api.get("/buyer-assistant/config/", (_req, res) => {
  return res.json({ enabled: Boolean(process.env.BUYER_ASSISTANT_PROVIDER) });
});
api.post("/buyer-assistant/search/", (_req, res) => {
  return res.status(503).json({ detail: "Assistant acheteur non configuré." });
});

api.get("/visual-search/config/", (_req, res) => {
  return res.json({ enabled: Boolean(process.env.VISUAL_SEARCH_PROVIDER) });
});
api.post("/visual-search/search/", (_req, res) => {
  return res.status(503).json({ detail: "Recherche visuelle non configurée." });
});

api.get("/seller-assistant/config/", (_req, res) => {
  return res.json({ enabled: Boolean(process.env.SELLER_ASSISTANT_PROVIDER) });
});
api.post("/seller-assistant/suggestions/", requireAuth, (_req, res) => {
  return res.status(503).json({ detail: "Assistant vendeur non configuré." });
});

// Catch-all JSON 404 for unmatched API calls
api.use((_req, res) => {
  res.status(404).json({ detail: "Point d'accès API introuvable." });
});

app.use("/api/v1", api);

// ============================================================================
// HTTP + WebSocket Server + Vite/Static SPA
// ============================================================================
async function startServer() {
  const isProd = process.env.NODE_ENV === "production";
  const clientRoot = path.resolve(__dirname, "easy_mall");

  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      configFile: path.resolve(clientRoot, "vite.config.js"),
      root: clientRoot,
      server: {
        middlewareMode: true,
        hmr: false,
        allowedHosts: true,
      },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(clientRoot, "dist");
    app.use(express.static(distDir));
    app.get("*", (req, res, next) => {
      if (req.path.startsWith("/api/")) return next();
      const indexFile = path.join(distDir, "index.html");
      if (fs.existsSync(indexFile)) {
        return res.sendFile(indexFile);
      }
      return res.status(404).send("Build missing. Run npm run build first.");
    });
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  server.on("upgrade", (request, socket, head) => {
    const reqUrl = new URL(request.url, `http://${request.headers.host || "localhost"}`);
    const match = reqUrl.pathname.match(/^\/ws\/messaging\/([^/]+)\/?$/);
    if (!match) {
      socket.destroy();
      return;
    }

    const conversationId = match[1];
    const token = reqUrl.searchParams.get("token");
    const payload = verifyJwt(token);
    if (!payload || payload.token_type !== "access") {
      socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
      socket.destroy();
      return;
    }
    const conv = store.conversations.find(
      (c) => c.id === conversationId && c.participant_ids.includes(payload.user_id)
    );
    if (!conv) {
      socket.write("HTTP/1.1 403 Forbidden\r\n\r\n");
      socket.destroy();
      return;
    }

    wss.handleUpgrade(request, socket, head, (ws) => {
      ws.userId = payload.user_id;
      ws.conversationId = conversationId;
      if (!wsRooms.has(conversationId)) wsRooms.set(conversationId, new Set());
      wsRooms.get(conversationId).add(ws);

      ws.on("close", () => {
        const room = wsRooms.get(conversationId);
        if (room) {
          room.delete(ws);
          if (room.size === 0) wsRooms.delete(conversationId);
        }
      });
    });
  });

  const PORT = Number(process.env.PORT) || 3000;
  server.listen(PORT, "0.0.0.0", () => {
    console.log(`Easy Mall listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
