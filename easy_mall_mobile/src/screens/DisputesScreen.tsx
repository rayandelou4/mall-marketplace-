import React, { useCallback, useEffect, useState } from "react";
import { Alert, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { appealDispute, fetchDisputes, replyDispute } from "../api/moderation";
import {
  EmptyState,
  ErrorBanner,
  InputField,
  LoadingState,
  PrimaryButton,
  SectionHeader,
  StatusBadge,
} from "../components/FormControls";
import { formatDateTime } from "../lib/format";
import { useTheme } from "../theme/ThemeContext";
import type { Dispute } from "../types";

export function DisputesScreen() {
  const { t } = useTheme();
  const [disputes, setDisputes] = useState<Dispute[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [replyText, setReplyText] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const list = await fetchDisputes();
      setDisputes(list);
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

  async function handleReply(id: string) {
    const body = (replyText[id] || "").trim();
    if (!body) return;
    setBusyId(id);
    try {
      const updated = await replyDispute(id, { body });
      setDisputes((prev) => prev.map((d) => (d.id === id ? updated : d)));
      setReplyText((prev) => ({ ...prev, [id]: "" }));
    } catch (err) {
      Alert.alert("Erreur", err instanceof Error ? err.message : "Envoi impossible.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleAppeal(id: string) {
    const body = (replyText[id] || "Je conteste cette décision et demande un réexamen.").trim();
    setBusyId(id);
    try {
      const updated = await appealDispute(id, { body });
      setDisputes((prev) => prev.map((d) => (d.id === id ? updated : d)));
      setReplyText((prev) => ({ ...prev, [id]: "" }));
    } catch (err) {
      Alert.alert("Erreur", err instanceof Error ? err.message : "Contestation impossible.");
    } finally {
      setBusyId(null);
    }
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
      <SectionHeader eyebrow="Protection acheteur" title="Centre des litiges" />
      <ErrorBanner message={error} />

      {loading ? (
        <LoadingState />
      ) : disputes.length === 0 ? (
        <EmptyState
          icon="shield-checkmark-outline"
          title="Aucun litige en cours"
          subtitle="Tous vos échanges et commandes se déroulent sans incident."
        />
      ) : (
        disputes.map((d) => (
          <View
            key={d.id}
            style={[styles.card, { backgroundColor: t.cardBg, borderColor: t.border }]}
          >
            <View style={styles.rowBetween}>
              <Text style={{ color: t.textPrimary, fontWeight: "800", fontSize: 14 }}>
                Commande #{d.order.slice(0, 8)}
              </Text>
              <StatusBadge
                label={d.status}
                tone={
                  d.status === "resolved"
                    ? "success"
                    : d.status === "rejected"
                    ? "danger"
                    : "warning"
                }
              />
            </View>
            <Text style={{ color: t.textSecondary, fontWeight: "700", fontSize: 13, marginTop: 4 }}>
              Motif : {d.reason_display || d.reason}
            </Text>
            <Text style={{ color: t.textMuted, fontSize: 12, marginTop: 2 }}>
              Acheteur : @{d.raised_by_username} · Vendeur : @{d.seller_username}
            </Text>
            {d.resolution ? (
              <View style={[styles.resolutionBox, { backgroundColor: t.accentSoft }]}>
                <Text style={{ color: t.accent, fontWeight: "700", fontSize: 12 }}>
                  Décision : {d.resolution}
                </Text>
              </View>
            ) : null}

            {/* Timeline */}
            <View style={{ marginTop: 12, gap: 8 }}>
              {(d.messages || []).map((m) => (
                <View
                  key={m.id}
                  style={[styles.msgBox, { backgroundColor: t.cardAltBg, borderColor: t.border }]}
                >
                  <View style={styles.rowBetween}>
                    <Text style={{ color: t.textPrimary, fontWeight: "700", fontSize: 12 }}>
                      @{m.author_username} · {m.kind_display || m.kind}
                    </Text>
                    <Text style={{ color: t.textMuted, fontSize: 11 }}>
                      {formatDateTime(m.created_at)}
                    </Text>
                  </View>
                  <Text style={{ color: t.textSecondary, fontSize: 13, marginTop: 4 }}>{m.body}</Text>
                </View>
              ))}
            </View>

            <View style={{ marginTop: 12 }}>
              <InputField
                label="Ajouter une réponse ou précision"
                value={replyText[d.id] || ""}
                onChangeText={(v) => setReplyText((prev) => ({ ...prev, [d.id]: v }))}
                placeholder="Votre message..."
              />
              <View style={{ flexDirection: "row", gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <PrimaryButton
                    title="Répondre"
                    small
                    loading={busyId === d.id}
                    onPress={() => handleReply(d.id)}
                  />
                </View>
                {d.appeal_allowed ? (
                  <View style={{ flex: 1 }}>
                    <PrimaryButton
                      title="Faire appel"
                      variant="danger"
                      small
                      loading={busyId === d.id}
                      onPress={() => handleAppeal(d.id)}
                    />
                  </View>
                ) : null}
              </View>
            </View>
          </View>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  card: { padding: 14, borderRadius: 16, borderWidth: 1, marginBottom: 14 },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  resolutionBox: { padding: 10, borderRadius: 10, marginTop: 8 },
  msgBox: { padding: 10, borderRadius: 10, borderWidth: 1 },
});
