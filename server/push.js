const EXPO_PUSH_ENDPOINT = "https://exp.host/--/api/v2/push/send";
const EXPO_PUSH_TOKEN_REGEX = /^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9._-]{8,128}\]$/;
const ALLOWED_PLATFORMS = new Set(["ios", "android", "web", "unknown"]);
const MAX_TOKENS_PER_USER = 10;
const CHUNK_SIZE = 100;

export const DEFAULT_NOTIFICATION_PREFERENCES = {
  price_drop_alerts: true,
  saved_search_alerts: true,
  push_enabled: true,
  push_messages: true,
  push_orders: true,
  push_negotiations: true,
};

export function isValidExpoPushToken(rawToken) {
  if (typeof rawToken !== "string") return false;
  return EXPO_PUSH_TOKEN_REGEX.test(rawToken.trim());
}

export function normalizePushPlatform(rawPlatform) {
  const value = String(rawPlatform || "unknown").trim().toLowerCase();
  return ALLOWED_PLATFORMS.has(value) ? value : "unknown";
}

export function sanitizeDeviceName(rawName) {
  return String(rawName || "")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim()
    .slice(0, 80);
}

export function maskPushToken(token) {
  const value = String(token || "");
  if (value.length <= 14) return "***";
  return `${value.slice(0, 18)}…${value.slice(-6)}`;
}

export function getNotificationChannelId(notificationType) {
  const type = String(notificationType || "");
  if (type === "new_message") return "messages";
  if (
    type === "new_sale" ||
    type === "delivery" ||
    type === "shipping" ||
    type === "order_update" ||
    type === "dispute_update"
  ) {
    return "orders";
  }
  if (type === "promotion" || type === "price_drop" || type === "saved_search_match") {
    return "alerts";
  }
  return "default";
}

export function shouldSendPushForType(prefs, notificationType) {
  if (!prefs || prefs.push_enabled === false) return false;
  const type = String(notificationType || "");
  if (type === "new_message") return prefs.push_messages !== false;
  if (
    type === "new_sale" ||
    type === "delivery" ||
    type === "shipping" ||
    type === "order_update" ||
    type === "dispute_update"
  ) {
    return prefs.push_orders !== false;
  }
  if (type === "promotion") return prefs.push_negotiations !== false;
  if (type === "price_drop") return prefs.price_drop_alerts !== false;
  if (type === "saved_search_match") return prefs.saved_search_alerts !== false;
  return true;
}

export function registerUserPushToken(store, userId, { token, platform, device_name }) {
  const cleanToken = String(token || "").trim();
  if (!isValidExpoPushToken(cleanToken)) {
    return { ok: false, error: "Jeton de notification push Expo invalide." };
  }

  // Ensure a physical device token belongs only to the currently signed-in account.
  for (const [otherUid, list] of store.pushTokens.entries()) {
    if (otherUid === userId) continue;
    const filtered = list.filter((entry) => entry.token !== cleanToken);
    if (filtered.length !== list.length) {
      if (filtered.length > 0) store.pushTokens.set(otherUid, filtered);
      else store.pushTokens.delete(otherUid);
    }
  }

  const now = new Date().toISOString();
  const current = store.pushTokens.get(userId) || [];
  const nextEntry = {
    token: cleanToken,
    platform: normalizePushPlatform(platform),
    device_name: sanitizeDeviceName(device_name),
    updated_at: now,
  };

  const withoutDuplicate = current.filter((entry) => entry.token !== cleanToken);
  const updated = [nextEntry, ...withoutDuplicate].slice(0, MAX_TOKENS_PER_USER);
  store.pushTokens.set(userId, updated);

  return { ok: true, count: updated.length, entry: nextEntry };
}

export function removeUserPushToken(store, userId, rawToken) {
  const current = store.pushTokens.get(userId) || [];
  if (!current.length) return 0;

  if (!rawToken) {
    store.pushTokens.delete(userId);
    return current.length;
  }

  const cleanToken = String(rawToken).trim();
  const filtered = current.filter((entry) => entry.token !== cleanToken);
  const removed = current.length - filtered.length;
  if (filtered.length > 0) store.pushTokens.set(userId, filtered);
  else store.pushTokens.delete(userId);
  return removed;
}

export function removeAllTokensForUser(store, userId) {
  store.pushTokens.delete(userId);
}

export function getUserPushStatus(store, userId, prefs) {
  const entries = store.pushTokens.get(userId) || [];
  return {
    push_enabled: prefs?.push_enabled !== false,
    registered_count: entries.length,
    devices: entries.map((entry) => ({
      platform: entry.platform,
      device_name: entry.device_name || "Appareil mobile",
      token_preview: maskPushToken(entry.token),
      updated_at: entry.updated_at,
    })),
  };
}

function removeDeadTokens(store, userId, deadTokenSet) {
  if (!deadTokenSet.size) return;
  const current = store.pushTokens.get(userId) || [];
  const next = current.filter((entry) => !deadTokenSet.has(entry.token));
  if (next.length > 0) store.pushTokens.set(userId, next);
  else store.pushTokens.delete(userId);
}

export async function sendExpoPushMessages(store, userId, messages) {
  if (!Array.isArray(messages) || messages.length === 0) {
    return { sent: 0, failed: 0, removed: 0 };
  }

  const headers = {
    Accept: "application/json",
    "Accept-Encoding": "gzip, deflate",
    "Content-Type": "application/json",
  };
  const expoAccessToken = String(process.env.EXPO_ACCESS_TOKEN || "").trim();
  if (expoAccessToken) {
    headers.Authorization = `Bearer ${expoAccessToken}`;
  }

  let sent = 0;
  let failed = 0;
  const deadTokens = new Set();

  for (let i = 0; i < messages.length; i += CHUNK_SIZE) {
    const chunk = messages.slice(i, i + CHUNK_SIZE);
    try {
      const response = await fetch(EXPO_PUSH_ENDPOINT, {
        method: "POST",
        headers,
        body: JSON.stringify(chunk),
        signal: AbortSignal.timeout(8000),
      });

      if (!response.ok) {
        failed += chunk.length;
        continue;
      }

      const payload = await response.json().catch(() => null);
      const tickets = Array.isArray(payload?.data) ? payload.data : [];
      for (let j = 0; j < tickets.length; j += 1) {
        const ticket = tickets[j];
        if (ticket?.status === "ok") {
          sent += 1;
        } else {
          failed += 1;
          if (ticket?.details?.error === "DeviceNotRegistered") {
            const deadToken = chunk[j]?.to;
            if (deadToken) deadTokens.add(deadToken);
          }
        }
      }
    } catch {
      failed += chunk.length;
    }
  }

  removeDeadTokens(store, userId, deadTokens);
  return { sent, failed, removed: deadTokens.size };
}

export async function dispatchPushForNotification(store, note, prefs, unreadCount = 1) {
  if (!note || !note.user_id) return { skipped: true, reason: "invalid_note" };
  if (!shouldSendPushForType(prefs, note.notification_type)) {
    return { skipped: true, reason: "preference_disabled" };
  }

  const entries = store.pushTokens.get(note.user_id) || [];
  if (!entries.length) {
    return { skipped: true, reason: "no_tokens" };
  }

  const channelId = getNotificationChannelId(note.notification_type);
  const title = String(note.title || "Mall").slice(0, 120);
  const sensitiveTypes = new Set(["new_message", "dispute_update", "verification"]);
  const body = sensitiveTypes.has(note.notification_type)
    ? note.notification_type === "new_message"
      ? "Ouvrez Mall pour lire ce message privé."
      : note.notification_type === "dispute_update"
        ? "Une mise à jour est disponible dans vos litiges Mall."
        : "Une mise à jour concernant votre vérification vendeur est disponible."
    : String(note.body || "").slice(0, 240);

  const messages = entries
    .filter((entry) => isValidExpoPushToken(entry.token))
    .map((entry) => ({
      to: entry.token,
      title,
      body,
      sound: "default",
      priority: "high",
      channelId,
      badge: Math.max(1, Math.min(99, Number(unreadCount) || 1)),
      data: {
        notification_id: note.id,
        notification_type: note.notification_type,
        link_path: note.link_path || "",
      },
    }));

  if (!messages.length) {
    return { skipped: true, reason: "no_valid_tokens" };
  }

  return sendExpoPushMessages(store, note.user_id, messages);
}
