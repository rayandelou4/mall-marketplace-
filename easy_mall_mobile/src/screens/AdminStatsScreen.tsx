import React, { useCallback, useEffect, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { fetchAdminStats } from "../api/analytics";
import { ErrorBanner, LoadingState, SectionHeader } from "../components/FormControls";
import { formatPrice } from "../lib/format";
import { useTheme } from "../theme/ThemeContext";
import type { AdminStats } from "../types";

export function AdminStatsScreen() {
  const { t } = useTheme();
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const data = await fetchAdminStats();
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
      <SectionHeader eyebrow="Administration" title="Statistiques plateforme" />
      <ErrorBanner message={error} />

      {loading ? (
        <LoadingState />
      ) : stats ? (
        <>
          <View style={styles.grid}>
            <View style={[styles.kpi, { backgroundColor: t.cardBg, borderColor: t.border }]}>
              <Text style={{ color: t.textMuted, fontSize: 12 }}>Utilisateurs</Text>
              <Text style={[styles.val, { color: t.textPrimary }]}>{stats.users.total}</Text>
            </View>
            <View style={[styles.kpi, { backgroundColor: t.cardBg, borderColor: t.border }]}>
              <Text style={{ color: t.textMuted, fontSize: 12 }}>Vendeurs actifs</Text>
              <Text style={[styles.val, { color: t.accent }]}>{stats.sellers.total}</Text>
            </View>
            <View style={[styles.kpi, { backgroundColor: t.cardBg, borderColor: t.border }]}>
              <Text style={{ color: t.textMuted, fontSize: 12 }}>Annonces actives</Text>
              <Text style={[styles.val, { color: t.success }]}>
                {stats.products.active_listings}
              </Text>
            </View>
            <View style={[styles.kpi, { backgroundColor: t.cardBg, borderColor: t.border }]}>
              <Text style={{ color: t.textMuted, fontSize: 12 }}>Commandes</Text>
              <Text style={[styles.val, { color: t.textPrimary }]}>{stats.orders.total}</Text>
            </View>
          </View>

          <View style={[styles.card, { backgroundColor: t.cardBg, borderColor: t.border }]}>
            <Text style={[styles.cardTitle, { color: t.textPrimary }]}>Volume d'affaires (GMV)</Text>
            {Object.entries(stats.revenue.gmv_by_currency).map(([cur, amt]) => (
              <Text key={cur} style={{ color: t.accent, fontWeight: "900", fontSize: 18 }}>
                {formatPrice(amt, cur)}
              </Text>
            ))}
          </View>

          <View style={[styles.card, { backgroundColor: t.cardBg, borderColor: t.border }]}>
            <Text style={[styles.cardTitle, { color: t.textPrimary }]}>Files de modération</Text>
            <Text style={{ color: t.textSecondary, fontSize: 13 }}>
              Litiges ouverts : {stats.moderation.open_disputes}
            </Text>
            <Text style={{ color: t.textSecondary, fontSize: 13 }}>
              Signalements annonces : {stats.moderation.open_product_reports}
            </Text>
            <Text style={{ color: t.textSecondary, fontSize: 13 }}>
              Signalements messages : {stats.moderation.open_message_reports}
            </Text>
            <Text style={{ color: t.textSecondary, fontSize: 13 }}>
              Vérifications en attente : {stats.verification.pending}
            </Text>
            <Text style={{ color: t.danger, fontSize: 13, fontWeight: "700", marginTop: 4 }}>
              Comptes suspendus : {stats.moderation.suspended_accounts}
            </Text>
          </View>

          <View style={[styles.card, { backgroundColor: t.cardBg, borderColor: t.border }]}>
            <Text style={[styles.cardTitle, { color: t.textPrimary }]}>Top catégories</Text>
            {stats.top_categories.map((cat) => (
              <View key={cat.category__name} style={styles.row}>
                <Text style={{ color: t.textSecondary, fontSize: 13 }}>{cat.category__name}</Text>
                <Text style={{ color: t.textPrimary, fontWeight: "700", fontSize: 13 }}>
                  {cat.count}
                </Text>
              </View>
            ))}
          </View>
        </>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between" },
  kpi: { width: "48.5%", padding: 14, borderRadius: 14, borderWidth: 1, marginBottom: 10 },
  val: { fontSize: 22, fontWeight: "900", marginTop: 4 },
  card: { padding: 14, borderRadius: 16, borderWidth: 1, marginBottom: 12, gap: 4 },
  cardTitle: { fontSize: 15, fontWeight: "800", marginBottom: 4 },
  row: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 4 },
});
