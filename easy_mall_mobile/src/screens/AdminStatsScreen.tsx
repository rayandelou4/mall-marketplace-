import React, { useCallback, useEffect, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { fetchAdminOverview } from "../api/admin";
import { ErrorBanner, LoadingState, PrimaryButton, SectionHeader } from "../components/FormControls";
import { useAuth } from "../context/AuthContext";
import { formatPrice } from "../lib/format";
import type { RootStackParamList } from "../navigation/types";
import { useTheme } from "../theme/ThemeContext";
import type { AdminStats } from "../types";

type NavProp = NativeStackNavigationProp<RootStackParamList>;

const ORDER_STATUS_LABELS: Record<string, string> = {
  pending: "En attente",
  paid: "Payées",
  shipped: "Expédiées",
  delivered: "Livrées",
  cancelled: "Annulées",
  disputed: "En litige",
  refunded: "Remboursées",
};

export function AdminStatsScreen() {
  const { t } = useTheme();
  const { user } = useAuth();
  const navigation = useNavigation<NavProp>();
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const data = await fetchAdminOverview();
      setStats(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Accès réservé aux administrateurs.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (!user?.is_staff) {
    return (
      <View style={[styles.guardWrap, { backgroundColor: t.pageBg }]}>
        <ErrorBanner message="Accès restreint : privilèges administrateur requis." />
      </View>
    );
  }

  const totalPendingQueues = stats
    ? stats.moderation.open_product_reports +
      stats.moderation.open_disputes +
      stats.moderation.open_message_reports +
      stats.verification.pending
    : 0;

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: t.pageBg }}
      contentContainerStyle={{ padding: 16, paddingBottom: 36 }}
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
        eyebrow="Centre d'administration"
        title="Pilotage plateforme"
        subtitle="Vue exécutive, files prioritaires et audit sécurité"
      />
      <ErrorBanner message={error} />

      {loading ? (
        <LoadingState />
      ) : stats ? (
        <>
          <View style={styles.grid}>
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => navigation.navigate("AdminModeration", { initialTab: "users" })}
              style={[styles.kpi, { backgroundColor: t.cardBg, borderColor: t.border }]}
            >
              <Text style={{ color: t.textMuted, fontSize: 12 }}>Utilisateurs</Text>
              <Text style={[styles.val, { color: t.textPrimary }]}>{stats.users.total}</Text>
              <Text style={{ color: t.textMuted, fontSize: 11, marginTop: 2 }}>
                +{stats.users.new_last_7_days ?? 0} sur 7 j · {stats.users.staff_count ?? 1} admin
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => navigation.navigate("AdminModeration", { initialTab: "products" })}
              style={[styles.kpi, { backgroundColor: t.cardBg, borderColor: t.border }]}
            >
              <Text style={{ color: t.textMuted, fontSize: 12 }}>Annonces actives</Text>
              <Text style={[styles.val, { color: t.success }]}>
                {stats.products.active_listings}
              </Text>
              <Text style={{ color: t.textMuted, fontSize: 11, marginTop: 2 }}>
                {stats.products.pending_moderation} en attente · {stats.products.services_count ?? 0} serv.
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => navigation.navigate("AdminModeration", { initialTab: "orders" })}
              style={[styles.kpi, { backgroundColor: t.cardBg, borderColor: t.border }]}
            >
              <Text style={{ color: t.textMuted, fontSize: 12 }}>Commandes</Text>
              <Text style={[styles.val, { color: t.textPrimary }]}>{stats.orders.total}</Text>
              <Text style={{ color: t.textMuted, fontSize: 11, marginTop: 2 }}>
                {stats.orders.recent_7_days ?? 0} récentes · {stats.negotiations?.open ?? 0} négo(s)
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => navigation.navigate("AdminModeration", { initialTab: "reports" })}
              style={[styles.kpi, { backgroundColor: t.cardBg, borderColor: t.border }]}
            >
              <Text style={{ color: t.textMuted, fontSize: 12 }}>Files prioritaires</Text>
              <Text
                style={[
                  styles.val,
                  { color: totalPendingQueues > 0 ? t.warning : t.textPrimary },
                ]}
              >
                {totalPendingQueues}
              </Text>
              <Text style={{ color: t.textMuted, fontSize: 11, marginTop: 2 }}>
                {stats.moderation.high_risk_product_reports} alerte(s) risque
              </Text>
            </TouchableOpacity>
          </View>

          <View style={[styles.card, { backgroundColor: t.cardBg, borderColor: t.border }]}>
            <Text style={[styles.cardTitle, { color: t.textPrimary }]}>
              Files d'action immédiate
            </Text>
            {(
              [
                {
                  tab: "reports",
                  label: "Signalements annonces",
                  count: stats.moderation.open_product_reports,
                },
                {
                  tab: "disputes",
                  label: "Litiges commandes",
                  count: stats.moderation.open_disputes,
                },
                {
                  tab: "messages",
                  label: "Messages signalés",
                  count: stats.moderation.open_message_reports,
                },
                {
                  tab: "verifications",
                  label: "Vérifications vendeurs KYC",
                  count: stats.verification.pending,
                },
              ] as const
            ).map((item) => (
              <TouchableOpacity
                key={item.tab}
                onPress={() => navigation.navigate("AdminModeration", { initialTab: item.tab })}
                style={[styles.queueRow, { borderBottomColor: t.border }]}
              >
                <Text style={{ color: t.textSecondary, fontSize: 14, fontWeight: "600" }}>
                  {item.label}
                </Text>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <Text
                    style={[
                      styles.numVal,
                      { color: item.count > 0 ? t.warning : t.textPrimary },
                    ]}
                  >
                    {item.count}
                  </Text>
                  <Ionicons name="chevron-forward" size={16} color={t.textMuted} />
                </View>
              </TouchableOpacity>
            ))}
            <View style={{ marginTop: 10 }}>
              <PrimaryButton
                title="Ouvrir le centre d'opérations"
                icon="shield-checkmark-outline"
                onPress={() => navigation.navigate("AdminModeration", { initialTab: "users" })}
              />
            </View>
          </View>

          <View style={[styles.card, { backgroundColor: t.cardBg, borderColor: t.border }]}>
            <Text style={[styles.cardTitle, { color: t.textPrimary }]}>
              Volume d'affaires & Commissions ({stats.revenue.commission_rate_percent ?? 5}%)
            </Text>
            {Object.keys(stats.revenue.gmv_by_currency).length === 0 ? (
              <Text style={{ color: t.textMuted, fontSize: 13 }}>
                Aucune transaction enregistrée.
              </Text>
            ) : (
              Object.entries(stats.revenue.gmv_by_currency).map(([cur, amt]) => (
                <View key={cur} style={styles.row}>
                  <Text style={{ color: t.textSecondary, fontSize: 13 }}>GMV {cur}</Text>
                  <Text style={[styles.numVal, { color: t.textPrimary }]}>
                    {formatPrice(amt, cur)}
                  </Text>
                </View>
              ))
            )}
            {Object.entries(stats.revenue.commissions_by_currency).map(([cur, amt]) => (
              <View key={`c-${cur}`} style={styles.row}>
                <Text style={{ color: t.textSecondary, fontSize: 13 }}>
                  Commissions estimées ({cur})
                </Text>
                <Text style={[styles.numVal, { color: t.success }]}>
                  {formatPrice(amt, cur)}
                </Text>
              </View>
            ))}
          </View>

          <View style={[styles.card, { backgroundColor: t.cardBg, borderColor: t.border }]}>
            <Text style={[styles.cardTitle, { color: t.textPrimary }]}>
              Commandes par statut
            </Text>
            {Object.entries(stats.orders.by_status).map(([st, cnt]) => (
              <View key={st} style={styles.row}>
                <Text style={{ color: t.textSecondary, fontSize: 13 }}>
                  {ORDER_STATUS_LABELS[st] || st}
                </Text>
                <Text style={[styles.numVal, { color: t.textPrimary }]}>{cnt}</Text>
              </View>
            ))}
          </View>

          <View style={[styles.card, { backgroundColor: t.cardBg, borderColor: t.border }]}>
            <Text style={[styles.cardTitle, { color: t.textPrimary }]}>Top catégories</Text>
            {stats.top_categories.slice(0, 6).map((cat) => (
              <View key={cat.category__name} style={styles.row}>
                <Text style={{ color: t.textSecondary, fontSize: 13 }}>{cat.category__name}</Text>
                <Text style={[styles.numVal, { color: t.textPrimary }]}>{cat.count}</Text>
              </View>
            ))}
          </View>

          <View style={[styles.card, { backgroundColor: t.cardBg, borderColor: t.border }]}>
            <View style={styles.row}>
              <Text style={[styles.cardTitle, { color: t.textPrimary }]}>
                Journal d'audit récent
              </Text>
              <TouchableOpacity
                onPress={() => navigation.navigate("AdminModeration", { initialTab: "governance" })}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Text style={{ color: t.accent, fontSize: 12, fontWeight: "700" }}>
                  Tout voir
                </Text>
              </TouchableOpacity>
            </View>
            {!stats.recent_audits || stats.recent_audits.length === 0 ? (
              <Text style={{ color: t.textMuted, fontSize: 13 }}>
                Aucune opération administrative enregistrée durant cette session.
              </Text>
            ) : (
              stats.recent_audits.slice(0, 5).map((entry) => (
                <View
                  key={entry.id}
                  style={{
                    paddingVertical: 8,
                    borderBottomWidth: StyleSheet.hairlineWidth,
                    borderBottomColor: t.border,
                  }}
                >
                  <Text style={{ color: t.textPrimary, fontSize: 13, fontWeight: "700" }}>
                    @{entry.actor_username} · {entry.action}
                  </Text>
                  <Text style={{ color: t.textMuted, fontSize: 12 }}>
                    {entry.target_label || entry.target_id}
                    {entry.reason ? ` — ${entry.reason}` : ""}
                  </Text>
                </View>
              ))
            )}
          </View>
        </>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  guardWrap: { flex: 1, padding: 16, justifyContent: "center" },
  grid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between" },
  kpi: {
    width: "48.5%",
    minHeight: 96,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 10,
    justifyContent: "space-between",
  },
  val: {
    fontSize: 22,
    fontWeight: "900",
    marginTop: 4,
    fontVariant: ["tabular-nums"],
  },
  card: { padding: 14, borderRadius: 14, borderWidth: 1, marginBottom: 12, gap: 4 },
  cardTitle: { fontSize: 15, fontWeight: "800", marginBottom: 4 },
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 5 },
  queueRow: {
    minHeight: 46,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  numVal: { fontWeight: "800", fontSize: 14, fontVariant: ["tabular-nums"] },
});
