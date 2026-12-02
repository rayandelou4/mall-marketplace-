import React, { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { DISPUTE_REASONS, openDispute } from "../api/moderation";
import {
  cancelOrder,
  confirmOrderReceipt,
  fetchMyOrders,
  hideOrder,
} from "../api/orders";
import { createReview } from "../api/reviews";
import {
  EmptyState,
  ErrorBanner,
  InputField,
  LoadingState,
  PrimaryButton,
  SectionHeader,
  StatusBadge,
} from "../components/FormControls";
import { StarRating } from "../components/StarRating";
import { uploadImageAsset } from "../lib/cloudinary";
import { formatDateTime, formatPrice } from "../lib/format";
import { useTheme } from "../theme/ThemeContext";
import type { RootStackParamList } from "../navigation/types";
import type { Order } from "../types";

const STATUS_MAP: Record<string, { label: string; tone: "warning" | "accent" | "success" | "danger" | "neutral" }> = {
  pending: { label: "En attente", tone: "warning" },
  paid: { label: "Payée", tone: "accent" },
  shipped: { label: "Expédiée", tone: "accent" },
  delivered: { label: "Livrée", tone: "success" },
  cancelled: { label: "Annulée", tone: "neutral" },
  disputed: { label: "En litige", tone: "danger" },
};

export function OrdersScreen() {
  const { t } = useTheme();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Review modal
  const [reviewTarget, setReviewTarget] = useState<{ orderId: string; seller: string } | null>(null);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [savingReview, setSavingReview] = useState(false);

  // Dispute modal
  const [disputeOrderId, setDisputeOrderId] = useState<string | null>(null);
  const [disputeReason, setDisputeReason] = useState(DISPUTE_REASONS[0][0]);
  const [disputeDesc, setDisputeDesc] = useState("");
  const [evidenceUrls, setEvidenceUrls] = useState<string[]>([]);
  const [savingDispute, setSavingDispute] = useState(false);

  const loadOrders = useCallback(async () => {
    setError(null);
    try {
      const list = await fetchMyOrders();
      setOrders(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Chargement impossible.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  async function handleConfirmReceipt(orderId: string) {
    try {
      const updated = await confirmOrderReceipt(orderId);
      setOrders((prev) => prev.map((o) => (o.id === orderId ? updated : o)));
      Alert.alert("Réception confirmée", "Merci ! Vous avez gagné des points de fidélité.");
    } catch (err) {
      Alert.alert("Erreur", err instanceof Error ? err.message : "Action impossible.");
    }
  }

  async function handleCancel(orderId: string) {
    try {
      const updated = await cancelOrder(orderId);
      setOrders((prev) => prev.map((o) => (o.id === orderId ? updated : o)));
    } catch (err) {
      Alert.alert("Erreur", err instanceof Error ? err.message : "Annulation impossible.");
    }
  }

  async function handleHide(orderId: string) {
    try {
      await hideOrder(orderId);
      setOrders((prev) => prev.filter((o) => o.id !== orderId));
    } catch (err) {
      Alert.alert("Erreur", err instanceof Error ? err.message : "Suppression impossible.");
    }
  }

  async function handleSubmitReview() {
    if (!reviewTarget) return;
    setSavingReview(true);
    try {
      await createReview({
        reviewed_username: reviewTarget.seller,
        order_id: reviewTarget.orderId,
        rating,
        comment: comment.trim(),
      });
      setReviewTarget(null);
      setComment("");
      Alert.alert("Merci !", "Votre avis a été publié.");
    } catch (err) {
      Alert.alert("Erreur", err instanceof Error ? err.message : "Envoi impossible.");
    } finally {
      setSavingReview(false);
    }
  }

  async function handlePickEvidence() {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return;
    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.75,
      base64: true,
    });
    if (picked.canceled || !picked.assets[0]) return;
    try {
      const url = await uploadImageAsset(picked.assets[0]);
      setEvidenceUrls((prev) => [...prev, url]);
    } catch (err) {
      Alert.alert("Erreur", err instanceof Error ? err.message : "Upload impossible.");
    }
  }

  async function handleSubmitDispute() {
    if (!disputeOrderId || !disputeDesc.trim()) return;
    setSavingDispute(true);
    try {
      await openDispute({
        order_id: disputeOrderId,
        reason: disputeReason,
        description: disputeDesc.trim(),
        evidence_urls: evidenceUrls,
      });
      setDisputeOrderId(null);
      setDisputeDesc("");
      setEvidenceUrls([]);
      loadOrders();
      Alert.alert("Litige ouvert", "Suivez son traitement depuis le Centre des litiges.", [
        { text: "Voir mes litiges", onPress: () => navigation.navigate("Disputes") },
      ]);
    } catch (err) {
      Alert.alert("Erreur", err instanceof Error ? err.message : "Ouverture impossible.");
    } finally {
      setSavingDispute(false);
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
            loadOrders();
          }}
          tintColor={t.accent}
        />
      }
    >
      <SectionHeader
        eyebrow="Achats"
        title="Mes commandes"
        actionLabel="Mes litiges"
        onAction={() => navigation.navigate("Disputes")}
      />

      <ErrorBanner message={error} />

      {loading ? (
        <LoadingState />
      ) : orders.length === 0 ? (
        <EmptyState
          icon="receipt-outline"
          title="Aucune commande"
          subtitle="Vos achats apparaîtront ici dès votre première commande."
        />
      ) : (
        orders.map((order) => {
          const st = STATUS_MAP[order.status] || { label: order.status, tone: "neutral" as const };
          const seller = order.sellers?.[0] || order.items?.[0]?.seller_username;
          return (
            <View
              key={order.id}
              style={[styles.card, { backgroundColor: t.cardBg, borderColor: t.border }]}
            >
              <View style={styles.rowBetween}>
                <Text style={{ color: t.textPrimary, fontWeight: "800", fontSize: 14 }}>
                  Commande #{order.id.slice(0, 8)}
                </Text>
                <StatusBadge label={st.label} tone={st.tone} />
              </View>
              <Text style={{ color: t.textMuted, fontSize: 12, marginTop: 3 }}>
                {formatDateTime(order.created_at)} · {order.items_count || order.items.length} article(s)
              </Text>

              {order.items.map((it) => (
                <View key={it.id} style={[styles.itemLine, { borderTopColor: t.border }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: t.textPrimary, fontWeight: "600", fontSize: 13 }}>
                      {it.product_title} {it.variant_label ? `(${it.variant_label})` : ""}
                    </Text>
                    <Text style={{ color: t.textMuted, fontSize: 12 }}>
                      x{it.quantity} · @{it.seller_username}
                    </Text>
                  </View>
                  <Text style={{ color: t.textPrimary, fontWeight: "700", fontSize: 13 }}>
                    {formatPrice(it.subtotal, it.currency)}
                  </Text>
                </View>
              ))}

              <View style={[styles.totalLine, { borderTopColor: t.border }]}>
                <Text style={{ color: t.textSecondary, fontWeight: "600" }}>Total</Text>
                <Text style={{ color: t.accent, fontWeight: "900", fontSize: 16 }}>
                  {formatPrice(order.total_amount, order.currency)}
                </Text>
              </View>

              <View style={styles.actionsWrap}>
                {["pending", "paid", "shipped"].includes(order.status) ? (
                  <PrimaryButton
                    title="Confirmer réception"
                    small
                    onPress={() => handleConfirmReceipt(order.id)}
                  />
                ) : null}
                {order.status === "pending" ? (
                  <PrimaryButton
                    title="Annuler"
                    variant="outline"
                    small
                    onPress={() => handleCancel(order.id)}
                  />
                ) : null}
                {order.status === "delivered" && seller ? (
                  <PrimaryButton
                    title="Laisser un avis"
                    variant="secondary"
                    small
                    onPress={() => setReviewTarget({ orderId: order.id, seller })}
                  />
                ) : null}
                {["pending", "paid", "shipped", "delivered"].includes(order.status) ? (
                  <PrimaryButton
                    title="Ouvrir un litige"
                    variant="danger"
                    small
                    onPress={() => setDisputeOrderId(order.id)}
                  />
                ) : null}
                {["delivered", "cancelled"].includes(order.status) ? (
                  <PrimaryButton
                    title="Retirer"
                    variant="outline"
                    small
                    onPress={() => handleHide(order.id)}
                  />
                ) : null}
              </View>
            </View>
          );
        })
      )}

      {/* Review Modal */}
      <Modal visible={Boolean(reviewTarget)} transparent animationType="fade" onRequestClose={() => setReviewTarget(null)}>
        <View style={[styles.backdrop, { backgroundColor: t.overlayBg }]}>
          <View style={[styles.modalCard, { backgroundColor: t.cardBg }]}>
            <Text style={{ color: t.textPrimary, fontWeight: "800", fontSize: 17, marginBottom: 10 }}>
              Évaluer @{reviewTarget?.seller}
            </Text>
            <View style={{ marginBottom: 14 }}>
              <StarRating value={rating} onChange={setRating} size={28} />
            </View>
            <InputField
              label="Votre commentaire"
              value={comment}
              onChangeText={setComment}
              placeholder="Qualité du produit, rapidité, communication..."
              multiline
            />
            <View style={{ flexDirection: "row", gap: 10 }}>
              <View style={{ flex: 1 }}>
                <PrimaryButton title="Annuler" variant="outline" onPress={() => setReviewTarget(null)} />
              </View>
              <View style={{ flex: 1 }}>
                <PrimaryButton title="Publier" loading={savingReview} onPress={handleSubmitReview} />
              </View>
            </View>
          </View>
        </View>
      </Modal>

      {/* Open Dispute Modal */}
      <Modal visible={Boolean(disputeOrderId)} transparent animationType="slide" onRequestClose={() => setDisputeOrderId(null)}>
        <View style={[styles.backdrop, { backgroundColor: t.overlayBg }]}>
          <View style={[styles.modalCard, { backgroundColor: t.cardBg }]}>
            <Text style={{ color: t.textPrimary, fontWeight: "800", fontSize: 17, marginBottom: 10 }}>
              Ouvrir un litige
            </Text>
            <ScrollView style={{ maxHeight: 380 }}>
              {DISPUTE_REASONS.map(([code, label]) => {
                const active = code === disputeReason;
                return (
                  <TouchableOpacity
                    key={code}
                    onPress={() => setDisputeReason(code)}
                    style={[
                      styles.reasonRow,
                      {
                        borderColor: active ? t.accent : t.border,
                        backgroundColor: active ? t.accentSoft : t.cardAltBg,
                      },
                    ]}
                  >
                    <Text style={{ color: t.textPrimary, fontWeight: "600", fontSize: 13 }}>{label}</Text>
                  </TouchableOpacity>
                );
              })}

              <InputField
                label="Description du problème"
                value={disputeDesc}
                onChangeText={setDisputeDesc}
                placeholder="Expliquez clairement la situation..."
                multiline
                required
              />

              <PrimaryButton
                title={`Ajouter une preuve photo (${evidenceUrls.length})`}
                variant="secondary"
                small
                icon="image-outline"
                onPress={handlePickEvidence}
              />
            </ScrollView>

            <View style={{ flexDirection: "row", gap: 10, marginTop: 12 }}>
              <View style={{ flex: 1 }}>
                <PrimaryButton title="Annuler" variant="outline" onPress={() => setDisputeOrderId(null)} />
              </View>
              <View style={{ flex: 1 }}>
                <PrimaryButton
                  title="Envoyer"
                  variant="danger"
                  loading={savingDispute}
                  onPress={handleSubmitDispute}
                />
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
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  itemLine: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingTop: 10,
    marginTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  totalLine: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingTop: 10,
    marginTop: 10,
    borderTopWidth: 1,
  },
  actionsWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 12,
  },
  backdrop: { flex: 1, justifyContent: "center", padding: 18 },
  modalCard: { borderRadius: 18, padding: 18 },
  reasonRow: {
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 8,
  },
});
