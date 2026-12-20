import React, { useCallback, useEffect, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { fetchConversations } from "../api/messaging";
import {
  deleteNotification,
  fetchNotificationPreferences,
  fetchNotifications,
  fetchPushTokenStatus,
  markAllNotificationsRead,
  markNotificationRead,
  sendTestPushNotification,
  updateNotificationPreferences,
} from "../api/notifications";
import {
  EmptyState,
  ErrorBanner,
  LoadingState,
  PrimaryButton,
  SectionHeader,
} from "../components/FormControls";
import { formatDateTime } from "../lib/format";
import {
  parseNotificationLink,
  registerDeviceForPushNotifications,
} from "../lib/pushNotifications";
import { useTheme } from "../theme/ThemeContext";
import type { RootStackParamList } from "../navigation/types";
import type { NotificationItem, NotificationPreferences, PushTokenStatus } from "../types";

const DEFAULT_PREFS: NotificationPreferences = {
  price_drop_alerts: true,
  saved_search_alerts: true,
  push_enabled: true,
  push_messages: true,
  push_orders: true,
  push_negotiations: true,
};

export function NotificationsScreen() {
  const { t } = useTheme();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [prefs, setPrefs] = useState<NotificationPreferences>(DEFAULT_PREFS);
  const [pushStatus, setPushStatus] = useState<PushTokenStatus | null>(null);
  const [pushFeedback, setPushFeedback] = useState<{ tone: "ok" | "warn"; text: string } | null>(null);
  const [activatingPush, setActivatingPush] = useState(false);
  const [testingPush, setTestingPush] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [list, prefRes, statusRes] = await Promise.all([
        fetchNotifications(),
        fetchNotificationPreferences().catch(() => DEFAULT_PREFS),
        fetchPushTokenStatus().catch(() => null),
      ]);
      setItems(list);
      setPrefs({ ...DEFAULT_PREFS, ...prefRes });
      setPushStatus(statusRes);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Chargement impossible.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function togglePref(key: keyof NotificationPreferences, val: boolean) {
    const prev = prefs;
    const next = { ...prefs, [key]: val };
    setPrefs(next);
    try {
      const saved = await updateNotificationPreferences({ [key]: val });
      setPrefs({ ...DEFAULT_PREFS, ...saved });
      if (key === "push_enabled" && val) {
        const res = await registerDeviceForPushNotifications();
        setPushFeedback({
          tone: res.status === "registered" ? "ok" : "warn",
          text: res.message,
        });
        const fresh = await fetchPushTokenStatus().catch(() => null);
        if (fresh) setPushStatus(fresh);
      }
    } catch {
      setPrefs(prev);
      setPushFeedback({ tone: "warn", text: "Impossible d'enregistrer cette préférence." });
    }
  }

  async function handleEnablePush() {
    setActivatingPush(true);
    setPushFeedback(null);
    try {
      const res = await registerDeviceForPushNotifications();
      setPushFeedback({
        tone: res.status === "registered" ? "ok" : "warn",
        text: res.message,
      });
      if (res.status === "registered") {
        await updateNotificationPreferences({ push_enabled: true }).catch(() => {});
        setPrefs((prev) => ({ ...prev, push_enabled: true }));
      }
      const fresh = await fetchPushTokenStatus().catch(() => null);
      if (fresh) setPushStatus(fresh);
    } finally {
      setActivatingPush(false);
    }
  }

  async function handleTestPush() {
    setTestingPush(true);
    setPushFeedback(null);
    try {
      const res = await sendTestPushNotification();
      setPushFeedback({
        tone: res.delivery?.sent && res.delivery.sent > 0 ? "ok" : "warn",
        text: res.detail,
      });
      const list = await fetchNotifications().catch(() => null);
      if (list) setItems(list);
    } catch (err) {
      setPushFeedback({
        tone: "warn",
        text:
          err instanceof Error
            ? err.message
            : "Impossible d'envoyer la notification de test.",
      });
    } finally {
      setTestingPush(false);
    }
  }

  async function handleOpenNotification(note: NotificationItem) {
    if (!note.is_read) {
      await markNotificationRead(note.id).catch(() => {});
      setItems((prev) => prev.map((x) => (x.id === note.id ? { ...x, is_read: true } : x)));
    }
    const parsed = parseNotificationLink(note.link_path);
    if (parsed.screen === "ProductDetail" && parsed.productId) {
      navigation.navigate("ProductDetail", { productId: parsed.productId });
    } else if (parsed.screen === "ChatThreadLookup" && parsed.conversationId) {
      try {
        const convs = await fetchConversations();
        const match = convs.find((c) => c.id === parsed.conversationId);
        if (match) {
          navigation.navigate("ChatThread", {
            conversationId: match.id,
            otherUsername: match.other_username,
            productTitle: match.product_title,
            otherPhoneNumber: match.other_phone_number,
          });
          return;
        }
      } catch {
        // Fallback below
      }
      navigation.navigate("MainTabs");
    } else if (parsed.screen === "Orders") {
      navigation.navigate("Orders");
    } else if (parsed.screen === "SellerDashboard") {
      navigation.navigate("SellerDashboard", { initialSection: parsed.initialSection });
    } else if (parsed.screen === "Negotiations") {
      navigation.navigate("Negotiations");
    } else if (parsed.screen === "Disputes") {
      navigation.navigate("Disputes");
    } else if (parsed.screen === "Settings") {
      navigation.navigate("Settings");
    }
  }

  const deviceCount = pushStatus?.registered_count || 0;
  const pushActiveOnServer = prefs.push_enabled !== false;

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: t.pageBg }}
      contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            load();
          }}
          tintColor={t.accent}
        />
      }
    >
      <SectionHeader
        eyebrow="Alertes"
        title="Notifications"
        actionLabel="Tout lire"
        onAction={async () => {
          await markAllNotificationsRead();
          setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
        }}
      />

      {/* Push Notifications Control Card */}
      <View style={[styles.prefCard, { backgroundColor: t.cardBg, borderColor: t.border }]}>
        <View style={styles.pushHeaderRow}>
          <View style={[styles.pushIconBox, { backgroundColor: t.accentSoft }]}>
            <Ionicons name="notifications-outline" size={18} color={t.accent} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: t.textPrimary, fontSize: 14, fontWeight: "800" }}>
              Notifications push mobiles
            </Text>
            <Text style={{ color: t.textMuted, fontSize: 12, marginTop: 2 }}>
              {deviceCount > 0
                ? `${deviceCount} appareil${deviceCount > 1 ? "s" : ""} connecté${deviceCount > 1 ? "s" : ""}`
                : "Aucun appareil enregistré pour le moment"}
            </Text>
          </View>
          <Switch
            value={pushActiveOnServer}
            onValueChange={(v) => togglePref("push_enabled", v)}
            trackColor={{ true: t.accent, false: t.borderStrong }}
          />
        </View>

        {pushFeedback ? (
          <View
            style={[
              styles.feedbackBox,
              {
                backgroundColor: pushFeedback.tone === "ok" ? t.successBg : t.warningBg,
                borderColor: pushFeedback.tone === "ok" ? t.success : t.warning,
              },
            ]}
          >
            <Text
              style={{
                fontSize: 12.5,
                fontWeight: "600",
                color: pushFeedback.tone === "ok" ? t.success : t.warning,
              }}
            >
              {pushFeedback.text}
            </Text>
          </View>
        ) : null}

        <View style={{ flexDirection: "row", gap: 8 }}>
          <View style={{ flex: 1 }}>
            <PrimaryButton
              title={deviceCount > 0 ? "Actualiser l'appareil" : "Activer sur cet appareil"}
              small
              loading={activatingPush}
              onPress={handleEnablePush}
            />
          </View>
          {deviceCount > 0 ? (
            <View style={{ flex: 1 }}>
              <PrimaryButton
                title="Tester le push"
                variant="outline"
                small
                loading={testingPush}
                onPress={handleTestPush}
              />
            </View>
          ) : null}
        </View>

        <View style={[styles.divider, { backgroundColor: t.border }]} />

        <View style={styles.switchRow}>
          <Text style={{ color: t.textPrimary, fontSize: 13, fontWeight: "600", flex: 1 }}>
            Nouveaux messages
          </Text>
          <Switch
            value={pushActiveOnServer && prefs.push_messages !== false}
            disabled={!pushActiveOnServer}
            onValueChange={(v) => togglePref("push_messages", v)}
            trackColor={{ true: t.accent, false: t.borderStrong }}
          />
        </View>
        <View style={styles.switchRow}>
          <Text style={{ color: t.textPrimary, fontSize: 13, fontWeight: "600", flex: 1 }}>
            Commandes, expéditions et litiges
          </Text>
          <Switch
            value={pushActiveOnServer && prefs.push_orders !== false}
            disabled={!pushActiveOnServer}
            onValueChange={(v) => togglePref("push_orders", v)}
            trackColor={{ true: t.accent, false: t.borderStrong }}
          />
        </View>
        <View style={styles.switchRow}>
          <Text style={{ color: t.textPrimary, fontSize: 13, fontWeight: "600", flex: 1 }}>
            Offres et négociations
          </Text>
          <Switch
            value={pushActiveOnServer && prefs.push_negotiations !== false}
            disabled={!pushActiveOnServer}
            onValueChange={(v) => togglePref("push_negotiations", v)}
            trackColor={{ true: t.accent, false: t.borderStrong }}
          />
        </View>
        <View style={styles.switchRow}>
          <Text style={{ color: t.textPrimary, fontSize: 13, fontWeight: "600", flex: 1 }}>
            Alertes de baisse de prix sur favoris
          </Text>
          <Switch
            value={prefs.price_drop_alerts}
            onValueChange={(v) => togglePref("price_drop_alerts", v)}
            trackColor={{ true: t.accent, false: t.borderStrong }}
          />
        </View>
        <View style={styles.switchRow}>
          <Text style={{ color: t.textPrimary, fontSize: 13, fontWeight: "600", flex: 1 }}>
            Alertes sur recherches sauvegardées
          </Text>
          <Switch
            value={prefs.saved_search_alerts}
            onValueChange={(v) => togglePref("saved_search_alerts", v)}
            trackColor={{ true: t.accent, false: t.borderStrong }}
          />
        </View>
      </View>

      <ErrorBanner message={error} />

      {loading ? (
        <LoadingState />
      ) : items.length === 0 ? (
        <EmptyState
          icon="notifications-off-outline"
          title="Aucune notification"
          subtitle="Vous êtes à jour."
        />
      ) : (
        items.map((note) => (
          <TouchableOpacity
            key={note.id}
            onPress={() => handleOpenNotification(note)}
            style={[
              styles.card,
              {
                backgroundColor: note.is_read ? t.cardBg : t.accentSoft,
                borderColor: note.is_read ? t.border : t.accent,
              },
            ]}
          >
            <View style={{ flex: 1 }}>
              <Text style={{ color: t.textPrimary, fontWeight: "800", fontSize: 14 }}>
                {note.title}
              </Text>
              {note.body ? (
                <Text style={{ color: t.textSecondary, fontSize: 13, marginTop: 3 }}>
                  {note.body}
                </Text>
              ) : null}
              <Text style={{ color: t.textMuted, fontSize: 11, marginTop: 5 }}>
                {formatDateTime(note.created_at)}
              </Text>
            </View>
            <TouchableOpacity
              onPress={async () => {
                await deleteNotification(note.id);
                setItems((prev) => prev.filter((x) => x.id !== note.id));
              }}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name="trash-outline" size={18} color={t.textMuted} />
            </TouchableOpacity>
          </TouchableOpacity>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  prefCard: { padding: 14, borderRadius: 14, borderWidth: 1, marginBottom: 14, gap: 10 },
  pushHeaderRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  pushIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  feedbackBox: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 8,
  },
  divider: { height: StyleSheet.hairlineWidth, marginVertical: 2 },
  switchRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  card: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 10,
  },
});
