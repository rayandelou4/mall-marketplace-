import dotenv from "dotenv";
dotenv.config({ override: true });
import crypto from "node:crypto";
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
  deriveSubkey,
  getCloudinaryPublicConfig,
  getGoogleClientConfig,
  issueTokens,
  normalizePhoneNumber,
  normalizeProfileLinks,
  normalizeProfileSections,
  normalizeShopPolicies,
  PROFILE_LAYOUTS,
  PROFILE_THEMES,
  requireAuth,
  requireStaff,
  sanitizeShopEmail,
  serializeUser,
  verifyGoogleCredentials,
  verifyJwt,
} from "./server/auth.js";
import {
  isRealEmailConfigured,
  sendPasswordResetCodeEmail,
  sendVerificationCodeEmail,
} from "./server/email.js";
import {
  isAiConfigured,
  runBuyerAssistantSearch,
  runSellerListingSuggestions,
  runVisualSearch,
} from "./server/ai.js";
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
  syncNegotiationExpiration,
} from "./server/serializers.js";
import { createAdminRouter, createRateLimiter } from "./server/adminRoutes.js";
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  dispatchPushForNotification,
  getUserPushStatus,
  registerUserPushToken,
  removeAllTokensForUser,
  removeUserPushToken,
} from "./server/push.js";
import {
  checkListingPublishQuota,
  checkPhotoQuota,
  checkPromoEntitlement,
  checkSellerAiEntitlement,
  checkVisualSearchQuota,
  consumeVisualSearch,
  isProductBoosted,
  isSellerSponsored,
  registerSubscriptionRoutes,
  syncSubscriptionLifecycle,
} from "./server/subscriptions.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const store = createStore();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
});

const app = express();
app.disable("x-powered-by");

const trustProxyEnv = String(process.env.TRUST_PROXY || "").trim().toLowerCase();
if (trustProxyEnv === "true" || trustProxyEnv === "1") {
  app.set("trust proxy", 1);
} else if (/^\d+$/.test(trustProxyEnv) && Number(trustProxyEnv) > 0) {
  app.set("trust proxy", Number(trustProxyEnv));
} else {
  app.set("trust proxy", false);
}

const allowedOrigins = new Set(
  [
    process.env.APP_PUBLIC_URL,
    ...(String(process.env.ALLOWED_ORIGINS || "").split(",")),
    ...(process.env.NODE_ENV !== "production"
      ? ["http://localhost:3000", "http://localhost:5173", "http://127.0.0.1:3000", "http://127.0.0.1:5173"]
      : []),
  ]
    .map((o) => String(o || "").trim().replace(/\/+$/, ""))
    .filter(Boolean)
);

function isOriginAllowed(origin) {
  if (!origin) return true;
  const clean = String(origin).trim().replace(/\/+$/, "");
  if (allowedOrigins.has(clean)) return true;
  if (process.env.NODE_ENV !== "production") {
    try {
      const u = new URL(clean);
      if (u.hostname === "localhost" || u.hostname === "127.0.0.1") return true;
    } catch {
      return false;
    }
  }
  return false;
}

app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(self), microphone=(self), geolocation=(self), payment=()");
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin-allow-popups");
  if (process.env.NODE_ENV === "production" || req.secure || req.headers["x-forwarded-proto"] === "https") {
    res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }
  if (process.env.NODE_ENV === "production") {
    res.setHeader(
      "Content-Security-Policy",
      [
        "default-src 'self'",
        "script-src 'self' https://accounts.google.com/gsi/client",
        "style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style",
        "img-src 'self' data: blob: https:",
        "media-src 'self' blob: https:",
        "font-src 'self' data: https:",
        "connect-src 'self' https: wss:",
        "frame-src https://accounts.google.com",
        "object-src 'none'",
        "base-uri 'self'",
        "frame-ancestors 'none'",
      ].join("; ")
    );
  }

  const origin = req.headers.origin;
  if (origin && isOriginAllowed(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Methods", "GET,POST,PATCH,PUT,DELETE,OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, Idempotency-Key");
    res.setHeader("Access-Control-Allow-Credentials", "true");
    if (req.method === "OPTIONS") {
      return res.status(204).end();
    }
  } else if (origin && req.path.startsWith("/api/") && req.method === "OPTIONS") {
    return res.status(403).json({ detail: "Origine non autorisée." });
  }
  return next();
});

app.use(
  express.json({
    limit: "4mb",
    verify: (req, _res, buf) => {
      req.rawBody = buf.toString("utf8");
    },
  })
);
app.use(attachAuth(store));

// Map conversationId -> Set<WebSocket>
const wsRooms = new Map();
// Map userId -> Set<WebSocket> for live negotiation updates
const wsNegotiationUsers = new Map();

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

function broadcastNegotiationUpdate(neg, eventType = "negotiation_updated") {
  const serialized = serializeNegotiation(store, neg);
  const raw = JSON.stringify({ type: eventType, negotiation: serialized });
  for (const uid of [neg.buyer_id, neg.seller_id]) {
    const sockets = wsNegotiationUsers.get(String(uid));
    if (!sockets) continue;
    for (const ws of sockets) {
      if (ws.readyState === 1) {
        ws.send(raw);
      }
    }
  }
}

function normalizeListingNegotiationConfig({ item_type, price, is_negotiable, min_offer_price, auto_accept_price }) {
  if ((item_type || "product") !== "product") {
    return { is_negotiable: false, min_offer_price: null, auto_accept_price: null };
  }
  const enabled = is_negotiable === undefined ? true : Boolean(is_negotiable);
  if (!enabled) {
    return { is_negotiable: false, min_offer_price: null, auto_accept_price: null };
  }
  const listPrice = Number(price);
  const minVal =
    min_offer_price !== undefined && min_offer_price !== null && String(min_offer_price).trim() !== ""
      ? Number(min_offer_price)
      : null;
  const autoVal =
    auto_accept_price !== undefined && auto_accept_price !== null && String(auto_accept_price).trim() !== ""
      ? Number(auto_accept_price)
      : null;

  if (minVal !== null && (!Number.isFinite(minVal) || minVal <= 0 || minVal >= listPrice)) {
    return { error: "Le prix minimum accepté doit être strictement compris entre 0 et le prix affiché." };
  }
  if (autoVal !== null && (!Number.isFinite(autoVal) || autoVal <= 0 || autoVal >= listPrice)) {
    return { error: "Le seuil d'acceptation automatique doit être strictement compris entre 0 et le prix affiché." };
  }
  if (minVal !== null && autoVal !== null && minVal > autoVal) {
    return { error: "Le seuil d'acceptation automatique doit être supérieur ou égal au prix minimum." };
  }
  return {
    is_negotiable: true,
    min_offer_price: minVal !== null ? minVal.toFixed(2) : null,
    auto_accept_price: autoVal !== null ? autoVal.toFixed(2) : null,
  };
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

  const prefs = getNotificationPreferences(userId);
  const unreadCount = store.notifications.filter((n) => n.user_id === userId && !n.is_read).length;
  dispatchPushForNotification(store, note, prefs, unreadCount).catch(() => {});

  return note;
}

function getNotificationPreferences(userId) {
  let prefs = store.notificationPreferences.get(userId);
  if (!prefs) {
    prefs = { ...DEFAULT_NOTIFICATION_PREFERENCES };
    store.notificationPreferences.set(userId, prefs);
  }
  return prefs;
}

function closeUserWebSockets(userId) {
  const uid = String(userId);
  const negSockets = wsNegotiationUsers.get(uid);
  if (negSockets) {
    for (const ws of negSockets) {
      try {
        ws.close(4003, "Session révoquée");
      } catch {}
    }
    wsNegotiationUsers.delete(uid);
  }
  for (const room of wsRooms.values()) {
    for (const ws of room) {
      if (String(ws.userId) === uid) {
        try {
          ws.close(4003, "Session révoquée");
        } catch {}
        room.delete(ws);
      }
    }
  }
}

function recordAdminAudit(req, { action, target_type, target_id, target_label = "", reason = "", metadata = null }) {
  const forwarded = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
  const entry = {
    id: createUuid(),
    actor_id: req.user?.id || null,
    actor_username: req.user?.username || "system",
    action,
    target_type,
    target_id: target_id ? String(target_id) : "",
    target_label: String(target_label || ""),
    reason: String(reason || ""),
    ip: forwarded || req.ip || req.socket?.remoteAddress || "",
    metadata,
    created_at: new Date().toISOString(),
  };
  store.adminAuditLogs.unshift(entry);
  if (store.adminAuditLogs.length > 500) {
    store.adminAuditLogs.length = 500;
  }
  return entry;
}

function getOrCreateLoyaltyAccount(userId) {
  let acc = store.loyaltyAccounts.get(userId);
  const maxPct = Number(store.platformSettings?.loyalty_max_redemption_percent ?? 20);
  if (!acc) {
    acc = { points_balance: 0, is_active: true, max_redemption_percent: maxPct };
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

function buildUniqueUsername(store, email, givenName = "") {
  const rawBase = (givenName || email.split("@")[0] || "utilisateur")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9_-]/g, "")
    .slice(0, 20);
  const base = rawBase.length >= 3 ? rawBase : `mall_${rawBase || "user"}`;
  let candidate = base;
  let attempt = 0;
  while (store.users.some((u) => u.username.toLowerCase() === candidate.toLowerCase())) {
    attempt += 1;
    const suffix = attempt < 5 ? String(crypto.randomInt(10, 999)) : String(crypto.randomInt(1000, 99999));
    candidate = `${base}_${suffix}`;
  }
  return candidate;
}

function sanitizeSafeExternalUrl(raw) {
  const value = String(raw || "").trim();
  if (!value) return "";
  if (value.startsWith("/")) return value;
  try {
    const parsed = new URL(value);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return value;
    }
  } catch {
    return "";
  }
  return "";
}

function sanitizeSafeMediaUrl(raw) {
  const value = String(raw || "").trim();
  if (!value) return "";
  if (value.startsWith("/")) return value;
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[a-z0-9+/=]+$/i.test(value)) {
    return value.length <= 2_500_000 ? value : "";
  }
  return sanitizeSafeExternalUrl(value);
}

function detectRasterImageMime(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return "image/png";
  }
  // GIF: GIF87a / GIF89a
  if (
    buffer[0] === 0x47 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x38
  ) {
    return "image/gif";
  }
  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }
  // ISO BMFF (AVIF / HEIC / HEIF): ....ftyp(avif|avis|heic|heix|hevc|mif1|msf1)
  if (buffer.subarray(4, 8).toString("ascii") === "ftyp") {
    const brand = buffer.subarray(8, 12).toString("ascii").toLowerCase();
    if (brand === "avif" || brand === "avis") return "image/avif";
    if (["heic", "heix", "hevc", "hevx", "mif1", "msf1"].includes(brand)) {
      return "image/heic";
    }
  }
  return null;
}

const googleAuthRateLimiter = createRateLimiter({
  keyPrefix: "auth_google",
  windowMs: 10 * 60_000,
  max: 30,
});

const mediaUploadRateLimiter = createRateLimiter({
  keyPrefix: "media_upload",
  windowMs: 10 * 60_000,
  max: 40,
});

const signupAvatarRateLimiter = createRateLimiter({
  keyPrefix: "signup_avatar_upload",
  windowMs: 10 * 60_000,
  max: 15,
});

const pushTestRateLimiter = createRateLimiter({
  keyPrefix: "push_test",
  windowMs: 5 * 60_000,
  max: 10,
});

// Séparation des avatars d'inscription temporaires pour éviter l'éviction DoS des médias annonces
const signupAvatarAssets = new Map();
const signupAvatarOrder = [];

function detectKycFileMime(buffer) {
  const raster = detectRasterImageMime(buffer);
  if (raster) return raster;
  if (Buffer.isBuffer(buffer) && buffer.length >= 5 && buffer.subarray(0, 5).toString("ascii") === "%PDF-") {
    return "application/pdf";
  }
  return null;
}

function getAuthIpAndEmailKey(req) {
  const ip = req.ip || req.socket?.remoteAddress || "anon";
  const email = String(req.body?.email || req.body?.username || req.user?.email || "").trim().toLowerCase().slice(0, 100);
  return `${ip}:${email}`;
}

const registerRateLimiter = createRateLimiter({
  keyPrefix: "auth_register",
  windowMs: 60 * 60_000,
  max: 15,
  keyFn: (req) => req.ip || req.socket?.remoteAddress || "anon",
});

const refreshRateLimiter = createRateLimiter({
  keyPrefix: "auth_refresh",
  windowMs: 10 * 60_000,
  max: 60,
});

const otpRequestRateLimiter = createRateLimiter({
  keyPrefix: "auth_otp_req",
  windowMs: 15 * 60_000,
  max: 10,
  keyFn: getAuthIpAndEmailKey,
});

const otpVerifyRateLimiter = createRateLimiter({
  keyPrefix: "auth_otp_verify",
  windowMs: 15 * 60_000,
  max: 15,
  keyFn: getAuthIpAndEmailKey,
});

const aiSearchRateLimiter = createRateLimiter({
  keyPrefix: "ai_search",
  windowMs: 10 * 60_000,
  max: 25,
});

const trackActivityRateLimiter = createRateLimiter({
  keyPrefix: "track_activity",
  windowMs: 60_000,
  max: 60,
});

const orderIdempotencyCache = new Map();

// --- Media fallback upload / serving ---
api.post("/media/upload/", mediaUploadRateLimiter, (req, res, next) => {
  const isSignupAvatar = !req.user && req.query?.purpose === "signup_avatar";
  if (!req.user && !isSignupAvatar) {
    return res.status(401).json({ detail: "Authentification requise pour téléverser un média." });
  }
  if (isSignupAvatar) {
    return signupAvatarRateLimiter(req, res, next);
  }
  return next();
}, upload.single("file"), (req, res) => {
  const file = req.file;
  if (!file || !file.buffer?.length) {
    return res.status(400).json({ detail: "Aucun fichier image reçu." });
  }
  const maxBytes = req.user ? 10 * 1024 * 1024 : 3 * 1024 * 1024;
  if (file.buffer.length > maxBytes) {
    return res.status(400).json({
      detail: req.user ? "L'image ne doit pas dépasser 10 Mo." : "La photo de profil ne doit pas dépasser 3 Mo.",
    });
  }
  const detectedMime = detectRasterImageMime(file.buffer);
  if (!detectedMime) {
    return res.status(400).json({
      detail: "Format d'image non pris en charge (JPEG, PNG, WebP, GIF, AVIF ou HEIC uniquement).",
    });
  }

  const id = createUuid();
  const extMap = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "image/gif": ".gif",
    "image/avif": ".avif",
    "image/heic": ".heic",
  };
  const safeBase = path
    .basename(String(file.originalname || "image"), path.extname(String(file.originalname || "")))
    .replace(/[^\w.\-]/g, "_")
    .slice(0, 48) || "image";
  const safeName = `${safeBase}${extMap[detectedMime] || ".jpg"}`;

  const asset = {
    id,
    buffer: file.buffer,
    mimeType: detectedMime,
    originalName: safeName,
    size: file.buffer.length,
    uploaderId: req.user?.id || null,
    createdAt: Date.now(),
  };

  if (!req.user) {
    signupAvatarAssets.set(id, asset);
    signupAvatarOrder.push(id);
    const cutoff = Date.now() - 30 * 60_000;
    while (signupAvatarOrder.length > 50 || (signupAvatarOrder.length && (signupAvatarAssets.get(signupAvatarOrder[0])?.createdAt || 0) < cutoff)) {
      const oldId = signupAvatarOrder.shift();
      if (oldId) signupAvatarAssets.delete(oldId);
    }
  } else {
    store.mediaAssets.set(id, asset);
    store.mediaAssetOrder.push(id);
    while (store.mediaAssetOrder.length > 300) {
      const oldestId = store.mediaAssetOrder.shift();
      if (oldestId) store.mediaAssets.delete(oldestId);
    }
  }

  return res.status(201).json({
    id,
    url: `/api/v1/media/${id}/`,
    mime_type: detectedMime,
    size: file.buffer.length,
  });
});

api.get("/media/:id/", (req, res) => {
  const asset = store.mediaAssets.get(req.params.id) || signupAvatarAssets.get(req.params.id);
  if (!asset) {
    return res.status(404).json({ detail: "Image introuvable." });
  }
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "public, max-age=86400");
  res.setHeader("Content-Type", asset.mimeType);
  res.setHeader("Content-Disposition", `inline; filename="${asset.originalName}"`);
  return res.send(asset.buffer);
});

// --- Accounts ---
api.get("/accounts/auth-config/", (_req, res) => {
  const googleCfg = getGoogleClientConfig();
  const cloudinaryCfg = getCloudinaryPublicConfig();
  return res.json({
    google_enabled: googleCfg.allClientIds.length > 0,
    google_client_id: googleCfg.webClientId,
    google_ios_client_id: googleCfg.iosClientId,
    google_android_client_id: googleCfg.androidClientId,
    cloudinary_cloud_name: cloudinaryCfg.cloudName,
    cloudinary_upload_preset: cloudinaryCfg.uploadPreset,
    real_email_enabled: isRealEmailConfigured(),
  });
});

api.post("/accounts/google/", googleAuthRateLimiter, async (req, res) => {
  try {
    const idToken = String(req.body.id_token || req.body.credential || "").trim();
    const accessToken = String(req.body.access_token || "").trim();
    const profile = await verifyGoogleCredentials({ idToken, accessToken });

    let user = store.users.find(
      (u) =>
        (profile.sub && u.google_sub === profile.sub) ||
        u.email.toLowerCase() === profile.email
    );

    if (user && (user.is_suspended || user.is_active === false)) {
      return res.status(403).json({ detail: "Ce compte est actuellement suspendu ou désactivé." });
    }

    let isNewUser = false;
    if (!user) {
      isNewUser = true;
      user = {
        id: createUuid(),
        username: buildUniqueUsername(store, profile.email, profile.given_name),
        email: profile.email,
        google_sub: profile.sub,
        has_password: false,
        password_hash: bcrypt.hashSync(crypto.randomBytes(24).toString("hex"), 12),
        first_name: profile.given_name,
        last_name: profile.family_name,
        phone_number: "",
        avatar_url: sanitizeSafeExternalUrl(profile.picture),
        bio: "",
        city: "",
        country: "République démocratique du Congo",
        seller_type: "individual",
        shop_name: "",
        shop_description: "",
        shop_logo_url: "",
        shop_cover_url: "",
        average_rating: "0.00",
        total_sales: 0,
        total_purchases: 0,
        theme_preference: "light",
        is_staff: false,
        is_active: true,
        is_email_verified: true,
        show_phone_on_listings: false,
        is_suspended: false,
        date_joined: new Date().toISOString(),
      };
      store.users.push(user);
      store.locationPreferences.set(user.id, {
        show_country: true,
        show_admin_area: true,
        show_locality: true,
        show_public_note: false,
      });
    } else {
      if (profile.sub && user.google_sub && user.google_sub !== profile.sub) {
        return res.status(409).json({
          detail: "Cette adresse e-mail est déjà liée à un autre compte Google.",
        });
      }
      if (profile.sub && !user.google_sub) user.google_sub = profile.sub;
      user.is_email_verified = true;
      if (!user.first_name && profile.given_name) user.first_name = profile.given_name;
      if (!user.last_name && profile.family_name) user.last_name = profile.family_name;
      if (!user.avatar_url && profile.picture) {
        user.avatar_url = sanitizeSafeExternalUrl(profile.picture);
      }
    }

    const tokens = issueTokens(user);
    return res.json({
      ...tokens,
      is_new_user: isNewUser,
      user: serializeUser(store, user, true),
    });
  } catch (err) {
    const status = err.statusCode || 401;
    return res.status(status).json({
      detail: err.message || "Échec de l'authentification Google.",
    });
  }
});

const loginRateLimiter = createRateLimiter({
  keyPrefix: "auth_login",
  windowMs: 10 * 60_000,
  max: 20,
  keyFn: getAuthIpAndEmailKey,
});

api.post("/accounts/login/", loginRateLimiter, (req, res) => {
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

api.post("/accounts/login/refresh/", refreshRateLimiter, (req, res) => {
  const refresh = String(req.body.refresh || "");
  if (!refresh) {
    return res.status(401).json({ detail: "Session expirée, reconnectez-vous." });
  }
  const payload = verifyJwt(refresh);
  if (!payload || payload.token_type !== "refresh") {
    return res.status(401).json({ detail: "Token de rafraîchissement invalide." });
  }
  const user = store.users.find(
    (u) => u.id === payload.user_id && !u.is_suspended && u.is_active !== false
  );
  if (!user || (payload.token_version || 1) !== (user.token_version || 1)) {
    return res.status(401).json({ detail: "Session révoquée ou expirée, reconnectez-vous." });
  }
  // Détection de réutilisation d'un refresh token déjà consommé -> révocation globale
  if (store.blacklistedRefreshTokens.has(refresh)) {
    user.token_version = (user.token_version || 1) + 1;
    closeUserWebSockets(user.id);
    return res.status(401).json({ detail: "Réutilisation de session détectée. Veuillez vous reconnecter." });
  }
  // Rotation systématique du refresh token
  store.blacklistedRefreshTokens.add(refresh);
  const { access, refresh: nextRefresh } = issueTokens(user);
  return res.json({ access, refresh: nextRefresh });
});

api.post("/accounts/register/", registerRateLimiter, async (req, res) => {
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

  const sellerType = req.body.seller_type === "professional" ? "professional" : "individual";
  if (sellerType === "professional" && !String(req.body.shop_name || "").trim()) {
    return res.status(400).json({ detail: "Veuillez indiquer le nom commercial de votre boutique." });
  }
  const cleanPhone = normalizePhoneNumber(req.body.phone_number);
  if (req.body.phone_number && String(req.body.phone_number).trim() && !cleanPhone) {
    return res.status(400).json({ detail: "Veuillez saisir un numéro de téléphone valide (au moins 6 chiffres)." });
  }
  const cleanShopWhatsapp = normalizePhoneNumber(req.body.shop_whatsapp) || (sellerType === "professional" ? cleanPhone : "");

  const newUser = {
    id: createUuid(),
    username,
    email,
    has_password: true,
    password_hash: bcrypt.hashSync(password, 12),
    first_name: String(req.body.first_name || "").trim(),
    last_name: String(req.body.last_name || "").trim(),
    phone_number: cleanPhone,
    avatar_url: sanitizeSafeMediaUrl(req.body.avatar_url),
    bio: String(req.body.bio || "").trim().slice(0, 600),
    city: String(req.body.city || "").trim(),
    country: String(req.body.country || "République démocratique du Congo").trim(),
    seller_type: sellerType,
    shop_name: sellerType === "professional" ? String(req.body.shop_name || "").trim() : "",
    shop_category: sellerType === "professional" ? String(req.body.shop_category || "").trim().slice(0, 80) : "",
    shop_description: sellerType === "professional" ? String(req.body.shop_description || "").trim().slice(0, 1200) : "",
    shop_address: sellerType === "professional" ? String(req.body.shop_address || "").trim().slice(0, 200) : "",
    shop_email: sellerType === "professional" ? sanitizeShopEmail(req.body.shop_email) : "",
    shop_whatsapp: sellerType === "professional" ? cleanShopWhatsapp : "",
    shop_rccm: sellerType === "professional" ? String(req.body.shop_rccm || "").trim().slice(0, 80) : "",
    shop_policies: sellerType === "professional" ? normalizeShopPolicies(req.body.shop_policies) : normalizeShopPolicies(null),
    profile_hours: sellerType === "professional" ? String(req.body.profile_hours || "").trim().slice(0, 100) : "",
    shop_logo_url: sellerType === "professional" ? sanitizeSafeMediaUrl(req.body.shop_logo_url) : "",
    shop_cover_url: sellerType === "professional" ? sanitizeSafeMediaUrl(req.body.shop_cover_url) : "",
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

  let createdAddressId = null;
  if (req.body.street_address) {
    const countryMatch = store.countries.find(
      (c) =>
        c.name.toLowerCase() === newUser.country.toLowerCase() ||
        c.code === req.body.country_code
    );
    createdAddressId = createUuid();
    store.privateAddresses.push({
      id: createdAddressId,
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

  const code = String(crypto.randomInt(100000, 999999));
  store.emailVerificationCodes.set(email, { code, expiresAt: Date.now() + 30 * 60_000 });

  try {
    await sendVerificationCodeEmail({
      to: email,
      firstName: newUser.first_name,
      code,
    });
  } catch {
    const idx = store.users.findIndex((u) => u.id === newUser.id);
    if (idx !== -1) store.users.splice(idx, 1);
    store.locationPreferences.delete(newUser.id);
    store.emailVerificationCodes.delete(email);
    if (createdAddressId) {
      const addrIdx = store.privateAddresses.findIndex((a) => a.id === createdAddressId);
      if (addrIdx !== -1) store.privateAddresses.splice(addrIdx, 1);
    }
    return res.status(502).json({
      detail: "Impossible d'envoyer l'e-mail de vérification. Vérifiez votre adresse et réessayez.",
    });
  }

  return res.status(201).json({ user: serializeUser(store, newUser, true) });
});

api.post("/accounts/email/verify/", otpVerifyRateLimiter, (req, res) => {
  const email = String(req.body.email || req.user?.email || "").trim().toLowerCase();
  const code = String(req.body.code || "").trim();
  const user = store.users.find((u) => u.email.toLowerCase() === email);
  const record = store.emailVerificationCodes.get(email);
  if (!user || !record || record.expiresAt < Date.now()) {
    return res.status(400).json({ detail: "Code de vérification invalide ou expiré." });
  }
  record.attempts = (record.attempts || 0) + 1;
  if (record.attempts > 5) {
    store.emailVerificationCodes.delete(email);
    return res.status(429).json({ detail: "Trop de tentatives. Demandez un nouveau code." });
  }
  const isValidCode =
    code.length === record.code.length &&
    crypto.timingSafeEqual(Buffer.from(code, "utf8"), Buffer.from(record.code, "utf8"));
  if (!isValidCode) {
    return res.status(400).json({ detail: "Code de vérification invalide ou expiré." });
  }
  user.is_email_verified = true;
  store.emailVerificationCodes.delete(email);
  return res.json({ detail: "E-mail vérifié avec succès." });
});

api.post("/accounts/email/resend/", otpRequestRateLimiter, async (req, res) => {
  const email = String(req.body.email || req.user?.email || "").trim().toLowerCase();
  const user = store.users.find((u) => u.email.toLowerCase() === email);
  if (user && !user.is_email_verified) {
    const code = String(crypto.randomInt(100000, 999999));
    store.emailVerificationCodes.set(email, { code, expiresAt: Date.now() + 30 * 60_000, attempts: 0 });
    try {
      await sendVerificationCodeEmail({
        to: email,
        firstName: user.first_name,
        code,
      });
    } catch {
      return res.status(502).json({
        detail: "L'envoi de l'e-mail a échoué. Réessayez dans quelques instants.",
      });
    }
  }
  return res.json({ detail: "Si ce compte existe et n'est pas encore vérifié, un code a été envoyé." });
});

api.post("/accounts/password/reset/request/", otpRequestRateLimiter, async (req, res) => {
  const email = String(req.body.email || "").trim().toLowerCase();
  const user = store.users.find((u) => u.email.toLowerCase() === email);
  if (user) {
    const code = String(crypto.randomInt(100000, 999999));
    store.passwordResetCodes.set(email, { code, expiresAt: Date.now() + 30 * 60_000, attempts: 0 });
    try {
      await sendPasswordResetCodeEmail({
        to: email,
        firstName: user.first_name,
        code,
      });
    } catch {
      return res.status(502).json({
        detail: "Impossible d'envoyer l'e-mail de réinitialisation pour le moment.",
      });
    }
  }
  return res.json({ detail: "Si cet e-mail existe, un code a été envoyé." });
});

api.post("/accounts/password/reset/verify/", otpVerifyRateLimiter, (req, res) => {
  const email = String(req.body.email || "").trim().toLowerCase();
  const code = String(req.body.code || "").trim();
  const record = store.passwordResetCodes.get(email);
  if (!record || record.expiresAt < Date.now()) {
    return res.status(400).json({ detail: "Code invalide ou expiré." });
  }
  record.attempts = (record.attempts || 0) + 1;
  if (record.attempts > 5) {
    store.passwordResetCodes.delete(email);
    return res.status(429).json({ detail: "Trop de tentatives. Demandez un nouveau code." });
  }
  const isValidCode =
    code.length === record.code.length &&
    crypto.timingSafeEqual(Buffer.from(code, "utf8"), Buffer.from(record.code, "utf8"));
  if (!isValidCode) {
    return res.status(400).json({ detail: "Code invalide ou expiré." });
  }
  return res.json({ detail: "Code valide." });
});

api.post("/accounts/password/reset/confirm/", otpVerifyRateLimiter, (req, res) => {
  const email = String(req.body.email || "").trim().toLowerCase();
  const code = String(req.body.code || "").trim();
  const newPassword = String(req.body.new_password || "");
  if (newPassword.length < 8) {
    return res.status(400).json({ detail: "Le nouveau mot de passe doit contenir au moins 8 caractères." });
  }
  const user = store.users.find((u) => u.email.toLowerCase() === email);
  const record = store.passwordResetCodes.get(email);
  if (!user || !record || record.expiresAt < Date.now()) {
    return res.status(400).json({ detail: "Code invalide ou expiré." });
  }
  record.attempts = (record.attempts || 0) + 1;
  if (record.attempts > 5) {
    store.passwordResetCodes.delete(email);
    return res.status(429).json({ detail: "Trop de tentatives. Demandez un nouveau code." });
  }
  const isValidCode =
    code.length === record.code.length &&
    crypto.timingSafeEqual(Buffer.from(code, "utf8"), Buffer.from(record.code, "utf8"));
  if (!isValidCode) {
    return res.status(400).json({ detail: "Code invalide ou expiré." });
  }
  user.password_hash = bcrypt.hashSync(newPassword, 12);
  user.has_password = true;
  user.token_version = (user.token_version || 1) + 1;
  closeUserWebSockets(user.id);
  store.passwordResetCodes.delete(email);
  return res.json({ detail: "Mot de passe réinitialisé. Toutes vos sessions précédentes ont été déconnectées." });
});

api.post("/accounts/password/change/", requireAuth, (req, res) => {
  const oldPassword = String(req.body.old_password || "");
  const newPassword = String(req.body.new_password || "");
  if (req.user.has_password !== false && !bcrypt.compareSync(oldPassword, req.user.password_hash)) {
    return res.status(400).json({ detail: "Mot de passe actuel incorrect." });
  }
  if (newPassword.length < 8) {
    return res.status(400).json({ detail: "Le nouveau mot de passe doit contenir au moins 8 caractères." });
  }
  req.user.password_hash = bcrypt.hashSync(newPassword, 12);
  req.user.has_password = true;
  req.user.token_version = (req.user.token_version || 1) + 1;
  closeUserWebSockets(req.user.id);
  const tokens = issueTokens(req.user);
  return res.json({ detail: "Mot de passe mis à jour.", ...tokens });
});

api.post("/accounts/logout/", (req, res) => {
  if (req.body?.refresh) {
    store.blacklistedRefreshTokens.add(String(req.body.refresh));
  }
  if (req.body?.all_devices && req.user) {
    req.user.token_version = (req.user.token_version || 1) + 1;
    closeUserWebSockets(req.user.id);
  }
  return res.json({ detail: "Déconnecté." });
});

api.post("/accounts/logout-all/", requireAuth, (req, res) => {
  req.user.token_version = (req.user.token_version || 1) + 1;
  closeUserWebSockets(req.user.id);
  return res.json({ detail: "Toutes vos sessions actives ont été révoquées." });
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
    "shop_name",
    "shop_description",
    "shop_logo_url",
    "shop_cover_url",
    "show_phone_on_listings",
    "theme_preference",
  ];
  const mediaFields = new Set(["avatar_url", "shop_logo_url", "shop_cover_url"]);
  for (const field of editable) {
    if (req.body[field] !== undefined) {
      req.user[field] = mediaFields.has(field)
        ? sanitizeSafeMediaUrl(req.body[field])
        : req.body[field];
    }
  }

  if (req.body.seller_type !== undefined) {
    req.user.seller_type = req.body.seller_type === "professional" ? "professional" : "individual";
  }

  if (req.body.phone_number !== undefined) {
    const rawPhone = String(req.body.phone_number || "").trim();
    if (!rawPhone) {
      req.user.phone_number = "";
    } else {
      const normalized = normalizePhoneNumber(rawPhone);
      if (!normalized) {
        return res.status(400).json({ detail: "Veuillez saisir un numéro de téléphone valide (au moins 6 chiffres)." });
      }
      req.user.phone_number = normalized;
    }
  }

  if (req.body.shop_category !== undefined) {
    req.user.shop_category = String(req.body.shop_category || "").trim().slice(0, 80);
  }
  if (req.body.shop_address !== undefined) {
    req.user.shop_address = String(req.body.shop_address || "").trim().slice(0, 200);
  }
  if (req.body.shop_email !== undefined) {
    req.user.shop_email = sanitizeShopEmail(req.body.shop_email);
  }
  if (req.body.shop_whatsapp !== undefined) {
    const rawShopWa = String(req.body.shop_whatsapp || "").trim();
    if (!rawShopWa) {
      req.user.shop_whatsapp = "";
    } else {
      const normalizedShopWa = normalizePhoneNumber(rawShopWa);
      if (!normalizedShopWa) {
        return res.status(400).json({ detail: "Veuillez saisir un numéro WhatsApp boutique valide (au moins 6 chiffres)." });
      }
      req.user.shop_whatsapp = normalizedShopWa;
    }
  }
  if (req.body.shop_rccm !== undefined) {
    req.user.shop_rccm = String(req.body.shop_rccm || "").trim().slice(0, 80);
  }
  if (req.body.shop_policies !== undefined) {
    const currentPolicies = normalizeShopPolicies(req.user.shop_policies);
    req.user.shop_policies = normalizeShopPolicies({
      ...currentPolicies,
      ...(req.body.shop_policies && typeof req.body.shop_policies === "object"
        ? req.body.shop_policies
        : {}),
    });
  }

  if (req.body.profile_theme !== undefined) {
    const theme = String(req.body.profile_theme || "").trim();
    req.user.profile_theme = PROFILE_THEMES.has(theme) ? theme : "indigo";
  }
  if (req.body.profile_layout !== undefined) {
    const layout = String(req.body.profile_layout || "").trim();
    req.user.profile_layout = PROFILE_LAYOUTS.has(layout) ? layout : "grid";
  }
  if (req.body.profile_tagline !== undefined) {
    req.user.profile_tagline = String(req.body.profile_tagline || "").trim().slice(0, 140);
  }
  if (req.body.profile_hours !== undefined) {
    req.user.profile_hours = String(req.body.profile_hours || "").trim().slice(0, 100);
  }
  if (req.body.profile_featured_ids !== undefined) {
    const ownedIds = new Set(
      store.products.filter((p) => p.seller_id === req.user.id).map((p) => p.id)
    );
    const list = Array.isArray(req.body.profile_featured_ids) ? req.body.profile_featured_ids : [];
    req.user.profile_featured_ids = Array.from(
      new Set(list.map((id) => String(id || "").trim()).filter((id) => ownedIds.has(id)))
    ).slice(0, 3);
  }
  if (req.body.profile_sections !== undefined) {
    const currentSections = normalizeProfileSections(req.user.profile_sections);
    req.user.profile_sections = normalizeProfileSections({
      ...currentSections,
      ...(req.body.profile_sections && typeof req.body.profile_sections === "object"
        ? req.body.profile_sections
        : {}),
    });
  }
  if (req.body.profile_links !== undefined) {
    const currentLinks = normalizeProfileLinks(req.user.profile_links);
    req.user.profile_links = normalizeProfileLinks({
      ...currentLinks,
      ...(req.body.profile_links && typeof req.body.profile_links === "object"
        ? req.body.profile_links
        : {}),
    });
  }

  return res.json(serializeUser(store, req.user, true));
});

function handleDeleteMyAccount(req, res) {
  const user = req.user;
  const uid = user.id;
  const emailLower = String(user.email || "").toLowerCase();

  if (user.has_password !== false) {
    const password = String(req.body?.password || "");
    if (!password) {
      return res.status(400).json({ detail: "Veuillez saisir votre mot de passe actuel pour confirmer." });
    }
    if (!bcrypt.compareSync(password, user.password_hash)) {
      return res.status(403).json({ detail: "Mot de passe incorrect." });
    }
  } else {
    const confirmation = String(req.body?.confirmation || "").trim().toUpperCase();
    if (confirmation !== "SUPPRIMER") {
      return res.status(400).json({
        detail: "Saisissez SUPPRIMER pour confirmer la suppression définitive du compte.",
      });
    }
  }

  const ownedProductIds = new Set(
    store.products.filter((p) => p.seller_id === uid).map((p) => p.id)
  );

  store.products = store.products.filter((p) => p.seller_id !== uid);
  store.favorites = store.favorites.filter(
    (f) => f.user_id !== uid && !ownedProductIds.has(f.product_id)
  );
  store.sellerFavorites = store.sellerFavorites.filter(
    (sf) => sf.user_id !== uid && sf.seller_id !== uid
  );
  store.savedSearches = store.savedSearches.filter((ss) => ss.user_id !== uid);
  store.privateAddresses = store.privateAddresses.filter((a) => a.user_id !== uid);
  store.deliveryOptions = store.deliveryOptions.filter((d) => d.seller_id !== uid);
  store.pickupLocations = store.pickupLocations.filter((p) => p.seller_id !== uid);
  store.promotions = store.promotions.filter((pr) => pr.seller_id !== uid);
  store.notifications = store.notifications.filter((n) => n.user_id !== uid);
  store.certifications = store.certifications.filter((c) => c.user_id !== uid);
  store.verificationRequests = store.verificationRequests.filter((r) => r.user_id !== uid);
  store.verificationDocuments = store.verificationDocuments.filter((d) => d.user_id !== uid);
  store.productReports = store.productReports.filter((r) => !ownedProductIds.has(r.product_id));
  store.stockMovements = store.stockMovements.filter((m) => !ownedProductIds.has(m.product_id));
  store.productActivities = store.productActivities.filter((a) => !ownedProductIds.has(a.product_id));
  store.negotiations = store.negotiations.filter(
    (n) =>
      !((n.buyer_id === uid || n.seller_id === uid || ownedProductIds.has(n.product_id)) && n.status === "open")
  );

  store.sellerLocations.delete(uid);
  store.locationPreferences.delete(uid);
  store.notificationPreferences.delete(uid);
  removeAllTokensForUser(store, uid);
  store.loyaltyAccounts.delete(uid);
  store.hiddenOrderIds.delete(uid);
  store.hiddenSaleIds.delete(uid);
  if (emailLower) {
    store.emailVerificationCodes.delete(emailLower);
    store.passwordResetCodes.delete(emailLower);
  }

  if (req.body?.refresh) {
    store.blacklistedRefreshTokens.add(String(req.body.refresh));
  }
  closeUserWebSockets(uid);

  store.users = store.users.filter((u) => u.id !== uid);

  return res.json({ detail: "Votre compte et vos données ont été supprimés définitivement." });
}

api.delete("/accounts/me/", requireAuth, handleDeleteMyAccount);
api.post("/accounts/me/delete/", requireAuth, handleDeleteMyAccount);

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
    (p) =>
      p.status === "published" &&
      p.moderation_status === "approved" &&
      !p.is_suspended &&
      !p.hidden_by_quota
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
    items.sort((a, b) => {
      const ba = isProductBoosted(store, a.id) ? 1 : 0;
      const bb = isProductBoosted(store, b.id) ? 1 : 0;
      if (ba !== bb) return bb - ba;
      return (b.views_count || 0) - (a.views_count || 0);
    });
  } else {
    items.sort((a, b) => {
      const ba = isProductBoosted(store, a.id) ? 1 : 0;
      const bb = isProductBoosted(store, b.id) ? 1 : 0;
      if (ba !== bb) return bb - ba;
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    });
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
    is_negotiable = true,
    min_offer_price = null,
    auto_accept_price = null,
    images = [],
    variants = [],
  } = req.body;

  if (!title || price === undefined || price === "" || !category) {
    return res.status(400).json({ detail: "Titre, catégorie et prix sont obligatoires." });
  }

  const negCfg = normalizeListingNegotiationConfig({
    item_type,
    price,
    is_negotiable,
    min_offer_price,
    auto_accept_price,
  });
  if (negCfg.error) {
    return res.status(400).json({ detail: negCfg.error });
  }

  const quotaCheck = checkListingPublishQuota(store, req.user.id, {
    isNew: true,
    targetStatus: status,
  });
  if (!quotaCheck.allowed) {
    return res.status(403).json({
      code: "quota_exceeded",
      detail: quotaCheck.detail,
      limit: quotaCheck.limit,
      current: quotaCheck.current,
    });
  }

  const rawImagesList = (Array.isArray(images) ? images : [])
    .map((image_url) => sanitizeSafeMediaUrl(image_url))
    .filter(Boolean);
  const photoCheck = checkPhotoQuota(store, req.user.id, rawImagesList.length);
  if (!photoCheck.allowed) {
    return res.status(403).json({
      code: "photo_quota_exceeded",
      detail: photoCheck.detail,
      limit: photoCheck.limit,
    });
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
    is_negotiable: negCfg.is_negotiable,
    min_offer_price: negCfg.min_offer_price,
    auto_accept_price: negCfg.auto_accept_price,
    status,
    moderation_status: store.platformSettings?.auto_approve_listings === false ? "pending" : "approved",
    is_suspended: false,
    views_count: 0,
    favorites_count: 0,
    images: rawImagesList
      .slice(0, photoCheck.limit > 0 ? photoCheck.limit : 10)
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
  if (!isOwnerOrStaff && (product.status === "draft" || product.is_suspended || product.hidden_by_quota || product.moderation_status !== "approved")) {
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

  const nextStatus = req.body.status !== undefined ? req.body.status : product.status;
  if (nextStatus === "published" && !req.user.is_staff) {
    const quotaCheck = checkListingPublishQuota(store, product.seller_id, {
      isNew: false,
      currentProductId: product.id,
      targetStatus: "published",
    });
    if (!quotaCheck.allowed) {
      return res.status(403).json({
        code: "quota_exceeded",
        detail: quotaCheck.detail,
        limit: quotaCheck.limit,
        current: quotaCheck.current,
      });
    }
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
  if (
    req.body.is_negotiable !== undefined ||
    req.body.min_offer_price !== undefined ||
    req.body.auto_accept_price !== undefined ||
    req.body.item_type !== undefined ||
    req.body.price !== undefined
  ) {
    const negCfg = normalizeListingNegotiationConfig({
      item_type: product.item_type,
      price: product.price,
      is_negotiable: req.body.is_negotiable !== undefined ? req.body.is_negotiable : product.is_negotiable,
      min_offer_price:
        req.body.min_offer_price !== undefined ? req.body.min_offer_price : product.min_offer_price,
      auto_accept_price:
        req.body.auto_accept_price !== undefined ? req.body.auto_accept_price : product.auto_accept_price,
    });
    if (negCfg.error) {
      return res.status(400).json({ detail: negCfg.error });
    }
    product.is_negotiable = negCfg.is_negotiable;
    product.min_offer_price = negCfg.min_offer_price;
    product.auto_accept_price = negCfg.auto_accept_price;
  }
  if (Array.isArray(req.body.images)) {
    const sanitizedImages = req.body.images
      .map((image_url) => sanitizeSafeMediaUrl(image_url))
      .filter(Boolean);
    const photoCheck = req.user.is_staff
      ? { allowed: true, limit: 20 }
      : checkPhotoQuota(store, product.seller_id, sanitizedImages.length);
    if (!photoCheck.allowed) {
      return res.status(403).json({
        code: "photo_quota_exceeded",
        detail: photoCheck.detail,
        limit: photoCheck.limit,
      });
    }
    product.images = sanitizedImages
      .slice(0, photoCheck.limit > 0 ? photoCheck.limit : 10)
      .map((image_url, idx) => ({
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

api.post("/catalog/products/:id/track_activity/", trackActivityRateLimiter, (req, res) => {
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
  if (existingIdx === -1 && product.seller_id !== req.user.id && !req.user.is_staff && (product.status === "draft" || product.is_suspended || product.moderation_status !== "approved")) {
    return res.status(404).json({ detail: "Annonce introuvable." });
  }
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
  const updated = { ...cur };
  for (const key of ["show_country", "show_admin_area", "show_locality", "show_public_note"]) {
    if (typeof req.body?.[key] === "boolean") {
      updated[key] = req.body[key];
    }
  }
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
    conditions: String(req.body.conditions || "").trim().slice(0, 500),
    fees: String(Math.max(0, Number(req.body.fees) || 0)),
    estimated_delivery_days: Math.max(0, Math.floor(Number(req.body.estimated_delivery_days || 0))),
    is_active: true,
  };
  store.deliveryOptions.push(item);
  return res.status(201).json(item);
});

api.patch("/localization/delivery-options/:id/", requireAuth, (req, res) => {
  const item = store.deliveryOptions.find((d) => d.id === req.params.id && d.seller_id === req.user.id);
  if (!item) return res.status(404).json({ detail: "Option introuvable." });
  if (req.body.country_id !== undefined) item.country_id = req.body.country_id || null;
  if (req.body.mode !== undefined) item.mode = String(req.body.mode).trim().slice(0, 40);
  if (req.body.conditions !== undefined) item.conditions = String(req.body.conditions || "").trim().slice(0, 500);
  if (req.body.fees !== undefined) {
    const fees = Number(req.body.fees);
    if (!Number.isFinite(fees) || fees < 0) return res.status(400).json({ detail: "Frais invalides." });
    item.fees = String(fees);
  }
  if (req.body.estimated_delivery_days !== undefined) {
    const days = Number(req.body.estimated_delivery_days);
    if (!Number.isFinite(days) || days < 0) return res.status(400).json({ detail: "Délai invalide." });
    item.estimated_delivery_days = Math.floor(days);
  }
  if (typeof req.body.is_active === "boolean") item.is_active = req.body.is_active;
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
    name: String(req.body.name || "").trim().slice(0, 120),
    location_type: String(req.body.location_type || "public").trim().slice(0, 40),
    description: String(req.body.description || "").trim().slice(0, 500),
    instructions: String(req.body.instructions || "").trim().slice(0, 500),
    is_active: true,
  };
  store.pickupLocations.push(item);
  return res.status(201).json(item);
});

api.patch("/localization/pickup-locations/:id/", requireAuth, (req, res) => {
  const item = store.pickupLocations.find((p) => p.id === req.params.id && p.seller_id === req.user.id);
  if (!item) return res.status(404).json({ detail: "Lieu introuvable." });
  for (const key of ["country_id", "administrative_area_id", "locality_id"]) {
    if (req.body[key] !== undefined) item[key] = req.body[key] || null;
  }
  if (req.body.name !== undefined) item.name = String(req.body.name || "").trim().slice(0, 120);
  if (req.body.location_type !== undefined) item.location_type = String(req.body.location_type || "public").trim().slice(0, 40);
  if (req.body.description !== undefined) item.description = String(req.body.description || "").trim().slice(0, 500);
  if (req.body.instructions !== undefined) item.instructions = String(req.body.instructions || "").trim().slice(0, 500);
  if (typeof req.body.is_active === "boolean") item.is_active = req.body.is_active;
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
  const resolvedPhone = normalizePhoneNumber(phone_number) || normalizePhoneNumber(req.user.phone_number) || "";
  if (resolvedPhone && !normalizePhoneNumber(req.user.phone_number)) {
    req.user.phone_number = resolvedPhone;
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
    phone_number: resolvedPhone,
    is_default: Boolean(is_default || !store.privateAddresses.some((a) => a.user_id === req.user.id)),
    created_at: new Date().toISOString(),
  };
  store.privateAddresses.unshift(addr);
  return res.status(201).json(serializePrivateAddress(addr));
});

api.patch("/localization/addresses/:id/", requireAuth, (req, res) => {
  const addr = store.privateAddresses.find((a) => a.id === req.params.id && a.user_id === req.user.id);
  if (!addr) return res.status(404).json({ detail: "Adresse introuvable." });
  const {
    label,
    country_id,
    country_code,
    country_name,
    administrative_area_id,
    administrative_area_name,
    street_address,
    landmark,
    phone_number,
    is_default,
  } = req.body;
  if (street_address !== undefined && !String(street_address).trim()) {
    return res.status(400).json({ detail: "L'adresse détaillée est requise." });
  }
  if (is_default) {
    store.privateAddresses
      .filter((a) => a.user_id === req.user.id)
      .forEach((a) => { a.is_default = false; });
  }
  if (label !== undefined) addr.label = String(label).trim();
  if (country_id !== undefined) addr.country_id = country_id;
  if (country_code !== undefined) addr.country_code = String(country_code || "").trim();
  if (country_name !== undefined) addr.country_name = String(country_name || "").trim();
  if (administrative_area_id !== undefined) addr.administrative_area_id = administrative_area_id;
  if (administrative_area_name !== undefined) addr.administrative_area_name = String(administrative_area_name || "").trim();
  if (street_address !== undefined) addr.street_address = String(street_address).trim();
  if (landmark !== undefined) addr.landmark = String(landmark || "").trim();
  if (phone_number !== undefined) {
    const normalizedAddrPhone = normalizePhoneNumber(phone_number);
    addr.phone_number = normalizedAddrPhone || (String(phone_number || "").trim() ? addr.phone_number : "");
    if (normalizedAddrPhone && !normalizePhoneNumber(req.user.phone_number)) {
      req.user.phone_number = normalizedAddrPhone;
    }
  }
  if (is_default !== undefined) addr.is_default = Boolean(is_default);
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
  if (!req.user.is_staff) {
    const ent = checkPromoEntitlement(store, req.user.id);
    if (!ent.allowed) {
      return res.status(403).json({ code: "plan_upgrade_required", detail: ent.detail });
    }
  }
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
  const allowedDiscountTypes = new Set(["percentage", "fixed", "sale_price"]);
  if (!allowedDiscountTypes.has(discount_type)) {
    return res.status(400).json({ detail: "Type de remise invalide." });
  }
  const numericVal = Number(value);
  if (!Number.isFinite(numericVal) || numericVal <= 0 || (discount_type === "percentage" && numericVal > 95)) {
    return res.status(400).json({ detail: "Valeur de remise invalide (pourcentage entre 0 et 95 %)." });
  }
  const cleanProductIds = Array.from(new Set(products.map((id) => String(id || "").trim()).filter(Boolean)));
  for (const pid of cleanProductIds) {
    const owned = store.products.find((p) => p.id === pid && p.seller_id === req.user.id);
    if (!owned) {
      return res.status(403).json({ detail: "Vous ne pouvez promouvoir que vos propres annonces." });
    }
  }
  const promo = {
    id: createUuid(),
    seller_id: req.user.id,
    name: String(name).trim().slice(0, 120),
    discount_type,
    value: numericVal.toFixed(2),
    currency: String(currency || "").trim().slice(0, 8),
    min_quantity: Math.max(1, Math.floor(Number(min_quantity) || 1)),
    min_customer_purchases: Math.max(0, Math.floor(Number(min_customer_purchases) || 0)),
    free_shipping: Boolean(free_shipping),
    starts_at,
    ends_at,
    products: cleanProductIds,
    is_active: true,
    created_at: new Date().toISOString(),
  };
  store.promotions.unshift(promo);
  return res.status(201).json(promo);
});

api.patch("/promotions/mine/:id/", requireAuth, (req, res) => {
  const promo = store.promotions.find((p) => p.id === req.params.id && p.seller_id === req.user.id);
  if (!promo) return res.status(404).json({ detail: "Promotion introuvable." });
  const allowedDiscountTypes = new Set(["percentage", "fixed", "sale_price"]);
  if (req.body.name !== undefined) promo.name = String(req.body.name || "").trim().slice(0, 120);
  if (req.body.discount_type !== undefined) {
    if (!allowedDiscountTypes.has(req.body.discount_type)) {
      return res.status(400).json({ detail: "Type de remise invalide." });
    }
    promo.discount_type = req.body.discount_type;
  }
  if (req.body.value !== undefined) {
    const nv = Number(req.body.value);
    if (!Number.isFinite(nv) || nv <= 0 || (promo.discount_type === "percentage" && nv > 95)) {
      return res.status(400).json({ detail: "Valeur de remise invalide." });
    }
    promo.value = nv.toFixed(2);
  }
  if (req.body.products !== undefined) {
    if (!Array.isArray(req.body.products) || !req.body.products.length) {
      return res.status(400).json({ detail: "Sélectionnez au moins une annonce." });
    }
    const cleanIds = Array.from(new Set(req.body.products.map((id) => String(id || "").trim()).filter(Boolean)));
    for (const pid of cleanIds) {
      const owned = store.products.find((p) => p.id === pid && p.seller_id === req.user.id);
      if (!owned) {
        return res.status(403).json({ detail: "Vous ne pouvez promouvoir que vos propres annonces." });
      }
    }
    promo.products = cleanIds;
  }
  if (req.body.min_quantity !== undefined) promo.min_quantity = Math.max(1, Math.floor(Number(req.body.min_quantity) || 1));
  if (req.body.min_customer_purchases !== undefined) promo.min_customer_purchases = Math.max(0, Math.floor(Number(req.body.min_customer_purchases) || 0));
  if (typeof req.body.free_shipping === "boolean") promo.free_shipping = req.body.free_shipping;
  if (typeof req.body.is_active === "boolean") promo.is_active = req.body.is_active;
  if (req.body.starts_at !== undefined) promo.starts_at = req.body.starts_at;
  if (req.body.ends_at !== undefined) promo.ends_at = req.body.ends_at;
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
  const idempotencyKey = String(req.headers["idempotency-key"] || req.body?.idempotency_key || "").trim().slice(0, 128);
  const idemCacheKey = idempotencyKey ? `${req.user.id}:${idempotencyKey}` : null;
  if (idemCacheKey && orderIdempotencyCache.has(idemCacheKey)) {
    return res.status(200).json(orderIdempotencyCache.get(idemCacheKey));
  }

  const rawItems = Array.isArray(req.body.items) ? req.body.items : [];
  if (!rawItems.length) {
    return res.status(400).json({ detail: "Aucun article dans la commande." });
  }

  let shippingAddressText = String(req.body.shipping_address || "").trim().slice(0, 500);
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

  // Validate products, integer quantities, aggregated stock & single currency before mutating
  const resolvedLines = [];
  const aggregatedQty = new Map();
  const sellerCurrencies = new Map();
  const cartCurrencies = new Set();

  for (const raw of rawItems) {
    const product = store.products.find((p) => p.id === raw.product_id);
    if (!product || !isProductAvailable(product)) {
      return res.status(400).json({ detail: "Un article du panier n'est plus disponible." });
    }
    if (product.seller_id === req.user.id) {
      return res.status(400).json({ detail: "Vous ne pouvez pas commander votre propre annonce." });
    }
    const rawQty = Number(raw.quantity);
    if (!Number.isInteger(rawQty) || rawQty < 1 || rawQty > 9999) {
      return res.status(400).json({ detail: "La quantité doit être un entier compris entre 1 et 9999." });
    }
    const qty = rawQty;
    const itemCurrency = String(product.currency || "USD").toUpperCase();
    cartCurrencies.add(itemCurrency);
    const existingSellerCurrency = sellerCurrencies.get(product.seller_id);
    if (existingSellerCurrency && existingSellerCurrency !== itemCurrency) {
      return res.status(400).json({
        detail: "Impossible de mélanger des articles USD et CDF dans la même commande. Passez une commande séparée par devise.",
      });
    }
    sellerCurrencies.set(product.seller_id, itemCurrency);

    let variant = null;
    if (product.variants?.length) {
      variant = product.variants.find((v) => v.id === raw.variant_id);
      if (!variant) {
        return res.status(400).json({ detail: `Variante introuvable pour ${product.title}.` });
      }
    }
    const aggKey = `${product.id}:${variant?.id || "base"}`;
    const totalQtyForSku = (aggregatedQty.get(aggKey) || 0) + qty;
    aggregatedQty.set(aggKey, totalQtyForSku);

    if (variant && variant.stock_quantity < totalQtyForSku) {
      return res.status(400).json({ detail: `Stock insuffisant pour ${product.title}.` });
    }
    if (!variant && product.item_type === "product" && product.stock_quantity < totalQtyForSku) {
      return res.status(400).json({ detail: `Stock insuffisant pour ${product.title}.` });
    }

    if (raw.negotiation_id) {
      const neg = store.negotiations.find((n) => n.id === raw.negotiation_id);
      if (!neg) {
        return res.status(400).json({ detail: "Négociation introuvable." });
      }
      syncNegotiationExpiration(neg);
      if (neg.buyer_id !== req.user.id || neg.product_id !== product.id || (neg.variant_id || null) !== (variant?.id || null)) {
        return res.status(403).json({ detail: "Cette négociation ne correspond pas à votre commande." });
      }
      if (neg.status !== "accepted") {
        return res.status(400).json({ detail: "Cette offre négociée a expiré ou n'est plus active." });
      }
      if (totalQtyForSku > (neg.quantity || 1)) {
        return res.status(400).json({
          detail: `Le prix négocié s'applique uniquement à ${neg.quantity || 1} unité(s).`,
        });
      }
    }
    resolvedLines.push({ raw, product, variant, qty });
  }

  if (cartCurrencies.size > 1) {
    return res.status(400).json({
      detail: "Impossible de mélanger des devises différentes (USD et CDF) dans un même paiement. Validez chaque devise séparément.",
    });
  }

  let quote;
  try {
    quote = computeCheckoutQuote(store, req.user, rawItems, req.body.points_to_redeem || 0);
  } catch (err) {
    return res.status(err.statusCode || 400).json({ detail: err.message });
  }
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
  const roundCents = (val) => Math.round(Number(val || 0) * 100) / 100;

  for (const [sellerId, lines] of bySeller.entries()) {
    const orderId = createUuid();
    let orderTotalCents = 0;
    const currency = String(lines[0].product.currency || "USD").toUpperCase();

    for (const { raw, product, variant, qty, quoteLine } of lines) {
      const unitPrice = quoteLine ? quoteLine.unit_price : Number(product.price);
      const shippingCost = quoteLine ? quoteLine.shipping_cost : Number(product.shipping_cost || 0);
      const loyaltyDisc = quoteLine ? quoteLine.loyalty_discount : 0;
      const subtotalCents = Math.max(0, Math.round((unitPrice * qty + shippingCost - loyaltyDisc) * 100));
      const subtotal = subtotalCents / 100;
      orderTotalCents += subtotalCents;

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
            amount: roundCents(unitPrice).toFixed(2),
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
        variant_id: variant?.id || null,
        variant_label: variant?.label || "",
        quantity: qty,
        unit_price: roundCents(unitPrice).toFixed(2),
        shipping_cost: roundCents(shippingCost).toFixed(2),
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
      total_amount: (orderTotalCents / 100).toFixed(2),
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
  const grandTotalCents = createdOrders.reduce((s, o) => s + Math.round(Number(o.total_amount) * 100), 0);
  const responsePayload = {
    ...createdOrders[0],
    total_amount: (grandTotalCents / 100).toFixed(2),
    items: allItems,
    orders: createdOrders,
  };
  if (idemCacheKey) {
    orderIdempotencyCache.set(idemCacheKey, responsePayload);
    if (orderIdempotencyCache.size > 1000) {
      const oldestKey = orderIdempotencyCache.keys().next().value;
      if (oldestKey) orderIdempotencyCache.delete(oldestKey);
    }
  }
  return res.status(201).json(responsePayload);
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
      if ((item.variant_id || item.variant_label) && product.variants?.length) {
        const v = item.variant_id
          ? product.variants.find((vt) => vt.id === item.variant_id)
          : product.variants.find((vt) => vt.label === item.variant_label);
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
  const items = store.orderItems.filter((i) => i.order_id === order.id);
  const isPickupOnly = items.length > 0 && items.every((i) => i.sale_method === "pickup");
  const allowedStatuses = isPickupOnly ? ["pending", "shipped", "paid"] : ["shipped", "paid"];
  if (!allowedStatuses.includes(order.status)) {
    return res.status(400).json({
      detail: order.status === "pending"
        ? "Le vendeur doit d'abord marquer la commande comme expédiée avant confirmation de réception."
        : "Réception impossible pour ce statut.",
    });
  }
  order.status = "delivered";
  req.user.total_purchases = (req.user.total_purchases || 0) + 1;
  const loyalty = getOrCreateLoyaltyAccount(req.user.id);
  // Conversion USD-équivalente pour éviter l'inflation des points sur les commandes en CDF
  const amountUsdEquiv = String(order.currency || "USD").toUpperCase() === "CDF"
    ? Number(order.total_amount) / 2800
    : Number(order.total_amount);
  loyalty.points_balance += Math.max(1, Math.floor(amountUsdEquiv / 10));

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

// --- Negotiations (eBay Best Offer + Leboncoin + Vinted professional rules) ---
api.get("/negotiations/", requireAuth, (req, res) => {
  const productFilter = req.query.product_id ? String(req.query.product_id) : null;
  const statusFilter = req.query.status ? String(req.query.status) : null;
  const list = store.negotiations
    .filter((n) => n.buyer_id === req.user.id || n.seller_id === req.user.id)
    .map((n) => {
      syncNegotiationExpiration(n);
      return n;
    })
    .filter((n) => (!productFilter || n.product_id === productFilter) && (!statusFilter || n.status === statusFilter))
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .map((n) => serializeNegotiation(store, n));
  return res.json(list);
});

api.post("/negotiations/", requireAuth, (req, res) => {
  const product = store.products.find((p) => p.id === req.body.product_id);
  if (!product || !isProductAvailable(product)) {
    return res.status(404).json({ detail: "Annonce indisponible." });
  }
  if (product.item_type !== "product" || product.is_negotiable === false) {
    return res.status(400).json({ detail: "Le vendeur n'accepte pas les négociations sur cette annonce." });
  }
  if (product.seller_id === req.user.id) {
    return res.status(400).json({ detail: "Vous ne pouvez pas négocier votre propre annonce." });
  }

  const variant = req.body.variant_id
    ? product.variants?.find((v) => v.id === req.body.variant_id) || null
    : null;
  if (product.variants?.length && !variant) {
    return res.status(400).json({ detail: "Choisissez une variante avant d'envoyer une offre." });
  }

  const quantity = Math.max(1, Math.floor(Number(req.body.quantity) || 1));
  const availableStock = variant ? Number(variant.stock_quantity) : Number(product.stock_quantity);
  if (quantity > availableStock) {
    return res.status(400).json({ detail: `Stock disponible insuffisant (${availableStock} unité(s)).` });
  }

  // Prevent duplicate active negotiation for same buyer + product + variant
  for (const n of store.negotiations) {
    syncNegotiationExpiration(n);
  }
  const existing = store.negotiations.find(
    (n) =>
      n.buyer_id === req.user.id &&
      n.product_id === product.id &&
      (n.variant_id || null) === (variant?.id || null) &&
      (n.status === "open" || n.status === "accepted")
  );
  if (existing) {
    return res.status(409).json({
      detail:
        existing.status === "accepted"
          ? "Une offre est déjà acceptée pour cet article. Finalisez votre commande depuis Négociations."
          : "Vous avez déjà une négociation en cours sur cet article.",
      negotiation_id: existing.id,
    });
  }

  // Rolling 24h anti-spam guard (Leboncoin rule: configurable max offers per 24h)
  const maxOffersPerDay = Number(store.platformSettings?.negotiation_max_offers_per_day ?? 15);
  const dayAgoMs = Date.now() - 24 * 3600_000;
  const recentBuyerOffers = store.negotiations.filter(
    (n) => n.buyer_id === req.user.id && new Date(n.created_at).getTime() >= dayAgoMs
  ).length;
  if (recentBuyerOffers >= maxOffersPerDay) {
    return res.status(429).json({
      detail: `Limite quotidienne atteinte (${maxOffersPerDay} offres max par tranche de 24 h). Réessayez plus tard.`,
    });
  }

  const amount = Number(req.body.amount);
  const listPrice = Number(product.price);
  if (!Number.isFinite(amount) || amount <= 0) {
    return res.status(400).json({ detail: "Montant invalide." });
  }
  if (amount >= listPrice) {
    return res.status(400).json({
      detail: "Votre offre atteint ou dépasse le prix affiché : ajoutez directement l'article au panier.",
    });
  }

  // Platform minimum floor (default 60% = max 40% discount)
  const floorPct = Number(store.platformSettings?.negotiation_floor_percent ?? 60);
  const platformMin = listPrice > 1 ? Number((listPrice * (floorPct / 100)).toFixed(2)) : 0.01;
  if (amount < platformMin) {
    return res.status(400).json({
      detail: `Offre trop basse : le minimum autorisé sur cette annonce est de ${platformMin.toFixed(2)} ${product.currency} (plancher ${floorPct} %).`,
    });
  }

  // Seller private auto-decline threshold (eBay Best Offer rule, never expose exact threshold)
  if (product.min_offer_price != null && amount < Number(product.min_offer_price)) {
    return res.status(400).json({
      detail:
        "Offre refusée automatiquement : ce montant est inférieur au seuil accepté par le vendeur. Proposez un montant plus élevé.",
      auto_declined: true,
    });
  }

  const note = String(req.body.note || "").trim().slice(0, 280);
  const now = new Date().toISOString();
  const primaryImg =
    product.images?.find((i) => i.is_primary)?.image_url || product.images?.[0]?.image_url || null;
  const shouldAutoAccept =
    product.auto_accept_price != null && amount >= Number(product.auto_accept_price);

  const events = [
    {
      id: createUuid(),
      kind: "proposal",
      actor_username: req.user.username,
      amount: amount.toFixed(2),
      note,
      created_at: now,
    },
  ];

  if (shouldAutoAccept) {
    events.push({
      id: createUuid(),
      kind: "accepted",
      actor_username: "Système (auto-accept)",
      amount: amount.toFixed(2),
      note: "Offre acceptée automatiquement selon les critères du vendeur.",
      created_at: now,
    });
  }

  const neg = {
    id: createUuid(),
    product_id: product.id,
    product_title: product.title,
    product_image: primaryImg,
    asking_price: product.price,
    shipping_cost: product.sale_method === "pickup" ? "0.00" : String(product.shipping_cost ?? "0.00"),
    quantity,
    variant_id: variant?.id || null,
    variant_label: variant?.label || "",
    currency: product.currency,
    buyer_id: req.user.id,
    seller_id: product.seller_id,
    status: shouldAutoAccept ? "accepted" : "open",
    accepted_price: shouldAutoAccept ? amount.toFixed(2) : null,
    auto_accepted: shouldAutoAccept,
    proposal_count: 1,
    max_proposals: 5,
    expires_at: new Date(Date.now() + 48 * 3600_000).toISOString(),
    reserved_until: shouldAutoAccept ? new Date(Date.now() + 24 * 3600_000).toISOString() : null,
    events,
    created_at: now,
  };
  store.negotiations.unshift(neg);

  createNotification(
    product.seller_id,
    "promotion",
    shouldAutoAccept ? `Offre auto-acceptée : ${product.title}` : `Nouvelle offre sur ${product.title}`,
    shouldAutoAccept
      ? `${req.user.username} a proposé ${amount.toFixed(2)} ${product.currency} (×${quantity}) — acceptation automatique activée.`
      : `${req.user.username} propose ${amount.toFixed(2)} ${product.currency} (×${quantity}).`,
    "/negociations"
  );
  broadcastNegotiationUpdate(neg, "negotiation_created");
  return res.status(201).json(serializeNegotiation(store, neg));
});

api.post("/negotiations/:id/accept/", requireAuth, (req, res) => {
  const neg = store.negotiations.find(
    (n) => n.id === req.params.id && (n.buyer_id === req.user.id || n.seller_id === req.user.id)
  );
  if (!neg) return res.status(404).json({ detail: "Négociation introuvable." });
  syncNegotiationExpiration(neg);
  if (neg.status !== "open") return res.status(400).json({ detail: "Négociation clôturée ou expirée." });

  const latest = neg.events.filter((e) => ["proposal", "counter_proposal"].includes(e.kind)).at(-1);
  if (latest?.actor_username === req.user.username) {
    return res.status(400).json({ detail: "En attente de la réponse de l'autre partie." });
  }

  const product = store.products.find((p) => p.id === neg.product_id);
  const variant = product?.variants?.find((v) => v.id === neg.variant_id) || null;
  const availableStock = variant ? Number(variant.stock_quantity) : Number(product?.stock_quantity ?? 0);
  if (!product || !isProductAvailable(product) || availableStock < (neg.quantity || 1)) {
    return res.status(400).json({ detail: "Le stock de cet article n'est plus suffisant." });
  }

  const note = String(req.body?.note || "").trim().slice(0, 280);
  const now = new Date().toISOString();
  neg.status = "accepted";
  neg.accepted_price = latest.amount;
  neg.reserved_until = new Date(Date.now() + 24 * 3600_000).toISOString();
  neg.events.push({
    id: createUuid(),
    kind: "accepted",
    actor_username: req.user.username,
    amount: latest.amount,
    note,
    created_at: now,
  });

  const otherId = req.user.id === neg.buyer_id ? neg.seller_id : neg.buyer_id;
  createNotification(
    otherId,
    "promotion",
    `Offre acceptée : ${neg.product_title}`,
    `Prix convenu : ${neg.accepted_price} ${neg.currency}. Réservé pendant 24 h.`,
    "/negociations"
  );
  broadcastNegotiationUpdate(neg, "negotiation_accepted");
  return res.json(serializeNegotiation(store, neg));
});

api.post("/negotiations/:id/reject/", requireAuth, (req, res) => {
  const neg = store.negotiations.find(
    (n) => n.id === req.params.id && (n.buyer_id === req.user.id || n.seller_id === req.user.id)
  );
  if (!neg) return res.status(404).json({ detail: "Négociation introuvable." });
  syncNegotiationExpiration(neg);
  if (neg.status !== "open") return res.status(400).json({ detail: "Négociation clôturée ou expirée." });

  const latest = neg.events.filter((e) => ["proposal", "counter_proposal"].includes(e.kind)).at(-1);
  if (latest?.actor_username === req.user.username) {
    return res.status(400).json({
      detail: "En attente de l'autre partie. Vous pouvez retirer votre offre si nécessaire.",
    });
  }

  const note = String(req.body?.note || "").trim().slice(0, 280);
  neg.status = "rejected";
  neg.events.push({
    id: createUuid(),
    kind: "rejected",
    actor_username: req.user.username,
    amount: null,
    note,
    created_at: new Date().toISOString(),
  });
  const otherId = req.user.id === neg.buyer_id ? neg.seller_id : neg.buyer_id;
  createNotification(
    otherId,
    "promotion",
    `Offre refusée : ${neg.product_title}`,
    `${req.user.username} a décliné la proposition.`,
    "/negociations"
  );
  broadcastNegotiationUpdate(neg, "negotiation_rejected");
  return res.json(serializeNegotiation(store, neg));
});

api.post("/negotiations/:id/withdraw/", requireAuth, (req, res) => {
  const neg = store.negotiations.find(
    (n) => n.id === req.params.id && n.buyer_id === req.user.id
  );
  if (!neg) return res.status(404).json({ detail: "Négociation introuvable." });
  syncNegotiationExpiration(neg);
  if (neg.status !== "open") {
    return res.status(400).json({ detail: "Seule une négociation en attente peut être retirée." });
  }
  const note = String(req.body?.note || "").trim().slice(0, 280);
  neg.status = "withdrawn";
  neg.events.push({
    id: createUuid(),
    kind: "withdrawn",
    actor_username: req.user.username,
    amount: null,
    note,
    created_at: new Date().toISOString(),
  });
  createNotification(
    neg.seller_id,
    "promotion",
    `Offre retirée : ${neg.product_title}`,
    `${req.user.username} a retiré sa proposition.`,
    "/negociations"
  );
  broadcastNegotiationUpdate(neg, "negotiation_withdrawn");
  return res.json(serializeNegotiation(store, neg));
});

api.post("/negotiations/:id/counter/", requireAuth, (req, res) => {
  const neg = store.negotiations.find(
    (n) => n.id === req.params.id && (n.buyer_id === req.user.id || n.seller_id === req.user.id)
  );
  if (!neg) return res.status(404).json({ detail: "Négociation introuvable." });
  syncNegotiationExpiration(neg);
  if (neg.status !== "open") return res.status(400).json({ detail: "Négociation clôturée ou expirée." });

  const proposals = neg.events.filter((e) => ["proposal", "counter_proposal"].includes(e.kind));
  const latest = proposals.at(-1);
  if (latest?.actor_username === req.user.username) {
    return res.status(400).json({ detail: "C'est à l'autre partie de répondre avant une contre-offre." });
  }

  if (neg.proposal_count >= (neg.max_proposals || 5)) {
    return res.status(400).json({
      detail: "Nombre maximum de 5 propositions atteint. Vous pouvez accepter ou refuser cette dernière offre.",
    });
  }

  const amount = Number(req.body.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    return res.status(400).json({ detail: "Montant invalide." });
  }

  const product = store.products.find((p) => p.id === neg.product_id);
  const askingPrice = Number(neg.asking_price ?? product?.price ?? 0);
  const latestAmount = Number(latest?.amount ?? 0);
  const isBuyer = req.user.id === neg.buyer_id;

  if (isBuyer) {
    const buyerHistory = proposals
      .filter((p) => p.actor_username === req.user.username)
      .map((p) => Number(p.amount));
    const lastBuyerOffer = buyerHistory.length ? buyerHistory.at(-1) : 0;
    const platformMin = askingPrice > 1 ? Number((askingPrice * 0.6).toFixed(2)) : 0.01;
    if (amount < platformMin) {
      return res.status(400).json({
        detail: `Offre trop basse : minimum autorisé ${platformMin.toFixed(2)} ${neg.currency}.`,
      });
    }
    if (amount <= lastBuyerOffer) {
      return res.status(400).json({
        detail: `Votre contre-offre doit dépasser votre proposition précédente (${lastBuyerOffer.toFixed(2)} ${neg.currency}).`,
      });
    }
    if (amount >= latestAmount) {
      return res.status(400).json({
        detail: `Votre montant atteint la proposition du vendeur (${latestAmount.toFixed(2)} ${neg.currency}) : cliquez directement sur Accepter.`,
      });
    }
  } else {
    const sellerHistory = proposals
      .filter((p) => p.actor_username === req.user.username)
      .map((p) => Number(p.amount));
    const ceiling = sellerHistory.length ? sellerHistory.at(-1) : askingPrice;
    if (amount <= latestAmount) {
      return res.status(400).json({
        detail: "Votre contre-offre est inférieure ou égale à l'offre acheteur : cliquez sur Accepter.",
      });
    }
    if (amount >= ceiling) {
      return res.status(400).json({
        detail: `Votre contre-offre doit être inférieure à ${ceiling.toFixed(2)} ${neg.currency}.`,
      });
    }
  }

  const note = String(req.body?.note || "").trim().slice(0, 280);
  const now = new Date().toISOString();
  neg.proposal_count += 1;
  neg.expires_at = new Date(Date.now() + 48 * 3600_000).toISOString();
  neg.events.push({
    id: createUuid(),
    kind: "counter_proposal",
    actor_username: req.user.username,
    amount: amount.toFixed(2),
    note,
    created_at: now,
  });

  // If buyer counter meets seller auto_accept_price, finalize automatically!
  if (isBuyer && product?.auto_accept_price != null && amount >= Number(product.auto_accept_price)) {
    neg.status = "accepted";
    neg.accepted_price = amount.toFixed(2);
    neg.auto_accepted = true;
    neg.reserved_until = new Date(Date.now() + 24 * 3600_000).toISOString();
    neg.events.push({
      id: createUuid(),
      kind: "accepted",
      actor_username: "Système (auto-accept)",
      amount: amount.toFixed(2),
      note: "Seuil d'acceptation automatique atteint.",
      created_at: now,
    });
    createNotification(
      neg.seller_id,
      "promotion",
      `Offre auto-acceptée : ${neg.product_title}`,
      `${req.user.username} a proposé ${amount.toFixed(2)} ${neg.currency}.`,
      "/negociations"
    );
    broadcastNegotiationUpdate(neg, "negotiation_accepted");
    return res.json(serializeNegotiation(store, neg));
  }

  const otherId = isBuyer ? neg.seller_id : neg.buyer_id;
  createNotification(
    otherId,
    "promotion",
    `Contre-offre sur ${neg.product_title}`,
    `${req.user.username} propose ${amount.toFixed(2)} ${neg.currency}.`,
    "/negociations"
  );
  broadcastNegotiationUpdate(neg, "negotiation_countered");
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
  const content = String(req.body.content || "").trim().slice(0, 4000);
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

const ATTACHMENT_SECRET = (process.env.ATTACHMENT_SECRET || "").trim() || deriveSubkey("attachment-hmac");
const ALLOWED_CHAT_IMAGE_MIMES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/heic",
  "image/heif",
]);
const ALLOWED_CHAT_DOC_MIMES = new Set([
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "text/plain",
  "text/csv",
]);
const ALLOWED_CHAT_DOC_EXTS = new Set([
  ".pdf",
  ".doc",
  ".docx",
  ".xls",
  ".xlsx",
  ".ppt",
  ".pptx",
  ".txt",
  ".csv",
]);

function signAttachmentId(attachmentId) {
  return crypto.createHmac("sha256", ATTACHMENT_SECRET).update(attachmentId).digest("hex");
}

function verifyAttachmentSig(attachmentId, sig) {
  if (!sig || typeof sig !== "string") return false;
  const expected = signAttachmentId(attachmentId);
  const a = Buffer.from(sig, "utf8");
  const b = Buffer.from(expected, "utf8");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function sanitizeAttachmentName(rawName, fallbackName) {
  const base = path.basename(String(rawName || fallbackName)).replace(/[^\w.\- ()]/g, "_").trim();
  return base || fallbackName;
}

function saveMessageAttachment(conversationId, file, kind) {
  const id = createUuid();
  const ext = path.extname(file.originalname || "").toLowerCase();
  const safeName = sanitizeAttachmentName(
    file.originalname,
    kind === "image" ? "image.jpg" : kind === "voice" ? "vocal.webm" : "document.pdf"
  );
  const mimeType = file.mimetype || "application/octet-stream";
  store.messageAttachments.set(id, {
    id,
    conversationId,
    kind,
    buffer: file.buffer,
    mimeType,
    originalName: safeName,
    ext,
    size: file.size || file.buffer.length,
    createdAt: Date.now(),
  });
  const sig = signAttachmentId(id);
  return {
    id,
    url: `/api/v1/messaging/attachments/${id}/?sig=${sig}`,
    name: safeName,
    mimeType,
    size: file.size || file.buffer.length,
  };
}

function validateChatUploadFiles(filesMap) {
  const imageFile = filesMap?.image?.[0] || null;
  const docFile = filesMap?.document?.[0] || null;
  const voiceFile = filesMap?.voice?.[0] || null;

  if (imageFile) {
    const mime = String(imageFile.mimetype || "").toLowerCase();
    const ext = path.extname(imageFile.originalname || "").toLowerCase();
    const validExt = [".jpg", ".jpeg", ".png", ".webp", ".gif", ".heic", ".heif"].includes(ext);
    if (!ALLOWED_CHAT_IMAGE_MIMES.has(mime) && !validExt) {
      return { error: "Format d'image non pris en charge (JPEG, PNG, WebP ou GIF uniquement)." };
    }
    if (imageFile.buffer.length > 10 * 1024 * 1024) {
      return { error: "L'image ne doit pas dépasser 10 Mo." };
    }
  }

  if (docFile) {
    const mime = String(docFile.mimetype || "").toLowerCase();
    const ext = path.extname(docFile.originalname || "").toLowerCase();
    const allowedByExt = mime === "application/octet-stream" && ALLOWED_CHAT_DOC_EXTS.has(ext);
    if (!ALLOWED_CHAT_DOC_MIMES.has(mime) && !allowedByExt) {
      return { error: "Format de document non autorisé (PDF, Word, Excel, PowerPoint, TXT ou CSV)." };
    }
    if (docFile.buffer.length > 15 * 1024 * 1024) {
      return { error: "Le document ne doit pas dépasser 15 Mo." };
    }
  }

  if (voiceFile) {
    const mime = String(voiceFile.mimetype || "").toLowerCase();
    if (!mime.startsWith("audio/") && mime !== "video/mp4" && mime !== "application/octet-stream") {
      return { error: "Format audio non pris en charge." };
    }
    if (voiceFile.buffer.length > 12 * 1024 * 1024) {
      return { error: "Le message vocal ne doit pas dépasser 12 Mo." };
    }
  }

  return { imageFile, docFile, voiceFile };
}

api.get("/messaging/attachments/:id/", (req, res) => {
  const att = store.messageAttachments.get(req.params.id);
  if (!att) return res.status(404).json({ detail: "Pièce jointe introuvable." });

  const hasValidSig = verifyAttachmentSig(att.id, req.query.sig);
  const conv = store.conversations.find((c) => c.id === att.conversationId);
  const hasParticipantAuth =
    Boolean(req.user) && Boolean(conv?.participant_ids.includes(req.user.id));
  if (!hasValidSig && !hasParticipantAuth) {
    return res.status(403).json({ detail: "Accès refusé à cette pièce jointe." });
  }

  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "private, max-age=3600");
  res.setHeader("Content-Type", att.mimeType || "application/octet-stream");
  const isInlineSafe =
    att.kind === "voice" ||
    (att.kind === "image" &&
      ["image/jpeg", "image/jpg", "image/png", "image/webp", "image/gif"].includes(
        String(att.mimeType).toLowerCase()
      ));
  const disposition = isInlineSafe ? "inline" : "attachment";
  const encodedName = encodeURIComponent(att.originalName);
  res.setHeader(
    "Content-Disposition",
    `${disposition}; filename="${att.originalName}"; filename*=UTF-8''${encodedName}`
  );
  return res.send(att.buffer);
});

const chatUpload = upload.fields([
  { name: "voice", maxCount: 1 },
  { name: "image", maxCount: 1 },
  { name: "document", maxCount: 1 },
]);

api.post("/messaging/conversations/:id/messages/", requireAuth, chatUpload, (req, res) => {
  const conv = store.conversations.find(
    (c) => c.id === req.params.id && c.participant_ids.includes(req.user.id)
  );
  if (!conv) return res.status(404).json({ detail: "Conversation introuvable." });

  const validated = validateChatUploadFiles(req.files);
  if (validated.error) {
    return res.status(400).json({ detail: validated.error });
  }

  const content = String(req.body.content || "").trim().slice(0, 4000);
  let imageUrl = req.body.image_url ? sanitizeSafeMediaUrl(req.body.image_url) || null : null;
  let voiceUrl = req.body.voice_url ? sanitizeSafeExternalUrl(req.body.voice_url) || null : null;
  let documentUrl = req.body.document_url ? sanitizeSafeExternalUrl(req.body.document_url) || null : null;
  let documentName = req.body.document_name ? sanitizeAttachmentName(req.body.document_name, "document") : null;
  let documentMime = req.body.document_mime ? String(req.body.document_mime).slice(0, 120) : null;
  let documentSize = req.body.document_size ? Math.max(0, Number(req.body.document_size) || 0) : null;
  const attachmentIds = [];

  if (validated.imageFile) {
    const savedImg = saveMessageAttachment(conv.id, validated.imageFile, "image");
    imageUrl = savedImg.url;
    attachmentIds.push(savedImg.id);
  }
  if (validated.docFile) {
    const savedDoc = saveMessageAttachment(conv.id, validated.docFile, "document");
    documentUrl = savedDoc.url;
    documentName = savedDoc.name;
    documentMime = savedDoc.mimeType;
    documentSize = savedDoc.size;
    attachmentIds.push(savedDoc.id);
  }
  if (validated.voiceFile) {
    const savedVoice = saveMessageAttachment(conv.id, validated.voiceFile, "voice");
    voiceUrl = savedVoice.url;
    attachmentIds.push(savedVoice.id);
  }

  if (!content && !voiceUrl && !imageUrl && !documentUrl) {
    return res.status(400).json({ detail: "Message vide." });
  }

  const rawReplyToId = req.body.reply_to_id ? String(req.body.reply_to_id) : null;
  const safeReplyToId = rawReplyToId && store.messages.some((m) => m.id === rawReplyToId && m.conversation_id === conv.id)
    ? rawReplyToId
    : null;
  const rawLat = req.body.location_lat !== undefined && req.body.location_lat !== null && req.body.location_lat !== "" ? Number(req.body.location_lat) : null;
  const rawLng = req.body.location_lng !== undefined && req.body.location_lng !== null && req.body.location_lng !== "" ? Number(req.body.location_lng) : null;
  const safeLat = rawLat !== null && Number.isFinite(rawLat) && rawLat >= -90 && rawLat <= 90 ? rawLat : null;
  const safeLng = rawLng !== null && Number.isFinite(rawLng) && rawLng >= -180 && rawLng <= 180 ? rawLng : null;

  const now = new Date().toISOString();
  const msg = {
    id: createUuid(),
    conversation_id: conv.id,
    sender_id: req.user.id,
    sender_username: req.user.username,
    content,
    image_url: imageUrl,
    voice_url: voiceUrl,
    document_url: documentUrl,
    document_name: documentName,
    document_mime: documentMime,
    document_size: documentSize,
    attachment_ids: attachmentIds,
    location_lat: safeLat,
    location_lng: safeLng,
    is_read: false,
    is_deleted_for_all: false,
    hidden_for_user_ids: [],
    edited_at: null,
    reply_to_id: safeReplyToId,
    created_at: now,
  };
  store.messages.push(msg);
  conv.updated_at = now;
  conv.hidden_for_user_ids = [];

  const serialized = serializeMessage(store, msg);
  broadcastToConversation(conv.id, serialized);
  const otherId = conv.participant_ids.find((id) => id !== req.user.id);
  if (otherId) {
    const previewBody =
      content ||
      (documentName ? `Document : ${documentName}` : imageUrl ? "Photo reçue" : "Message vocal");
    createNotification(
      otherId,
      "new_message",
      `Message de ${req.user.username}`,
      previewBody,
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
  msg.content = String(req.body.content || "").trim().slice(0, 4000);
  msg.edited_at = new Date().toISOString();
  const serialized = serializeMessage(store, msg);
  broadcastToConversation(msg.conversation_id, { type: "message_updated", message: serialized });
  return res.json(serialized);
});

api.delete("/messaging/conversations/:id/messages/", requireAuth, (req, res) => {
  const conv = store.conversations.find(
    (c) => c.id === req.params.id && c.participant_ids.includes(req.user.id)
  );
  if (!conv) return res.status(404).json({ detail: "Conversation introuvable." });
  const msgId = String(req.query.message_id || "");
  const scope = String(req.query.scope || "me");
  const msg = store.messages.find((m) => m.id === msgId && m.conversation_id === conv.id);
  if (!msg) return res.status(404).json({ detail: "Message introuvable." });

  if (scope === "all") {
    if (msg.sender_id !== req.user.id) {
      return res.status(403).json({ detail: "Vous ne pouvez supprimer pour tous que vos propres messages." });
    }
    msg.is_deleted_for_all = true;
    msg.content = "Ce message a été supprimé";
    msg.image_url = null;
    msg.voice_url = null;
    msg.document_url = null;
    msg.document_name = null;
    msg.document_mime = null;
    msg.document_size = null;
    for (const attId of msg.attachment_ids || []) {
      store.messageAttachments.delete(attId);
    }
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
  const orderId = String(req.body.order_id || "").trim();
  if (!orderId) {
    return res.status(400).json({ detail: "Une commande livrée est requise pour publier un avis." });
  }
  const order = store.orders.find(
    (o) => o.id === orderId && o.buyer_id === req.user.id && o.status === "delivered"
  );
  if (!order) {
    return res.status(403).json({ detail: "Vous ne pouvez évaluer qu'après réception confirmée de votre commande." });
  }
  const hasSellerItem = store.orderItems.some(
    (i) => i.order_id === order.id && i.seller_id === reviewed.id
  );
  if (!hasSellerItem) {
    return res.status(403).json({ detail: "Ce vendeur ne fait pas partie de cette commande." });
  }
  const alreadyReviewed = store.reviews.some(
    (r) => r.reviewer_id === req.user.id && r.order_id === order.id && r.reviewed_id === reviewed.id
  );
  if (alreadyReviewed) {
    return res.status(409).json({ detail: "Vous avez déjà laissé un avis pour cette commande." });
  }
  const rawRating = Number(req.body.rating);
  if (!Number.isInteger(rawRating) || rawRating < 1 || rawRating > 5) {
    return res.status(400).json({ detail: "La note doit être un entier compris entre 1 et 5." });
  }
  const review = {
    id: createUuid(),
    reviewer_id: req.user.id,
    reviewed_id: reviewed.id,
    order_id: order.id,
    rating: rawRating,
    comment: String(req.body.comment || "").trim().slice(0, 1000),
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
  const allowedKeys = Object.keys(DEFAULT_NOTIFICATION_PREFERENCES);
  const updated = { ...cur };
  for (const key of allowedKeys) {
    if (typeof req.body?.[key] === "boolean") {
      updated[key] = req.body[key];
    }
  }
  store.notificationPreferences.set(req.user.id, updated);
  return res.json(updated);
});

api.get("/notifications/push-tokens/status/", requireAuth, (req, res) => {
  const prefs = getNotificationPreferences(req.user.id);
  return res.json(getUserPushStatus(store, req.user.id, prefs));
});

api.post("/notifications/push-tokens/", requireAuth, (req, res) => {
  const result = registerUserPushToken(store, req.user.id, {
    token: req.body?.token,
    platform: req.body?.platform,
    device_name: req.body?.device_name,
  });
  if (!result.ok) {
    return res.status(400).json({ detail: result.error });
  }
  const prefs = getNotificationPreferences(req.user.id);
  return res.status(201).json({
    detail: "Appareil enregistré pour les notifications push.",
    ...getUserPushStatus(store, req.user.id, prefs),
  });
});

api.delete("/notifications/push-tokens/", requireAuth, (req, res) => {
  const token = req.body?.token || req.query?.token || "";
  const removed = removeUserPushToken(store, req.user.id, token);
  const prefs = getNotificationPreferences(req.user.id);
  return res.json({
    removed,
    ...getUserPushStatus(store, req.user.id, prefs),
  });
});

api.post("/notifications/push-tokens/test/", requireAuth, pushTestRateLimiter, async (req, res) => {
  const prefs = getNotificationPreferences(req.user.id);
  const entries = store.pushTokens.get(req.user.id) || [];
  if (!entries.length) {
    return res.status(400).json({
      detail: "Aucun appareil enregistré pour recevoir des notifications push.",
    });
  }
  const note = {
    id: createUuid(),
    user_id: req.user.id,
    notification_type: "account_security",
    title: "Test Mall Push",
    body: "Les notifications push fonctionnent correctement sur cet appareil.",
    link_path: "/notifications",
    is_read: false,
    created_at: new Date().toISOString(),
  };
  store.notifications.unshift(note);
  const unreadCount = store.notifications.filter((n) => n.user_id === req.user.id && !n.is_read).length;
  const delivery = await dispatchPushForNotification(
    store,
    note,
    { ...prefs, push_enabled: true },
    unreadCount
  );
  return res.json({
    detail:
      delivery?.sent > 0
        ? "Notification de test envoyée à votre appareil."
        : "Notification ajoutée à votre centre d'alertes (vérifiez la connexion Expo Push sur un appareil physique).",
    delivery,
  });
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
  const decision = String(req.body.decision || "").trim();
  const reason = String(req.body.reason || "").trim();
  if (!["under_review", "valid", "reject"].includes(decision)) {
    return res.status(400).json({ detail: "Décision de modération invalide." });
  }
  report.status = decision === "reject" ? "rejected" : decision;
  report.review_notes = reason;
  report.reviewed_by = req.user.username;
  report.reviewed_at = new Date().toISOString();

  const product = store.products.find((p) => p.id === report.product_id);
  if (decision === "valid" && product) {
    product.is_suspended = true;
    product.moderation_reason = reason || "Signalement confirmé par l'équipe de modération.";
    createNotification(
      product.seller_id,
      "listing_moderation",
      "Annonce suspendue suite à un signalement",
      `${product.title}${reason ? ` — ${reason}` : ""}`,
      `/produit/${product.id}`
    );
  }

  recordAdminAudit(req, {
    action: `product_report_${report.status}`,
    target_type: "report",
    target_id: report.id,
    target_label: product?.title || report.product_id,
    reason: reason || report.status,
  });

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
  if (["cancelled", "refunded"].includes(order.status)) {
    return res.status(400).json({ detail: "Impossible d'ouvrir un litige sur une commande annulée ou remboursée." });
  }
  const existingDispute = store.disputes.find(
    (d) => d.order_id === order.id && !["resolved", "rejected", "closed"].includes(d.status)
  );
  if (existingDispute) {
    return res.status(409).json({ detail: "Un litige est déjà en cours pour cette commande." });
  }
  const item = store.orderItems.find((i) => i.order_id === order.id);
  const sellerId = item?.seller_id || null;
  order.status = "disputed";
  const now = new Date().toISOString();
  const evidenceUrls = (Array.isArray(req.body.evidence_urls) ? req.body.evidence_urls : [])
    .slice(0, 10)
    .map((u) => sanitizeSafeMediaUrl(u))
    .filter(Boolean);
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

  const allowedStatuses = new Set([
    "open",
    "waiting_seller",
    "waiting_buyer",
    "under_review",
    "resolved",
    "rejected",
    "closed",
  ]);
  const nextStatus = String(req.body.status || dispute.status).trim();
  if (!allowedStatuses.has(nextStatus)) {
    return res.status(400).json({ detail: "Statut de litige invalide." });
  }
  const resolution = String(req.body.resolution || "").trim();
  if (["resolved", "rejected", "closed"].includes(nextStatus) && resolution.length < 3) {
    return res.status(400).json({ detail: "Saisissez une justification claire (min. 3 caractères)." });
  }

  dispute.status = nextStatus;
  dispute.resolution = resolution;
  dispute.review_notes = resolution;

  const order = store.orders.find((o) => o.id === dispute.order_id);
  const refundAction = String(req.body.refund_action || "").trim();
  if (refundAction === "full" && order) {
    dispute.refund_status = "refunded";
    dispute.refund_amount = order.total_amount;
    order.status = "refunded";
  } else if (refundAction === "partial" && order) {
    const partial = Number(req.body.refund_amount);
    if (!Number.isFinite(partial) || partial <= 0 || partial > Number(order.total_amount)) {
      return res.status(400).json({ detail: "Montant de remboursement partiel invalide." });
    }
    dispute.refund_status = "refunded";
    dispute.refund_amount = partial.toFixed(2);
    order.status = "refunded";
  } else if (nextStatus === "rejected" && order && order.status === "disputed") {
    order.status = "delivered";
  }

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

  for (const uid of [dispute.raised_by_id, dispute.seller_id].filter(Boolean)) {
    createNotification(
      uid,
      "dispute_update",
      `Décision sur le litige #${String(dispute.order_id).slice(0, 8)}`,
      dispute.resolution || `Statut : ${dispute.status}`,
      "/litiges"
    );
  }

  recordAdminAudit(req, {
    action: "dispute_review",
    target_type: "dispute",
    target_id: dispute.id,
    target_label: `Litige #${String(dispute.order_id).slice(0, 8)}`,
    reason: dispute.resolution || nextStatus,
    metadata: { status: nextStatus, refund_action: refundAction || "none" },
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
  const evidenceUrls = (Array.isArray(req.body.evidence_urls) ? req.body.evidence_urls : [])
    .map((u) => sanitizeSafeMediaUrl(u))
    .filter(Boolean);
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
  if (!dispute.appeal_allowed) {
    return res.status(403).json({ detail: "La contestation n'est pas autorisée pour ce litige." });
  }
  if (dispute.appeal_deadline && new Date(dispute.appeal_deadline).getTime() < Date.now()) {
    return res.status(400).json({ detail: "Le délai de contestation est dépassé." });
  }
  dispute.status = "under_review";
  dispute.appeal_allowed = false;
  const evidenceUrls = (Array.isArray(req.body.evidence_urls) ? req.body.evidence_urls : [])
    .slice(0, 10)
    .map((u) => sanitizeSafeMediaUrl(u))
    .filter(Boolean);
  dispute.messages.push({
    id: createUuid(),
    kind: "appeal",
    kind_display: "Contestation",
    author_username: req.user.username,
    body: String(req.body.body || "").trim().slice(0, 2000),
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
  const conv = store.conversations.find(
    (c) => c.id === msg.conversation_id && c.participant_ids.includes(req.user.id)
  );
  if (!conv) {
    return res.status(404).json({ detail: "Message introuvable." });
  }
  const report = {
    id: createUuid(),
    message_id: msg.id,
    reporter_id: req.user.id,
    reported_user_id: msg.sender_id,
    reason: String(req.body.reason || "inappropriate").trim().slice(0, 80),
    description: String(req.body.description || "").trim().slice(0, 1000),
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
  const allowedStatuses = new Set(["new", "under_review", "valid", "rejected", "closed"]);
  const nextStatus = String(req.body.status || report.status).trim();
  if (!allowedStatuses.has(nextStatus)) {
    return res.status(400).json({ detail: "Statut de signalement invalide." });
  }
  report.status = nextStatus;
  report.review_notes = String(req.body.review_notes || "").trim();

  if (req.body.delete_message) {
    const msg = store.messages.find((m) => m.id === report.message_id);
    if (msg) msg.is_deleted_for_all = true;
  }

  recordAdminAudit(req, {
    action: "message_report_review",
    target_type: "message_report",
    target_id: report.id,
    target_label: `Message #${String(report.message_id).slice(0, 8)}`,
    reason: report.review_notes || nextStatus,
    metadata: { status: nextStatus, deleted_message: Boolean(req.body.delete_message) },
  });

  return res.json(serializeMessageReport(store, report));
});

api.post("/moderation/accounts/:id/suspension/", requireStaff, (req, res) => {
  const target = store.users.find((u) => u.id === req.params.id);
  if (!target) return res.status(404).json({ detail: "Compte introuvable." });

  const suspend = Boolean(req.body.suspended);
  const reason = String(req.body.reason || "").trim();

  if (target.id === req.user.id && suspend) {
    return res.status(400).json({ detail: "Vous ne pouvez pas suspendre votre propre compte administrateur." });
  }
  if (target.is_staff && suspend) {
    return res.status(400).json({ detail: "Retirez d'abord les droits administrateur avant de suspendre ce compte." });
  }
  if (suspend && reason.length < 3) {
    return res.status(400).json({ detail: "Un motif de suspension (min. 3 caractères) est obligatoire." });
  }

  target.is_suspended = suspend;
  if (suspend) {
    target.suspension_reason = reason;
    target.suspended_at = new Date().toISOString();
    target.suspended_by = req.user.username;
    target.token_version = (target.token_version || 1) + 1;
    closeUserWebSockets(target.id);
  } else {
    target.suspension_reason = "";
    target.suspended_at = null;
    target.suspended_by = "";
    createNotification(
      target.id,
      "account_security",
      "Compte réactivé",
      reason || "Votre compte Mall a été réactivé par l'équipe de modération.",
      "/parametres"
    );
  }

  recordAdminAudit(req, {
    action: suspend ? "user_suspend" : "user_unsuspend",
    target_type: "user",
    target_id: target.id,
    target_label: `@${target.username}`,
    reason: reason || (suspend ? "Suspension" : "Réactivation"),
  });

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
  const allowedLevels = new Set(["level_2", "level_3", "level_4"]);
  const allowedTypes = new Set(["identity", "business", "address"]);
  const targetLevel = String(req.body.target_level || "level_2").trim();
  const verType = String(req.body.verification_type || "identity").trim();
  if (!allowedLevels.has(targetLevel)) {
    return res.status(400).json({ detail: "Niveau de vérification invalide." });
  }
  if (!allowedTypes.has(verType)) {
    return res.status(400).json({ detail: "Type de vérification invalide." });
  }
  const openCount = store.verificationRequests.filter(
    (r) => r.user_id === req.user.id && ["draft", "pending", "needs_more_info"].includes(r.status)
  ).length;
  if (openCount >= 5) {
    return res.status(429).json({ detail: "Vous avez déjà trop de demandes de vérification en cours." });
  }
  const item = {
    id: createUuid(),
    user_id: req.user.id,
    verification_type: verType,
    target_level: targetLevel,
    status: "draft",
    description: String(req.body.description || "").trim().slice(0, 1000),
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
  if (!["draft", "needs_more_info"].includes(verReq.status)) {
    return res.status(400).json({ detail: "Cette demande ne peut plus recevoir de justificatifs." });
  }
  if (!req.file || !req.file.buffer?.length) return res.status(400).json({ detail: "Fichier requis." });
  if (req.file.buffer.length > 10 * 1024 * 1024) {
    return res.status(400).json({ detail: "Le justificatif ne doit pas dépasser 10 Mo." });
  }
  const detectedMime = detectKycFileMime(req.file.buffer);
  if (!detectedMime) {
    return res.status(400).json({
      detail: "Format de justificatif non autorisé (PDF, JPEG, PNG, WebP, GIF, AVIF ou HEIC uniquement).",
    });
  }
  const reqDocCount = store.verificationDocuments.filter((d) => d.request_id === verReq.id).length;
  if (reqDocCount >= 5) {
    return res.status(400).json({ detail: "Maximum 5 justificatifs par demande." });
  }
  if (store.verificationDocuments.length >= 100) {
    return res.status(507).json({ detail: "Stockage temporaire de vérification saturé. Réessayez plus tard." });
  }

  const extMap = {
    "application/pdf": ".pdf",
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "image/gif": ".gif",
    "image/avif": ".avif",
    "image/heic": ".heic",
  };
  const safeBase = sanitizeAttachmentName(
    path.basename(req.file.originalname || "justificatif", path.extname(req.file.originalname || "")),
    "justificatif"
  ).slice(0, 64);

  const doc = {
    id: createUuid(),
    request_id: verReq.id,
    user_id: req.user.id,
    document_type: String(req.body.document_type || "identity").trim().slice(0, 40),
    description: String(req.body.description || "").trim().slice(0, 300),
    mimetype: detectedMime,
    originalname: `${safeBase}${extMap[detectedMime] || ""}`,
    buffer: req.file.buffer,
    file_size_mb: (req.file.buffer.length / (1024 * 1024)).toFixed(2),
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
  if (!["draft", "needs_more_info"].includes(verReq.status)) {
    return res.status(400).json({ detail: "Cette demande a déjà été soumise." });
  }
  const hasDoc = store.verificationDocuments.some((d) => d.request_id === verReq.id);
  if (!hasDoc) {
    return res.status(400).json({ detail: "Ajoutez au moins un justificatif avant de soumettre la demande." });
  }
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
  if (!["approve", "reject", "request_more_info"].includes(decision)) {
    return res.status(400).json({ detail: "Décision de vérification invalide." });
  }
  const cleanNotes = String(notes || "").trim();
  const cleanReject = String(rejection_reason || cleanNotes).trim();
  const cleanMsg = String(seller_message || cleanNotes).trim();

  if (decision === "reject" && cleanReject.length < 3) {
    return res.status(400).json({ detail: "Indiquez un motif de refus clair (min. 3 caractères)." });
  }
  if (decision === "request_more_info" && cleanMsg.length < 3) {
    return res.status(400).json({ detail: "Précisez les informations complémentaires attendues." });
  }

  verReq.reviewed_by = req.user.username;
  verReq.reviewed_at = new Date().toISOString();

  if (decision === "approve") {
    verReq.status = "approved";
    const alreadyGranted = store.certifications.some(
      (c) => c.user_id === verReq.user_id && c.level === verReq.target_level && c.is_active
    );
    if (!alreadyGranted) {
      store.certifications.push({
        id: createUuid(),
        user_id: verReq.user_id,
        level: verReq.target_level,
        is_active: true,
        expires_at: null,
        granted_at: new Date().toISOString(),
      });
    }
    createNotification(
      verReq.user_id,
      "verification",
      "Vérification vendeur approuvée",
      "Votre badge de certification est maintenant visible sur votre profil.",
      "/vendeur"
    );
  } else if (decision === "reject") {
    verReq.status = "rejected";
    verReq.rejection_reason = cleanReject;
    createNotification(
      verReq.user_id,
      "verification",
      "Demande de vérification refusée",
      cleanReject,
      "/vendeur"
    );
  } else {
    verReq.status = "needs_more_info";
    verReq.seller_message = cleanMsg;
    createNotification(
      verReq.user_id,
      "verification",
      "Informations complémentaires requises",
      cleanMsg,
      "/vendeur"
    );
  }

  recordAdminAudit(req, {
    action: `verification_${decision}`,
    target_type: "verification",
    target_id: verReq.id,
    target_label: `${verReq.target_level} (${verReq.verification_type})`,
    reason: cleanReject || cleanMsg || "Vérification approuvée",
  });

  return res.json(serializeVerificationRequest(store, verReq));
});

api.get("/seller-verification/documents/:id/download/", requireAuth, (req, res) => {
  const doc = store.verificationDocuments.find((d) => d.id === req.params.id);
  if (!doc) return res.status(404).json({ detail: "Document introuvable." });
  if (doc.user_id !== req.user.id && !req.user.is_staff) {
    return res.status(403).json({ detail: "Accès interdit." });
  }
  const safeName = sanitizeAttachmentName(doc.originalname, `justificatif-${doc.id}`);
  res.setHeader("Content-Type", doc.mimetype || "application/octet-stream");
  res.setHeader("Content-Disposition", `attachment; filename="${safeName}"`);
  res.setHeader("X-Content-Type-Options", "nosniff");
  return res.send(doc.buffer);
});

// --- Admin Back-Office Router ---
api.use(
  "/admin",
  createAdminRouter({
    store,
    createUuid,
    requireStaff,
    serializeProductList,
    serializeOrder,
    createNotification,
    closeUserWebSockets,
    recordAdminAudit,
  })
);

// --- Analytics ---
api.get("/analytics/stats/", requireStaff, (_req, res) => {
  const thirtyDaysAgo = Date.now() - 30 * 86400_000;
  const sellersWithListings = new Set(store.products.map((p) => p.seller_id));
  const sellerUsers = store.users.filter((u) => sellersWithListings.has(u.id));
  const ratePct = Number(store.platformSettings?.commission_rate_percent ?? 5);
  const byStatus = {};
  const gmvByCurrency = {};
  const commissionsByCurrency = {};
  for (const o of store.orders) {
    byStatus[o.status] = (byStatus[o.status] || 0) + 1;
    if (!["cancelled", "refunded"].includes(o.status)) {
      const amt = Number(o.total_amount || 0);
      gmvByCurrency[o.currency] = Number(((gmvByCurrency[o.currency] || 0) + amt).toFixed(2));
      commissionsByCurrency[o.currency] = Number(
        ((commissionsByCurrency[o.currency] || 0) + amt * (ratePct / 100)).toFixed(2)
      );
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
      commissions_by_currency: commissionsByCurrency,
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

// --- AI / Visual Assistants ---
api.get("/buyer-assistant/config/", (_req, res) => {
  return res.json({ enabled: isAiConfigured() || Boolean(process.env.BUYER_ASSISTANT_PROVIDER) });
});

api.post("/buyer-assistant/search/", aiSearchRateLimiter, async (req, res) => {
  const message = String(req.body?.message || "").trim().slice(0, 1000);
  if (!message) {
    return res.status(400).json({ detail: "Décrivez ce que vous recherchez." });
  }
  try {
    const result = await runBuyerAssistantSearch(store, {
      message,
      item_type: String(req.body?.item_type || "").trim(),
      max_price: req.body?.max_price,
      currency: String(req.body?.currency || "").trim(),
      city: String(req.body?.city || "").trim(),
    });
    if (Array.isArray(result?.results)) {
      result.results = result.results
        .map((item) => {
          const prod = store.products.find((p) => p.id === item.id);
          const sponsored = prod
            ? isProductBoosted(store, prod.id) || isSellerSponsored(store, prod.seller_id)
            : false;
          return { ...item, is_sponsored: Boolean(sponsored) };
        })
        .sort((a, b) => Number(Boolean(b.is_sponsored)) - Number(Boolean(a.is_sponsored)));
    }
    return res.json(result);
  } catch (err) {
    return res.status(err.statusCode || 502).json({
      detail: err.message || "L'assistant d'achat est momentanément indisponible.",
    });
  }
});

api.get("/visual-search/config/", (_req, res) => {
  return res.json({ enabled: isAiConfigured() || Boolean(process.env.VISUAL_SEARCH_PROVIDER) });
});

api.post("/visual-search/search/", requireAuth, aiSearchRateLimiter, upload.single("image"), async (req, res) => {
  if (!req.file?.buffer?.length) {
    return res.status(400).json({ detail: "Sélectionnez une image à analyser." });
  }
  const detectedMime = detectRasterImageMime(req.file.buffer);
  if (!detectedMime) {
    return res.status(400).json({ detail: "Format d'image invalide (JPEG, PNG, WebP, GIF, AVIF ou HEIC uniquement)." });
  }
  if (!req.user.is_staff) {
    const quota = checkVisualSearchQuota(store, req.user.id);
    if (!quota.allowed) {
      return res.status(403).json({
        code: "visual_search_quota_exceeded",
        detail: quota.detail,
        limit: quota.limit,
        used: quota.used,
      });
    }
  }
  try {
    const result = await runVisualSearch(store, {
      buffer: req.file.buffer,
      mimeType: detectedMime,
    });
    if (!req.user.is_staff) {
      consumeVisualSearch(store, req.user.id);
    }
    if (Array.isArray(result?.results)) {
      result.results = result.results
        .map((item) => {
          const prod = store.products.find((p) => p.id === item.id);
          const sponsored = prod
            ? isProductBoosted(store, prod.id) || isSellerSponsored(store, prod.seller_id)
            : false;
          return { ...item, is_sponsored: Boolean(sponsored) };
        })
        .sort((a, b) => Number(Boolean(b.is_sponsored)) - Number(Boolean(a.is_sponsored)));
    }
    return res.json(result);
  } catch (err) {
    return res.status(err.statusCode || 502).json({
      detail: err.message || "La recherche par photo est momentanément indisponible.",
    });
  }
});

api.get("/seller-assistant/config/", (_req, res) => {
  return res.json({ enabled: isAiConfigured() || Boolean(process.env.SELLER_ASSISTANT_PROVIDER) });
});

api.post("/seller-assistant/suggestions/", requireAuth, aiSearchRateLimiter, upload.array("images", 3), async (req, res) => {
  if (!req.user.is_staff) {
    const ent = checkSellerAiEntitlement(store, req.user.id);
    if (!ent.allowed) {
      return res.status(403).json({ code: "plan_upgrade_required", detail: ent.detail });
    }
  }
  const rawUrls = req.body?.image_urls;
  let imageUrls = [];
  if (Array.isArray(rawUrls)) {
    imageUrls = rawUrls;
  } else if (typeof rawUrls === "string" && rawUrls.trim()) {
    try {
      const parsed = JSON.parse(rawUrls);
      if (Array.isArray(parsed)) imageUrls = parsed;
    } catch {
      imageUrls = [rawUrls];
    }
  }
  const imageFiles = Array.isArray(req.files) ? req.files : [];
  const notes = String(req.body?.notes || "").trim();
  const title = String(req.body?.title || "").trim();
  const description = String(req.body?.description || "").trim();

  if (!imageFiles.length && !imageUrls.length && !notes && !title && !description) {
    return res.status(400).json({
      detail: "Ajoutez au moins une photo ou une courte description pour générer votre annonce.",
    });
  }

  try {
    const suggestions = await runSellerListingSuggestions(store, {
      imageFiles,
      imageUrls,
      notes,
      itemType: String(req.body?.item_type || "").trim(),
      title,
      description,
      categoryId: req.body?.category_id || null,
      currency: String(req.body?.currency || "").trim(),
      price: String(req.body?.price || "").trim(),
    });
    return res.json(suggestions);
  } catch (err) {
    return res.status(err.statusCode || 502).json({
      detail: err.message || "L'assistant d'annonce est momentanément indisponible.",
    });
  }
});

// --- Subscriptions, Boosts, Payment Webhooks & Admin ---
registerSubscriptionRoutes(api, { store, requireAuth, requireStaff, createNotification });
syncSubscriptionLifecycle(store, { createNotification });
setInterval(() => {
  syncSubscriptionLifecycle(store, { createNotification });
}, 60 * 60 * 1000).unref?.();

// Catch-all JSON 404 for unmatched API calls
api.use((_req, res) => {
  res.status(404).json({ detail: "Point d'accès API introuvable." });
});

// Gestionnaire d'erreurs API sans fuite de stack trace
api.use((err, _req, res, _next) => {
  const status = Number(err?.statusCode || err?.status) || 500;
  if (status >= 500) {
    console.error("[Mall API Error]", err?.message || err);
  }
  return res.status(status).json({
    detail: status >= 500 ? "Erreur interne du serveur." : err?.message || "Requête invalide.",
  });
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

  function countUserWsConnections(userId) {
    const uid = String(userId);
    let count = wsNegotiationUsers.get(uid)?.size || 0;
    for (const room of wsRooms.values()) {
      for (const ws of room) {
        if (String(ws.userId) === uid) count += 1;
      }
    }
    return count;
  }

  server.on("upgrade", (request, socket, head) => {
    const origin = request.headers.origin;
    if (origin && !isOriginAllowed(origin)) {
      socket.write("HTTP/1.1 403 Forbidden\r\n\r\n");
      socket.destroy();
      return;
    }

    const reqUrl = new URL(request.url, `http://${request.headers.host || "localhost"}`);

    if (/^\/ws\/negotiations\/?$/.test(reqUrl.pathname)) {
      const token = reqUrl.searchParams.get("token");
      const payload = verifyJwt(token);
      const wsUser = payload
        ? store.users.find((u) => u.id === payload.user_id && !u.is_suspended && u.is_active !== false)
        : null;
      if (
        !payload ||
        payload.token_type !== "access" ||
        !wsUser ||
        (payload.token_version || 1) !== (wsUser.token_version || 1)
      ) {
        socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
        socket.destroy();
        return;
      }
      if (countUserWsConnections(payload.user_id) >= 10) {
        socket.write("HTTP/1.1 429 Too Many Requests\r\n\r\n");
        socket.destroy();
        return;
      }
      wss.handleUpgrade(request, socket, head, (ws) => {
        const uid = String(payload.user_id);
        ws.userId = payload.user_id;
        if (!wsNegotiationUsers.has(uid)) wsNegotiationUsers.set(uid, new Set());
        wsNegotiationUsers.get(uid).add(ws);

        ws.on("close", () => {
          const room = wsNegotiationUsers.get(uid);
          if (room) {
            room.delete(ws);
            if (room.size === 0) wsNegotiationUsers.delete(uid);
          }
        });
      });
      return;
    }

    const match = reqUrl.pathname.match(/^\/ws\/messaging\/([^/]+)\/?$/);
    if (!match) {
      socket.destroy();
      return;
    }

    const conversationId = match[1];
    const token = reqUrl.searchParams.get("token");
    const payload = verifyJwt(token);
    const wsChatUser = payload
      ? store.users.find((u) => u.id === payload.user_id && !u.is_suspended && u.is_active !== false)
      : null;
    if (
      !payload ||
      payload.token_type !== "access" ||
      !wsChatUser ||
      (payload.token_version || 1) !== (wsChatUser.token_version || 1)
    ) {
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
    if (countUserWsConnections(payload.user_id) >= 10) {
      socket.write("HTTP/1.1 429 Too Many Requests\r\n\r\n");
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
