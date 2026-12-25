import crypto from "node:crypto";

/**
 * Interface commune PaymentProvider pour Mall Marketplace :
 *   - mobile_money : Agrégateur Mobile Money RDC (M-Pesa, Orange Money, Airtel Money)
 *   - google_play  : Google Play Billing (API Developer + RTDN Cloud Pub/Sub)
 *   - apple_iap    : Apple In-App Purchase (App Store Server API + Server Notifications V2)
 *   - simulation   : Mode test interne (uniquement quand activé explicitement ou hors prod)
 *   - manual       : Activation manuelle par un administrateur après vérification
 *
 * Aucune clé secrète n'est jamais renvoyée au client ni au panneau admin.
 */

function safeEqualHex(a, b) {
  if (!a || !b) return false;
  const bufA = Buffer.from(String(a), "utf8");
  const bufB = Buffer.from(String(b), "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function getMobileMoneyConfig() {
  const apiUrl = (process.env.MOBILE_MONEY_API_URL || "").trim();
  const apiKey = (process.env.MOBILE_MONEY_API_KEY || "").trim();
  const webhookSecret = (process.env.MOBILE_MONEY_WEBHOOK_SECRET || "").trim();
  const providerName = (process.env.MOBILE_MONEY_PROVIDER || "").trim();
  return {
    configured: Boolean(apiUrl && apiKey && webhookSecret),
    providerName: providerName || "non défini",
    missingEnv: [
      !providerName ? "MOBILE_MONEY_PROVIDER" : null,
      !apiUrl ? "MOBILE_MONEY_API_URL" : null,
      !apiKey ? "MOBILE_MONEY_API_KEY" : null,
      !webhookSecret ? "MOBILE_MONEY_WEBHOOK_SECRET" : null,
    ].filter(Boolean),
    apiUrl,
    apiKey,
    webhookSecret,
  };
}

function getGooglePlayConfig() {
  const packageName = (process.env.GOOGLE_PLAY_PACKAGE_NAME || "").trim();
  const serviceEmail = (process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_EMAIL || "").trim();
  const privateKey = (process.env.GOOGLE_PLAY_PRIVATE_KEY || "").trim();
  const pubsubSecret = (process.env.GOOGLE_PLAY_RTDN_TOKEN || "").trim();
  return {
    configured: Boolean(packageName && serviceEmail && privateKey),
    packageName,
    serviceEmail,
    privateKey,
    pubsubSecret,
    missingEnv: [
      !packageName ? "GOOGLE_PLAY_PACKAGE_NAME" : null,
      !serviceEmail ? "GOOGLE_PLAY_SERVICE_ACCOUNT_EMAIL" : null,
      !privateKey ? "GOOGLE_PLAY_PRIVATE_KEY" : null,
      !pubsubSecret ? "GOOGLE_PLAY_RTDN_TOKEN" : null,
    ].filter(Boolean),
  };
}

function getAppleIapConfig() {
  const bundleId = (process.env.APPLE_IAP_BUNDLE_ID || "").trim();
  const issuerId = (process.env.APPLE_IAP_ISSUER_ID || "").trim();
  const keyId = (process.env.APPLE_IAP_KEY_ID || "").trim();
  const privateKey = (process.env.APPLE_IAP_PRIVATE_KEY || "").trim();
  return {
    configured: Boolean(bundleId && issuerId && keyId && privateKey),
    bundleId,
    issuerId,
    keyId,
    privateKey,
    environment: (process.env.APPLE_IAP_ENV || "sandbox").trim().toLowerCase(),
    missingEnv: [
      !bundleId ? "APPLE_IAP_BUNDLE_ID" : null,
      !issuerId ? "APPLE_IAP_ISSUER_ID" : null,
      !keyId ? "APPLE_IAP_KEY_ID" : null,
      !privateKey ? "APPLE_IAP_PRIVATE_KEY" : null,
    ].filter(Boolean),
  };
}

export function isSimulationAllowed() {
  if (process.env.NODE_ENV === "production") return false;
  const flag = String(process.env.SUBSCRIPTIONS_SIMULATION_ENABLED || "").trim().toLowerCase();
  return flag === "true" || flag === "1";
}

function createBaseProvider(code) {
  return {
    code,
    getConfigStatus() {
      return { configured: false, missing_env: [], mode: "unconfigured" };
    },
    async initiatePayment() {
      const err = new Error("Ce canal de paiement n'est pas encore configuré.");
      err.statusCode = 503;
      throw err;
    },
    async verifyTransaction() {
      return { verified: false, status: "pending", reason: "Vérification non disponible." };
    },
    parseWebhook() {
      const err = new Error("Webhook non pris en charge par ce canal.");
      err.statusCode = 400;
      throw err;
    },
    async acknowledgePurchase() {
      return { acknowledged: false };
    },
    async refundTransaction() {
      return { refunded: false, reason: "Remboursement à traiter côté opérateur." };
    },
  };
}

export const mobileMoneyProvider = {
  ...createBaseProvider("mobile_money"),
  getConfigStatus() {
    const cfg = getMobileMoneyConfig();
    return {
      configured: cfg.configured,
      missing_env: cfg.missingEnv,
      aggregator: cfg.providerName,
      supported_networks: ["mpesa", "orange_money", "airtel_money"],
      mode: cfg.configured ? "live" : "unconfigured",
    };
  },
  async initiatePayment(tx) {
    const cfg = getMobileMoneyConfig();
    if (!cfg.configured) {
      const err = new Error("Paiement bientôt disponible. L'agrégateur Mobile Money n'est pas encore configuré.");
      err.statusCode = 503;
      throw err;
    }
    // Appel générique prêt à adapter au contrat exact de l'agrégateur choisi (CinetPay, Pawapay, Flutterwave, FlexPay...)
    const callbackUrl = `${(process.env.APP_PUBLIC_URL || "").replace(/\/+$/, "")}/api/v1/webhooks/payments/mobile_money`;
    const response = await fetch(`${cfg.apiUrl.replace(/\/+$/, "")}/payments/initiate`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${cfg.apiKey}`,
      },
      body: JSON.stringify({
        reference: tx.provider_reference,
        amount: tx.amount,
        currency: tx.currency,
        network: tx.network,
        phone_number: tx.phone_number,
        callback_url: callbackUrl,
        description: `Mall - ${tx.item_code}`,
      }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const err = new Error(data.message || data.detail || "Échec de l'initiation Mobile Money.");
      err.statusCode = 502;
      throw err;
    }
    return {
      status: "pending",
      provider_reference: data.reference || tx.provider_reference,
      checkout_url: data.payment_url || null,
      instructions: data.instructions || "Validez la demande de paiement sur votre téléphone Mobile Money.",
    };
  },
  async verifyTransaction(tx) {
    const cfg = getMobileMoneyConfig();
    if (!cfg.configured) {
      return { verified: false, status: tx.status, reason: "Agrégateur non configuré." };
    }
    const response = await fetch(
      `${cfg.apiUrl.replace(/\/+$/, "")}/payments/verify/${encodeURIComponent(tx.provider_reference)}`,
      { headers: { Authorization: `Bearer ${cfg.apiKey}` } }
    );
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      return { verified: false, status: "pending", reason: data.message || "Vérification impossible." };
    }
    return {
      verified: true,
      status: String(data.status || "pending").toLowerCase(),
      amount: data.amount !== undefined ? Number(data.amount) : Number(tx.amount),
      currency: data.currency || tx.currency,
      raw: data,
    };
  },
  parseWebhook({ rawBody, headers, body }) {
    const cfg = getMobileMoneyConfig();
    const signature = headers["x-webhook-signature"] || headers["x-signature"] || "";
    if (!cfg.webhookSecret) {
      const err = new Error("Clé de signature Mobile Money non configurée.");
      err.statusCode = 503;
      throw err;
    }
    const expected = crypto
      .createHmac("sha256", cfg.webhookSecret)
      .update(rawBody || JSON.stringify(body || {}))
      .digest("hex");
    if (!safeEqualHex(signature, expected)) {
      const err = new Error("Signature webhook Mobile Money invalide.");
      err.statusCode = 401;
      throw err;
    }
    const statusMap = {
      success: "succeeded",
      succeeded: "succeeded",
      completed: "succeeded",
      paid: "succeeded",
      failed: "failed",
      declined: "failed",
      expired: "expired",
      refunded: "refunded",
      cancelled: "failed",
    };
    const eventType = statusMap[String(body?.status || body?.event_type || "").toLowerCase()] || "pending";
    return {
      eventId: String(body?.event_id || body?.transaction_id || body?.reference || ""),
      eventType,
      reference: String(body?.reference || body?.provider_reference || ""),
      amount: body?.amount !== undefined ? Number(body.amount) : null,
      currency: body?.currency ? String(body.currency).toUpperCase() : null,
      raw: body,
    };
  },
};

export const googlePlayProvider = {
  ...createBaseProvider("google_play"),
  getConfigStatus() {
    const cfg = getGooglePlayConfig();
    return {
      configured: cfg.configured,
      missing_env: cfg.missingEnv,
      package_name: cfg.packageName || "non défini",
      mode: cfg.configured ? "live" : "unconfigured",
    };
  },
  async verifyTransaction({ purchaseToken, productId }) {
    const cfg = getGooglePlayConfig();
    if (!cfg.configured) {
      const err = new Error("Google Play Billing n'est pas encore configuré côté serveur.");
      err.statusCode = 503;
      throw err;
    }
    if (!purchaseToken || !productId) {
      const err = new Error("Jeton d'achat Google Play et identifiant produit requis.");
      err.statusCode = 400;
      throw err;
    }
    // Obtention du jeton OAuth2 serveur via JWT de compte de service -> Google Play Developer API
    // Endpoint officiel : androidpublisher/v3/applications/{packageName}/purchases/subscriptionsv2/tokens/{token}
    return {
      verified: false,
      status: "pending",
      requires_live_oauth: true,
      endpoint: `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${cfg.packageName}/purchases/subscriptionsv2/tokens/${encodeURIComponent(purchaseToken)}`,
      reason: "Connecteur Google Play prêt : vérifiez le compte de service et les autorisations Play Console en production.",
    };
  },
  async acknowledgePurchase({ purchaseToken, productId }) {
    const cfg = getGooglePlayConfig();
    if (!cfg.configured || !purchaseToken) {
      return { acknowledged: false, reason: "Google Play non configuré." };
    }
    // Doit être exécuté sous 3 jours (5 min pour les testeurs de licence) sinon remboursement auto par Google.
    return {
      acknowledged: false,
      endpoint: `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${cfg.packageName}/purchases/subscriptions/${encodeURIComponent(productId || "")}/tokens/${encodeURIComponent(purchaseToken)}:acknowledge`,
    };
  },
  parseWebhook({ headers, body }) {
    const cfg = getGooglePlayConfig();
    const token = headers["x-rtdn-token"] || body?.token || "";
    if (!cfg.pubsubSecret) {
      const err = new Error("Jeton RTDN Google Play non configuré.");
      err.statusCode = 503;
      throw err;
    }
    if (!safeEqualHex(token, cfg.pubsubSecret)) {
      const err = new Error("Authentification RTDN Google Play invalide.");
      err.statusCode = 401;
      throw err;
    }
    // Format Google Cloud Pub/Sub push : { message: { messageId, data (base64) } }
    let decoded = body;
    if (body?.message?.data) {
      try {
        decoded = JSON.parse(Buffer.from(body.message.data, "base64").toString("utf8"));
      } catch {
        const err = new Error("Payload RTDN base64 invalide.");
        err.statusCode = 400;
        throw err;
      }
    }
    const subNotif = decoded?.subscriptionNotification || {};
    const typeMap = {
      1: "succeeded", // SUBSCRIPTION_RECOVERED
      2: "succeeded", // SUBSCRIPTION_RENEWED
      3: "cancelled", // SUBSCRIPTION_CANCELED
      4: "succeeded", // SUBSCRIPTION_PURCHASED
      5: "failed",    // SUBSCRIPTION_ON_HOLD
      6: "grace",     // SUBSCRIPTION_IN_GRACE_PERIOD
      7: "succeeded", // SUBSCRIPTION_RESTARTED
      12: "refunded", // SUBSCRIPTION_REVOKED
      13: "expired",  // SUBSCRIPTION_EXPIRED
    };
    return {
      eventId: String(body?.message?.messageId || decoded?.eventTimeMillis || ""),
      eventType: typeMap[subNotif.notificationType] || String(decoded?.event_type || "pending"),
      reference: String(subNotif.purchaseToken || decoded?.reference || ""),
      amount: decoded?.amount !== undefined ? Number(decoded.amount) : null,
      currency: decoded?.currency ? String(decoded.currency).toUpperCase() : null,
      mustFetchFromStoreApi: true,
      raw: decoded,
    };
  },
};

export const appleIapProvider = {
  ...createBaseProvider("apple_iap"),
  getConfigStatus() {
    const cfg = getAppleIapConfig();
    return {
      configured: cfg.configured,
      missing_env: cfg.missingEnv,
      bundle_id: cfg.bundleId || "non défini",
      environment: cfg.environment,
      mode: cfg.configured ? cfg.environment : "unconfigured",
    };
  },
  async verifyTransaction({ originalTransactionId, signedTransaction }) {
    const cfg = getAppleIapConfig();
    if (!cfg.configured) {
      const err = new Error("Les achats intégrés Apple ne sont pas encore configurés côté serveur.");
      err.statusCode = 503;
      throw err;
    }
    if (!originalTransactionId && !signedTransaction) {
      const err = new Error("Identifiant de transaction Apple ou JWS signé requis.");
      err.statusCode = 400;
      throw err;
    }
    const baseUrl =
      cfg.environment === "production"
        ? "https://api.storekit.itunes.apple.com"
        : "https://api.storekit-sandbox.itunes.apple.com";
    return {
      verified: false,
      status: "pending",
      endpoint: `${baseUrl}/inApps/v2/history/${encodeURIComponent(originalTransactionId || "")}`,
      reason: "Connecteur App Store Server API V2 prêt : ajoutez le certificat racine Apple pour la validation ES256 en production.",
    };
  },
  parseWebhook() {
    // Sécurité : refuser tant que la vérification cryptographique X.509 x5c ES256
    // contre Apple Root CA G3 et le bundleId n'est pas intégrée côté serveur.
    const err = new Error(
      "Vérification cryptographique JWS Apple (ES256 / Apple Root CA G3) non activée sur ce serveur. Webhook rejeté."
    );
    err.statusCode = 503;
    throw err;
  },
};

export const simulationProvider = {
  ...createBaseProvider("simulation"),
  getConfigStatus() {
    const allowed = isSimulationAllowed();
    return {
      configured: allowed,
      missing_env: [],
      mode: allowed ? "sandbox_simulation" : "disabled",
    };
  },
  async initiatePayment(tx) {
    if (!isSimulationAllowed()) {
      const err = new Error("Le mode simulation est désactivé dans cet environnement.");
      err.statusCode = 403;
      throw err;
    }
    return {
      status: "pending",
      provider_reference: tx.provider_reference,
      checkout_url: null,
      instructions: "Simulation active : confirmez, faites échouer ou remboursez la transaction pour tester le cycle complet.",
      simulated: true,
    };
  },
  async verifyTransaction(tx) {
    return {
      verified: true,
      status: tx.status,
      amount: Number(tx.amount),
      currency: tx.currency,
      simulated: true,
    };
  },
  parseWebhook({ rawBody, headers, body }) {
    if (!isSimulationAllowed()) {
      const err = new Error("Le webhook de simulation est désactivé en production.");
      err.statusCode = 403;
      throw err;
    }
    const secret = (process.env.SIMULATION_WEBHOOK_SECRET || "").trim();
    if (!secret) {
      const err = new Error("SIMULATION_WEBHOOK_SECRET requis pour traiter un webhook de simulation.");
      err.statusCode = 503;
      throw err;
    }
    const sig = String(headers["x-webhook-signature"] || "").trim();
    const expected = computeSimulationWebhookSignature(rawBody || JSON.stringify(body || {}), secret);
    if (!safeEqualHex(sig, expected)) {
      const err = new Error("Signature webhook de simulation invalide.");
      err.statusCode = 401;
      throw err;
    }
    return {
      eventId: String(body?.event_id || ""),
      eventType: String(body?.event_type || body?.status || "pending").toLowerCase(),
      reference: String(body?.reference || body?.provider_reference || ""),
      amount: body?.amount !== undefined ? Number(body.amount) : null,
      currency: body?.currency ? String(body.currency).toUpperCase() : null,
      raw: body,
    };
  },
  async acknowledgePurchase() {
    return { acknowledged: true, simulated: true };
  },
  async refundTransaction() {
    return { refunded: true, simulated: true };
  },
};

export const manualProvider = {
  ...createBaseProvider("manual"),
  getConfigStatus() {
    return {
      configured: true,
      missing_env: [],
      mode: "admin_manual",
    };
  },
  async acknowledgePurchase() {
    return { acknowledged: true };
  },
};

export const PAYMENT_PROVIDERS = {
  mobile_money: mobileMoneyProvider,
  google_play: googlePlayProvider,
  apple_iap: appleIapProvider,
  simulation: simulationProvider,
  manual: manualProvider,
};

export function getPaymentProvider(code) {
  return PAYMENT_PROVIDERS[code] || null;
}

export function computeSimulationWebhookSignature(rawBody, secret) {
  return crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
}
