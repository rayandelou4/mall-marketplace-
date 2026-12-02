import React from "react";
import { Image, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../theme/ThemeContext";
import { formatPrice } from "../lib/format";
import { optimizedImageUrl } from "../lib/cloudinary";
import type { Product } from "../types";

interface ProductCardProps {
  product: Product;
  onPress: () => void;
  onToggleFavorite?: () => void;
  isFavorited?: boolean;
  showSeller?: boolean;
  width?: number;
}

export function ProductCard({
  product,
  onPress,
  onToggleFavorite,
  isFavorited = false,
  showSeller = true,
  width,
}: ProductCardProps) {
  const { t } = useTheme();
  const imgUrl = optimizedImageUrl(product.primary_image, 480);
  const priceText = formatPrice(product.price, product.currency);
  const outOfStock =
    product.item_type === "product" && Number(product.stock_quantity || 0) <= 0;

  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.85}
      style={[
        styles.card,
        {
          backgroundColor: t.cardBg,
          borderColor: t.border,
          width: width ?? "48.5%",
        },
      ]}
    >
      <View style={[styles.imageWrap, { backgroundColor: t.cardAltBg }]}>
        {imgUrl ? (
          <Image source={{ uri: imgUrl }} style={styles.image} resizeMode="cover" />
        ) : (
          <View style={styles.placeholder}>
            <Ionicons name="image-outline" size={28} color={t.textMuted} />
          </View>
        )}

        <View style={styles.topLeftRow}>
          {product.item_type === "service" ? (
            <View style={[styles.tag, { backgroundColor: t.accent }]}>
              <Text style={styles.tagText}>Service</Text>
            </View>
          ) : null}
          {outOfStock ? (
            <View style={[styles.tag, { backgroundColor: t.danger }]}>
              <Text style={styles.tagText}>Rupture</Text>
            </View>
          ) : null}
        </View>

        {onToggleFavorite ? (
          <TouchableOpacity
            onPress={(e) => {
              e.stopPropagation();
              onToggleFavorite();
            }}
            style={[styles.favBtn, { backgroundColor: "rgba(15, 23, 42, 0.55)" }]}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Ionicons
              name={isFavorited ? "heart" : "heart-outline"}
              size={16}
              color={isFavorited ? "#FB7185" : "#FFFFFF"}
            />
          </TouchableOpacity>
        ) : null}
      </View>

      <View style={styles.body}>
        <Text style={[styles.title, { color: t.textPrimary }]} numberOfLines={2}>
          {product.title}
        </Text>

        <Text style={[styles.price, { color: t.accent }]}>
          {priceText}
          {product.item_type === "service" && product.price_unit_display
            ? ` · ${product.price_unit_display}`
            : ""}
        </Text>

        {Number(product.comparison_seller_count || 0) > 1 && product.comparison_lowest_price ? (
          <Text style={[styles.compareNote, { color: t.success }]} numberOfLines={1}>
            Dès {formatPrice(product.comparison_lowest_price, product.currency)} ({product.comparison_seller_count} vendeurs)
          </Text>
        ) : null}

        <View style={styles.metaRow}>
          <Ionicons name="location-outline" size={12} color={t.textMuted} />
          <Text style={[styles.metaText, { color: t.textMuted }]} numberOfLines={1}>
            {product.seller_location_display || product.city || "RDC"}
          </Text>
        </View>

        {showSeller && product.seller_username ? (
          <View style={styles.sellerRow}>
            <Text style={[styles.sellerName, { color: t.textSecondary }]} numberOfLines={1}>
              @{product.seller_username}
            </Text>
            <View style={styles.ratingWrap}>
              <Ionicons name="star" size={11} color="#F59E0B" />
              <Text style={[styles.ratingText, { color: t.textSecondary }]}>
                {Number(product.seller_rating || 0).toFixed(1)}
              </Text>
            </View>
          </View>
        ) : null}
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 14,
    borderWidth: 1,
    overflow: "hidden",
    marginBottom: 12,
  },
  imageWrap: {
    width: "100%",
    aspectRatio: 1.05,
    position: "relative",
  },
  image: {
    width: "100%",
    height: "100%",
  },
  placeholder: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  topLeftRow: {
    position: "absolute",
    top: 8,
    left: 8,
    gap: 4,
  },
  tag: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
  },
  tagText: {
    color: "#FFFFFF",
    fontSize: 10,
    fontWeight: "700",
  },
  favBtn: {
    position: "absolute",
    top: 8,
    right: 8,
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
  },
  body: {
    padding: 10,
  },
  title: {
    fontSize: 13,
    fontWeight: "700",
    lineHeight: 18,
    minHeight: 36,
  },
  price: {
    fontSize: 15,
    fontWeight: "800",
    marginTop: 4,
  },
  compareNote: {
    fontSize: 11,
    fontWeight: "600",
    marginTop: 2,
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 5,
    gap: 3,
  },
  metaText: {
    fontSize: 11,
    flex: 1,
  },
  sellerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 6,
    paddingTop: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "rgba(148, 163, 184, 0.25)",
  },
  sellerName: {
    fontSize: 11,
    fontWeight: "600",
    flex: 1,
  },
  ratingWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
  },
  ratingText: {
    fontSize: 11,
    fontWeight: "700",
  },
});
