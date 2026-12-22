import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Image,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { fetchProductDetail } from "../api/catalog";
import { startConversation } from "../api/messaging";
import {
  acceptNegotiation,
  counterNegotiation,
  fetchNegotiations,
  rejectNegotiation,
  withdrawNegotiation,
} from "../api/negotiations";
import {
  ChipSelector,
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
import { useNegotiationSocket } from "../hooks/useNegotiationSocket";
import { resolveBackendAssetUrl } from "../lib/apiClient";
import { formatDateTime, formatPrice } from "../lib/format";
import { useTheme } from "../theme/ThemeContext";
import type { RootStackParamList } from "../navigation/types";
import type { Negotiation } from "../types";

const STATUS_LABELS: Record<string, string> = {
  open: "En cours",
  accepted: "Acceptée",
  rejected: "Refusée",
  withdrawn: "Retirée",
  expired: "Expirée",
  completed: "Commandée",
};

const EVENT_LABELS: Record<string, string> = {
  proposal: "Offre initiale",
  counter_proposal: "Contre-offre",
  accepted: "Acceptée",
  rejected: "Refusée",
  withdrawn: "Retirée",
  expired: "Expirée",
  checkout: "Commandée",
};

function formatRemaining(targetIso?: string | null): string {
  if (!targetIso) return "";
  const diff = new Date(targetIso).getTime() - Date.now();
  if (diff <= 0) return "Expiré";
  const mins = Math.floor(diff / 60_000);
  const hours = Math.floor(mins / 60);
  if (hours >= 24) {
    return `${Math.floor(hours / 24)} j ${hours % 24} h`;
  }
  if (hours > 0) return `${hours} h ${mins % 60} min`;
  return `${Math.max(1, mins)} min`;
}

export function NegotiationsScreen() {
  const { t } = useTheme();
  const { user, isAuthenticated } = useAuth();
  const { addItem } = useCart();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  const [items, setItems] = useState<Negotiation[]>([]);
  const [filter, setFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [counterTarget, setCounterTarget] = useState<Negotiation | null>(null);
  const [counterAmount, setCounterAmount] = useState("");
  const [counterNote, setCounterNote] = useState("");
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

  useNegotiationSocket(isAuthenticated, (payload) => {
    const updated = payload?.negotiation as Negotiation | undefined;
    if (!updated?.id) return;
    setItems((prev) => {
      const exists = prev.some((n) => n.id === updated.id);
      return exists ? prev.map((n) => (n.id === updated.id ? updated : n)) : [updated, ...prev];
    });
  });

  async function handleCheckoutAccepted(neg: Negotiation) {
    try {
      const product = await fetchProductDetail(neg.product);
      const variant = neg.variant
        ? product.variants?.find((v) => v.id === neg.variant) || null
        : null;
      addItem(product, neg.quantity || 1, user?.id || "mobile", variant, neg);
      navigation.navigate("Cart");
    } catch (err) {
      Alert.alert("Erreur", err instanceof Error ? err.message : "Annonce indisponible.");
    }
  }

  async function handleCounter() {
    if (!counterTarget) return;
    const amt = Number(counterAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      Alert.alert("Montant invalide", "Veuillez saisir un montant valide.");
      return;
    }
    setBusy(true);
    try {
      const updated = await counterNegotiation(counterTarget.id, amt, counterNote.trim());
      setItems((prev) => prev.map((n) => (n.id === counterTarget.id ? updated : n)));
      setCounterTarget(null);
      setCounterAmount("");
      setCounterNote("");
    } catch (err) {
      Alert.alert("Erreur", err instanceof Error ? err.message : "Action impossible.");
    } finally {
      setBusy(false);
    }
  }

  async function handleOpenChat(neg: Negotiation) {
    const isBuyer = neg.buyer_username === user?.username;
    const otherUsername = isBuyer ? neg.seller_username : neg.buyer_username;
    try {
      const conv = await startConversation({
        recipient_username: otherUsername,
        content: `Bonjour, concernant la négociation sur « ${neg.product_title} »`,
        product_id: neg.product,
      });
      navigation.navigate("ChatThread", {
        conversationId: conv.id,
        otherUsername: conv.other_username,
        productTitle: conv.product_title,
        otherPhoneNumber: conv.other_phone_number,
      });
    } catch (err) {
      Alert.alert("Erreur", err instanceof Error ? err.message : "Messagerie indisponible.");
    }
  }

  const filtered = useMemo(() => {
    return items.filter((neg) => {
      const isBuyer = neg.buyer_username === user?.username;
      const actionNeeded =
        (neg.status === "open" && neg.turn_username === user?.username) ||
        (neg.status === "accepted" && isBuyer);
      if (filter === "action") return actionNeeded;
      if (filter === "accepted") return neg.status === "accepted";
      if (filter === "closed") {
        return ["rejected", "expired", "withdrawn", "completed"].includes(neg.status);
      }
      return true;
    });
  }, [items, filter, user?.username]);

  const modalMidpoint = useMemo(() => {
    if (!counterTarget) return null;
    const proposals = (counterTarget.events || []).filter((e) =>
      ["proposal", "counter_proposal"].includes(e.kind)
    );
    const latestOffer = Number(proposals.at(-1)?.amount || 0);
    const isBuyer = counterTarget.buyer_username === user?.username;
    const askingPrice = Number(counterTarget.asking_price || 0);
    if (isBuyer) {
      const prevBuyer = proposals
        .filter((e) => e.actor_username === user?.username)
        .map((e) => Number(e.amount))
        .at(-1) || 0;
      if (latestOffer > prevBuyer) return Number(((prevBuyer + latestOffer) / 2).toFixed(2));
      return null;
    }
    const prevSeller = proposals
      .filter((e) => e.actor_username === user?.username)
      .map((e) => Number(e.amount))
      .at(-1);
    const ceiling = prevSeller || askingPrice;
    if (latestOffer > 0 && ceiling > latestOffer) {
      return Number(((latestOffer + ceiling) / 2).toFixed(2));
    }
    return null;
  }, [counterTarget, user?.username]);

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
        eyebrow="Offres"
        title="Mes négociations"
        subtitle="48 h par tour · 5 échanges max · 24 h de réservation après accord."
      />

      <View style={{ marginBottom: 14 }}>
        <ChipSelector
          value={filter}
          onChange={setFilter}
          options={[
            { value: "all", label: `Toutes (${items.length})` },
            { value: "action", label: "À traiter" },
            { value: "accepted", label: "Acceptées" },
            { value: "closed", label: "Terminées" },
          ]}
        />
      </View>

      <ErrorBanner message={error} />

      {loading ? (
        <LoadingState />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon="pricetags-outline"
          title="Aucune négociation"
          subtitle="Proposez un prix directement depuis la fiche d'un produit."
        />
      ) : (
        filtered.map((neg) => {
          const latestProposal = [...(neg.events || [])]
            .reverse()
            .find((e) => e.kind === "proposal" || e.kind === "counter_proposal");
          const canAct =
            neg.status === "open" &&
            (neg.turn_username
              ? neg.turn_username === user?.username
              : Boolean(latestProposal && latestProposal.actor_username !== user?.username));
          const isBuyer = neg.buyer_username === user?.username;
          const imgUrl = resolveBackendAssetUrl(neg.product_image);

          return (
            <View
              key={neg.id}
              style={[styles.card, { backgroundColor: t.cardBg, borderColor: t.border }]}
            >
              <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
                {imgUrl ? (
                  <Image source={{ uri: imgUrl }} style={styles.thumb} />
                ) : (
                  <View style={[styles.thumb, { backgroundColor: t.cardAltBg, alignItems: "center", justifyContent: "center" }]}>
                    <Ionicons name="pricetag-outline" size={20} color={t.textMuted} />
                  </View>
                )}
                <View style={{ flex: 1 }}>
                  <View style={styles.rowBetween}>
                    <Text style={{ color: t.textPrimary, fontWeight: "800", fontSize: 15, flex: 1 }} numberOfLines={1}>
                      {neg.product_title}
                    </Text>
                    <StatusBadge
                      label={STATUS_LABELS[neg.status] || neg.status}
                      tone={
                        neg.status === "accepted" || neg.status === "completed"
                          ? "success"
                          : neg.status === "rejected"
                          ? "danger"
                          : "accent"
                      }
                    />
                  </View>
                  <Text style={{ color: t.textMuted, fontSize: 12, marginTop: 2 }}>
                    {isBuyer ? `Vendeur : @${neg.seller_username}` : `Acheteur : @${neg.buyer_username}`}
                    {(neg.quantity || 1) > 1 ? ` · Qté ${neg.quantity}` : ""}
                    {neg.variant_label ? ` · ${neg.variant_label}` : ""}
                  </Text>
                </View>
              </View>

              {/* Price strip */}
              <View style={[styles.priceRow, { borderColor: t.border }]}>
                <View>
                  {neg.asking_price ? (
                    <Text style={{ color: t.textMuted, fontSize: 11, textDecorationLine: "line-through" }}>
                      Prix initial : {formatPrice(neg.asking_price, neg.currency)}
                    </Text>
                  ) : null}
                  <Text style={{ color: neg.status === "accepted" ? t.success : t.textPrimary, fontWeight: "800", fontSize: 16 }}>
                    {formatPrice(neg.accepted_price || latestProposal?.amount || neg.asking_price, neg.currency)}
                    {neg.savings_percent ? ` (-${neg.savings_percent}%)` : ""}
                  </Text>
                </View>
                <Text style={{ color: t.textMuted, fontSize: 11 }}>
                  {neg.status === "open"
                    ? `${neg.proposal_count}/${neg.max_proposals} · ${formatRemaining(neg.expires_at)}`
                    : neg.status === "accepted"
                      ? `Réservé · ${formatRemaining(neg.reserved_until)}`
                      : `${neg.proposal_count}/${neg.max_proposals} échanges`}
                </Text>
              </View>

              {/* Timeline */}
              <View style={{ marginTop: 8, gap: 6 }}>
                {(neg.events || []).map((ev) => (
                  <View
                    key={ev.id}
                    style={[styles.evRow, { backgroundColor: t.cardAltBg, borderColor: t.border }]}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: t.textPrimary, fontSize: 12, fontWeight: "600" }}>
                        @{ev.actor_username} · {EVENT_LABELS[ev.kind] || ev.kind}
                        {ev.amount ? ` : ${formatPrice(ev.amount, neg.currency)}` : ""}
                      </Text>
                      {ev.note ? (
                        <Text style={{ color: t.textMuted, fontSize: 11, marginTop: 2, fontStyle: "italic" }}>
                          « {ev.note} »
                        </Text>
                      ) : null}
                    </View>
                    <Text style={{ color: t.textMuted, fontSize: 11, marginLeft: 8 }}>
                      {formatDateTime(ev.created_at)}
                    </Text>
                  </View>
                ))}
              </View>

              {/* Action Buttons */}
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 }}>
                {canAct ? (
                  <>
                    <PrimaryButton
                      title={`Accepter ${formatPrice(latestProposal?.amount, neg.currency)}`}
                      small
                      onPress={async () => {
                        try {
                          const updated = await acceptNegotiation(neg.id);
                          setItems((prev) => prev.map((x) => (x.id === neg.id ? updated : x)));
                        } catch (err) {
                          Alert.alert("Erreur", err instanceof Error ? err.message : "Action impossible.");
                        }
                      }}
                    />
                    {neg.proposal_count < neg.max_proposals ? (
                      <PrimaryButton
                        title="Contre-offre"
                        variant="secondary"
                        small
                        onPress={() => {
                          setCounterTarget(neg);
                          setCounterAmount("");
                          setCounterNote("");
                        }}
                      />
                    ) : null}
                    <PrimaryButton
                      title="Refuser"
                      variant="danger"
                      small
                      onPress={async () => {
                        try {
                          const updated = await rejectNegotiation(neg.id);
                          setItems((prev) => prev.map((x) => (x.id === neg.id ? updated : x)));
                        } catch (err) {
                          Alert.alert("Erreur", err instanceof Error ? err.message : "Action impossible.");
                        }
                      }}
                    />
                  </>
                ) : null}

                {neg.status === "open" && isBuyer && !canAct ? (
                  <PrimaryButton
                    title="Retirer mon offre"
                    variant="outline"
                    small
                    onPress={() =>
                      Alert.alert("Retirer l'offre", "Voulez-vous annuler cette proposition ?", [
                        { text: "Non", style: "cancel" },
                        {
                          text: "Retirer",
                          style: "destructive",
                          onPress: async () => {
                            try {
                              const updated = await withdrawNegotiation(neg.id);
                              setItems((prev) => prev.map((x) => (x.id === neg.id ? updated : x)));
                            } catch (err) {
                              Alert.alert("Erreur", err instanceof Error ? err.message : "Action impossible.");
                            }
                          },
                        },
                      ])
                    }
                  />
                ) : null}

                {neg.status === "accepted" && isBuyer ? (
                  <PrimaryButton
                    title="Commander au prix convenu"
                    icon="cart-outline"
                    small
                    onPress={() => handleCheckoutAccepted(neg)}
                  />
                ) : null}

                <PrimaryButton
                  title="Discuter"
                  icon="chatbubble-outline"
                  variant="outline"
                  small
                  onPress={() => handleOpenChat(neg)}
                />
              </View>
            </View>
          );
        })
      )}

      <Modal
        visible={Boolean(counterTarget)}
        transparent
        animationType="fade"
        onRequestClose={() => setCounterTarget(null)}
      >
        <View style={[styles.backdrop, { backgroundColor: t.overlayBg }]}>
          <View style={[styles.modalCard, { backgroundColor: t.cardBg }]}>
            <Text style={{ color: t.textPrimary, fontWeight: "800", fontSize: 17, marginBottom: 4 }}>
              Envoyer une contre-offre
            </Text>
            {counterTarget ? (
              <Text style={{ color: t.textMuted, fontSize: 12, marginBottom: 10 }}>
                Dernière proposition : {formatPrice(counterTarget.latest_offer_amount, counterTarget.currency)}
              </Text>
            ) : null}
            {modalMidpoint ? (
              <TouchableOpacity
                onPress={() => setCounterAmount(String(modalMidpoint))}
                style={{
                  alignSelf: "flex-start",
                  paddingHorizontal: 10,
                  paddingVertical: 7,
                  borderRadius: 10,
                  borderWidth: 1,
                  borderColor: t.borderStrong,
                  backgroundColor: t.cardAltBg,
                  marginBottom: 10,
                }}
              >
                <Text style={{ color: t.accent, fontSize: 12, fontWeight: "700" }}>
                  Couper en deux · {formatPrice(modalMidpoint, counterTarget?.currency || "USD")}
                </Text>
              </TouchableOpacity>
            ) : null}
            <InputField
              label={`Nouveau montant (${counterTarget?.currency || "USD"})`}
              value={counterAmount}
              onChangeText={setCounterAmount}
              keyboardType="numeric"
            />
            <InputField
              label="Message court (optionnel)"
              value={counterNote}
              onChangeText={setCounterNote}
              placeholder="Ex. Dernier effort possible"
            />
            <View style={{ flexDirection: "row", gap: 10 }}>
              <View style={{ flex: 1 }}>
                <PrimaryButton title="Annuler" variant="outline" onPress={() => setCounterTarget(null)} />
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
  thumb: { width: 52, height: 52, borderRadius: 12 },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  priceRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-end",
    borderTopWidth: StyleSheet.hairlineWidth,
    marginTop: 10,
    paddingTop: 10,
  },
  evRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    padding: 9,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
  },
  backdrop: { flex: 1, justifyContent: "center", padding: 20 },
  modalCard: { borderRadius: 18, padding: 18 },
});
