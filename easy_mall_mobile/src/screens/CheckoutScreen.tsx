import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation, useRoute, type RouteProp } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import {
  createPrivateAddress,
  fetchPrivateAddresses,
} from "../api/localization";
import {
  createOrder,
  fetchCheckoutQuote,
  fetchLoyaltyAccount,
} from "../api/orders";
import {
  ErrorBanner,
  InputField,
  LoadingState,
  PrimaryButton,
  SectionHeader,
  StatusBadge,
} from "../components/FormControls";
import { useCart } from "../context/CartContext";
import { formatPrice } from "../lib/format";
import { useTheme } from "../theme/ThemeContext";
import type { RootStackParamList } from "../navigation/types";
import type { CheckoutQuote, LoyaltyAccount, PrivateAddress } from "../types";

export function CheckoutScreen() {
  const { t } = useTheme();
  const { items, clearCurrency } = useCart();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<RootStackParamList, "Checkout">>();
  const { currency } = route.params;

  const currencyItems = useMemo(
    () => items.filter((i) => (i.product.currency || "USD") === currency),
    [items, currency]
  );

  const [addresses, setAddresses] = useState<PrivateAddress[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState<string | null>(null);
  const [loyalty, setLoyalty] = useState<LoyaltyAccount | null>(null);
  const [pointsToRedeem, setPointsToRedeem] = useState("0");
  const [quote, setQuote] = useState<CheckoutQuote | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [addrModal, setAddrModal] = useState(false);
  const [newLabel, setNewLabel] = useState("Domicile");
  const [newArea, setNewArea] = useState("Kinshasa");
  const [newStreet, setNewStreet] = useState("");
  const [newPhone, setNewPhone] = useState("");

  const needsDelivery = currencyItems.some((i) => i.product.sale_method !== "pickup");

  const loadCheckout = useCallback(async () => {
    if (currencyItems.length === 0) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [addrs, loy] = await Promise.all([
        fetchPrivateAddresses().catch(() => []),
        fetchLoyaltyAccount().catch(() => null),
      ]);
      setAddresses(addrs);
      const def = addrs.find((a) => a.is_default) || addrs[0];
      if (def) setSelectedAddressId(def.id);
      setLoyalty(loy);
    } finally {
      setLoading(false);
    }
  }, [currencyItems.length]);

  useEffect(() => {
    loadCheckout();
  }, [loadCheckout]);

  useEffect(() => {
    if (currencyItems.length === 0) return;
    const payload = {
      items: currencyItems.map((i) => ({
        product_id: i.product.id,
        variant_id: i.variant?.id || null,
        negotiation_id: i.negotiation?.id || null,
        quantity: i.quantity,
      })),
      points_to_redeem: Math.max(0, Math.floor(Number(pointsToRedeem) || 0)),
    };
    fetchCheckoutQuote(payload)
      .then(setQuote)
      .catch(() => {});
  }, [currencyItems, pointsToRedeem]);

  async function handleAddAddress() {
    if (!newStreet.trim()) return;
    try {
      const created = await createPrivateAddress({
        label: newLabel.trim(),
        country_code: "CD",
        country_name: "République démocratique du Congo",
        administrative_area_name: newArea.trim(),
        street_address: newStreet.trim(),
        phone_number: newPhone.trim(),
        is_default: true,
      });
      setAddresses((prev) => [created, ...prev]);
      setSelectedAddressId(created.id);
      setAddrModal(false);
      setNewStreet("");
    } catch (err) {
      Alert.alert("Erreur", err instanceof Error ? err.message : "Ajout impossible.");
    }
  }

  async function handleConfirmOrder() {
    if (needsDelivery && !selectedAddressId) {
      setError("Veuillez sélectionner ou ajouter une adresse de livraison.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await createOrder({
        items: currencyItems.map((i) => ({
          product_id: i.product.id,
          variant_id: i.variant?.id || null,
          negotiation_id: i.negotiation?.id || null,
          quantity: i.quantity,
        })),
        private_address_id: needsDelivery ? selectedAddressId || undefined : undefined,
        payment_method: "cash",
        points_to_redeem: Math.max(0, Math.floor(Number(pointsToRedeem) || 0)),
      });
      clearCurrency(currency);
      Alert.alert("Commande confirmée !", "Suivez l'avancement depuis Mes commandes.", [
        { text: "Voir mes commandes", onPress: () => navigation.replace("Orders") },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Commande refusée.");
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: t.pageBg }}>
        <LoadingState />
      </View>
    );
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: t.pageBg }}
      contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
    >
      <SectionHeader
        eyebrow="Finaliser l'achat"
        title={`Validation (${currency})`}
        subtitle={`${currencyItems.length} article${currencyItems.length > 1 ? "s" : ""}`}
      />

      <ErrorBanner message={error} />

      {/* Delivery Address */}
      {needsDelivery ? (
        <View style={[styles.card, { backgroundColor: t.cardBg, borderColor: t.border }]}>
          <View style={styles.rowBetween}>
            <Text style={[styles.cardTitle, { color: t.textPrimary }]}>Adresse de livraison</Text>
            <TouchableOpacity onPress={() => setAddrModal(true)}>
              <Text style={{ color: t.accent, fontWeight: "700", fontSize: 13 }}>+ Nouvelle</Text>
            </TouchableOpacity>
          </View>

          {addresses.length === 0 ? (
            <Text style={{ color: t.textMuted, fontSize: 13, marginTop: 8 }}>
              Aucune adresse enregistrée. Ajoutez-en une pour la livraison.
            </Text>
          ) : (
            addresses.map((addr) => {
              const selected = addr.id === selectedAddressId;
              return (
                <TouchableOpacity
                  key={addr.id}
                  onPress={() => setSelectedAddressId(addr.id)}
                  style={[
                    styles.addrRow,
                    {
                      borderColor: selected ? t.accent : t.border,
                      backgroundColor: selected ? t.accentSoft : t.cardAltBg,
                    },
                  ]}
                >
                  <Ionicons
                    name={selected ? "radio-button-on" : "radio-button-off"}
                    size={18}
                    color={selected ? t.accent : t.textMuted}
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: t.textPrimary, fontWeight: "700", fontSize: 13 }}>
                      {addr.label || "Adresse"} {addr.is_default ? "· Par défaut" : ""}
                    </Text>
                    <Text style={{ color: t.textSecondary, fontSize: 12, marginTop: 2 }}>
                      {addr.street_address}, {addr.administrative_area_name || addr.administrative_area?.name}
                    </Text>
                    {addr.phone_number ? (
                      <Text style={{ color: t.textMuted, fontSize: 11 }}>{addr.phone_number}</Text>
                    ) : null}
                  </View>
                </TouchableOpacity>
              );
            })
          )}
        </View>
      ) : null}

      {/* Loyalty Points */}
      {loyalty && loyalty.points_balance > 0 ? (
        <View style={[styles.card, { backgroundColor: t.cardBg, borderColor: t.border }]}>
          <Text style={[styles.cardTitle, { color: t.textPrimary }]}>Points de fidélité</Text>
          <Text style={{ color: t.textMuted, fontSize: 12, marginTop: 4, marginBottom: 8 }}>
            Solde disponible : {loyalty.points_balance} points (max {loyalty.max_redemption_percent}% du total)
          </Text>
          <InputField
            label="Points à utiliser"
            value={pointsToRedeem}
            onChangeText={setPointsToRedeem}
            keyboardType="numeric"
          />
        </View>
      ) : null}

      {/* Payment Method */}
      <View style={[styles.card, { backgroundColor: t.cardBg, borderColor: t.border }]}>
        <Text style={[styles.cardTitle, { color: t.textPrimary, marginBottom: 10 }]}>
          Mode de paiement
        </Text>
        <View style={[styles.payRow, { borderColor: t.accent, backgroundColor: t.accentSoft }]}>
          <Ionicons name="cash-outline" size={20} color={t.accent} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: t.textPrimary, fontWeight: "700", fontSize: 14 }}>
              Paiement à la livraison / au retrait
            </Text>
            <Text style={{ color: t.textSecondary, fontSize: 12 }}>
              Réglez directement lors de la remise de votre commande.
            </Text>
          </View>
          <Ionicons name="checkmark-circle" size={20} color={t.accent} />
        </View>

        <View style={[styles.payRow, { borderColor: t.border, opacity: 0.55, marginTop: 8 }]}>
          <Ionicons name="phone-portrait-outline" size={20} color={t.textMuted} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: t.textPrimary, fontWeight: "700", fontSize: 14 }}>
              Mobile Money (M-Pesa / Orange / Airtel)
            </Text>
          </View>
          <StatusBadge label="Bientôt disponible" />
        </View>
      </View>

      {/* Quote Summary */}
      <View style={[styles.card, { backgroundColor: t.cardBg, borderColor: t.border }]}>
        <Text style={[styles.cardTitle, { color: t.textPrimary, marginBottom: 10 }]}>
          Récapitulatif
        </Text>
        {quote?.items.map((line, idx) => (
          <View key={idx} style={styles.summaryLine}>
            <Text style={{ color: t.textSecondary, fontSize: 13, flex: 1 }}>
              {currencyItems[idx]?.product.title} (x{line.quantity})
              {line.promotion_name ? ` · ${line.promotion_name}` : ""}
            </Text>
            <Text style={{ color: t.textPrimary, fontWeight: "700", fontSize: 13 }}>
              {formatPrice(line.unit_price * line.quantity + line.shipping_cost, currency)}
            </Text>
          </View>
        ))}

        {quote && quote.promotion_discount > 0 ? (
          <View style={styles.summaryLine}>
            <Text style={{ color: t.success, fontSize: 13 }}>Remise promotions</Text>
            <Text style={{ color: t.success, fontWeight: "700", fontSize: 13 }}>
              -{formatPrice(quote.promotion_discount, currency)}
            </Text>
          </View>
        ) : null}

        {quote && quote.loyalty_discount > 0 ? (
          <View style={styles.summaryLine}>
            <Text style={{ color: t.success, fontSize: 13 }}>
              Fidélité ({quote.points_redeemed} pts)
            </Text>
            <Text style={{ color: t.success, fontWeight: "700", fontSize: 13 }}>
              -{formatPrice(quote.loyalty_discount, currency)}
            </Text>
          </View>
        ) : null}

        <View style={[styles.totalRow, { borderTopColor: t.border }]}>
          <Text style={{ color: t.textPrimary, fontWeight: "800", fontSize: 16 }}>Total à payer</Text>
          <Text style={{ color: t.accent, fontWeight: "900", fontSize: 20 }}>
            {formatPrice(quote?.total ?? 0, currency)}
          </Text>
        </View>

        <View style={{ marginTop: 14 }}>
          <PrimaryButton
            title="Confirmer la commande"
            icon="bag-check-outline"
            loading={submitting}
            onPress={handleConfirmOrder}
          />
        </View>
      </View>

      {/* New Address Modal */}
      <Modal visible={addrModal} transparent animationType="slide" onRequestClose={() => setAddrModal(false)}>
        <View style={[styles.backdrop, { backgroundColor: t.overlayBg }]}>
          <View style={[styles.sheet, { backgroundColor: t.cardBg }]}>
            <Text style={[styles.cardTitle, { color: t.textPrimary, marginBottom: 12 }]}>
              Nouvelle adresse
            </Text>
            <InputField label="Libellé" value={newLabel} onChangeText={setNewLabel} />
            <InputField label="Ville / Province" value={newArea} onChangeText={setNewArea} />
            <InputField
              label="Rue, avenue, numéro"
              value={newStreet}
              onChangeText={setNewStreet}
              required
            />
            <InputField
              label="Téléphone"
              value={newPhone}
              onChangeText={setNewPhone}
              keyboardType="phone-pad"
            />
            <View style={{ flexDirection: "row", gap: 10 }}>
              <View style={{ flex: 1 }}>
                <PrimaryButton title="Annuler" variant="outline" onPress={() => setAddrModal(false)} />
              </View>
              <View style={{ flex: 1 }}>
                <PrimaryButton title="Enregistrer" onPress={handleAddAddress} />
              </View>
            </View>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: 15,
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 14,
  },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  cardTitle: { fontSize: 15, fontWeight: "800" },
  addrRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    marginTop: 10,
  },
  payRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  summaryLine: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 8,
    gap: 8,
  },
  totalRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingTop: 12,
    marginTop: 6,
    borderTopWidth: 1,
  },
  backdrop: { flex: 1, justifyContent: "flex-end" },
  sheet: { borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 18 },
});
