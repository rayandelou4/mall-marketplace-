import React, { useCallback, useEffect, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import {
  deleteNotification,
  fetchNotificationPreferences,
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  updateNotificationPreferences,
} from "../api/notifications";
import {
  EmptyState,
  ErrorBanner,
  LoadingState,
  SectionHeader,
} from "../components/FormControls";
import { formatDateTime } from "../lib/format";
import { useTheme } from "../theme/ThemeContext";
import type { NotificationItem, NotificationPreferences } from "../types";

export function NotificationsScreen() {
  const { t } = useTheme();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [prefs, setPrefs] = useState<NotificationPreferences>({
    price_drop_alerts: true,
    saved_search_alerts: true,
  });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [list, prefRes] = await Promise.all([
        fetchNotifications(),
        fetchNotificationPreferences().catch(() => ({
          price_drop_alerts: true,
          saved_search_alerts: true,
        })),
      ]);
      setItems(list);
      setPrefs(prefRes);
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
    const next = { ...prefs, [key]: val };
    setPrefs(next);
    await updateNotificationPreferences({ [key]: val }).catch(() => {});
  }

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

      {/* Preferences Card */}
      <View style={[styles.prefCard, { backgroundColor: t.cardBg, borderColor: t.border }]}>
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
            onPress={async () => {
              if (!note.is_read) {
                await markNotificationRead(note.id).catch(() => {});
                setItems((prev) =>
                  prev.map((x) => (x.id === note.id ? { ...x, is_read: true } : x))
                );
              }
            }}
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
