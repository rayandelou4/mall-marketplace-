import React from "react";
import { Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { EmptyState, PrimaryButton, SectionHeader, StatusBadge } from "../components/FormControls";
import { useAuth } from "../context/AuthContext";
import { useCart } from "../context/CartContext";
import { optimizedImageUrl } from "../lib/cloudinary";
import { formatDateTime, formatPrice } from "../lib/format";
import { useTheme } from "../theme/ThemeContext";
import type { RootStackParamList } from "../navigation/types";
import type { CartItem } from "../types";

export function CartScreen() {
  const { t } = useTheme();
  const { isAuthenticated } = useAuth();
  const { items, totalsByCurrency, updateQuantity, removeItem, clear } = useCart();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  if (items.length === 0) {
    return (
      <View style={{ flex: 1, backgroundColor: t.pageBg, padding: 16 }}>
        <EmptyState
          icon="cart-outline"
          title="Votre panier est vide"
          subtitle="Ajoutez des articles depuis le catalogue pour commander."
          actionLabel="Explorer le catalogue"
          onAction={() => navigation.navigate("MainTabs")}
        />
      </View>
    );
  }

  const grouped = items.reduce<Record<string, CartItem[]>>((acc, item) => {
    const cur = item.product.currency || "USD";
    if (!acc[cur]) acc[cur] = [];
    acc[cur].push(item);
    return acc;
  }, {});

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: t.pageBg }}
      contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
    >
      <SectionHeader
        eyebrow="Panier"
        title={`${items.length} ligne${items.length > 1 ? "s" : ""}`}
        actionLabel="Vider"
        onAction={clear}
      />

      {Object.entries(grouped).map(([currency, currencyItems]) => (
        <View
          key={currency}
          style={[styles.groupCard, { backgroundColor: t.cardBg, borderColor: t.border }]}
        >
          <View style={styles.groupHeader}>
            <StatusBadge label={`Commande en ${currency}`} tone="accent" />
            <Text style={[styles.groupTotal, { color: t.textPrimary }]}>
              {formatPrice(totalsByCurrency[currency] || 0, currency)}
            </Text>
          </View>

          {currencyItems.map((entry) => {
            const unitPrice = Number(entry.negotiation?.accepted_price ?? entry.product.price);
            const img = optimizedImageUrl(entry.product.primary_image, 240);
            return (
              <View
                key={`${entry.product.id}:${entry.variant?.id || ""}:${entry.negotiation?.id || ""}`}
                style={[styles.itemRow, { borderTopColor: t.border }]}
              >
                <TouchableOpacity
                  onPress={() =>
                    navigation.navigate("ProductDetail", { productId: entry.product.id })
                  }
                >
                  {img ? (
                    <Image source={{ uri: img }} style={styles.thumb} />
                  ) : (
                    <View style={[styles.thumb, { backgroundColor: t.cardAltBg, alignItems: "center", justifyContent: "center" }]}>
                      <Ionicons name="image-outline" size={20} color={t.textMuted} />
                    </View>
                  )}
                </TouchableOpacity>

                <View style={{ flex: 1 }}>
                  <Text style={[styles.itemTitle, { color: t.textPrimary }]} numberOfLines={2}>
                    {entry.product.title}
                  </Text>
                  {entry.variant ? (
                    <Text style={{ color: t.textMuted, fontSize: 12 }}>
                      Variante : {entry.variant.label}
                    </Text>
                  ) : null}
                  {entry.negotiation ? (
                    <Text style={{ color: t.success, fontSize: 11, fontWeight: "700" }}>
                      Prix négocié{entry.negotiation.reserved_until ? ` · valable jusqu'au ${formatDateTime(entry.negotiation.reserved_until)}` : ""}
                    </Text>
                  ) : null}
                  <Text style={{ color: t.accent, fontWeight: "800", fontSize: 14, marginTop: 4 }}>
                    {formatPrice(unitPrice, currency)}
                    {entry.product.sale_method !== "pickup" && Number(entry.product.shipping_cost || 0) > 0
                      ? ` (+${formatPrice(entry.product.shipping_cost, currency)} livr.)`
                      : ""}
                  </Text>

                  <View style={styles.controlsRow}>
                    <View style={styles.stepper}>
                      <TouchableOpacity
                        onPress={() =>
                          updateQuantity(
                            entry.product.id,
                            entry.quantity - 1,
                            entry.variant?.id || null,
                            entry.negotiation?.id || null
                          )
                        }
                        style={[styles.stepBtn, { backgroundColor: t.cardAltBg }]}
                      >
                        <Ionicons name="remove" size={16} color={t.textPrimary} />
                      </TouchableOpacity>
                      <Text style={{ color: t.textPrimary, fontWeight: "700", minWidth: 22, textAlign: "center" }}>
                        {entry.quantity}
                      </Text>
                      <TouchableOpacity
                        onPress={() =>
                          updateQuantity(
                            entry.product.id,
                            entry.quantity + 1,
                            entry.variant?.id || null,
                            entry.negotiation?.id || null
                          )
                        }
                        style={[styles.stepBtn, { backgroundColor: t.cardAltBg }]}
                      >
                        <Ionicons name="add" size={16} color={t.textPrimary} />
                      </TouchableOpacity>
                    </View>

                    <TouchableOpacity
                      onPress={() =>
                        removeItem(
                          entry.product.id,
                          entry.variant?.id || null,
                          entry.negotiation?.id || null
                        )
                      }
                    >
                      <Ionicons name="trash-outline" size={18} color={t.danger} />
                    </TouchableOpacity>
                  </View>
                </View>
              </View>
            );
          })}

          <View style={{ marginTop: 12 }}>
            <PrimaryButton
              title={
                isAuthenticated
                  ? `Passer la commande (${currency})`
                  : "Se connecter pour commander"
              }
              icon="checkmark-circle-outline"
              onPress={() => {
                if (!isAuthenticated) {
                  navigation.navigate("Auth", { initialTab: "login" });
                  return;
                }
                navigation.navigate("Checkout", { currency });
              }}
            />
          </View>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  groupCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    marginBottom: 16,
  },
  groupHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  groupTotal: { fontSize: 18, fontWeight: "900" },
  itemRow: {
    flexDirection: "row",
    gap: 12,
    paddingTop: 12,
    marginTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  thumb: { width: 72, height: 72, borderRadius: 10 },
  itemTitle: { fontSize: 14, fontWeight: "700" },
  controlsRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 8,
  },
  stepper: { flexDirection: "row", alignItems: "center", gap: 8 },
  stepBtn: {
    width: 30,
    height: 30,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
});
