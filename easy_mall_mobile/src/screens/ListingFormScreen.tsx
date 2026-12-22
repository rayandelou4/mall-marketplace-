import React, { useEffect, useState } from "react";
import {
  Alert,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation, useRoute, type RouteProp } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import {
  createProduct,
  fetchCategories,
  fetchProductDetail,
  updateProduct,
} from "../api/catalog";
import { requestListingSuggestions, type ListingSuggestions } from "../api/seller";
import {
  ChipSelector,
  ErrorBanner,
  InputField,
  LoadingState,
  PrimaryButton,
  SectionHeader,
} from "../components/FormControls";
import { useAuth } from "../context/AuthContext";
import { optimizedImageUrl, uploadImageAsset } from "../lib/cloudinary";
import { useTheme } from "../theme/ThemeContext";
import type { RootStackParamList } from "../navigation/types";
import type { Category } from "../types";

const ALLOWED_MOBILE_CONDITIONS = ["neuf", "comme_neuf", "bon_etat", "etat_correct"];

export function ListingFormScreen() {
  const { t } = useTheme();
  const { user, isAuthenticated } = useAuth();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<RootStackParamList, "ListingForm">>();
  const productId = route.params?.productId;
  const isEditing = Boolean(productId);

  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(isEditing);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [itemType, setItemType] = useState<"product" | "service">("product");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [price, setPrice] = useState("");
  const [currency, setCurrency] = useState<"USD" | "CDF">("USD");
  const [priceUnit, setPriceUnit] = useState("fixed");
  const [condition, setCondition] = useState("bon_etat");
  const [city, setCity] = useState(user?.city || "Kinshasa");
  const [saleMethod, setSaleMethod] = useState<"delivery" | "pickup">("delivery");
  const [shippingCost, setShippingCost] = useState("0");
  const [isNegotiable, setIsNegotiable] = useState(true);
  const [minOfferPrice, setMinOfferPrice] = useState("");
  const [autoAcceptPrice, setAutoAcceptPrice] = useState("");
  const [stockQty, setStockQty] = useState("1");
  const [expectedStock, setExpectedStock] = useState<number | null>(null);
  const [status, setStatus] = useState<"published" | "draft">("published");
  const [images, setImages] = useState<string[]>([]);
  const [localAssets, setLocalAssets] = useState<Array<{ uri: string; fileName?: string | null; mimeType?: string | null }>>([]);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [variants, setVariants] = useState<Array<{ id?: string; label: string; stock_quantity: string }>>([]);

  const [aiNotes, setAiNotes] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiSuggestion, setAiSuggestion] = useState<ListingSuggestions | null>(null);

  useEffect(() => {
    fetchCategories()
      .then((cats) => {
        setCategories(cats);
        if (!isEditing && cats[0]) setCategoryId(cats[0].id);
      })
      .catch(() => {});
  }, [isEditing]);

  useEffect(() => {
    if (!productId) return;
    fetchProductDetail(productId)
      .then((p) => {
        setItemType(p.item_type);
        setTitle(p.title);
        setDescription(p.description || "");
        setCategoryId(p.category);
        setPrice(String(p.price));
        setCurrency(p.currency === "CDF" ? "CDF" : "USD");
        setPriceUnit(p.price_unit || "fixed");
        setCondition(p.condition || "bon_etat");
        setCity(p.city || "");
        setSaleMethod(p.sale_method === "pickup" ? "pickup" : "delivery");
        setShippingCost(String(p.shipping_cost || "0"));
        setIsNegotiable(p.is_negotiable !== false);
        setMinOfferPrice(p.min_offer_price != null ? String(p.min_offer_price) : "");
        setAutoAcceptPrice(p.auto_accept_price != null ? String(p.auto_accept_price) : "");
        setStockQty(String(p.stock_quantity ?? 1));
        setExpectedStock(p.stock_quantity ?? null);
        setStatus(p.status === "draft" ? "draft" : "published");
        setImages((p.images || []).map((i) => i.image_url));
        setVariants(
          (p.variants || []).map((v) => ({
            id: v.id,
            label: v.label,
            stock_quantity: String(v.stock_quantity),
          }))
        );
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Chargement impossible."))
      .finally(() => setLoading(false));
  }, [productId]);

  if (!isAuthenticated) {
    return (
      <View style={{ flex: 1, backgroundColor: t.pageBg, padding: 20, justifyContent: "center" }}>
        <SectionHeader
          title="Connectez-vous pour publier"
          subtitle="Créez ou modifiez vos annonces depuis votre compte Mall."
        />
        <PrimaryButton
          title="Connexion / Inscription"
          onPress={() => navigation.navigate("Auth", { initialTab: "login" })}
        />
      </View>
    );
  }

  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: t.pageBg }}>
        <LoadingState />
      </View>
    );
  }

  async function handleAddImage() {
    if (images.length + localAssets.length >= 3) {
      Alert.alert("Limite atteinte", "Maximum 3 photos par annonce.");
      return;
    }
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return;
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.75,
      base64: true,
    });
    if (res.canceled || !res.assets[0]) return;
    const asset = res.assets[0];
    setUploadingImage(true);
    setError(null);
    setLocalAssets((prev) =>
      [...prev, { uri: asset.uri, fileName: asset.fileName, mimeType: asset.mimeType }].slice(0, 3)
    );
    try {
      const url = await uploadImageAsset(asset);
      setImages((prev) => [...prev, url].slice(0, 3));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Le téléchargement de la photo a échoué.");
    } finally {
      setUploadingImage(false);
    }
  }

  async function handleGenerateAi() {
    if (!aiNotes.trim() && localAssets.length === 0 && images.length === 0 && !title.trim()) {
      setAiError("Ajoutez une courte note ou une photo pour générer votre annonce.");
      return;
    }
    setAiLoading(true);
    setAiError(null);
    setAiSuggestion(null);
    try {
      let data: ListingSuggestions;
      if (localAssets.length > 0) {
        const formData = new FormData();
        localAssets.slice(0, 3).forEach((asset, idx) => {
          formData.append("images", {
            uri: asset.uri,
            name: asset.fileName || `photo_${idx + 1}.jpg`,
            type: asset.mimeType || "image/jpeg",
          } as unknown as Blob);
        });
        if (aiNotes.trim()) formData.append("notes", aiNotes.trim());
        formData.append("item_type", itemType);
        formData.append("currency", currency);
        if (price.trim()) formData.append("price", price.trim());
        if (title.trim()) formData.append("title", title.trim());
        if (description.trim()) formData.append("description", description.trim());
        if (categoryId) formData.append("category_id", categoryId);
        data = await requestListingSuggestions(formData);
      } else {
        data = await requestListingSuggestions({
          image_urls: images.filter((u) => u.startsWith("https://")),
          notes: aiNotes.trim(),
          item_type: itemType,
          title: title.trim(),
          description: description.trim(),
          category_id: categoryId || null,
          currency,
          price: price.trim(),
        });
      }
      setAiSuggestion(data);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : "Assistant d'annonce indisponible.");
    } finally {
      setAiLoading(false);
    }
  }

  function handleApplyAi() {
    if (!aiSuggestion) return;
    const nextType = aiSuggestion.item_type === "service" ? "service" : "product";
    setItemType(nextType);
    if (aiSuggestion.title) setTitle(aiSuggestion.title);
    if (aiSuggestion.description) setDescription(aiSuggestion.description);
    if (aiSuggestion.category_id && categories.some((c) => c.id === aiSuggestion.category_id)) {
      setCategoryId(aiSuggestion.category_id);
    }
    if (aiSuggestion.suggested_price != null && Number(aiSuggestion.suggested_price) > 0) {
      setPrice(String(aiSuggestion.suggested_price));
      if (aiSuggestion.suggested_currency === "CDF" || aiSuggestion.suggested_currency === "USD") {
        setCurrency(aiSuggestion.suggested_currency);
      }
    }
    if (nextType === "product" && aiSuggestion.condition) {
      const mapped = aiSuggestion.condition === "satisfaisant" ? "etat_correct" : aiSuggestion.condition;
      if (ALLOWED_MOBILE_CONDITIONS.includes(mapped)) {
        setCondition(mapped);
      }
    }
  }

  async function handleSave() {
    if (!title.trim() || !price.trim() || !categoryId) {
      setError("Titre, catégorie et prix sont obligatoires.");
      return;
    }
    setSaving(true);
    setError(null);
    const payload: Record<string, unknown> = {
      item_type: itemType,
      title: title.trim(),
      description: description.trim(),
      category: categoryId,
      price: Number(price),
      currency,
      price_unit: priceUnit,
      condition: itemType === "product" ? condition : "",
      city: city.trim(),
      country: user?.country || "République démocratique du Congo",
      sale_method: itemType === "product" ? saleMethod : "delivery",
      shipping_cost: itemType === "product" && saleMethod === "delivery" ? Number(shippingCost || 0) : 0,
      is_negotiable: itemType === "product" ? isNegotiable : false,
      min_offer_price:
        itemType === "product" && isNegotiable && minOfferPrice.trim() ? Number(minOfferPrice) : null,
      auto_accept_price:
        itemType === "product" && isNegotiable && autoAcceptPrice.trim() ? Number(autoAcceptPrice) : null,
      stock_quantity: itemType === "service" ? 1 : Number(stockQty || 1),
      status,
      images,
      variants: variants
        .filter((v) => v.label.trim())
        .map((v) => ({
          id: v.id,
          label: v.label.trim(),
          stock_quantity: Math.max(0, Number(v.stock_quantity) || 0),
        })),
    };
    if (isEditing && expectedStock !== null) {
      payload.expected_stock_quantity = expectedStock;
    }

    try {
      const saved = isEditing
        ? await updateProduct(productId!, payload)
        : await createProduct(payload);
      Alert.alert("Enregistré !", "Votre annonce est prête.", [
        {
          text: "Voir l'annonce",
          onPress: () => navigation.replace("ProductDetail", { productId: saved.id }),
        },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Enregistrement impossible.");
    } finally {
      setSaving(false);
    }
  }

  const displayPreviews = images.length > 0 ? images : localAssets.map((a) => a.uri);
  const filteredCategories = categories.filter(
    (c) => !c.category_type || c.category_type === itemType
  );

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: t.pageBg }}
      contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
      keyboardShouldPersistTaps="handled"
    >
      <SectionHeader
        eyebrow="Vendeur"
        title={isEditing ? "Modifier l'annonce" : "Nouvelle annonce"}
        subtitle="Rédigez vous-même ou laissez l'assistant pré-remplir les champs."
      />
      <ErrorBanner message={error} />

      {/* Top AI Pre-fill Card */}
      <View style={[styles.card, { backgroundColor: t.cardBg, borderColor: t.border, marginBottom: 14 }]}>
        <View style={styles.aiHeader}>
          <Ionicons name="sparkles-outline" size={18} color={t.accent} />
          <Text style={[styles.aiTitle, { color: t.textPrimary }]}>Pré-remplir avec l&apos;IA</Text>
        </View>
        <Text style={[styles.aiSub, { color: t.textMuted }]}>
          Écrivez une phrase ou ajoutez une photo, puis appliquez la proposition en 1 clic.
        </Text>

        <InputField
          label="Note rapide"
          value={aiNotes}
          onChangeText={setAiNotes}
          placeholder="Ex. Baskets Nike taille 42 neuves à Kinshasa"
        />

        <View style={{ flexDirection: "row", gap: 10 }}>
          <View style={{ flex: 1 }}>
            <PrimaryButton
              title={displayPreviews.length > 0 ? `Photos (${displayPreviews.length})` : "Ajouter photo"}
              variant="secondary"
              icon="camera-outline"
              onPress={handleAddImage}
            />
          </View>
          <View style={{ flex: 1.4 }}>
            <PrimaryButton
              title={aiLoading ? "Rédaction..." : "Générer"}
              icon="sparkles-outline"
              loading={aiLoading}
              disabled={aiLoading}
              onPress={handleGenerateAi}
            />
          </View>
        </View>

        {aiError ? (
          <View style={{ marginTop: 10 }}>
            <ErrorBanner message={aiError} />
          </View>
        ) : null}

        {aiSuggestion ? (
          <View style={[styles.suggestionBox, { borderTopColor: t.border }]}>
            <Text style={[styles.suggestionLabel, { color: t.textPrimary }]}>
              {aiSuggestion.title}
            </Text>
            {aiSuggestion.suggested_price != null && Number(aiSuggestion.suggested_price) > 0 ? (
              <View style={{ marginBottom: 6 }}>
                <Text style={{ fontSize: 13.5, fontWeight: "800", color: t.accent }}>
                  Prix conseillé : {aiSuggestion.suggested_price} {aiSuggestion.suggested_currency || "USD"}
                </Text>
                {aiSuggestion.price_rationale ? (
                  <Text style={{ fontSize: 11.5, color: t.textMuted, marginTop: 2 }}>
                    {aiSuggestion.price_rationale}
                  </Text>
                ) : null}
              </View>
            ) : null}
            <Text style={[styles.suggestionDesc, { color: t.textSecondary }]} numberOfLines={4}>
              {aiSuggestion.description}
            </Text>
            {aiSuggestion.disclaimer ? (
              <Text style={{ fontSize: 11, color: t.textMuted, marginTop: 6 }}>
                {aiSuggestion.disclaimer}
              </Text>
            ) : null}
            <View style={{ marginTop: 10 }}>
              <PrimaryButton
                title="Tout appliquer au formulaire"
                icon="checkmark-circle-outline"
                onPress={handleApplyAi}
                small
              />
            </View>
          </View>
        ) : null}
      </View>

      <View style={[styles.card, { backgroundColor: t.cardBg, borderColor: t.border }]}>
        <Text style={[styles.label, { color: t.textPrimary }]}>Type d&apos;annonce</Text>
        <ChipSelector
          value={itemType}
          onChange={setItemType}
          options={[
            { value: "product", label: "Produit physique" },
            { value: "service", label: "Service / Prestation" },
          ]}
        />

        <View style={{ marginTop: 12 }}>
          <InputField label="Titre" value={title} onChangeText={setTitle} required />
          <InputField
            label="Description"
            value={description}
            onChangeText={setDescription}
            multiline
          />
        </View>

        <Text style={[styles.label, { color: t.textPrimary }]}>Catégorie</Text>
        <ChipSelector
          value={categoryId}
          onChange={setCategoryId}
          options={filteredCategories.map((c) => ({ value: c.id, label: c.name }))}
        />

        <View style={{ flexDirection: "row", gap: 10, marginTop: 12 }}>
          <View style={{ flex: 1.5 }}>
            <InputField
              label="Prix"
              value={price}
              onChangeText={setPrice}
              keyboardType="numeric"
              required
            />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.label, { color: t.textPrimary }]}>Devise</Text>
            <ChipSelector
              value={currency}
              onChange={setCurrency}
              options={[
                { value: "USD", label: "USD" },
                { value: "CDF", label: "CDF" },
              ]}
            />
          </View>
        </View>

        {itemType === "service" ? (
          <>
            <Text style={[styles.label, { color: t.textPrimary }]}>Unité tarifaire</Text>
            <ChipSelector
              horizontal={false}
              value={priceUnit}
              onChange={setPriceUnit}
              options={[
                { value: "fixed", label: "Forfait" },
                { value: "hour", label: "Par heure" },
                { value: "day", label: "Par jour" },
                { value: "session", label: "Par séance" },
              ]}
            />
          </>
        ) : (
          <>
            <Text style={[styles.label, { color: t.textPrimary }]}>État</Text>
            <ChipSelector
              horizontal={false}
              value={condition}
              onChange={setCondition}
              options={[
                { value: "neuf", label: "Neuf" },
                { value: "comme_neuf", label: "Comme neuf" },
                { value: "bon_etat", label: "Bon état" },
                { value: "etat_correct", label: "État correct" },
              ]}
            />

            <View style={{ flexDirection: "row", gap: 10, marginTop: 12 }}>
              <View style={{ flex: 1 }}>
                <InputField
                  label="Stock total"
                  value={stockQty}
                  onChangeText={setStockQty}
                  keyboardType="numeric"
                />
              </View>
              <View style={{ flex: 1 }}>
                <InputField
                  label="Frais de livraison"
                  value={shippingCost}
                  onChangeText={setShippingCost}
                  keyboardType="numeric"
                />
              </View>
            </View>

            <Text style={[styles.label, { color: t.textPrimary }]}>Mode de vente</Text>
            <ChipSelector
              value={saleMethod}
              onChange={setSaleMethod}
              options={[
                { value: "delivery", label: "Livraison" },
                { value: "pickup", label: "Remise à la boutique" },
              ]}
            />

            <Text style={[styles.label, { color: t.textPrimary, marginTop: 12 }]}>
              Négociation de prix
            </Text>
            <ChipSelector
              value={isNegotiable ? "yes" : "no"}
              onChange={(v) => setIsNegotiable(v === "yes")}
              options={[
                { value: "yes", label: "Négociable" },
                { value: "no", label: "Prix ferme" },
              ]}
            />
            {isNegotiable ? (
              <View style={{ flexDirection: "row", gap: 10, marginTop: 10 }}>
                <View style={{ flex: 1 }}>
                  <InputField
                    label={`Refus auto < (${currency})`}
                    value={minOfferPrice}
                    onChangeText={setMinOfferPrice}
                    keyboardType="numeric"
                    placeholder="Privé (optionnel)"
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <InputField
                    label={`Acceptation >= (${currency})`}
                    value={autoAcceptPrice}
                    onChangeText={setAutoAcceptPrice}
                    keyboardType="numeric"
                    placeholder="Privé (optionnel)"
                  />
                </View>
              </View>
            ) : null}
          </>
        )}

        <View style={{ marginTop: 12 }}>
          <InputField label="Ville" value={city} onChangeText={setCity} />
        </View>

        {/* Photos */}
        <Text style={[styles.label, { color: t.textPrimary }]}>Photos ({displayPreviews.length}/3)</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, marginBottom: 14 }}>
          {displayPreviews.map((uri, idx) => (
            <View key={`${uri}-${idx}`} style={{ position: "relative" }}>
              <Image source={{ uri: optimizedImageUrl(uri, 320) || uri }} style={styles.photoThumb} />
              <TouchableOpacity
                onPress={() => {
                  setImages((prev) => prev.filter((_, i) => i !== idx));
                  setLocalAssets((prev) => prev.filter((_, i) => i !== idx));
                }}
                style={[styles.removeBadge, { backgroundColor: t.danger }]}
              >
                <Ionicons name="close" size={14} color="#FFF" />
              </TouchableOpacity>
            </View>
          ))}
          {displayPreviews.length < 3 ? (
            <TouchableOpacity
              onPress={handleAddImage}
              disabled={uploadingImage}
              style={[
                styles.addPhotoBox,
                { borderColor: t.borderStrong, backgroundColor: t.cardAltBg, opacity: uploadingImage ? 0.6 : 1 },
              ]}
            >
              <Ionicons name="camera-outline" size={24} color={t.accent} />
              <Text style={{ fontSize: 11, color: t.accent, fontWeight: "700", marginTop: 4 }}>
                {uploadingImage ? "Envoi…" : "Ajouter"}
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>

        {/* Variants */}
        {itemType === "product" ? (
          <View style={{ marginBottom: 14 }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
              <Text style={[styles.label, { color: t.textPrimary, marginBottom: 0 }]}>
                Variantes (optionnel)
              </Text>
              <TouchableOpacity
                onPress={() => setVariants((prev) => [...prev, { label: "", stock_quantity: "1" }])}
              >
                <Text style={{ color: t.accent, fontWeight: "700", fontSize: 13 }}>+ Ajouter</Text>
              </TouchableOpacity>
            </View>
            {variants.map((v, idx) => (
              <View key={idx} style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
                <View style={{ flex: 2 }}>
                  <InputField
                    label="Libellé"
                    value={v.label}
                    onChangeText={(val) =>
                      setVariants((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, label: val } : item))
                      )
                    }
                    placeholder="Ex. Taille M / Noir"
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <InputField
                    label="Qté"
                    value={v.stock_quantity}
                    keyboardType="numeric"
                    onChangeText={(val) =>
                      setVariants((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, stock_quantity: val } : item))
                      )
                    }
                  />
                </View>
                <TouchableOpacity
                  onPress={() => setVariants((prev) => prev.filter((_, i) => i !== idx))}
                  style={{ marginTop: 10 }}
                >
                  <Ionicons name="trash-outline" size={20} color={t.danger} />
                </TouchableOpacity>
              </View>
            ))}
          </View>
        ) : null}

        <Text style={[styles.label, { color: t.textPrimary }]}>Statut de publication</Text>
        <ChipSelector
          value={status}
          onChange={setStatus}
          options={[
            { value: "published", label: "Publier maintenant" },
            { value: "draft", label: "Brouillon" },
          ]}
        />

        <View style={{ marginTop: 16 }}>
          <PrimaryButton
            title={
              uploadingImage
                ? "Envoi de la photo…"
                : isEditing
                ? "Mettre à jour l'annonce"
                : "Publier l'annonce"
            }
            loading={saving || uploadingImage}
            disabled={uploadingImage}
            onPress={handleSave}
          />
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  card: { padding: 16, borderRadius: 16, borderWidth: 1 },
  aiHeader: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 4 },
  aiTitle: { fontSize: 15, fontWeight: "700" },
  aiSub: { fontSize: 12, lineHeight: 17, marginBottom: 12 },
  suggestionBox: { marginTop: 14, paddingTop: 12, borderTopWidth: 1 },
  suggestionLabel: { fontSize: 14, fontWeight: "700", marginBottom: 4 },
  suggestionDesc: { fontSize: 13, lineHeight: 18 },
  label: { fontSize: 13, fontWeight: "600", marginBottom: 6 },
  photoThumb: { width: 82, height: 82, borderRadius: 12 },
  removeBadge: {
    position: "absolute",
    top: -6,
    right: -6,
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  addPhotoBox: {
    width: 82,
    height: 82,
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: "dashed",
    alignItems: "center",
    justifyContent: "center",
  },
});
