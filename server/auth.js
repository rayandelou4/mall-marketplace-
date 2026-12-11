import crypto from "node:crypto";
import { OAuth2Client } from "google-auth-library";

const JWT_SECRET = process.env.JWT_SECRET || crypto.randomBytes(32).toString("hex");
const googleOAuthClient = new OAuth2Client();

export function getAllowedGoogleClientIds() {
  return [
    process.env.GOOGLE_CLIENT_ID,
    process.env.VITE_GOOGLE_CLIENT_ID,
    process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID,
  ]
    .map((v) => String(v || "").trim())
    .filter(Boolean);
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
    if (payload.exp && payload.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export function issueTokens(user) {
  const tokenVersion = user.token_version || 1;
  return {
    access: signJwt(
      { user_id: user.id, username: user.username, token_type: "access", token_version: tokenVersion },
      3600
    ),
    refresh: signJwt(
      { user_id: user.id, username: user.username, token_type: "refresh", token_version: tokenVersion },
      7 * 86400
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

export function serializeUser(store, user, includePrivate = true) {
  if (!user) return null;
  const deliveryOptions = store.deliveryOptions
    .filter((opt) => opt.seller_id === user.id && opt.is_active)
    .map((opt) => ({
      id: opt.id,
      mode: opt.mode,
      fees: opt.fees,
      conditions: opt.conditions,
      estimated_delivery_days: opt.estimated_delivery_days,
    }));

  const base = {
    id: user.id,
    username: user.username,
    first_name: user.first_name || "",
    last_name: user.last_name || "",
    avatar_url: user.avatar_url || "",
    bio: user.bio || "",
    city: user.city || "",
    country: user.country || "",
    public_location_display: getPublicLocationDisplay(store, user),
    verification_badges: getVerificationBadges(store, user),
    delivery_options: deliveryOptions,
    seller_type: user.seller_type || "individual",
    seller_type_display: user.seller_type === "professional" ? "Commerçant professionnel" : "Particulier",
    shop_name: user.shop_name || "",
    shop_description: user.shop_description || "",
    shop_logo_url: user.shop_logo_url || "",
    shop_cover_url: user.shop_cover_url || "",
    average_rating: user.average_rating ?? "0.00",
    total_sales: user.total_sales ?? 0,
    total_purchases: user.total_purchases ?? 0,
    date_joined: user.date_joined,
    is_suspended: Boolean(user.is_suspended),
  };

  if (!includePrivate) return base;

  return {
    ...base,
    email: user.email,
    phone_number: user.phone_number || "",
    show_phone_on_listings: Boolean(user.show_phone_on_listings),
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
