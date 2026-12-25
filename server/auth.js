import crypto from "node:crypto";
import { OAuth2Client } from "google-auth-library";
import { DELIVERY_MODE_LABELS } from "./store.js";

const JWT_ISSUER = "mall-marketplace";
const JWT_AUDIENCE = "mall-api";

function resolveJwtSecret() {
  const configured = String(process.env.JWT_SECRET || "").trim();
  if (configured) {
    if (process.env.NODE_ENV === "production" && configured.length < 32) {
      throw new Error("JWT_SECRET doit contenir au moins 32 caractères en production.");
    }
    return configured;
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("JWT_SECRET est obligatoire en production.");
  }
  return crypto.randomBytes(32).toString("hex");
}

const JWT_SECRET = resolveJwtSecret();

export function deriveSubkey(purpose) {
  return crypto.createHmac("sha256", JWT_SECRET).update(`mall:${purpose}:v1`).digest("hex");
}

const googleOAuthClient = new OAuth2Client();

export function getGoogleClientConfig() {
  const webClientId = String(
    process.env.GOOGLE_CLIENT_ID ||
      process.env.VITE_GOOGLE_CLIENT_ID ||
      process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID ||
      ""
  ).trim();
  const iosClientId = String(
    process.env.GOOGLE_IOS_CLIENT_ID ||
      process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID ||
      ""
  ).trim();
  const androidClientId = String(
    process.env.GOOGLE_ANDROID_CLIENT_ID ||
      process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID ||
      ""
  ).trim();

  const allClientIds = Array.from(
    new Set(
      [
        webClientId,
        process.env.VITE_GOOGLE_CLIENT_ID,
        process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID,
        iosClientId,
        androidClientId,
      ]
        .map((v) => String(v || "").trim())
        .filter(Boolean)
    )
  );

  return {
    webClientId: webClientId || allClientIds[0] || "",
    iosClientId,
    androidClientId,
    allClientIds,
  };
}

export function getAllowedGoogleClientIds() {
  return getGoogleClientConfig().allClientIds;
}

export function getCloudinaryPublicConfig() {
  const cloudName = String(
    process.env.CLOUDINARY_CLOUD_NAME ||
      process.env.VITE_CLOUDINARY_CLOUD_NAME ||
      process.env.EXPO_PUBLIC_CLOUDINARY_CLOUD_NAME ||
      "f63hzbo5"
  ).trim();
  const uploadPreset = String(
    process.env.CLOUDINARY_UPLOAD_PRESET ||
      process.env.VITE_CLOUDINARY_UPLOAD_PRESET ||
      process.env.EXPO_PUBLIC_CLOUDINARY_UPLOAD_PRESET ||
      "easy_mall_unsigned"
  ).trim();
  return { cloudName, uploadPreset };
}

export async function verifyGoogleCredentials({ idToken, accessToken }) {
  const allowedAudiences = getAllowedGoogleClientIds();
  if (!allowedAudiences.length) {
    const err = new Error(
      "La connexion Google n'est pas encore configurée sur le serveur (GOOGLE_CLIENT_ID manquant)."
    );
    err.statusCode = 503;
    throw err;
  }

  if (idToken) {
    const ticket = await googleOAuthClient.verifyIdToken({
      idToken,
      audience: allowedAudiences,
    });
    const payload = ticket.getPayload();
    if (!payload?.email || !payload.email_verified) {
      const err = new Error("Compte Google non vérifié ou e-mail indisponible.");
      err.statusCode = 400;
      throw err;
    }
    return {
      sub: String(payload.sub || ""),
      email: String(payload.email).trim().toLowerCase(),
      given_name: String(payload.given_name || "").trim(),
      family_name: String(payload.family_name || "").trim(),
      picture: String(payload.picture || "").trim(),
    };
  }

  if (accessToken) {
    const tokenInfoRes = await fetch(
      `https://www.googleapis.com/oauth2/v3/tokeninfo?access_token=${encodeURIComponent(accessToken)}`,
      { signal: AbortSignal.timeout(8000) }
    );
    if (!tokenInfoRes.ok) {
      const err = new Error("Jeton Google invalide ou expiré.");
      err.statusCode = 401;
      throw err;
    }
    const tokenInfo = await tokenInfoRes.json();
    const tokenAud = String(tokenInfo.aud || tokenInfo.azp || "").trim();
    if (!tokenAud || !allowedAudiences.includes(tokenAud)) {
      const err = new Error("Ce jeton Google n'appartient pas à cette application.");
      err.statusCode = 401;
      throw err;
    }
    const isVerified = tokenInfo.email_verified === true || tokenInfo.email_verified === "true";
    if (!tokenInfo.email || !isVerified) {
      const err = new Error("L'adresse e-mail Google doit être vérifiée.");
      err.statusCode = 400;
      throw err;
    }

    let profile = {};
    try {
      const userInfoRes = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(8000),
      });
      if (userInfoRes.ok) profile = await userInfoRes.json();
    } catch {
      // Fallback safely to tokeninfo fields if userinfo fails
    }

    return {
      sub: String(profile.sub || tokenInfo.sub || ""),
      email: String(profile.email || tokenInfo.email).trim().toLowerCase(),
      given_name: String(profile.given_name || "").trim(),
      family_name: String(profile.family_name || "").trim(),
      picture: String(profile.picture || "").trim(),
    };
  }

  const err = new Error("Jeton d'authentification Google manquant.");
  err.statusCode = 400;
  throw err;
}

function base64UrlEncode(input) {
  return Buffer.from(input)
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

function base64UrlDecode(str) {
  const pad = str.length % 4 === 0 ? "" : "=".repeat(4 - (str.length % 4));
  const b64 = str.replace(/-/g, "+").replace(/_/g, "/") + pad;
  return Buffer.from(b64, "base64").toString("utf8");
}

export function signJwt(payload, expiresInSeconds) {
  const header = { alg: "HS256", typ: "JWT" };
  const now = Math.floor(Date.now() / 1000);
  const fullPayload = {
    ...payload,
    iss: JWT_ISSUER,
    aud: JWT_AUDIENCE,
    iat: now,
    exp: now + expiresInSeconds,
    jti: crypto.randomUUID(),
  };
  const encodedHeader = base64UrlEncode(JSON.stringify(header));
  const encodedPayload = base64UrlEncode(JSON.stringify(fullPayload));
  const signature = base64UrlEncode(
    crypto.createHmac("sha256", JWT_SECRET).update(`${encodedHeader}.${encodedPayload}`).digest()
  );
  return `${encodedHeader}.${encodedPayload}.${signature}`;
}

export function verifyJwt(token) {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [encodedHeader, encodedPayload, signature] = parts;
  let header;
  try {
    header = JSON.parse(base64UrlDecode(encodedHeader));
  } catch {
    return null;
  }
  if (!header || header.alg !== "HS256" || (header.typ && header.typ !== "JWT")) {
    return null;
  }
  const expected = base64UrlEncode(
    crypto.createHmac("sha256", JWT_SECRET).update(`${encodedHeader}.${encodedPayload}`).digest()
  );
  const sigBuf = Buffer.from(signature);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const payload = JSON.parse(base64UrlDecode(encodedPayload));
    if (!payload || typeof payload !== "object") return null;
    if (payload.iss !== JWT_ISSUER || payload.aud !== JWT_AUDIENCE) return null;
    if (!Number.isFinite(payload.exp) || payload.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export function issueTokens(user) {
  const tokenVersion = user.token_version || 1;
  const accessTtl = user.is_staff ? 1800 : 3600;
  const refreshTtl = user.is_staff ? 24 * 3600 : 7 * 86400;
  return {
    access: signJwt(
      { user_id: user.id, username: user.username, token_type: "access", token_version: tokenVersion },
      accessTtl
    ),
    refresh: signJwt(
      { user_id: user.id, username: user.username, token_type: "refresh", token_version: tokenVersion },
      refreshTtl
    ),
  };
}

export function getPublicLocationDisplay(store, user) {
  if (!user) return "";
  const loc = store.sellerLocations.get(user.id);
  const prefs = store.locationPreferences.get(user.id) || {
    show_country: true,
    show_admin_area: true,
    show_locality: true,
    show_public_note: false,
  };
  if (loc) {
    const country = store.countries.find((c) => c.id === loc.country_id);
    const area = store.areas.find((a) => a.id === loc.administrative_area_id);
    const locality = store.areas.find((a) => a.id === loc.locality_id);
    const parts = [];
    if (prefs.show_locality && locality && loc.precision === "locality") parts.push(locality.name);
    if (prefs.show_admin_area && area && ["province", "city", "locality"].includes(loc.precision)) parts.push(area.name);
    if (prefs.show_country && country) parts.push(country.name);
    if (prefs.show_public_note && loc.public_note) parts.push(loc.public_note);
    if (parts.length) return parts.join(", ");
  }
  return [user.city, user.country].filter(Boolean).join(", ");
}

export function getVerificationBadges(store, user) {
  if (!user) return [];
  const badges = [];
  if (user.is_email_verified) {
    badges.push({
      level: "level_1",
      label: "E-mail vérifié",
      meaning: "L’adresse e-mail a été confirmée.",
    });
  }
  const now = Date.now();
  const activeCerts = store.certifications.filter(
    (c) => c.user_id === user.id && c.is_active && (!c.expires_at || new Date(c.expires_at).getTime() > now)
  );
  for (const cert of activeCerts) {
    if (cert.level === "level_2") {
      badges.push({ level: "level_2", label: "Identité examinée", meaning: "Justificatif examiné en interne." });
    } else if (cert.level === "level_3") {
      badges.push({ level: "level_3", label: "Commerçant vérifié", meaning: "Preuves d’activité examinées." });
    }
  }
  return badges;
}

export const PROFILE_THEMES = new Set(["indigo", "emerald", "amber", "slate", "rose"]);
export const PROFILE_LAYOUTS = new Set(["grid", "editorial", "compact"]);

export function getDefaultProfileSections() {
  return {
    show_stats: true,
    show_bio: true,
    show_delivery: true,
    show_reviews: true,
  };
}

export function normalizeProfileSections(raw) {
  const defaults = getDefaultProfileSections();
  if (!raw || typeof raw !== "object") return defaults;
  return {
    show_stats: raw.show_stats !== undefined ? Boolean(raw.show_stats) : defaults.show_stats,
    show_bio: raw.show_bio !== undefined ? Boolean(raw.show_bio) : defaults.show_bio,
    show_delivery: raw.show_delivery !== undefined ? Boolean(raw.show_delivery) : defaults.show_delivery,
    show_reviews: raw.show_reviews !== undefined ? Boolean(raw.show_reviews) : defaults.show_reviews,
  };
}

export function sanitizeProfileLink(platform, rawValue) {
  const value = String(rawValue || "").trim();
  if (!value) return "";

  if (platform === "website") {
    const candidate = /^https?:\/\//i.test(value) ? value : `https://${value}`;
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return "";
      const host = parsed.hostname.toLowerCase();
      if (!host.includes(".") || host === "localhost" || host.startsWith("127.") || host.startsWith("10.")) {
        return "";
      }
      return parsed.toString().slice(0, 200);
    } catch {
      return "";
    }
  }

  const cleanHandleMatch = value.match(/^@?([a-zA-Z0-9._-]{1,60})$/);
  if (cleanHandleMatch) {
    const handle = cleanHandleMatch[1];
    if (platform === "instagram") return `https://www.instagram.com/${handle}`;
    if (platform === "facebook") return `https://www.facebook.com/${handle}`;
    if (platform === "tiktok") return `https://www.tiktok.com/@${handle}`;
  }

  const candidate = /^https?:\/\//i.test(value) ? value : `https://${value}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "https:") return "";
    const host = parsed.hostname.toLowerCase();
    const allowedHosts = {
      instagram: ["instagram.com", "www.instagram.com"],
      facebook: ["facebook.com", "www.facebook.com", "fb.com", "m.facebook.com"],
      tiktok: ["tiktok.com", "www.tiktok.com"],
    }[platform];
    if (!allowedHosts || !allowedHosts.includes(host)) return "";
    return parsed.toString().slice(0, 200);
  } catch {
    return "";
  }
}

export function normalizeProfileLinks(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  return {
    website: sanitizeProfileLink("website", src.website),
    instagram: sanitizeProfileLink("instagram", src.instagram),
    facebook: sanitizeProfileLink("facebook", src.facebook),
    tiktok: sanitizeProfileLink("tiktok", src.tiktok),
  };
}

export function normalizePhoneNumber(rawValue) {
  const raw = String(rawValue || "").trim();
  if (!raw) return "";
  const cleaned = raw.replace(/[^\d+()\s-]/g, "").replace(/\s+/g, " ").trim();
  const digits = cleaned.replace(/\D/g, "");
  // Reject bare dial-code prefixes without a subscriber number (e.g. "+243" alone)
  if (digits.length < 6) return "";
  return cleaned.slice(0, 32);
}

export function sanitizeShopEmail(rawValue) {
  const email = String(rawValue || "").trim().toLowerCase();
  if (!email) return "";
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) ? email.slice(0, 140) : "";
}

export const ALLOWED_SHOP_PAYMENT_METHODS = new Set([
  "Mobile Money",
  "Espèces à la livraison",
  "Carte bancaire",
  "Virement bancaire",
  "Paiement à la remise",
]);

export function normalizeShopPolicies(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  const methods = Array.isArray(src.payment_methods)
    ? Array.from(
        new Set(
          src.payment_methods
            .map((m) => String(m || "").trim())
            .filter((m) => ALLOWED_SHOP_PAYMENT_METHODS.has(m))
        )
      )
    : [];
  return {
    preparation_time: String(src.preparation_time || "").trim().slice(0, 120),
    return_policy: String(src.return_policy || "").trim().slice(0, 300),
    warranty_info: String(src.warranty_info || "").trim().slice(0, 300),
    payment_methods: methods,
    languages: String(src.languages || "").trim().slice(0, 100),
  };
}

export function serializeUser(store, user, includePrivate = true) {
  if (!user) return null;
  const deliveryOptions = store.deliveryOptions
    .filter((opt) => opt.seller_id === user.id && opt.is_active)
    .map((opt) => ({
      id: opt.id,
      mode: opt.mode,
      mode_label: DELIVERY_MODE_LABELS[opt.mode] || opt.mode,
      fees: opt.fees,
      conditions: opt.conditions,
      estimated_delivery_days: opt.estimated_delivery_days,
    }));

  const ownedProductIds = new Set(
    store.products
      .filter((p) => p.seller_id === user.id && p.status === "published" && !p.is_suspended)
      .map((p) => p.id)
  );
  const featuredIds = Array.isArray(user.profile_featured_ids)
    ? user.profile_featured_ids.filter((id) => ownedProductIds.has(id)).slice(0, 3)
    : [];
  const publicLocation = getPublicLocationDisplay(store, user);

  const isPro = user.seller_type === "professional";
  const normalizedPhone = normalizePhoneNumber(user.phone_number) || String(user.phone_number || "").trim();
  const normalizedShopWhatsapp = normalizePhoneNumber(user.shop_whatsapp);

  const base = {
    id: user.id,
    username: user.username,
    first_name: user.first_name || "",
    last_name: user.last_name || "",
    avatar_url: user.avatar_url || "",
    bio: user.bio || "",
    city: user.city || "",
    country: user.country || "",
    public_location_display: publicLocation,
    location_display: publicLocation,
    verification_badges: getVerificationBadges(store, user),
    delivery_options: deliveryOptions,
    delivery_modes: deliveryOptions.map((opt) => opt.mode_label),
    seller_type: user.seller_type || "individual",
    seller_type_display: isPro ? "Boutique professionnelle" : "Vendeur particulier",
    shop_name: user.shop_name || "",
    shop_category: isPro ? String(user.shop_category || "").trim() : "",
    shop_description: user.shop_description || "",
    shop_address: isPro ? String(user.shop_address || "").trim() : "",
    shop_email: isPro ? sanitizeShopEmail(user.shop_email) : "",
    shop_whatsapp: isPro ? normalizedShopWhatsapp : "",
    shop_rccm: isPro ? String(user.shop_rccm || "").trim() : "",
    shop_policies: isPro ? normalizeShopPolicies(user.shop_policies) : normalizeShopPolicies(null),
    shop_logo_url: user.shop_logo_url || "",
    shop_cover_url: user.shop_cover_url || "",
    show_phone_on_listings: Boolean(user.show_phone_on_listings),
    public_whatsapp:
      (isPro && normalizedShopWhatsapp) ||
      (user.show_phone_on_listings && normalizedPhone ? normalizedPhone : ""),
    profile_theme: PROFILE_THEMES.has(user.profile_theme) ? user.profile_theme : "indigo",
    profile_layout: PROFILE_LAYOUTS.has(user.profile_layout) ? user.profile_layout : "grid",
    profile_tagline: String(user.profile_tagline || "").trim().slice(0, 140),
    profile_hours: String(user.profile_hours || "").trim().slice(0, 100),
    profile_featured_ids: featuredIds,
    profile_sections: normalizeProfileSections(user.profile_sections),
    profile_links: normalizeProfileLinks(user.profile_links),
    average_rating: user.average_rating ?? "0.00",
    total_sales: user.total_sales ?? 0,
    total_purchases: user.total_purchases ?? 0,
    total_listings_count: ownedProductIds.size,
    date_joined: user.date_joined,
    is_suspended: Boolean(user.is_suspended),
  };

  if (!includePrivate) return base;

  return {
    ...base,
    email: user.email,
    phone_number: normalizedPhone,
    theme_preference: user.theme_preference || "light",
    is_staff: Boolean(user.is_staff),
    is_email_verified: Boolean(user.is_email_verified),
    is_fully_verified: Boolean(user.is_email_verified),
    has_password: user.has_password !== false,
  };
}

export function extractBearerToken(req) {
  const header = req.headers.authorization || "";
  if (header.startsWith("Bearer ")) return header.slice(7).trim();
  return null;
}

export function attachAuth(store) {
  return (req, _res, next) => {
    const token = extractBearerToken(req);
    if (token) {
      const payload = verifyJwt(token);
      if (payload && payload.token_type === "access") {
        const user = store.users.find((u) => u.id === payload.user_id && u.is_active !== false);
        const currentVersion = user ? user.token_version || 1 : 0;
        const tokenVersion = payload.token_version || 1;
        if (user && !user.is_suspended && tokenVersion === currentVersion) {
          req.user = user;
        }
      }
    }
    next();
  };
}

export function requireAuth(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ detail: "Authentification requise." });
  }
  return next();
}

export function requireStaff(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ detail: "Authentification requise." });
  }
  if (!req.user.is_staff || req.user.is_suspended || req.user.is_active === false) {
    return res.status(403).json({ detail: "Accès réservé à l'équipe d'administration." });
  }
  return next();
}
