import React, { useCallback, useEffect, useState } from "react";
import { Alert, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import {
  decideProductReport,
  fetchDisputes,
  fetchMessageReports,
  fetchProductReports,
  reviewDispute,
  reviewMessageReport,
  toggleAccountSuspension,
} from "../api/moderation";
import {
  fetchAdminVerificationRequests,
  reviewVerificationRequest,
} from "../api/seller";
import {
  ChipSelector,
  EmptyState,
  ErrorBanner,
  LoadingState,
  PrimaryButton,
  SectionHeader,
  StatusBadge,
} from "../components/FormControls";
import { useTheme } from "../theme/ThemeContext";
import type { Dispute, MessageReport, ProductReport, VerificationRequest } from "../types";

type ModTab = "reports" | "disputes" | "messages" | "verifications";

export function AdminModerationScreen() {
  const { t } = useTheme();
  const [tab, setTab] = useState<ModTab>("reports");
  const [reports, setReports] = useState<ProductReport[]>([]);
  const [disputes, setDisputes] = useState<Dispute[]>([]);
  const [msgReports, setMsgReports] = useState<MessageReport[]>([]);
  const [verifs, setVerifs] = useState<VerificationRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setError(null);
    try {
      const [rep, disp, mRep, ver] = await Promise.all([
        fetchProductReports(),
        fetchDisputes(),
        fetchMessageReports(),
        fetchAdminVerificationRequests(),
      ]);
      setReports(rep);
      setDisputes(disp);
      setMsgReports(mRep);
      setVerifs(ver);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Accès réservé aux administrateurs.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: t.pageBg }}
      contentContainerStyle={{ padding: 16, paddingBottom: 36 }}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            loadAll();
          }}
          tintColor={t.accent}
        />
      }
    >
      <SectionHeader eyebrow="Administration" title="Centre de modération" />

      <ChipSelector
        value={tab}
        onChange={setTab}
        options={[
          { value: "reports", label: `Annonces (${reports.length})` },
          { value: "disputes", label: `Litiges (${disputes.length})` },
          { value: "messages", label: `Messages (${msgReports.length})` },
          { value: "verifications", label: `Vérifs (${verifs.length})` },
        ]}
      />

      <ErrorBanner message={error} />

      {loading ? (
        <LoadingState />
      ) : null}

      {!loading && tab === "reports" ? (
        <View style={{ marginTop: 14 }}>
          {reports.length === 0 ? (
            <EmptyState title="Aucun signalement d'annonce" />
          ) : (
            reports.map((r) => (
              <View key={r.id} style={[styles.card, { backgroundColor: t.cardBg, borderColor: t.border }]}>
                <View style={styles.rowBetween}>
                  <Text style={{ color: t.textPrimary, fontWeight: "800", flex: 1 }}>{r.product_id}</Text>
                  <StatusBadge label={r.status_display || r.status} tone="warning" />
                </View>
                <Text style={{ color: t.textSecondary, fontSize: 13, marginTop: 4 }}>
                  Motif : {r.reason} · par @{r.reporter_username}
                </Text>
                {r.description ? (
                  <Text style={{ color: t.textMuted, fontSize: 12, marginTop: 2 }}>{r.description}</Text>
                ) : null}
                <View style={styles.actions}>
                  <PrimaryButton
                    title="Valider & Suspendre"
                    variant="danger"
                    small
                    onPress={async () => {
                      const upd = await decideProductReport(r.id, "valid");
                      setReports((prev) => prev.map((x) => (x.id === r.id ? upd : x)));
                    }}
                  />
                  <PrimaryButton
                    title="Rejeter"
                    variant="outline"
                    small
                    onPress={async () => {
                      const upd = await decideProductReport(r.id, "reject");
                      setReports((prev) => prev.map((x) => (x.id === r.id ? upd : x)));
                    }}
                  />
                </View>
              </View>
            ))
          )}
        </View>
      ) : null}

      {!loading && tab === "disputes" ? (
        <View style={{ marginTop: 14 }}>
          {disputes.length === 0 ? (
            <EmptyState title="Aucun litige" />
          ) : (
            disputes.map((d) => (
              <View key={d.id} style={[styles.card, { backgroundColor: t.cardBg, borderColor: t.border }]}>
                <View style={styles.rowBetween}>
                  <Text style={{ color: t.textPrimary, fontWeight: "800" }}>
                    #{d.order.slice(0, 8)} · @{d.raised_by_username} vs @{d.seller_username}
                  </Text>
                  <StatusBadge label={d.status} tone="accent" />
                </View>
                <Text style={{ color: t.textSecondary, fontSize: 13, marginTop: 4 }}>{d.description}</Text>
                <View style={styles.actions}>
                  <PrimaryButton
                    title="Résoudre"
                    small
                    onPress={async () => {
                      const upd = await reviewDispute(d.id, {
                        status: "resolved",
                        resolution: "Litige résolu en faveur de l'acheteur.",
                      });
                      setDisputes((prev) => prev.map((x) => (x.id === d.id ? upd : x)));
                    }}
                  />
                  <PrimaryButton
                    title="Rejeter"
                    variant="danger"
                    small
                    onPress={async () => {
                      const upd = await reviewDispute(d.id, {
                        status: "rejected",
                        resolution: "Preuves insuffisantes.",
                      });
                      setDisputes((prev) => prev.map((x) => (x.id === d.id ? upd : x)));
                    }}
                  />
                </View>
              </View>
            ))
          )}
        </View>
      ) : null}

      {!loading && tab === "messages" ? (
        <View style={{ marginTop: 14 }}>
          {msgReports.length === 0 ? (
            <EmptyState title="Aucun signalement de message" />
          ) : (
            msgReports.map((m) => (
              <View key={m.id} style={[styles.card, { backgroundColor: t.cardBg, borderColor: t.border }]}>
                <View style={styles.rowBetween}>
                  <Text style={{ color: t.textPrimary, fontWeight: "800" }}>@{m.reported_username}</Text>
                  <StatusBadge label={m.status} tone="warning" />
                </View>
                <Text style={{ color: t.textSecondary, fontSize: 13, marginTop: 4 }}>
                  « {m.message_data?.content || m.description} »
                </Text>
                <View style={styles.actions}>
                  <PrimaryButton
                    title="Traiter"
                    small
                    onPress={async () => {
                      const upd = await reviewMessageReport(m.id, {
                        status: "valid",
                        review_notes: "Avertissement envoyé",
                      });
                      setMsgReports((prev) => prev.map((x) => (x.id === m.id ? upd : x)));
                    }}
                  />
                  {m.reported_user_id ? (
                    <PrimaryButton
                      title={m.reported_user_is_suspended ? "Réactiver" : "Suspendre"}
                      variant="danger"
                      small
                      onPress={async () => {
                        await toggleAccountSuspension(
                          m.reported_user_id!,
                          !m.reported_user_is_suspended
                        );
                        loadAll();
                      }}
                    />
                  ) : null}
                </View>
              </View>
            ))
          )}
        </View>
      ) : null}

      {!loading && tab === "verifications" ? (
        <View style={{ marginTop: 14 }}>
          {verifs.length === 0 ? (
            <EmptyState title="Aucune demande de vérification" />
          ) : (
            verifs.map((v) => (
              <View key={v.id} style={[styles.card, { backgroundColor: t.cardBg, borderColor: t.border }]}>
                <View style={styles.rowBetween}>
                  <Text style={{ color: t.textPrimary, fontWeight: "800" }}>
                    {v.user_display_name} · {v.target_level_display}
                  </Text>
                  <StatusBadge label={v.status} tone="accent" />
                </View>
                <Text style={{ color: t.textSecondary, fontSize: 12, marginTop: 4 }}>
                  {v.verification_type_display} · {v.documents?.length || 0} pièce(s)
                </Text>
                <View style={styles.actions}>
                  <PrimaryButton
                    title="Approuver"
                    small
                    onPress={async () => {
                      const upd = await reviewVerificationRequest(v.id, { decision: "approve" });
                      setVerifs((prev) => prev.map((x) => (x.id === v.id ? upd : x)));
                      Alert.alert("Approuvé", "Certification accordée.");
                    }}
                  />
                  <PrimaryButton
                    title="Refuser"
                    variant="danger"
                    small
                    onPress={async () => {
                      const upd = await reviewVerificationRequest(v.id, {
                        decision: "reject",
                        rejection_reason: "Document illisible ou incomplet.",
                      });
                      setVerifs((prev) => prev.map((x) => (x.id === v.id ? upd : x)));
                    }}
                  />
                </View>
              </View>
            ))
          )}
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  card: { padding: 14, borderRadius: 16, borderWidth: 1, marginBottom: 12 },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 },
});
