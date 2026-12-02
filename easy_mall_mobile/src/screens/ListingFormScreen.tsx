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
import {
  ChipSelector,
  ErrorBanner,
  InputField,
  LoadingState,
  PrimaryButton,
  SectionHeader,
} from "../components/FormControls";
import { useAuth } from "../context/AuthContext";
import { uploadImageAsset } from "../lib/cloudinary";
import { useTheme } from "../theme/ThemeContext";
import type { RootStackParamList } from "../navigation/types";
import type { Category } from "../types";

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
  const [stockQty, setStockQty] = useState("1");
  const [expectedStock, setExpectedStock] = useState<number | null>(null);
  const [status, setStatus] = useState<"published" | "draft">("published");
  const [images, setImages] = useState<string[]>([]);
  const [variants, setVariants] = useState<Array<{ id?: string; label: string; stock_quantity: string }>>([]);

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
    if (images.length >= 3) {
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
    try {
      const url = await uploadImageAsset(res.assets[0]);
      setImages((prev) => [...prev, url].slice(0, 3));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload photo impossible.");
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

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: t.pageBg }}
      contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
      keyboardShouldPersistTaps="handled"
    >
      <SectionHeader
        eyebrow="Vendeur"
        title={isEditing ? "Modifier l'annonce" : "Nouvelle annonce"}
      />
      <ErrorBanner message={error} />

      <View style={[styles.card, { backgroundColor: t.cardBg, borderColor: t.border }]}>
        <Text style={[styles.label, { color: t.textPrimary }]}>Type d'annonce</Text>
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
          options={categories.map((c) => ({ value: c.id, label: c.name }))}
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

            <Text style={[styles.label, { color: t.textPrimary }]}>Remise de l'article</Text>
            <ChipSelector
              value={saleMethod}
              onChange={setSaleMethod}
              options={[
                { value: "delivery", label: "Livraison" },
                { value: "pickup", label: "Retrait sur place" },
              ]}
            />
          </>
        )}

        <View style={{ marginTop: 12 }}>
          <InputField label="Ville" value={city} onChangeText={setCity} />
        </View>

        {/* Photos */}
        <Text style={[styles.label, { color: t.textPrimary }]}>Photos ({images.length}/3)</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, marginBottom: 14 }}>
          {images.map((uri, idx) => (
            <View key={idx} style={{ position: "relative" }}>
              <Image source={{ uri }} style={styles.photoThumb} />
              <TouchableOpacity
                onPress={() => setImages((prev) => prev.filter((_, i) => i !== idx))}
                style={[styles.removeBadge, { backgroundColor: t.danger }]}
              >
                <Ionicons name="close" size={14} color="#FFF" />
              </TouchableOpacity>
            </View>
          ))}
          {images.length < 3 ? (
            <TouchableOpacity
              onPress={handleAddImage}
              style={[styles.addPhotoBox, { borderColor: t.borderStrong, backgroundColor: t.cardAltBg }]}
            >
              <Ionicons name="camera-outline" size={24} color={t.accent} />
              <Text style={{ fontSize: 11, color: t.accent, fontWeight: "700", marginTop: 4 }}>
                Ajouter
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
            title={isEditing ? "Mettre à jour l'annonce" : "Publier l'annonce"}
            loading={saving}
            onPress={handleSave}
          />
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  card: { padding: 16, borderRadius: 16, borderWidth: 1 },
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
