import crypto from "node:crypto";
import { getPaymentProvider, isSimulationAllowed } from "./paymentProviders.js";

const GRACE_PERIOD_MS = 3 * 24 * 60 * 60 * 1000; // 3 jours de grâce
const MONTHLY_MS = 30 * 24 * 60 * 60 * 1000;
const QUARTERLY_MS = 90 * 24 * 60 * 60 * 1000;
const REMINDER_DAYS = [7, 3, 1];

export function getMonthKey(date = new Date()) {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

export function createDefaultSubscriptionData() {
  const now = new Date().toISOString();
  const plans = [
    {
      code: "free",
      name: "Gratuit",
      subtitle: "Particulier",
      tagline: "L'essentiel pour acheter, vendre et discuter simplement.",
      sort_order: 0,
      is_active: true,
      price_usd_monthly: 0,
      price_usd_quarterly: 0,
      price_cdf_monthly: 0,
      price_cdf_quarterly: 0,
      google_product_id_monthly: "",
      google_product_id_quarterly: "",
      apple_product_id_monthly: "",
      apple_product_id_quarterly: "",
      max_active_listings: 5,
      max_photos_per_listing: 3,
      max_visual_searches_per_month: 5,
      included_boosts_per_month: 0,
      features: {
        messaging: true,
        negotiations: true,
        cart: true,
        favorites: true,
        order_tracking: true,
        basic_buyer_assistant: true,
        simple_profile: true,
        seller_ai_unlimited: false,
        promo_codes: false,
        multi_variants_stock_history: false,
        custom_storefront: false,
        advanced_analytics: false,
        priority_verification: false,
        full_shop_profile: false,
        multi_city_delivery_rules: false,
        ai_priority_sponsored: false,
        pro_badge: false,
        certified_after_kyc: false,
        stats_export: false,
        priority_support_disputes: false,
        promo_video: false,
      },
      highlights: [
        "5 annonces actives, 3 photos par annonce",
        "Messagerie, négociations, panier, favoris et suivi",
        "5 recherches par photo / mois et assistant IA de base",
        "Profil public simple, sans promotions",
      ],
      updated_at: now,
    },
    {
      code: "plus",
      name: "Mall Plus",
      subtitle: "Vendeur / Prestataire",
      tagline: "Développez vos ventes avec l'IA, les promos et les statistiques.",
      sort_order: 1,
      is_active: true,
      price_usd_monthly: 9.99,
      price_usd_quarterly: 26.99,
      price_cdf_monthly: 28000,
      price_cdf_quarterly: 75000,
      google_product_id_monthly: "mall_plus_monthly",
      google_product_id_quarterly: "mall_plus_quarterly",
      apple_product_id_monthly: "cd.mall.mobile.plus.monthly",
      apple_product_id_quarterly: "cd.mall.mobile.plus.quarterly",
      max_active_listings: 50,
      max_photos_per_listing: 5,
      max_visual_searches_per_month: -1,
      included_boosts_per_month: 2,
      features: {
        messaging: true,
        negotiations: true,
        cart: true,
        favorites: true,
        order_tracking: true,
        basic_buyer_assistant: true,
        simple_profile: true,
        seller_ai_unlimited: true,
        promo_codes: true,
        multi_variants_stock_history: true,
        custom_storefront: true,
        advanced_analytics: true,
        priority_verification: true,
        full_shop_profile: false,
        multi_city_delivery_rules: false,
        ai_priority_sponsored: false,
        pro_badge: false,
        certified_after_kyc: false,
        stats_export: false,
        priority_support_disputes: false,
        promo_video: false,
      },
      highlights: [
        "50 annonces actives, 5 photos par annonce",
        "Aide IA illimitée à la rédaction d'annonces",
        "Codes promo (%, montant fixe, prix soldé)",
        "Variantes multiples & historique de stock complet",
        "Vitrine personnalisable (thème, mise en page, logo, bannière)",
        "Statistiques complètes & vérification vendeur prioritaire",
        "2 boosts inclus par mois (non reportables)",
      ],
      updated_at: now,
    },
    {
      code: "premium",
      name: "Mall Premium",
      subtitle: "Entreprises",
      tagline: "Visibilité maximale, annonces illimitées et outils professionnels.",
      sort_order: 2,
      is_active: true,
      price_usd_monthly: 24.99,
      price_usd_quarterly: 67.99,
      price_cdf_monthly: 70000,
      price_cdf_quarterly: 190000,
      google_product_id_monthly: "mall_premium_monthly",
      google_product_id_quarterly: "mall_premium_quarterly",
      apple_product_id_monthly: "cd.mall.mobile.premium.monthly",
      apple_product_id_quarterly: "cd.mall.mobile.premium.quarterly",
      max_active_listings: -1,
      max_photos_per_listing: 10,
      max_visual_searches_per_month: -1,
      included_boosts_per_month: 10,
      features: {
        messaging: true,
        negotiations: true,
        cart: true,
        favorites: true,
        order_tracking: true,
        basic_buyer_assistant: true,
        simple_profile: true,
        seller_ai_unlimited: true,
        promo_codes: true,
        multi_variants_stock_history: true,
        custom_storefront: true,
        advanced_analytics: true,
        priority_verification: true,
        full_shop_profile: true,
        multi_city_delivery_rules: true,
        ai_priority_sponsored: true,
        pro_badge: true,
        certified_after_kyc: true,
        stats_export: true,
        priority_support_disputes: true,
        promo_video: true,
      },
      highlights: [
        "Tout Mall Plus avec annonces illimitées",
        "Horaires, adresse, politiques, réseaux & WhatsApp",
        "Points de retrait et règles de livraison par ville",
        "Priorité assistant IA & recherche visuelle « Sponsorisé »",
        "Badge « Boutique Pro » (certifiée après vérification)",
        "10 boosts inclus / mois & export des statistiques",
        "Support et médiation de litiges prioritaires",
        "Vidéo publicitaire sur le profil (bientôt disponible)",
      ],
      updated_at: now,
    },
  ];

  const addons = [
    {
      code: "boost_24h",
      name: "Boost 24 h",
      description: "Propulse une annonce en tête de catégorie et dans « Populaires » pendant 24 heures.",
      addon_type: "consumable_boost",
      duration_hours: 24,
      is_enabled: true,
      price_usd: 1.99,
      price_cdf: 5500,
      google_product_id: "mall_boost_24h",
      apple_product_id: "cd.mall.mobile.boost.24h",
      features: { boost_hours: 24 },
      updated_at: now,
    },
    {
      code: "boost_7d",
      name: "Boost 7 jours",
      description: "Maintient une annonce en tête de catégorie et dans « Populaires » pendant 7 jours.",
      addon_type: "consumable_boost",
      duration_hours: 168,
      is_enabled: true,
      price_usd: 5.99,
      price_cdf: 16500,
      google_product_id: "mall_boost_7d",
      apple_product_id: "cd.mall.mobile.boost.7d",
      features: { boost_hours: 168 },
      updated_at: now,
    },
    {
      code: "buyer_plus",
      name: "Mall+ Acheteur",
      description: "Recherches photo et assistant IA illimités, alertes prix & nouveautés, médiation prioritaire.",
      addon_type: "recurring_addon",
      duration_hours: null,
      is_enabled: false, // désactivé par défaut comme demandé
      price_usd: 2.99,
      price_cdf: 8500,
      google_product_id: "mall_buyer_plus_monthly",
      apple_product_id: "cd.mall.mobile.buyerplus.monthly",
      features: {
        unlimited_visual_search: true,
        unlimited_buyer_assistant: true,
        price_and_new_alerts: true,
        priority_mediation: true,
      },
      updated_at: now,
    },
  ];

  const channels = [
    { code: "mobile_money", label: "Mobile Money (M-Pesa, Orange Money, Airtel Money)", platform: "web", is_enabled: true, updated_at: now },
    { code: "google_play", label: "Google Play Billing", platform: "android", is_enabled: true, updated_at: now },
    { code: "apple_iap", label: "Achats intégrés Apple", platform: "ios", is_enabled: true, updated_at: now },
    { code: "simulation", label: "Simulation (Test interne)", platform: "all", is_enabled: isSimulationAllowed(), updated_at: now },
    { code: "manual", label: "Activation manuelle (Admin)", platform: "admin", is_enabled: true, updated_at: now },
  ];

  const poster = {
    id: "default-poster",
    title: "Passez au niveau supérieur avec Mall Plus & Premium",
    subtitle: "Boostez vos annonces, profitez de l'IA illimitée, des codes promo et de votre vitrine professionnelle.",
    cta_label: "Voir les formules",
    image_url: "/logo.png",
    starts_at: null,
    ends_at: null,
    is_published: true,
    updated_at: now,
  };

  return {
    subscriptionPlans: plans,
    subscriptionAddons: addons,
    paymentChannels: channels,
    userSubscriptions: [],
    subscriptionTransactions: [],
    subscriptionWebhookEvents: new Map(),
    subscriptionUsageCounters: new Map(), // `${userId}:${YYYY-MM}` -> { visual_searches_used, boosts_used, seller_ai_used }
    subscriptionAddonCredits: new Map(), // userId -> { boost_24h: number, boost_7d: number }
    listingBoosts: [],
    subscriptionPoster: poster,
    subscriptionAuditLogs: [],
  };
}

export function initSubscriptionStore(store) {
  const defaults = createDefaultSubscriptionData();
  for (const [key, value] of Object.entries(defaults)) {
    if (store[key] === undefined) store[key] = value;
  }
}

function recordSubAudit(store, { actor, targetType, targetId, action, before, after, reason = "" }) {
  const entry = {
    id: crypto.randomUUID(),
    actor_id: actor?.id || null,
    actor_username: actor?.username || "system",
    target_type: targetType,
    target_id: String(targetId || ""),
    action,
    before: before ? structuredClone(before) : null,
    after: after ? structuredClone(after) : null,
    reason: String(reason || "").trim(),
    created_at: new Date().toISOString(),
  };
  store.subscriptionAuditLogs.unshift(entry);
  if (store.adminAuditLogs) {
    store.adminAuditLogs.unshift({
      id: entry.id,
      actor_id: entry.actor_id,
      actor_username: entry.actor_username,
      action: `subscription_${action}`,
      target_type: targetType,
      target_id: entry.target_id,
      target_label: `${targetType} (${entry.target_id})`,
      reason: entry.reason,
      created_at: entry.created_at,
    });
  }
  return entry;
}

function getUsageBucket(store, userId, monthKey = getMonthKey()) {
  const key = `${userId}:${monthKey}`;
  if (!store.subscriptionUsageCounters.has(key)) {
    store.subscriptionUsageCounters.set(key, {
      user_id: userId,
      month_key: monthKey,
      visual_searches_used: 0,
      boosts_used: 0,
      seller_ai_used: 0,
    });
  }
  return store.subscriptionUsageCounters.get(key);
}

function getAddonCredits(store, userId) {
  if (!store.subscriptionAddonCredits.has(userId)) {
    store.subscriptionAddonCredits.set(userId, { boost_24h: 0, boost_7d: 0 });
  }
  return store.subscriptionAddonCredits.get(userId);
}

export function getPlanByCode(store, code) {
  return store.subscriptionPlans.find((p) => p.code === code) || store.subscriptionPlans.find((p) => p.code === "free");
}

export function getActiveUserSubscription(store, userId) {
  if (!userId) return null;
  const now = Date.now();
  const candidates = store.userSubscriptions.filter(
    (s) => s.user_id === userId && (s.status === "active" || s.status === "grace")
  );
  // Prioriser la formule active la plus récente dont la grâce n'est pas dépassée
  return (
    candidates
      .filter((s) => {
        if (!s.current_period_end) return true;
        const endMs = new Date(s.current_period_end).getTime();
        const graceMs = s.grace_period_end ? new Date(s.grace_period_end).getTime() : endMs + GRACE_PERIOD_MS;
        return graceMs > now;
      })
      .sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime())[0] || null
  );
}

export function hasActiveBuyerPlus(store, userId) {
  if (!userId) return false;
  const now = Date.now();
  return store.userSubscriptions.some(
    (s) =>
      s.user_id === userId &&
      s.plan_code === "buyer_plus" &&
      (s.status === "active" || s.status === "grace") &&
      (!s.current_period_end || new Date(s.grace_period_end || s.current_period_end).getTime() > now)
  );
}

export function getEffectivePlan(store, userId) {
  const sub = getActiveUserSubscription(store, userId);
  const freePlan = getPlanByCode(store, "free");
  if (!sub || sub.plan_code === "free" || sub.plan_code === "buyer_plus") {
    return { plan: freePlan, subscription: null, isGrace: false };
  }
  const plan = getPlanByCode(store, sub.plan_code);
  const quotas = sub.quotas_snapshot && Object.keys(sub.quotas_snapshot).length
    ? {
        ...plan,
        max_active_listings: sub.quotas_snapshot.max_active_listings ?? plan.max_active_listings,
        max_photos_per_listing: sub.quotas_snapshot.max_photos_per_listing ?? plan.max_photos_per_listing,
        max_visual_searches_per_month: sub.quotas_snapshot.max_visual_searches_per_month ?? plan.max_visual_searches_per_month,
        included_boosts_per_month: sub.quotas_snapshot.included_boosts_per_month ?? plan.included_boosts_per_month,
      }
    : plan;
  return {
    plan: quotas,
    subscription: sub,
    isGrace: sub.status === "grace",
  };
}

/**
 * Masque (sans JAMAIS supprimer) les annonces au-delà du quota actif d'un utilisateur,
 * et réaffiche les annonces masquées si le quota redevient suffisant.
 */
export function enforceListingVisibilityForUser(store, userId) {
  const { plan } = getEffectivePlan(store, userId);
  const maxActive = Number(plan.max_active_listings);
  const published = store.products
    .filter((p) => p.seller_id === userId && p.status === "published" && !p.is_suspended)
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

  let hiddenCount = 0;
  let restoredCount = 0;

  published.forEach((product, idx) => {
    const allowed = maxActive < 0 || idx < maxActive;
    if (!allowed && !product.hidden_by_quota) {
      product.hidden_by_quota = true;
      hiddenCount += 1;
    } else if (allowed && product.hidden_by_quota) {
      product.hidden_by_quota = false;
      restoredCount += 1;
    }
  });

  return { hiddenCount, restoredCount };
}

export function isProductBoosted(store, productId) {
  const now = Date.now();
  return store.listingBoosts.some(
    (b) => b.product_id === productId && b.is_active && new Date(b.ends_at).getTime() > now
  );
}

export function isSellerSponsored(store, sellerId) {
  const { plan } = getEffectivePlan(store, sellerId);
  return Boolean(plan?.features?.ai_priority_sponsored);
}

export function getSellerBadgeMeta(store, sellerId) {
  const { plan } = getEffectivePlan(store, sellerId);
  const isVerified = store.certifications.some((c) => c.user_id === sellerId && c.is_active);
  if (plan?.code === "premium") {
    return {
      plan_code: "premium",
      badge_label: isVerified ? "Boutique Pro certifiée" : "Boutique Pro",
      is_verified: isVerified,
      is_sponsored: true,
    };
  }
  if (plan?.code === "plus") {
    return {
      plan_code: "plus",
      badge_label: "Mall Plus",
      is_verified: isVerified,
      is_sponsored: false,
    };
  }
  return {
    plan_code: "free",
    badge_label: null,
    is_verified: isVerified,
    is_sponsored: false,
  };
}

export function checkListingPublishQuota(store, userId, { isNew = true, currentProductId = null, targetStatus = "published" } = {}) {
  if (targetStatus !== "published") return { allowed: true };
  const { plan } = getEffectivePlan(store, userId);
  const limit = Number(plan.max_active_listings);
  if (limit < 0) return { allowed: true, limit: -1, used: 0 };

  const activeCount = store.products.filter(
    (p) =>
      p.seller_id === userId &&
      p.status === "published" &&
      !p.hidden_by_quota &&
      !p.is_suspended &&
      (isNew || p.id !== currentProductId)
  ).length;

  if (activeCount >= limit) {
    return {
      allowed: false,
      limit,
      used: activeCount,
      detail: `Limite atteinte : votre formule ${plan.name} autorise ${limit} annonces actives. Passez à une formule supérieure pour publier davantage.`,
    };
  }
  return { allowed: true, limit, used: activeCount };
}

export function checkPhotoQuota(store, userId, photosCount) {
  const { plan } = getEffectivePlan(store, userId);
  const limit = Number(plan.max_photos_per_listing);
  if (limit >= 0 && photosCount > limit) {
    return {
      allowed: false,
      limit,
      detail: `Votre formule ${plan.name} autorise jusqu'à ${limit} photos par annonce.`,
    };
  }
  return { allowed: true, limit };
}

export function checkPromoEntitlement(store, userId) {
  const { plan } = getEffectivePlan(store, userId);
  if (!plan?.features?.promo_codes) {
    return {
      allowed: false,
      detail: "Les codes et règles promotionnelles sont réservés aux formules Mall Plus et Mall Premium.",
    };
  }
  return { allowed: true };
}

export function checkVisualSearchQuota(store, userId) {
  if (!userId) return { allowed: true, guest: true };
  const buyerPlus = hasActiveBuyerPlus(store, userId);
  const { plan } = getEffectivePlan(store, userId);
  const limit = buyerPlus ? -1 : Number(plan.max_visual_searches_per_month);
  if (limit < 0) return { allowed: true, limit: -1 };
  const bucket = getUsageBucket(store, userId);
  if (bucket.visual_searches_used >= limit) {
    return {
      allowed: false,
      limit,
      used: bucket.visual_searches_used,
      detail: `Vous avez atteint vos ${limit} recherches par photo ce mois-ci avec la formule ${plan.name}.`,
    };
  }
  return { allowed: true, limit, used: bucket.visual_searches_used };
}

export function consumeVisualSearch(store, userId) {
  if (!userId) return;
  const bucket = getUsageBucket(store, userId);
  bucket.visual_searches_used += 1;
}

export function checkSellerAiEntitlement(store, userId) {
  const { plan } = getEffectivePlan(store, userId);
  if (!plan?.features?.seller_ai_unlimited) {
    return {
      allowed: false,
      detail: "L'aide IA à la rédaction d'annonces est incluse à partir de la formule Mall Plus.",
    };
  }
  return { allowed: true };
}

/**
 * Synchronise le cycle de vie :
 *   - Rappels Mobile Money à J-7, J-3 et J-1
 *   - Entrée en délai de grâce (3 jours) après échéance
 *   - Expiration -> retour au Gratuit + masquage des annonces hors quota (jamais supprimées)
 *   - Désactivation des boosts expirés
 */
export function syncSubscriptionLifecycle(store, { createNotification, nowMs = Date.now() } = {}) {
  let remindersSent = 0;
  let movedToGrace = 0;
  let expiredCount = 0;

  for (const boost of store.listingBoosts) {
    if (boost.is_active && new Date(boost.ends_at).getTime() <= nowMs) {
      boost.is_active = false;
    }
  }

  for (const sub of store.userSubscriptions) {
    if (!sub.current_period_end || sub.status === "expired" || sub.status === "refunded") continue;
    const endMs = new Date(sub.current_period_end).getTime();
    const graceMs = sub.grace_period_end ? new Date(sub.grace_period_end).getTime() : endMs + GRACE_PERIOD_MS;
    const remainingDays = Math.ceil((endMs - nowMs) / (24 * 60 * 60 * 1000));

    // Rappels Mobile Money (sans prélèvement automatique) à J-7, J-3, J-1
    if (sub.status === "active" && (sub.channel === "mobile_money" || !sub.auto_renew)) {
      if (!Array.isArray(sub.reminders_sent)) sub.reminders_sent = [];
      for (const day of REMINDER_DAYS) {
        const key = `J-${day}:${sub.current_period_end.slice(0, 10)}`;
        if (remainingDays <= day && remainingDays > 0 && !sub.reminders_sent.includes(key)) {
          sub.reminders_sent.push(key);
          remindersSent += 1;
          createNotification?.(
            sub.user_id,
            "subscription_reminder",
            `Renouvellement Mall dans ${day} jour${day > 1 ? "s" : ""}`,
            `Votre formule expire le ${sub.current_period_end.slice(0, 10)}. Renouvelez pour conserver vos avantages.`,
            "/abonnements"
          );
        }
      }
    }

    // Passage en délai de grâce (3 jours)
    if (sub.status === "active" && nowMs >= endMs && nowMs < graceMs) {
      sub.status = "grace";
      sub.grace_period_end = new Date(graceMs).toISOString();
      sub.updated_at = new Date(nowMs).toISOString();
      movedToGrace += 1;
      createNotification?.(
        sub.user_id,
        "subscription_grace",
        "Délai de grâce de 3 jours actif",
        "Votre abonnement est arrivé à échéance. Vous avez 3 jours pour renouveler avant le retour au Gratuit.",
        "/abonnements"
      );
    }

    // Expiration définitive -> retour au Gratuit + masquage des annonces au-delà du quota
    if ((sub.status === "active" || sub.status === "grace" || sub.status === "cancelled") && nowMs >= graceMs) {
      sub.status = "expired";
      sub.updated_at = new Date(nowMs).toISOString();
      expiredCount += 1;
      const visibility = enforceListingVisibilityForUser(store, sub.user_id);
      createNotification?.(
        sub.user_id,
        "subscription_expired",
        "Abonnement expiré — retour au Gratuit",
        visibility.hiddenCount > 0
          ? `${visibility.hiddenCount} annonce(s) au-delà du quota ont été masquées (jamais supprimées).`
          : "Votre compte est revenu à la formule Gratuit.",
        "/abonnements"
      );
    }
  }

  return { remindersSent, movedToGrace, expiredCount };
}

function resolvePrice(plan, cycle, currency) {
  const cur = String(currency || "USD").toUpperCase() === "CDF" ? "CDF" : "USD";
  const isQuarterly = cycle === "quarterly";
  const amount =
    cur === "CDF"
      ? isQuarterly
        ? Number(plan.price_cdf_quarterly)
        : Number(plan.price_cdf_monthly)
      : isQuarterly
      ? Number(plan.price_usd_quarterly)
      : Number(plan.price_usd_monthly);
  return { amount, currency: cur };
}

function getUserSubscriptionSummary(store, userId) {
  const { plan, subscription, isGrace } = getEffectivePlan(store, userId);
  const bucket = getUsageBucket(store, userId);
  const credits = getAddonCredits(store, userId);
  const activeListingsCount = store.products.filter(
    (p) => p.seller_id === userId && p.status === "published" && !p.hidden_by_quota && !p.is_suspended
  ).length;
  const hiddenByQuotaCount = store.products.filter(
    (p) => p.seller_id === userId && p.hidden_by_quota
  ).length;

  const includedBoosts = Math.max(0, Number(plan.included_boosts_per_month || 0));
  const boostsRemaining = Math.max(0, includedBoosts - bucket.boosts_used);
  const buyerPlusActive = hasActiveBuyerPlus(store, userId);
  const maxVisual = buyerPlusActive ? -1 : Number(plan.max_visual_searches_per_month);
  const visualRemaining = maxVisual < 0 ? -1 : Math.max(0, maxVisual - bucket.visual_searches_used);

  return {
    effective_plan: plan,
    subscription,
    is_grace: isGrace,
    buyer_plus_active: buyerPlusActive,
    quotas: {
      active_listings_used: activeListingsCount,
      active_listings_limit: Number(plan.max_active_listings),
      active_listings_remaining:
        Number(plan.max_active_listings) < 0
          ? -1
          : Math.max(0, Number(plan.max_active_listings) - activeListingsCount),
      hidden_by_quota_count: hiddenByQuotaCount,
      photos_per_listing_limit: Number(plan.max_photos_per_listing),
      visual_searches_used: bucket.visual_searches_used,
      visual_searches_limit: maxVisual,
      visual_searches_remaining: visualRemaining,
      included_boosts_per_month: includedBoosts,
      boosts_used_this_month: bucket.boosts_used,
      boosts_remaining_this_month: boostsRemaining,
      addon_boost_credits: credits,
    },
    active_boosts: store.listingBoosts.filter((b) => b.seller_id === userId && b.is_active),
    transactions: store.subscriptionTransactions
      .filter((tx) => tx.user_id === userId)
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()),
  };
}

/**
 * Applique de façon idempotente la transition d'une transaction (réussi, échoué, grâce, expiré, remboursé)
 */
export function applyTransactionOutcome(store, tx, outcome, { createNotification, reason = "", providerRef = "" } = {}) {
  const now = new Date();
  const nowIso = now.toISOString();
  const allowed = new Set(["pending", "succeeded", "failed", "expired", "refunded", "cancelled", "grace"]);
  if (!allowed.has(outcome)) {
    throw new Error(`Statut de transaction inconnu : ${outcome}`);
  }

  if (outcome === "cancelled" && tx.subscription_id) {
    const sub = store.userSubscriptions.find((s) => s.id === tx.subscription_id);
    if (sub) {
      sub.auto_renew = false;
      sub.cancelled_at = nowIso;
      sub.updated_at = nowIso;
    }
    return { transaction: tx, subscription: sub || null };
  }

  if (outcome === "grace" && tx.subscription_id) {
    const sub = store.userSubscriptions.find((s) => s.id === tx.subscription_id);
    if (sub) {
      sub.status = "grace";
      sub.grace_period_end = new Date(now.getTime() + GRACE_PERIOD_MS).toISOString();
      sub.updated_at = nowIso;
    }
    return { transaction: tx, subscription: sub || null };
  }

  tx.status = outcome;
  tx.updated_at = nowIso;
  if (reason) tx.reason = reason;
  if (providerRef) tx.provider_reference = providerRef;

  if (outcome === "succeeded") {
    if (tx.item_type === "addon" && (tx.item_code === "boost_24h" || tx.item_code === "boost_7d")) {
      const credits = getAddonCredits(store, tx.user_id);
      credits[tx.item_code] = (credits[tx.item_code] || 0) + 1;
      tx.acknowledged = true;
      createNotification?.(
        tx.user_id,
        "boost_credit_added",
        "Crédit Boost ajouté",
        `Votre crédit ${tx.item_code === "boost_24h" ? "Boost 24 h" : "Boost 7 jours"} est prêt à activer sur une annonce.`,
        "/vendeur"
      );
      return { transaction: tx, subscription: null };
    }

    const plan = getPlanByCode(store, tx.item_code);
    const periodMs = tx.billing_cycle === "quarterly" ? QUARTERLY_MS : MONTHLY_MS;
    const periodStart = now;
    const periodEnd = new Date(now.getTime() + periodMs);
    const graceEnd = new Date(periodEnd.getTime() + GRACE_PERIOD_MS);

    // Expirer l'ancien abonnement payant du même utilisateur si changement de formule
    if (tx.item_code !== "buyer_plus") {
      for (const oldSub of store.userSubscriptions) {
        if (
          oldSub.user_id === tx.user_id &&
          oldSub.plan_code !== "buyer_plus" &&
          (oldSub.status === "active" || oldSub.status === "grace")
        ) {
          oldSub.status = "expired";
          oldSub.updated_at = nowIso;
        }
      }
    }

    const snapshot = tx.price_snapshot || {
      plan_name: plan?.name || tx.item_code,
      max_active_listings: plan?.max_active_listings ?? 5,
      max_photos_per_listing: plan?.max_photos_per_listing ?? 3,
      max_visual_searches_per_month: plan?.max_visual_searches_per_month ?? 5,
      included_boosts_per_month: plan?.included_boosts_per_month ?? 0,
    };

    const sub = {
      id: crypto.randomUUID(),
      user_id: tx.user_id,
      plan_code: tx.item_code,
      channel: tx.channel,
      billing_cycle: tx.billing_cycle || "monthly",
      status: "active",
      auto_renew: tx.channel === "google_play" || tx.channel === "apple_iap",
      provider_subscription_id: tx.provider_reference || "",
      original_transaction_id: tx.provider_reference || "",
      current_period_start: periodStart.toISOString(),
      current_period_end: periodEnd.toISOString(),
      grace_period_end: graceEnd.toISOString(),
      cancelled_at: null,
      paid_amount: tx.amount,
      paid_currency: tx.currency,
      quotas_snapshot: snapshot,
      reminders_sent: [],
      created_at: nowIso,
      updated_at: nowIso,
    };

    store.userSubscriptions.unshift(sub);
    tx.subscription_id = sub.id;
    tx.acknowledged = true;

    enforceListingVisibilityForUser(store, tx.user_id);

    createNotification?.(
      tx.user_id,
      "subscription_activated",
      `Formule ${snapshot.plan_name || tx.item_code} activée`,
      `Votre abonnement est actif jusqu'au ${sub.current_period_end.slice(0, 10)}.`,
      "/abonnements"
    );

    return { transaction: tx, subscription: sub };
  }

  if (outcome === "refunded" || outcome === "expired") {
    if (tx.subscription_id) {
      const sub = store.userSubscriptions.find((s) => s.id === tx.subscription_id);
      if (sub) {
        sub.status = outcome;
        sub.updated_at = nowIso;
      }
      enforceListingVisibilityForUser(store, tx.user_id);
      createNotification?.(
        tx.user_id,
        `subscription_${outcome}`,
        outcome === "refunded" ? "Abonnement remboursé" : "Abonnement expiré",
        outcome === "refunded"
          ? "Suite au remboursement, votre compte est revenu à la formule Gratuit."
          : "Votre période d'abonnement est terminée.",
        "/abonnements"
      );
      return { transaction: tx, subscription: sub || null };
    }
    if (tx.item_type === "addon") {
      // Désactiver le boost lié si remboursé
      for (const boost of store.listingBoosts) {
        if (boost.transaction_id === tx.id) boost.is_active = false;
      }
    }
  }

  if (outcome === "failed") {
    createNotification?.(
      tx.user_id,
      "subscription_payment_failed",
      "Échec du paiement d'abonnement",
      reason || "Le paiement n'a pas pu être validé. Vous pouvez réessayer.",
      "/abonnements"
    );
  }

  return { transaction: tx, subscription: null };
}

function getChannelsSummary(store) {
  return store.paymentChannels.map((ch) => {
    const provider = getPaymentProvider(ch.code);
    const config = provider ? provider.getConfigStatus() : { configured: false, missing_env: [] };
    return {
      code: ch.code,
      label: ch.label,
      platform: ch.platform,
      is_enabled: Boolean(ch.is_enabled),
      configured: Boolean(config.configured),
      missing_env: config.missing_env || [],
      mode: config.mode || "unconfigured",
      supported_networks: config.supported_networks || undefined,
      aggregator: config.aggregator || undefined,
      updated_at: ch.updated_at,
    };
  });
}

function filterPosterForPlatform(poster, platform) {
  if (!poster || !poster.is_published) return null;
  const now = Date.now();
  if (poster.starts_at && new Date(poster.starts_at).getTime() > now) return null;
  if (poster.ends_at && new Date(poster.ends_at).getTime() < now) return null;

  // Règle stricte stores : seule la version web mentionne Mobile Money
  const isMobileApp = platform === "android" || platform === "ios";
  return {
    ...poster,
    payment_note: isMobileApp
      ? "Géré en toute sécurité via la boutique de votre appareil."
      : "Paiement web via Mobile Money (M-Pesa, Orange Money, Airtel Money) en USD ou CDF.",
  };
}

export function registerSubscriptionRoutes(api, { store, requireAuth, requireStaff, createNotification }) {
  initSubscriptionStore(store);

  // ---------- PUBLIC CATALOG ----------
  api.get("/subscriptions/plans/", (req, res) => {
    syncSubscriptionLifecycle(store, { createNotification });
    const platform = String(req.query.platform || "web").toLowerCase();
    const isMobile = platform === "android" || platform === "ios";
    const plans = store.subscriptionPlans
      .filter((p) => p.is_active)
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((p) => ({
        ...p,
        // Dans l'app mobile : pas de prix web Mobile Money exposé (les prix viennent de la boutique)
        ...(isMobile
          ? {
              price_usd_monthly: null,
              price_usd_quarterly: null,
              price_cdf_monthly: null,
              price_cdf_quarterly: null,
            }
          : {}),
      }));
    const addons = store.subscriptionAddons
      .filter((a) => a.is_enabled)
      .map((a) => ({
        ...a,
        ...(isMobile ? { price_usd: null, price_cdf: null } : {}),
      }));
    const channels = getChannelsSummary(store).filter((c) => {
      if (isMobile) return c.platform === platform || c.code === "simulation";
      return c.platform === "web" || c.code === "simulation";
    });
    return res.json({
      plans,
      addons,
      channels,
      poster: filterPosterForPlatform(store.subscriptionPoster, platform),
      simulation_allowed: isSimulationAllowed(),
    });
  });

  api.get("/subscriptions/poster/", (req, res) => {
    const platform = String(req.query.platform || "web").toLowerCase();
    return res.json({ poster: filterPosterForPlatform(store.subscriptionPoster, platform) });
  });

  // ---------- AUTHENTICATED USER ----------
  api.get("/subscriptions/me/", requireAuth, (req, res) => {
    syncSubscriptionLifecycle(store, { createNotification });
    return res.json(getUserSubscriptionSummary(store, req.user.id));
  });

  api.post("/subscriptions/checkout/", requireAuth, async (req, res) => {
    syncSubscriptionLifecycle(store, { createNotification });
    const {
      item_type = "plan",
      item_code,
      billing_cycle = "monthly",
      currency = "USD",
      channel = "mobile_money",
      network = "",
      phone_number = "",
    } = req.body || {};

    if (!item_code) {
      return res.status(400).json({ detail: "Veuillez sélectionner une formule ou une option." });
    }
    if (!["plan", "addon"].includes(item_type)) {
      return res.status(400).json({ detail: "Type d'offre invalide." });
    }

    const chConfig = store.paymentChannels.find((c) => c.code === channel);
    if (!chConfig || !chConfig.is_enabled) {
      return res.status(503).json({ detail: "Ce canal de paiement est actuellement désactivé." });
    }

    const provider = getPaymentProvider(channel);
    if (!provider) {
      return res.status(400).json({ detail: "Canal de paiement inconnu." });
    }

    const providerStatus = provider.getConfigStatus();
    if (!providerStatus.configured) {
      return res.status(503).json({ detail: "Paiement bientôt disponible." });
    }

    let itemName = item_code;
    let amount = 0;
    let resolvedCurrency = String(currency || "USD").toUpperCase() === "CDF" ? "CDF" : "USD";
    let snapshot = {};

    if (item_type === "plan") {
      const plan = store.subscriptionPlans.find((p) => p.code === item_code && p.is_active);
      if (!plan || plan.code === "free") {
        return res.status(400).json({ detail: "Formule payante introuvable ou inactive." });
      }
      // Empêcher de payer deux fois la même période sur deux canaux différents
      const currentSub = getActiveUserSubscription(store, req.user.id);
      if (
        currentSub &&
        currentSub.plan_code === plan.code &&
        currentSub.status === "active" &&
        currentSub.channel !== channel &&
        new Date(currentSub.current_period_end).getTime() > Date.now()
      ) {
        return res.status(409).json({
          detail: `Vous avez déjà un abonnement ${plan.name} actif jusqu'au ${currentSub.current_period_end.slice(0, 10)} via un autre canal.`,
        });
      }
      const priced = resolvePrice(plan, billing_cycle, resolvedCurrency);
      amount = priced.amount;
      resolvedCurrency = priced.currency;
      itemName = plan.name;
      snapshot = {
        plan_name: plan.name,
        max_active_listings: plan.max_active_listings,
        max_photos_per_listing: plan.max_photos_per_listing,
        max_visual_searches_per_month: plan.max_visual_searches_per_month,
        included_boosts_per_month: plan.included_boosts_per_month,
        unit_amount: amount,
        currency: resolvedCurrency,
        billing_cycle,
      };
    } else {
      const addon = store.subscriptionAddons.find((a) => a.code === item_code && a.is_enabled);
      if (!addon) {
        return res.status(404).json({ detail: "Option introuvable ou désactivée." });
      }
      amount = resolvedCurrency === "CDF" ? Number(addon.price_cdf) : Number(addon.price_usd);
      itemName = addon.name;
      snapshot = {
        plan_name: addon.name,
        unit_amount: amount,
        currency: resolvedCurrency,
        duration_hours: addon.duration_hours,
      };
    }

    if (channel === "mobile_money") {
      if (!["mpesa", "orange_money", "airtel_money"].includes(network)) {
        return res.status(400).json({ detail: "Choisissez M-Pesa, Orange Money ou Airtel Money." });
      }
      if (String(phone_number).replace(/\D/g, "").length < 8) {
        return res.status(400).json({ detail: "Numéro de téléphone Mobile Money invalide." });
      }
    }

    const tx = {
      id: crypto.randomUUID(),
      user_id: req.user.id,
      subscription_id: null,
      item_type,
      item_code,
      item_name: itemName,
      billing_cycle: item_type === "plan" ? billing_cycle : "one_time",
      channel,
      provider: channel,
      network,
      phone_number: String(phone_number || "").trim(),
      amount,
      currency: resolvedCurrency,
      status: "pending",
      provider_reference: `MALL-${Date.now()}-${crypto.randomBytes(4).toString("hex").toUpperCase()}`,
      acknowledged: false,
      reason: "",
      price_snapshot: snapshot,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    store.subscriptionTransactions.unshift(tx);

    try {
      const initResult = await provider.initiatePayment(tx);
      return res.status(201).json({
        transaction: tx,
        payment: initResult,
      });
    } catch (err) {
      tx.status = "failed";
      tx.reason = err.message;
      tx.updated_at = new Date().toISOString();
      return res.status(err.statusCode || 502).json({ detail: err.message });
    }
  });

  // Vérification d'achat mobile (Android Google Play / iOS Apple IAP / Simulation)
  api.post("/subscriptions/verify-store-purchase/", requireAuth, async (req, res) => {
    const { channel, product_id, purchase_token, original_transaction_id, signed_transaction, item_type = "plan", item_code, billing_cycle = "monthly" } = req.body || {};
    if (!["google_play", "apple_iap", "simulation"].includes(channel)) {
      return res.status(400).json({ detail: "Canal mobile invalide." });
    }
    const provider = getPaymentProvider(channel);
    const status = provider.getConfigStatus();
    if (!status.configured) {
      return res.status(503).json({ detail: "Paiement bientôt disponible." });
    }

    const ref = purchase_token || original_transaction_id || `SIM-MOBILE-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
    const existing = store.subscriptionTransactions.find((t) => t.provider_reference === ref);
    if (existing) {
      if (existing.user_id !== req.user.id) {
        return res.status(409).json({
          detail: "Ce justificatif d'achat est déjà associé à un autre compte Mall.",
        });
      }
      return res.json({ duplicate: true, transaction: existing, summary: getUserSubscriptionSummary(store, req.user.id) });
    }

    // Empêcher le double paiement entre canaux
    if (item_type === "plan") {
      const activeSub = getActiveUserSubscription(store, req.user.id);
      if (
        activeSub &&
        activeSub.plan_code === item_code &&
        activeSub.channel !== channel &&
        new Date(activeSub.current_period_end).getTime() > Date.now()
      ) {
        return res.status(409).json({
          detail: "Cet abonnement est déjà actif sur votre compte via un autre canal.",
        });
      }
    }

    if (channel !== "simulation") {
      const check = await provider.verifyTransaction({
        purchaseToken: purchase_token,
        productId: product_id,
        originalTransactionId: original_transaction_id,
        signedTransaction: signed_transaction,
      });
      if (!check.verified) {
        return res.status(503).json({ detail: check.reason || "Vérification boutique en attente de configuration." });
      }
    }

    const plan = store.subscriptionPlans.find((p) => p.code === item_code);
    const tx = {
      id: crypto.randomUUID(),
      user_id: req.user.id,
      subscription_id: null,
      item_type,
      item_code,
      item_name: plan?.name || item_code,
      billing_cycle: item_type === "plan" ? billing_cycle : "one_time",
      channel,
      provider: channel,
      network: "",
      phone_number: "",
      amount: 0,
      currency: "STORE",
      status: "pending",
      provider_reference: ref,
      acknowledged: false,
      reason: channel === "simulation" ? "Achat mobile simulé" : "",
      price_snapshot: plan
        ? {
            plan_name: plan.name,
            max_active_listings: plan.max_active_listings,
            max_photos_per_listing: plan.max_photos_per_listing,
            max_visual_searches_per_month: plan.max_visual_searches_per_month,
            included_boosts_per_month: plan.included_boosts_per_month,
            product_id,
          }
        : { product_id },
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    store.subscriptionTransactions.unshift(tx);
    await provider.acknowledgePurchase({ purchaseToken: purchase_token, productId: product_id });
    applyTransactionOutcome(store, tx, "succeeded", { createNotification });
    return res.status(201).json({ transaction: tx, summary: getUserSubscriptionSummary(store, req.user.id) });
  });

  // iOS : Restaurer les achats
  api.post("/subscriptions/restore/", requireAuth, (req, res) => {
    syncSubscriptionLifecycle(store, { createNotification });
    const summary = getUserSubscriptionSummary(store, req.user.id);
    return res.json({
      restored: Boolean(summary.subscription),
      detail: summary.subscription
        ? `Abonnement ${summary.effective_plan.name} restauré sur votre compte Mall.`
        : "Aucun abonnement actif trouvé pour ce compte.",
      summary,
    });
  });

  // Activation d'un boost sur une annonce (crédit inclus du mois OU crédit acheté)
  api.post("/subscriptions/boosts/activate/", requireAuth, (req, res) => {
    const { product_id, duration = "24h" } = req.body || {};
    const product = store.products.find((p) => p.id === product_id && p.seller_id === req.user.id);
    if (!product) return res.status(404).json({ detail: "Annonce introuvable." });

    const hours = duration === "7d" ? 168 : 24;
    const addonKey = duration === "7d" ? "boost_7d" : "boost_24h";
    const { plan } = getEffectivePlan(store, req.user.id);
    const bucket = getUsageBucket(store, req.user.id);
    const credits = getAddonCredits(store, req.user.id);

    let source = null;
    if ((credits[addonKey] || 0) > 0) {
      credits[addonKey] -= 1;
      source = "addon_purchase";
    } else if (bucket.boosts_used < Number(plan.included_boosts_per_month || 0)) {
      bucket.boosts_used += 1;
      source = "plan_included";
    } else {
      return res.status(403).json({
        detail: "Aucun boost disponible. Utilisez un crédit Boost ou passez à Mall Plus / Mall Premium.",
      });
    }

    const now = new Date();
    const boost = {
      id: crypto.randomUUID(),
      product_id: product.id,
      seller_id: req.user.id,
      source,
      duration_hours: hours,
      starts_at: now.toISOString(),
      ends_at: new Date(now.getTime() + hours * 3600 * 1000).toISOString(),
      is_active: true,
    };
    store.listingBoosts.unshift(boost);
    return res.status(201).json({ boost, summary: getUserSubscriptionSummary(store, req.user.id) });
  });

  // Export CSV des statistiques vendeur (Mall Premium)
  api.get("/subscriptions/stats-export/", requireAuth, (req, res) => {
    const { plan } = getEffectivePlan(store, req.user.id);
    if (!plan?.features?.stats_export) {
      return res.status(403).json({ detail: "L'export des statistiques est réservé à la formule Mall Premium." });
    }
    const sales = store.orderItems.filter((i) => i.seller_id === req.user.id);
    const csvSafeCell = (val) => {
      const str = String(val ?? "");
      const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
      return `"${neutralized.replace(/"/g, '""')}"`;
    };
    const rows = [
      ["Produit", "Quantité", "Prix unitaire", "Devise", "Statut", "Date"],
      ...sales.map((s) => [
        csvSafeCell(s.product_title),
        csvSafeCell(s.quantity),
        csvSafeCell(s.unit_price),
        csvSafeCell(s.currency),
        csvSafeCell(s.status),
        csvSafeCell(s.created_at || ""),
      ]),
    ];
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Disposition", `attachment; filename="mall-statistiques-${Date.now()}.csv"`);
    return res.send(rows.map((r) => r.join(",")).join("\n"));
  });

  // Déclencheur simulation (pour les tests UI/sandbox uniquement lorsque simulation est activée)
  api.post("/subscriptions/simulate-event/", requireAuth, (req, res) => {
    if (!isSimulationAllowed()) {
      return res.status(403).json({ detail: "Simulation désactivée en production." });
    }
    const { transaction_id, outcome = "succeeded" } = req.body || {};
    const tx = store.subscriptionTransactions.find((t) => t.id === transaction_id && t.user_id === req.user.id);
    if (!tx) return res.status(404).json({ detail: "Transaction introuvable." });
    if (tx.channel !== "simulation") {
      return res.status(403).json({ detail: "Seules les transactions de simulation peuvent être pilotées ici." });
    }
    const result = applyTransactionOutcome(store, tx, outcome, { createNotification, reason: `Simulation : ${outcome}` });
    return res.json({ ...result, summary: getUserSubscriptionSummary(store, req.user.id) });
  });

  // ---------- WEBHOOKS (Idempotents, vérifiés par signature + montant + devise) ----------
  api.post("/webhooks/payments/:provider", (req, res) => {
    const providerCode = String(req.params.provider || "").toLowerCase();
    const provider = getPaymentProvider(providerCode);
    if (!provider) {
      return res.status(404).json({ detail: "Fournisseur de paiement inconnu." });
    }

    let parsed;
    try {
      parsed = provider.parseWebhook({
        rawBody: req.rawBody,
        headers: req.headers,
        body: req.body,
      });
    } catch (err) {
      return res.status(err.statusCode || 400).json({ detail: err.message });
    }

    if (!parsed.eventId || !parsed.reference) {
      return res.status(400).json({ detail: "event_id et reference sont requis dans le webhook." });
    }

    const eventKey = `${providerCode}:${parsed.eventId}`;
    if (store.subscriptionWebhookEvents.has(eventKey)) {
      return res.status(200).json({ status: "duplicate", ignored: true, event_id: parsed.eventId });
    }

    const tx = store.subscriptionTransactions.find((t) => t.provider_reference === parsed.reference);
    if (!tx) {
      store.subscriptionWebhookEvents.set(eventKey, { status: "unknown_tx", received_at: new Date().toISOString() });
      return res.status(404).json({ detail: "Transaction correspondante introuvable." });
    }

    // Pour Google Play RTDN : ne jamais activer un abonnement sans re-vérification serveur auprès de l'API Play
    if (parsed.mustFetchFromStoreApi) {
      store.subscriptionWebhookEvents.set(eventKey, {
        provider: providerCode,
        event_id: parsed.eventId,
        event_type: parsed.eventType,
        status: "pending_store_verification",
        received_at: new Date().toISOString(),
      });
      return res.status(202).json({
        status: "pending_store_verification",
        event_id: parsed.eventId,
        must_fetch_from_store_api: true,
      });
    }

    // Contrôle strict montant & devise (obligatoire pour mobile_money)
    if (providerCode === "mobile_money" && (parsed.amount === null || !Number.isFinite(parsed.amount) || !parsed.currency)) {
      return res.status(400).json({ detail: "Montant et devise requis dans le webhook Mobile Money." });
    }
    if (parsed.amount !== null && Number.isFinite(parsed.amount) && Math.abs(parsed.amount - Number(tx.amount)) > 0.01) {
      recordSubAudit(store, {
        actor: null,
        targetType: "webhook_fraud_check",
        targetId: tx.id,
        action: "amount_mismatch_rejected",
        before: { expected_amount: tx.amount, expected_currency: tx.currency },
        after: { received_amount: parsed.amount, received_currency: parsed.currency },
        reason: "Montant webhook différent de la transaction enregistrée",
      });
      return res.status(400).json({ detail: "Montant falsifié ou incohérent. Webhook rejeté." });
    }
    if (parsed.currency && tx.currency !== "STORE" && parsed.currency !== tx.currency) {
      recordSubAudit(store, {
        actor: null,
        targetType: "webhook_fraud_check",
        targetId: tx.id,
        action: "currency_mismatch_rejected",
        before: { expected_currency: tx.currency },
        after: { received_currency: parsed.currency },
        reason: "Devise webhook différente de la transaction enregistrée",
      });
      return res.status(400).json({ detail: "Devise incohérente. Webhook rejeté." });
    }

    store.subscriptionWebhookEvents.set(eventKey, {
      provider: providerCode,
      event_id: parsed.eventId,
      event_type: parsed.eventType,
      status: "processed",
      received_at: new Date().toISOString(),
    });

    const outcome = applyTransactionOutcome(store, tx, parsed.eventType, {
      createNotification,
      reason: `Webhook ${providerCode}: ${parsed.eventType}`,
    });

    return res.status(200).json({
      status: "processed",
      event_id: parsed.eventId,
      transaction_status: outcome.transaction.status,
      must_fetch_from_store_api: false,
    });
  });

  // ---------- ADMIN SUBSCRIPTIONS ----------
  api.get("/admin/subscriptions/overview/", requireStaff, (req, res) => {
    syncSubscriptionLifecycle(store, { createNotification });
    const channelFilter = String(req.query.channel || "all");
    const statusFilter = String(req.query.status || "all");

    const subscriptions = store.userSubscriptions
      .filter((s) => (channelFilter === "all" || s.channel === channelFilter) && (statusFilter === "all" || s.status === statusFilter))
      .map((s) => {
        const u = store.users.find((usr) => usr.id === s.user_id);
        return { ...s, username: u?.username || "inconnu", email: u?.email || "" };
      });

    const transactions = store.subscriptionTransactions
      .filter((tx) => (channelFilter === "all" || tx.channel === channelFilter) && (statusFilter === "all" || tx.status === statusFilter))
      .map((tx) => {
        const u = store.users.find((usr) => usr.id === tx.user_id);
        return { ...tx, username: u?.username || "inconnu", email: u?.email || "" };
      });

    return res.json({
      plans: store.subscriptionPlans,
      addons: store.subscriptionAddons,
      channels: getChannelsSummary(store),
      poster: store.subscriptionPoster,
      subscriptions,
      transactions,
      audit_logs: store.subscriptionAuditLogs.slice(0, 120),
    });
  });

  api.patch("/admin/subscriptions/plans/:code/", requireStaff, (req, res) => {
    const plan = store.subscriptionPlans.find((p) => p.code === req.params.code);
    if (!plan) return res.status(404).json({ detail: "Formule introuvable." });
    const before = structuredClone(plan);

    const numericFields = new Set([
      "price_usd_monthly",
      "price_usd_quarterly",
      "price_cdf_monthly",
      "price_cdf_quarterly",
      "max_active_listings",
      "max_photos_per_listing",
      "max_visual_searches_per_month",
      "included_boosts_per_month",
    ]);
    const stringFields = new Set([
      "name",
      "subtitle",
      "tagline",
      "google_product_id_monthly",
      "google_product_id_quarterly",
      "apple_product_id_monthly",
      "apple_product_id_quarterly",
    ]);
    for (const key of stringFields) {
      if (req.body[key] !== undefined) plan[key] = String(req.body[key] ?? "").trim().slice(0, 160);
    }
    if (req.body.is_active !== undefined) plan.is_active = Boolean(req.body.is_active);
    for (const key of numericFields) {
      if (req.body[key] !== undefined) {
        if (req.body[key] === null && key.startsWith("max_")) {
          plan[key] = null;
          continue;
        }
        const n = Number(req.body[key]);
        if (!Number.isFinite(n) || n < 0) {
          return res.status(400).json({ detail: `Valeur numérique invalide pour ${key}.` });
        }
        plan[key] = key.startsWith("price_") ? Math.round(n * 100) / 100 : Math.floor(n);
      }
    }
    if (Array.isArray(req.body.highlights)) {
      plan.highlights = req.body.highlights.map((h) => String(h || "").trim().slice(0, 180)).filter(Boolean).slice(0, 20);
    }
    plan.updated_at = new Date().toISOString();

    // Un nouveau prix ne modifie JAMAIS les périodes déjà payées (stockées via quotas_snapshot & paid_amount)
    recordSubAudit(store, {
      actor: req.user,
      targetType: "plan",
      targetId: plan.code,
      action: "updated",
      before,
      after: plan,
      reason: String(req.body.reason || "Mise à jour formule par l'admin").trim().slice(0, 280),
    });
    return res.json(plan);
  });

  api.patch("/admin/subscriptions/addons/:code/", requireStaff, (req, res) => {
    const addon = store.subscriptionAddons.find((a) => a.code === req.params.code);
    if (!addon) return res.status(404).json({ detail: "Option introuvable." });
    const before = structuredClone(addon);
    for (const key of ["name", "description", "google_product_id", "apple_product_id"]) {
      if (req.body[key] !== undefined) addon[key] = String(req.body[key] ?? "").trim().slice(0, 240);
    }
    if (req.body.is_enabled !== undefined) addon.is_enabled = Boolean(req.body.is_enabled);
    for (const key of ["price_usd", "price_cdf"]) {
      if (req.body[key] !== undefined) {
        const n = Number(req.body[key]);
        if (!Number.isFinite(n) || n < 0) {
          return res.status(400).json({ detail: `Prix invalide pour ${key}.` });
        }
        addon[key] = Math.round(n * 100) / 100;
      }
    }
    addon.updated_at = new Date().toISOString();
    recordSubAudit(store, {
      actor: req.user,
      targetType: "addon",
      targetId: addon.code,
      action: "updated",
      before,
      after: addon,
      reason: String(req.body.reason || "Mise à jour option par l'admin").trim().slice(0, 280),
    });
    return res.json(addon);
  });

  api.patch("/admin/subscriptions/channels/:code/", requireStaff, (req, res) => {
    const ch = store.paymentChannels.find((c) => c.code === req.params.code);
    if (!ch) return res.status(404).json({ detail: "Canal introuvable." });
    const before = structuredClone(ch);
    if (req.body.is_enabled !== undefined) ch.is_enabled = Boolean(req.body.is_enabled);
    ch.updated_at = new Date().toISOString();
    recordSubAudit(store, {
      actor: req.user,
      targetType: "payment_channel",
      targetId: ch.code,
      action: "toggled",
      before,
      after: ch,
      reason: req.body.reason || "",
    });
    return res.json(getChannelsSummary(store).find((c) => c.code === ch.code));
  });

  api.post("/admin/subscriptions/manual-activate/", requireStaff, (req, res) => {
    const { user_identifier, plan_code, billing_cycle = "monthly", amount = 0, currency = "USD", reason } = req.body || {};
    if (!reason || String(reason).trim().length < 5) {
      return res.status(400).json({ detail: "Un motif vérifié est obligatoire pour une activation manuelle." });
    }
    if (!["monthly", "quarterly"].includes(billing_cycle)) {
      return res.status(400).json({ detail: "Cycle de facturation invalide (monthly ou quarterly)." });
    }
    const cleanAmount = Number(amount);
    if (!Number.isFinite(cleanAmount) || cleanAmount < 0) {
      return res.status(400).json({ detail: "Montant invalide." });
    }
    const cleanCurrency = String(currency || "USD").toUpperCase();
    if (!["USD", "CDF"].includes(cleanCurrency)) {
      return res.status(400).json({ detail: "Devise invalide (USD ou CDF)." });
    }
    const q = String(user_identifier || "").trim().toLowerCase();
    const targetUser = store.users.find(
      (u) => u.id === user_identifier || u.email.toLowerCase() === q || u.username.toLowerCase() === q
    );
    if (!targetUser) return res.status(404).json({ detail: "Utilisateur introuvable." });
    const plan = store.subscriptionPlans.find((p) => p.code === plan_code);
    if (!plan || plan.code === "free") return res.status(400).json({ detail: "Formule invalide." });

    const beforeSub = getActiveUserSubscription(store, targetUser.id);
    const tx = {
      id: crypto.randomUUID(),
      user_id: targetUser.id,
      subscription_id: null,
      item_type: "plan",
      item_code: plan.code,
      item_name: plan.name,
      billing_cycle,
      channel: "manual",
      provider: "manual",
      network: "",
      phone_number: "",
      amount: Number(amount || 0),
      currency: String(currency || "USD").toUpperCase(),
      status: "pending",
      provider_reference: `MANUAL-${Date.now()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`,
      acknowledged: true,
      reason: String(reason).trim(),
      price_snapshot: {
        plan_name: plan.name,
        max_active_listings: plan.max_active_listings,
        max_photos_per_listing: plan.max_photos_per_listing,
        max_visual_searches_per_month: plan.max_visual_searches_per_month,
        included_boosts_per_month: plan.included_boosts_per_month,
        unit_amount: Number(amount || 0),
        currency: String(currency || "USD").toUpperCase(),
      },
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    store.subscriptionTransactions.unshift(tx);
    const { subscription } = applyTransactionOutcome(store, tx, "succeeded", {
      createNotification,
      reason: String(reason).trim(),
    });

    recordSubAudit(store, {
      actor: req.user,
      targetType: "user_subscription",
      targetId: targetUser.id,
      action: "manual_activate",
      before: beforeSub,
      after: subscription,
      reason: String(reason).trim(),
    });

    return res.status(201).json({ transaction: tx, subscription });
  });

  api.patch("/admin/subscriptions/poster/", requireStaff, (req, res) => {
    const before = structuredClone(store.subscriptionPoster);
    const editable = ["title", "subtitle", "cta_label", "image_url", "starts_at", "ends_at", "is_published"];
    for (const key of editable) {
      if (req.body[key] !== undefined) store.subscriptionPoster[key] = req.body[key];
    }
    store.subscriptionPoster.updated_at = new Date().toISOString();
    recordSubAudit(store, {
      actor: req.user,
      targetType: "poster",
      targetId: store.subscriptionPoster.id,
      action: "updated",
      before,
      after: store.subscriptionPoster,
      reason: req.body.reason || "Mise à jour affiche promotionnelle",
    });
    return res.json(store.subscriptionPoster);
  });

  api.post("/admin/subscriptions/run-lifecycle/", requireStaff, (_req, res) => {
    const stats = syncSubscriptionLifecycle(store, { createNotification });
    return res.json(stats);
  });
}
