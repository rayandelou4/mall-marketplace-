import React, { useCallback, useEffect, useState } from "react";
import { Alert, Modal, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { fetchProductDetail } from "../api/catalog";
import {
  acceptNegotiation,
  counterNegotiation,
  fetchNegotiations,
  rejectNegotiation,
} from "../api/negotiations";
import {
  EmptyState,
  ErrorBanner,
  InputField,
  LoadingState,
  PrimaryButton,
  SectionHeader,
  StatusBadge,
} from "../components/FormControls";
import { useAuth } from "../context/AuthContext";
import { useCart } from "../context/CartContext";
import { formatDateTime, formatPrice } from "../lib/format";
import { useTheme } from "../theme/ThemeContext";
import type { RootStackParamList } from "../navigation/types";
import type { Negotiation } from "../types";

export function NegotiationsScreen() {
  const { t } = useTheme();
  const { user } = useAuth();
  const { addItem } = useCart();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  const [items, setItems] = useState<Negotiation[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [counterId, setCounterId] = useState<string | null>(null);
  const [counterAmount, setCounterAmount] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const list = await fetchNegotiations();
      setItems(list);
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

  async function handleCheckoutAccepted(neg: Negotiation) {
    try {
      const product = await fetchProductDetail(neg.product);
      const variant = neg.variant
        ? product.variants?.find((v) => v.id === neg.variant) || null
        : null;
      addItem(product, 1, user?.id || "mobile", variant, neg);
      navigation.navigate("Cart");
    } catch (err) {
      Alert.alert("Erreur", err instanceof Error ? err.message : "Annonce indisponible.");
    }
  }

  async function handleCounter() {
    if (!counterId) return;
    const amt = Number(counterAmount);
    if (!Number.isFinite(amt) || amt <= 0) return;
    setBusy(true);
    try {
      const updated = await counterNegotiation(counterId, amt);
      setItems((prev) => prev.map((n) => (n.id === counterId ? updated : n)));
      setCounterId(null);
      setCounterAmount("");
    } catch (err) {
      Alert.alert("Erreur", err instanceof Error ? err.message : "Action impossible.");
    } finally {
      setBusy(false);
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
      <SectionHeader eyebrow="Offres" title="Mes négociations" />
      <ErrorBanner message={error} />

      {loading ? (
        <LoadingState />
      ) : items.length === 0 ? (
        <EmptyState
          icon="pricetags-outline"
          title="Aucune négociation"
          subtitle="Proposez un prix directement depuis la fiche d'un produit."
        />
      ) : (
        items.map((neg) => {
          const latestProposal = [...(neg.events || [])]
            .reverse()
            .find((e) => e.kind === "proposal" || e.kind === "counter_proposal");
          const canAct =
            neg.status === "open" &&
            latestProposal &&
            latestProposal.actor_username !== user?.username;
          const isBuyer = neg.buyer_username === user?.username;

          return (
            <View
              key={neg.id}
              style={[styles.card, { backgroundColor: t.cardBg, borderColor: t.border }]}
            >
              <View style={styles.rowBetween}>
                <Text style={{ color: t.textPrimary, fontWeight: "800", fontSize: 15, flex: 1 }}>
                  {neg.product_title}
                </Text>
                <StatusBadge
                  label={neg.status}
                  tone={
                    neg.status === "accepted" || neg.status === "completed"
                      ? "success"
                      : neg.status === "rejected"
                      ? "danger"
                      : "accent"
                  }
                />
              </View>
              <Text style={{ color: t.textMuted, fontSize: 12, marginTop: 3 }}>
                Acheteur : @{neg.buyer_username} · Vendeur : @{neg.seller_username}
              </Text>

              {neg.accepted_price ? (
                <Text style={{ color: t.success, fontWeight: "800", fontSize: 15, marginTop: 6 }}>
                  Prix convenu : {formatPrice(neg.accepted_price, neg.currency)}
                </Text>
              ) : null}

              <View style={{ marginTop: 10, gap: 6 }}>
                {(neg.events || []).map((ev) => (
                  <View
                    key={ev.id}
                    style={[styles.evRow, { backgroundColor: t.cardAltBg, borderColor: t.border }]}
                  >
                    <Text style={{ color: t.textPrimary, fontSize: 12, fontWeight: "600" }}>
                      @{ev.actor_username} ({ev.kind})
                      {ev.amount ? ` · ${formatPrice(ev.amount, neg.currency)}` : ""}
                    </Text>
                    <Text style={{ color: t.textMuted, fontSize: 11 }}>
                      {formatDateTime(ev.created_at)}
                    </Text>
                  </View>
                ))}
              </View>

              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 }}>
                {canAct ? (
                  <>
                    <PrimaryButton
                      title="Accepter"
                      small
                      onPress={async () => {
                        const updated = await acceptNegotiation(neg.id);
                        setItems((prev) => prev.map((x) => (x.id === neg.id ? updated : x)));
                      }}
                    />
                    <PrimaryButton
                      title="Contre-offre"
                      variant="secondary"
                      small
                      onPress={() => setCounterId(neg.id)}
                    />
                    <PrimaryButton
                      title="Refuser"
                      variant="danger"
                      small
                      onPress={async () => {
                        const updated = await rejectNegotiation(neg.id);
                        setItems((prev) => prev.map((x) => (x.id === neg.id ? updated : x)));
                      }}
                    />
                  </>
                ) : null}

                {neg.status === "accepted" && isBuyer ? (
                  <PrimaryButton
                    title="Ajouter au panier au prix convenu"
                    icon="cart-outline"
                    small
                    onPress={() => handleCheckoutAccepted(neg)}
                  />
                ) : null}
              </View>
            </View>
          );
        })
      )}

      <Modal visible={Boolean(counterId)} transparent animationType="fade" onRequestClose={() => setCounterId(null)}>
        <View style={[styles.backdrop, { backgroundColor: t.overlayBg }]}>
          <View style={[styles.modalCard, { backgroundColor: t.cardBg }]}>
            <Text style={{ color: t.textPrimary, fontWeight: "800", fontSize: 17, marginBottom: 10 }}>
              Envoyer une contre-offre
            </Text>
            <InputField
              label="Nouveau montant"
              value={counterAmount}
              onChangeText={setCounterAmount}
              keyboardType="numeric"
            />
            <View style={{ flexDirection: "row", gap: 10 }}>
              <View style={{ flex: 1 }}>
                <PrimaryButton title="Annuler" variant="outline" onPress={() => setCounterId(null)} />
              </View>
              <View style={{ flex: 1 }}>
                <PrimaryButton title="Envoyer" loading={busy} onPress={handleCounter} />
              </View>
            </View>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  card: { padding: 14, borderRadius: 16, borderWidth: 1, marginBottom: 14 },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  evRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    padding: 8,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
  },
  backdrop: { flex: 1, justifyContent: "center", padding: 20 },
  modalCard: { borderRadius: 18, padding: 18 },
});
