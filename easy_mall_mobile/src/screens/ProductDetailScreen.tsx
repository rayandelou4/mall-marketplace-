import React, { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Dimensions,
  Image,
  Modal,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation, useRoute, type RouteProp } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import {
  fetchFavorites,
  fetchProductComparisons,
  fetchProductDetail,
  toggleFavorite,
  trackProductActivity,
} from "../api/catalog";
import { startConversation } from "../api/messaging";
import { PRODUCT_REPORT_REASONS, submitProductReport } from "../api/moderation";
import { createNegotiation } from "../api/negotiations";
import { fetchReviews } from "../api/reviews";
import { ProductCard } from "../components/ProductCard";
import {
  ErrorBanner,
  InputField,
  LoadingState,
  PrimaryButton,
  StatusBadge,
} from "../components/FormControls";
import { ReportModal } from "../components/ReportModal";
import { StarRating } from "../components/StarRating";
import { useAuth } from "../context/AuthContext";
import { useCart } from "../context/CartContext";
import { optimizedImageUrl } from "../lib/cloudinary";
import { formatDate, formatPrice } from "../lib/format";
import { openWhatsApp } from "../lib/whatsapp";
import { useTheme } from "../theme/ThemeContext";
import type { RootStackParamList } from "../navigation/types";
import type { Product, ProductVariant, Review } from "../types";

const SCREEN_WIDTH = Dimensions.get("window").width;

export function ProductDetailScreen() {
  const { t } = useTheme();
  const { user, isAuthenticated } = useAuth();
  const { addItem } = useCart();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<RootStackParamList, "ProductDetail">>();
  const { productId } = route.params;

  const [product, setProduct] = useState<Product | null>(null);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [comparisons, setComparisons] = useState<{
    exact: { offer_count: number; seller_count: number; lowest_price: string | null; results: Product[] } | null;
    similar: Product[];
  }>({ exact: null, similar: [] });
  const [selectedVariant, setSelectedVariant] = useState<ProductVariant | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [isFavorited, setIsFavorited] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [offerModalVisible, setOfferModalVisible] = useState(false);
  const [offerAmount, setOfferAmount] = useState("");
  const [offerNote, setOfferNote] = useState("");
  const [submittingOffer, setSubmittingOffer] = useState(false);

  const [messageModalVisible, setMessageModalVisible] = useState(false);
  const [firstMessage, setFirstMessage] = useState("");
  const [sendingMsg, setSendingMsg] = useState(false);

  const [reportVisible, setReportVisible] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const detail = await fetchProductDetail(productId);
      setProduct(detail);
      setSelectedVariant(detail.variants?.[0] || null);
      setFirstMessage(`Bonjour, votre annonce « ${detail.title} » est-elle toujours disponible ?`);

      trackProductActivity(productId, "view", user?.id || "mobile-visitor").catch(() => {});

      const [revs, comps] = await Promise.all([
        fetchReviews(detail.seller_username).catch(() => []),
        fetchProductComparisons(productId).catch(() => ({ exact: null, similar: [] })),
      ]);
      setReviews(revs);
      setComparisons(comps);

      if (isAuthenticated) {
        const favs = await fetchFavorites().catch(() => []);
        setIsFavorited(favs.some((f) => f.product === productId));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Annonce introuvable.");
    } finally {
      setLoading(false);
    }
  }, [productId, isAuthenticated, user?.id]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: t.pageBg }}>
        <LoadingState />
      </View>
    );
  }

  if (!product) {
    return (
      <View style={{ flex: 1, backgroundColor: t.pageBg, padding: 16 }}>
        <ErrorBanner message={error || "Annonce introuvable."} />
      </View>
    );
  }

  const isOwner = user?.username === product.seller_username;
  const maxStock = selectedVariant
    ? Number(selectedVariant.stock_quantity || 0)
    : Number(product.stock_quantity || 0);
  const available = product.item_type === "service" || (product.is_available !== false && maxStock > 0);
  const images = product.images?.length
    ? product.images.map((i) => i.image_url)
    : product.primary_image
    ? [product.primary_image]
    : [];

  function handleAddToCart() {
    if (!product) return;
    if (isOwner) {
      Alert.alert("Impossible", "Vous ne pouvez pas ajouter votre propre annonce.");
      return;
    }
    addItem(product, quantity, user?.id || "mobile", selectedVariant, null);
    trackProductActivity(product.id, "cart_add", user?.id || "mobile").catch(() => {});
    Alert.alert("Ajouté au panier", `${product.title} (x${quantity}) ajouté au panier.`, [
      { text: "Continuer", style: "cancel" },
      { text: "Voir le panier", onPress: () => navigation.navigate("Cart") },
    ]);
  }

  async function handleToggleFavorite() {
    if (!isAuthenticated) {
      navigation.navigate("Auth", { initialTab: "login" });
      return;
    }
    try {
      const res = await toggleFavorite(product!.id);
      setIsFavorited(res.favorited);
    } catch {
      // Ignore
    }
  }

  async function handleSendOffer() {
    if (!isAuthenticated) {
      setOfferModalVisible(false);
      navigation.navigate("Auth", { initialTab: "login" });
      return;
    }
    const amt = Number(offerAmount);
    const listPrice = Number(product!.price);
    const minFloor = Number(product!.min_allowed_offer ?? (listPrice > 1 ? listPrice * 0.6 : 0.01));
    if (!Number.isFinite(amt) || amt <= 0) {
      Alert.alert("Montant invalide", "Veuillez saisir un montant valide.");
      return;
    }
    if (amt >= listPrice) {
      Alert.alert("Prix atteint", "Votre offre atteint le prix affiché : ajoutez directement au panier.");
      return;
    }
    if (amt < minFloor) {
      Alert.alert(
        "Offre trop basse",
        `Le minimum autorisé est de ${formatPrice(minFloor, product!.currency)} (remise max 40 %).`
      );
      return;
    }
    setSubmittingOffer(true);
    try {
      const created = await createNegotiation({
        product_id: product!.id,
        amount: amt,
        variant_id: selectedVariant?.id || null,
        quantity,
        note: offerNote.trim(),
      });
      setOfferModalVisible(false);
      setOfferAmount("");
      setOfferNote("");
      if (created.status === "accepted") {
        Alert.alert(
          "Offre acceptée automatiquement !",
          `Votre prix de ${formatPrice(created.accepted_price, created.currency)} est réservé 24 h.`,
          [
            {
              text: "Ajouter au panier",
              onPress: () => {
                addItem(product!, created.quantity || quantity, user?.id || "mobile", selectedVariant, created);
                navigation.navigate("Cart");
              },
            },
            { text: "Mes négociations", onPress: () => navigation.navigate("Negotiations") },
          ]
        );
      } else {
        Alert.alert("Offre envoyée", "Le vendeur dispose de 48 h pour répondre.", [
          { text: "OK" },
          { text: "Voir mes négociations", onPress: () => navigation.navigate("Negotiations") },
        ]);
      }
    } catch (err) {
      Alert.alert("Erreur", err instanceof Error ? err.message : "Envoi impossible.");
    } finally {
      setSubmittingOffer(false);
    }
  }

  async function handleStartConversation() {
    if (!isAuthenticated) {
      setMessageModalVisible(false);
      navigation.navigate("Auth", { initialTab: "login" });
      return;
    }
    if (!firstMessage.trim()) return;
    setSendingMsg(true);
    try {
      const conv = await startConversation({
        recipient_username: product!.seller_username,
        content: firstMessage.trim(),
        product_id: product!.id,
      });
      setMessageModalVisible(false);
      navigation.navigate("ChatThread", {
        conversationId: conv.id,
        otherUsername: conv.other_username,
        productTitle: conv.product_title,
        otherPhoneNumber: conv.other_phone_number,
      });
    } catch (err) {
      Alert.alert("Erreur", err instanceof Error ? err.message : "Envoi impossible.");
    } finally {
      setSendingMsg(false);
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: t.pageBg }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 110 }}>
        {/* Image Gallery */}
        <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false}>
          {images.length > 0 ? (
            images.map((uri, idx) => (
              <Image
                key={idx}
                source={{ uri: optimizedImageUrl(uri, 900) }}
                style={{ width: SCREEN_WIDTH, height: 310, backgroundColor: t.cardAltBg }}
                resizeMode="cover"
              />
            ))
          ) : (
            <View
              style={{
                width: SCREEN_WIDTH,
                height: 260,
                backgroundColor: t.cardAltBg,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Ionicons name="image-outline" size={48} color={t.textMuted} />
            </View>
          )}
        </ScrollView>

        <View style={{ padding: 16 }}>
          {/* Badges & Quick Actions */}
          <View style={styles.rowBetween}>
            <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap", flex: 1 }}>
              <StatusBadge
                label={product.item_type === "service" ? "Service" : "Produit"}
                tone="accent"
              />
              {product.condition_display ? (
                <StatusBadge label={product.condition_display} />
              ) : null}
              {product.category_name ? (
                <StatusBadge label={product.category_name} />
              ) : null}
            </View>

            <View style={{ flexDirection: "row", gap: 10 }}>
              <TouchableOpacity
                onPress={handleToggleFavorite}
                style={[styles.roundBtn, { backgroundColor: t.cardBg, borderColor: t.border }]}
              >
                <Ionicons
                  name={isFavorited ? "heart" : "heart-outline"}
                  size={20}
                  color={isFavorited ? t.danger : t.textPrimary}
                />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() =>
                  Share.share({
                    message: `${product.title} — ${formatPrice(product.price, product.currency)} sur Mall`,
                  })
                }
                style={[styles.roundBtn, { backgroundColor: t.cardBg, borderColor: t.border }]}
              >
                <Ionicons name="share-outline" size={20} color={t.textPrimary} />
              </TouchableOpacity>
            </View>
          </View>

          {/* Title & Price */}
          <Text style={[styles.title, { color: t.textPrimary }]}>{product.title}</Text>
          <Text style={[styles.price, { color: t.accent }]}>
            {formatPrice(product.price, product.currency)}
            {product.item_type === "service" && product.price_unit_display
              ? ` / ${product.price_unit_display}`
              : ""}
          </Text>

          <View style={styles.metaList}>
            <View style={styles.metaItem}>
              <Ionicons name="location-outline" size={16} color={t.textMuted} />
              <Text style={{ color: t.textSecondary, fontSize: 13 }}>
                {product.seller_location_display || product.city || "RDC"}
              </Text>
            </View>
            {product.item_type === "product" ? (
              <View style={styles.metaItem}>
                <Ionicons name="cube-outline" size={16} color={t.textMuted} />
                <Text style={{ color: available ? t.success : t.danger, fontSize: 13, fontWeight: "600" }}>
                  {available ? `${maxStock} en stock` : "Stock épuisé"}
                </Text>
              </View>
            ) : null}
            <View style={styles.metaItem}>
              <Ionicons name="car-outline" size={16} color={t.textMuted} />
              <Text style={{ color: t.textSecondary, fontSize: 13 }}>
                {product.sale_method === "pickup"
                  ? "Remise à la boutique uniquement"
                  : Number(product.shipping_cost || 0) > 0
                  ? `Livraison : ${formatPrice(product.shipping_cost, product.currency)}`
                  : "Livraison gratuite"}
              </Text>
            </View>
          </View>

          {/* Variants Picker */}
          {product.variants && product.variants.length > 0 ? (
            <View style={{ marginTop: 14 }}>
              <Text style={[styles.subLabel, { color: t.textPrimary }]}>Choisir une variante</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 6 }}>
                {product.variants.map((v) => {
                  const active = selectedVariant?.id === v.id;
                  return (
                    <TouchableOpacity
                      key={v.id}
                      onPress={() => {
                        setSelectedVariant(v);
                        setQuantity(1);
                      }}
                      style={[
                        styles.variantBtn,
                        {
                          borderColor: active ? t.accent : t.borderStrong,
                          backgroundColor: active ? t.accentSoft : t.cardBg,
                        },
                      ]}
                    >
                      <Text style={{ color: active ? t.accent : t.textPrimary, fontWeight: "700", fontSize: 13 }}>
                        {v.label} ({v.stock_quantity})
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          ) : null}

          {/* Quantity Stepper for Products */}
          {product.item_type === "product" && available && !isOwner ? (
            <View style={[styles.qtyRow, { borderColor: t.border }]}>
              <Text style={{ color: t.textPrimary, fontWeight: "600", fontSize: 14 }}>Quantité</Text>
              <View style={styles.stepper}>
                <TouchableOpacity
                  onPress={() => setQuantity((q) => Math.max(1, q - 1))}
                  style={[styles.stepBtn, { backgroundColor: t.cardAltBg }]}
                >
                  <Ionicons name="remove" size={18} color={t.textPrimary} />
                </TouchableOpacity>
                <Text style={{ color: t.textPrimary, fontWeight: "800", fontSize: 15, minWidth: 28, textAlign: "center" }}>
                  {quantity}
                </Text>
                <TouchableOpacity
                  onPress={() => setQuantity((q) => Math.min(maxStock, q + 1))}
                  style={[styles.stepBtn, { backgroundColor: t.cardAltBg }]}
                >
                  <Ionicons name="add" size={18} color={t.textPrimary} />
                </TouchableOpacity>
              </View>
            </View>
          ) : null}

          {/* Description */}
          <View style={[styles.sectionCard, { backgroundColor: t.cardBg, borderColor: t.border }]}>
            <Text style={[styles.subLabel, { color: t.textPrimary }]}>Description</Text>
            <Text style={{ color: t.textSecondary, fontSize: 14, lineHeight: 21, marginTop: 6 }}>
              {product.description || "Aucune description détaillée fournie."}
            </Text>
          </View>

          {/* Seller Card */}
          <TouchableOpacity
            onPress={() =>
              navigation.navigate("PublicProfile", { username: product.seller_username })
            }
            style={[styles.sectionCard, { backgroundColor: t.cardBg, borderColor: t.border }]}
          >
            <View style={styles.rowBetween}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 12, flex: 1 }}>
                {product.seller_avatar_url ? (
                  <Image
                    source={{ uri: product.seller_avatar_url }}
                    style={{ width: 46, height: 46, borderRadius: 23 }}
                  />
                ) : (
                  <View
                    style={{
                      width: 46,
                      height: 46,
                      borderRadius: 23,
                      backgroundColor: t.accentSoft,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Text style={{ color: t.accent, fontWeight: "800", fontSize: 18 }}>
                      {product.seller_username[0]?.toUpperCase()}
                    </Text>
                  </View>
                )}
                <View style={{ flex: 1 }}>
                  <Text style={{ color: t.textPrimary, fontWeight: "800", fontSize: 15 }}>
                    @{product.seller_username}
                  </Text>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 2 }}>
                    <Ionicons name="star" size={14} color="#F59E0B" />
                    <Text style={{ color: t.textSecondary, fontSize: 12 }}>
                      {Number(product.seller_rating || 0).toFixed(1)} · {product.seller_total_sales ?? 0} ventes
                    </Text>
                  </View>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={18} color={t.textMuted} />
            </View>
          </TouchableOpacity>

          {/* Action Links: Negotiate, WhatsApp, Report */}
          {!isOwner ? (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 }}>
              {product.item_type === "product" && product.is_negotiable !== false ? (
                <View style={{ flex: 1, minWidth: 140 }}>
                  <PrimaryButton
                    title="Négocier le prix"
                    icon="pricetag-outline"
                    variant="secondary"
                    small
                    onPress={() => {
                      const suggested = Number((Number(product.price) * 0.85).toFixed(2));
                      setOfferAmount(String(suggested > 0 ? suggested : product.price));
                      setOfferModalVisible(true);
                    }}
                  />
                </View>
              ) : null}
              {product.seller_phone_number ? (
                <View style={{ flex: 1, minWidth: 140 }}>
                  <PrimaryButton
                    title="WhatsApp"
                    icon="logo-whatsapp"
                    variant="outline"
                    small
                    onPress={() =>
                      openWhatsApp(
                        product.seller_phone_number,
                        `Bonjour, je suis intéressé(e) par « ${product.title} ».`
                      )
                    }
                  />
                </View>
              ) : null}
              <TouchableOpacity
                onPress={() => {
                  if (!isAuthenticated) {
                    navigation.navigate("Auth", { initialTab: "login" });
                    return;
                  }
                  setReportVisible(true);
                }}
                style={{ paddingVertical: 10, paddingHorizontal: 12 }}
              >
                <Text style={{ color: t.danger, fontSize: 13, fontWeight: "700" }}>
                  Signaler l'annonce
                </Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={{ marginTop: 12 }}>
              <PrimaryButton
                title="Modifier cette annonce"
                icon="create-outline"
                variant="secondary"
                onPress={() => navigation.navigate("ListingForm", { productId: product.id })}
              />
            </View>
          )}

          {/* Exact Comparisons */}
          {comparisons.exact && comparisons.exact.results?.length > 1 ? (
            <View style={{ marginTop: 22 }}>
              <Text style={[styles.subLabel, { color: t.textPrimary }]}>
                Comparer les offres ({comparisons.exact.offer_count})
              </Text>
              {comparisons.exact.results.map((offer) => (
                <TouchableOpacity
                  key={offer.id}
                  onPress={() => navigation.push("ProductDetail", { productId: offer.id })}
                  style={[
                    styles.compareRow,
                    { backgroundColor: t.cardBg, borderColor: t.border },
                  ]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: t.textPrimary, fontWeight: "700", fontSize: 13 }}>
                      @{offer.seller_username}
                    </Text>
                    <Text style={{ color: t.textMuted, fontSize: 12 }}>
                      Note {Number(offer.seller_rating || 0).toFixed(1)} · {offer.city}
                    </Text>
                  </View>
                  <Text style={{ color: t.accent, fontWeight: "800", fontSize: 14 }}>
                    {formatPrice(offer.price, offer.currency)}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          ) : null}

          {/* Reviews */}
          {reviews.length > 0 ? (
            <View style={{ marginTop: 22 }}>
              <Text style={[styles.subLabel, { color: t.textPrimary, marginBottom: 8 }]}>
                Avis sur le vendeur ({reviews.length})
              </Text>
              {reviews.slice(0, 4).map((rev) => (
                <View
                  key={rev.id}
                  style={[styles.sectionCard, { backgroundColor: t.cardBg, borderColor: t.border, marginTop: 8 }]}
                >
                  <View style={styles.rowBetween}>
                    <Text style={{ color: t.textPrimary, fontWeight: "700", fontSize: 13 }}>
                      @{rev.reviewer_username}
                    </Text>
                    <StarRating value={rev.rating} size={14} />
                  </View>
                  {rev.comment ? (
                    <Text style={{ color: t.textSecondary, fontSize: 13, marginTop: 4 }}>
                      {rev.comment}
                    </Text>
                  ) : null}
                  <Text style={{ color: t.textMuted, fontSize: 11, marginTop: 4 }}>
                    {formatDate(rev.created_at)}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}

          {/* Similar Listings */}
          {comparisons.similar?.length > 0 ? (
            <View style={{ marginTop: 22 }}>
              <Text style={[styles.subLabel, { color: t.textPrimary, marginBottom: 10 }]}>
                Annonces similaires
              </Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <View style={{ flexDirection: "row", gap: 12 }}>
                  {comparisons.similar.map((sim) => (
                    <ProductCard
                      key={sim.id}
                      product={sim}
                      width={165}
                      onPress={() => navigation.push("ProductDetail", { productId: sim.id })}
                    />
                  ))}
                </View>
              </ScrollView>
            </View>
          ) : null}
        </View>
      </ScrollView>

      {/* Bottom Sticky Action Bar */}
      {!isOwner ? (
        <View style={[styles.bottomBar, { backgroundColor: t.cardBg, borderTopColor: t.border }]}>
          <View style={{ flex: 1 }}>
            <PrimaryButton
              title="Contacter"
              icon="chatbubble-outline"
              variant="secondary"
              onPress={() => setMessageModalVisible(true)}
            />
          </View>
          {product.item_type === "product" ? (
            <View style={{ flex: 1.5 }}>
              <PrimaryButton
                title={available ? "Ajouter au panier" : "Indisponible"}
                icon="cart-outline"
                disabled={!available}
                onPress={handleAddToCart}
              />
            </View>
          ) : (
            <View style={{ flex: 1.5 }}>
              <PrimaryButton
                title="Réserver / Demander"
                icon="calendar-outline"
                onPress={() => setMessageModalVisible(true)}
              />
            </View>
          )}
        </View>
      ) : null}

      {/* Negotiation Offer Modal */}
      <Modal
        visible={offerModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setOfferModalVisible(false)}
      >
        <View style={[styles.centerBackdrop, { backgroundColor: t.overlayBg }]}>
          <View style={[styles.modalCard, { backgroundColor: t.cardBg }]}>
            <Text style={{ color: t.textPrimary, fontWeight: "800", fontSize: 17, marginBottom: 4 }}>
              Proposer un prix
            </Text>
            <Text style={{ color: t.textMuted, fontSize: 12, marginBottom: 10 }}>
              Prix affiché : {formatPrice(product.price, product.currency)} · Quantité : {quantity}
            </Text>

            {/* Quick discount presets */}
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: 12 }}>
              {[10, 15, 25].map((pct) => {
                const listPrice = Number(product.price);
                const minFloor = Number(product.min_allowed_offer ?? (listPrice > 1 ? listPrice * 0.6 : 0.01));
                const presetVal = Number((listPrice * (1 - pct / 100)).toFixed(2));
                if (presetVal < minFloor || presetVal >= listPrice) return null;
                const active = Math.abs(Number(offerAmount) - presetVal) < 0.01;
                return (
                  <TouchableOpacity
                    key={pct}
                    onPress={() => setOfferAmount(String(presetVal))}
                    style={{
                      paddingHorizontal: 10,
                      paddingVertical: 7,
                      borderRadius: 10,
                      borderWidth: 1,
                      borderColor: active ? t.accent : t.borderStrong,
                      backgroundColor: active ? t.accent : t.cardAltBg,
                    }}
                  >
                    <Text style={{ color: active ? "#FFF" : t.textPrimary, fontSize: 12, fontWeight: "700" }}>
                      -{pct}% ({formatPrice(presetVal, product.currency)})
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <InputField
              label={`Votre offre unitaire (${product.currency})`}
              value={offerAmount}
              onChangeText={setOfferAmount}
              keyboardType="numeric"
              placeholder="Ex. 150"
            />
            <InputField
              label="Note au vendeur (optionnel)"
              value={offerNote}
              onChangeText={setOfferNote}
              placeholder="Ex. Prêt à commander aujourd'hui"
            />
            <Text style={{ color: t.textMuted, fontSize: 11, marginBottom: 12 }}>
              Minimum : {formatPrice(product.min_allowed_offer ?? Number(product.price) * 0.6, product.currency)} · Délai 48 h · 5 échanges max.
            </Text>
            <View style={{ flexDirection: "row", gap: 10 }}>
              <View style={{ flex: 1 }}>
                <PrimaryButton title="Annuler" variant="outline" onPress={() => setOfferModalVisible(false)} />
              </View>
              <View style={{ flex: 1 }}>
                <PrimaryButton title="Envoyer" loading={submittingOffer} onPress={handleSendOffer} />
              </View>
            </View>
          </View>
        </View>
      </Modal>

      {/* Start Conversation Modal */}
      <Modal
        visible={messageModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setMessageModalVisible(false)}
      >
        <View style={[styles.centerBackdrop, { backgroundColor: t.overlayBg }]}>
          <View style={[styles.modalCard, { backgroundColor: t.cardBg }]}>
            <Text style={{ color: t.textPrimary, fontWeight: "800", fontSize: 17, marginBottom: 10 }}>
              Message à @{product.seller_username}
            </Text>
            <InputField
              label="Votre message"
              value={firstMessage}
              onChangeText={setFirstMessage}
              multiline
            />
            <View style={{ flexDirection: "row", gap: 10 }}>
              <View style={{ flex: 1 }}>
                <PrimaryButton title="Annuler" variant="outline" onPress={() => setMessageModalVisible(false)} />
              </View>
              <View style={{ flex: 1 }}>
                <PrimaryButton title="Envoyer" loading={sendingMsg} onPress={handleStartConversation} />
              </View>
            </View>
          </View>
        </View>
      </Modal>

      <ReportModal
        visible={reportVisible}
        title="Signaler cette annonce"
        reasons={PRODUCT_REPORT_REASONS}
        onClose={() => setReportVisible(false)}
        onSubmit={async (reason, description) => {
          await submitProductReport({ product_id: product.id, reason, description });
          Alert.alert("Signalement envoyé", "Merci, notre équipe de modération va l'examiner.");
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  roundBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { fontSize: 21, fontWeight: "800", marginTop: 10 },
  price: { fontSize: 24, fontWeight: "900", marginTop: 6 },
  metaList: { marginTop: 12, gap: 6 },
  metaItem: { flexDirection: "row", alignItems: "center", gap: 8 },
  subLabel: { fontSize: 15, fontWeight: "800" },
  variantBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  qtyRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 14,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderBottomWidth: 1,
  },
  stepper: { flexDirection: "row", alignItems: "center", gap: 10 },
  stepBtn: {
    width: 34,
    height: 34,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  sectionCard: {
    marginTop: 14,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
  },
  compareRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    marginTop: 8,
  },
  bottomBar: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: "row",
    gap: 10,
    padding: 14,
    borderTopWidth: 1,
  },
  centerBackdrop: { flex: 1, justifyContent: "center", padding: 20 },
  modalCard: { borderRadius: 18, padding: 18 },
});
