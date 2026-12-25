import React, { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Modal,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation, useRoute, type RouteProp } from "@react-navigation/native";
import type { CompositeNavigationProp } from "@react-navigation/native";
import type { BottomTabNavigationProp } from "@react-navigation/bottom-tabs";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import {
  createSavedSearch,
  fetchCategories,
  fetchFavorites,
  fetchProducts,
  runVisualSearch,
  toggleFavorite,
  type CatalogQuery,
} from "../api/catalog";
import { ProductCard } from "../components/ProductCard";
import {
  ChipSelector,
  EmptyState,
  ErrorBanner,
  InputField,
  LoadingState,
  PrimaryButton,
} from "../components/FormControls";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../theme/ThemeContext";
import type { MainTabParamList, RootStackParamList } from "../navigation/types";
import type { Category, Product } from "../types";

type CatalogNav = CompositeNavigationProp<
  BottomTabNavigationProp<MainTabParamList, "CatalogTab">,
  NativeStackNavigationProp<RootStackParamList>
>;

export function CatalogScreen() {
  const { t } = useTheme();
  const { isAuthenticated } = useAuth();
  const navigation = useNavigation<CatalogNav>();
  const route = useRoute<RouteProp<MainTabParamList, "CatalogTab">>();

  const [query, setQuery] = useState<CatalogQuery>({
    search: "",
    category: "",
    item_type: "",
    currency: "",
    condition: "",
    city: "",
    price_min: "",
    price_max: "",
    seller_type: "",
    available: false,
    ordering: "",
    page: 1,
  });

  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [hasNext, setHasNext] = useState(false);
  const [favIds, setFavIds] = useState<Set<string>>(new Set());
  const [visualMeta, setVisualMeta] = useState<{ label?: string; keywords?: string[] } | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filterVisible, setFilterVisible] = useState(false);
  const [saveModalVisible, setSaveModalVisible] = useState(false);
  const [saveName, setSaveName] = useState("");
  const [savingSearch, setSavingSearch] = useState(false);
  const lastVisualTriggerRef = React.useRef<number | undefined>(undefined);

  useEffect(() => {
    if (route.params?.initialQuery) {
      setVisualMeta(null);
      setQuery((prev) => ({ ...prev, ...route.params?.initialQuery, page: 1 }));
    }
  }, [route.params?.initialQuery]);

  useEffect(() => {
    fetchCategories().then(setCategories).catch(() => {});
  }, []);

  const loadProducts = useCallback(
    async (pageToLoad = 1, append = false) => {
      if (append) setLoadingMore(true);
      else setLoading(true);
      setError(null);
      try {
        const res = await fetchProducts({ ...query, page: pageToLoad, page_size: 20 });
        setTotalCount(res.count || 0);
        setHasNext(Boolean(res.next));
        setProducts((prev) => (append ? [...prev, ...(res.results || [])] : res.results || []));
        if (isAuthenticated) {
          const favs = await fetchFavorites().catch(() => []);
          setFavIds(new Set(favs.map((f) => f.product)));
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Erreur de chargement du catalogue.");
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [query, isAuthenticated]
  );

  useEffect(() => {
    loadProducts(1, false);
  }, [loadProducts]);

  async function handleToggleFavorite(id: string) {
    if (!isAuthenticated) {
      navigation.navigate("Auth", { initialTab: "login" });
      return;
    }
    try {
      const res = await toggleFavorite(id);
      setFavIds((prev) => {
        const next = new Set(prev);
        if (res.favorited) next.add(id);
        else next.delete(id);
        return next;
      });
    } catch {
      // Ignore
    }
  }

  const handleVisualSearch = useCallback(async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert("Accès requis", "Autorisez l'accès aux photos pour rechercher par image.");
      return;
    }
    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.8,
    });
    if (picked.canceled || !picked.assets[0]) return;
    const asset = picked.assets[0];
    const formData = new FormData();
    formData.append("image", {
      uri: asset.uri,
      name: asset.fileName || "search.jpg",
      type: asset.mimeType || "image/jpeg",
    } as unknown as Blob);
    setLoading(true);
    setError(null);
    try {
      const res = await runVisualSearch(formData);
      setProducts(res.results || []);
      setTotalCount((res.results || []).length);
      setHasNext(false);
      setVisualMeta({
        label: res.detected_label || "",
        keywords: res.keywords || [],
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Recherche visuelle indisponible.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const trigger = route.params?.visualSearchTrigger;
    if (trigger && trigger !== lastVisualTriggerRef.current) {
      lastVisualTriggerRef.current = trigger;
      handleVisualSearch();
    }
  }, [route.params?.visualSearchTrigger, handleVisualSearch]);

  async function handleSaveSearch() {
    if (!isAuthenticated) {
      navigation.navigate("Auth", { initialTab: "login" });
      return;
    }
    if (!saveName.trim()) return;
    setSavingSearch(true);
    try {
      await createSavedSearch(saveName.trim(), { ...query });
      setSaveName("");
      setSaveModalVisible(false);
      Alert.alert("Recherche enregistrée", "Vous recevrez des alertes sur les nouvelles annonces.");
    } catch (err) {
      Alert.alert("Erreur", err instanceof Error ? err.message : "Impossible d'enregistrer.");
    } finally {
      setSavingSearch(false);
    }
  }

  function clearVisualSearch() {
    setVisualMeta(null);
    loadProducts(1, false);
  }

  function resetFilters() {
    setVisualMeta(null);
    setQuery({
      search: "",
      category: "",
      item_type: "",
      currency: "",
      condition: "",
      city: "",
      price_min: "",
      price_max: "",
      seller_type: "",
      available: false,
      ordering: "",
      page: 1,
    });
  }

  return (
    <View style={[styles.container, { backgroundColor: t.pageBg }]}>
      {/* Search + Filter Header */}
      <View style={[styles.headerBox, { backgroundColor: t.headerBg, borderBottomColor: t.border }]}>
        <View style={styles.searchRow}>
          <View style={[styles.searchBox, { backgroundColor: t.inputBg, borderColor: t.borderStrong }]}>
            <Ionicons name="search" size={18} color={t.textMuted} />
            <TextInput
              value={query.search || ""}
              onChangeText={(val) => setQuery((p) => ({ ...p, search: val }))}
              placeholder="Rechercher..."
              placeholderTextColor={t.textMuted}
              style={[styles.searchInput, { color: t.textPrimary }]}
            />
            {query.search ? (
              <TouchableOpacity onPress={() => setQuery((p) => ({ ...p, search: "" }))}>
                <Ionicons name="close-circle" size={18} color={t.textMuted} />
              </TouchableOpacity>
            ) : null}
          </View>

          <TouchableOpacity
            onPress={() => setFilterVisible(true)}
            style={[styles.squareBtn, { backgroundColor: t.accent }]}
          >
            <Ionicons name="options-outline" size={20} color="#FFFFFF" />
          </TouchableOpacity>

          <TouchableOpacity
            onPress={handleVisualSearch}
            accessibilityLabel="Recherche par image"
            style={[styles.squareBtn, { backgroundColor: t.accentSoft, borderColor: t.border, borderWidth: 1 }]}
          >
            <Ionicons name="camera-outline" size={20} color={t.accent} />
          </TouchableOpacity>
        </View>

        {/* Quick type & sort chips */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 10 }}>
          <View style={{ flexDirection: "row", gap: 8 }}>
            {[
              { label: "Tout", value: "" },
              { label: "Produits", value: "product" },
              { label: "Services", value: "service" },
            ].map((tab) => {
              const active = (query.item_type || "") === tab.value;
              return (
                <TouchableOpacity
                  key={tab.label}
                  onPress={() => setQuery((p) => ({ ...p, item_type: tab.value }))}
                  style={[
                    styles.miniChip,
                    {
                      backgroundColor: active ? t.accent : t.cardAltBg,
                      borderColor: active ? t.accent : t.border,
                    },
                  ]}
                >
                  <Text style={{ fontSize: 12, fontWeight: "700", color: active ? "#FFF" : t.textPrimary }}>
                    {tab.label}
                  </Text>
                </TouchableOpacity>
              );
            })}

            {categories.map((cat) => {
              const active = query.category === cat.id;
              return (
                <TouchableOpacity
                  key={cat.id}
                  onPress={() =>
                    setQuery((p) => ({ ...p, category: active ? "" : cat.id }))
                  }
                  style={[
                    styles.miniChip,
                    {
                      backgroundColor: active ? t.accentSoft : t.cardAltBg,
                      borderColor: active ? t.accent : t.border,
                    },
                  ]}
                >
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: "600",
                      color: active ? t.accent : t.textSecondary,
                    }}
                  >
                    {cat.name}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </ScrollView>

        <View style={styles.metaBar}>
          <Text style={[styles.countText, { color: t.textMuted }]}>
            {visualMeta
              ? `Photo : ${visualMeta.label || "résultats"} (${totalCount})`
              : `${totalCount} annonce${totalCount > 1 ? "s" : ""}`}
          </Text>
          <View style={{ flexDirection: "row", gap: 14 }}>
            {visualMeta ? (
              <TouchableOpacity onPress={clearVisualSearch}>
                <Text style={{ fontSize: 12, fontWeight: "700", color: t.danger }}>
                  Tout afficher
                </Text>
              </TouchableOpacity>
            ) : null}
            <TouchableOpacity onPress={() => navigation.navigate("BuyerAssistant")}>
              <Text style={{ fontSize: 12, fontWeight: "700", color: t.accent }}>
                Assistant d&apos;achat
              </Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setSaveModalVisible(true)}>
              <Text style={{ fontSize: 12, fontWeight: "700", color: t.accent }}>
                Sauvegarder
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.listContent}>
        <ErrorBanner message={error} />
        {loading ? (
          <LoadingState />
        ) : products.length === 0 ? (
          <EmptyState
            icon="search-outline"
            title="Aucune annonce trouvée"
            subtitle="Essayez de modifier vos filtres ou votre recherche."
            actionLabel="Réinitialiser les filtres"
            onAction={resetFilters}
          />
        ) : (
          <>
            <View style={styles.grid}>
              {products.map((p) => (
                <ProductCard
                  key={p.id}
                  product={p}
                  isFavorited={favIds.has(p.id)}
                  onToggleFavorite={() => handleToggleFavorite(p.id)}
                  onPress={() => navigation.navigate("ProductDetail", { productId: p.id })}
                />
              ))}
            </View>
            {hasNext ? (
              <PrimaryButton
                title="Charger plus d'annonces"
                variant="secondary"
                loading={loadingMore}
                onPress={() => {
                  const nextPage = (query.page || 1) + 1;
                  setQuery((p) => ({ ...p, page: nextPage }));
                  loadProducts(nextPage, true);
                }}
              />
            ) : null}
          </>
        )}
      </ScrollView>

      {/* Filters Modal */}
      <Modal
        visible={filterVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setFilterVisible(false)}
      >
        <View style={[styles.backdrop, { backgroundColor: t.overlayBg }]}>
          <View style={[styles.modalSheet, { backgroundColor: t.cardBg }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: t.textPrimary }]}>Filtres & Tri</Text>
              <TouchableOpacity onPress={() => setFilterVisible(false)}>
                <Ionicons name="close" size={24} color={t.textMuted} />
              </TouchableOpacity>
            </View>

            <ScrollView style={{ maxHeight: 460 }}>
              <Text style={[styles.filterLabel, { color: t.textSecondary }]}>Trier par</Text>
              <ChipSelector
                horizontal={false}
                value={query.ordering || ""}
                onChange={(val) => setQuery((p) => ({ ...p, ordering: val }))}
                options={[
                  { value: "", label: "Plus récents" },
                  { value: "price", label: "Prix croissant" },
                  { value: "-price", label: "Prix décroissant" },
                  { value: "-views_count", label: "Plus populaires" },
                ]}
              />

              <Text style={[styles.filterLabel, { color: t.textSecondary, marginTop: 12 }]}>Devise</Text>
              <ChipSelector
                value={query.currency || ""}
                onChange={(val) => setQuery((p) => ({ ...p, currency: val }))}
                options={[
                  { value: "", label: "Toutes" },
                  { value: "USD", label: "USD ($)" },
                  { value: "CDF", label: "CDF (FC)" },
                ]}
              />

              <Text style={[styles.filterLabel, { color: t.textSecondary, marginTop: 12 }]}>État</Text>
              <ChipSelector
                horizontal={false}
                value={query.condition || ""}
                onChange={(val) => setQuery((p) => ({ ...p, condition: val }))}
                options={[
                  { value: "", label: "Tous" },
                  { value: "neuf", label: "Neuf" },
                  { value: "comme_neuf", label: "Comme neuf" },
                  { value: "bon_etat", label: "Bon état" },
                  { value: "etat_correct", label: "État correct" },
                ]}
              />

              <Text style={[styles.filterLabel, { color: t.textSecondary, marginTop: 12 }]}>Vendeur</Text>
              <ChipSelector
                value={query.seller_type || ""}
                onChange={(val) => setQuery((p) => ({ ...p, seller_type: val }))}
                options={[
                  { value: "", label: "Tous" },
                  { value: "professional", label: "Professionnels" },
                  { value: "individual", label: "Particuliers" },
                ]}
              />

              <View style={{ flexDirection: "row", gap: 10, marginTop: 12 }}>
                <View style={{ flex: 1 }}>
                  <InputField
                    label="Prix min"
                    value={query.price_min || ""}
                    onChangeText={(val) => setQuery((p) => ({ ...p, price_min: val }))}
                    keyboardType="numeric"
                    placeholder="0"
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <InputField
                    label="Prix max"
                    value={query.price_max || ""}
                    onChangeText={(val) => setQuery((p) => ({ ...p, price_max: val }))}
                    keyboardType="numeric"
                    placeholder="1000"
                  />
                </View>
              </View>

              <InputField
                label="Ville"
                value={query.city || ""}
                onChangeText={(val) => setQuery((p) => ({ ...p, city: val }))}
                placeholder="Ex. Kinshasa, Lubumbashi, Goma"
              />

              <View style={styles.switchRow}>
                <Text style={{ fontSize: 14, fontWeight: "600", color: t.textPrimary }}>
                  Uniquement disponibles en stock
                </Text>
                <Switch
                  value={Boolean(query.available)}
                  onValueChange={(val) => setQuery((p) => ({ ...p, available: val }))}
                  trackColor={{ true: t.accent, false: t.borderStrong }}
                />
              </View>
            </ScrollView>

            <View style={{ flexDirection: "row", gap: 10, marginTop: 14 }}>
              <View style={{ flex: 1 }}>
                <PrimaryButton
                  title="Réinitialiser"
                  variant="outline"
                  onPress={() => {
                    resetFilters();
                    setFilterVisible(false);
                  }}
                />
              </View>
              <View style={{ flex: 1 }}>
                <PrimaryButton title="Appliquer" onPress={() => setFilterVisible(false)} />
              </View>
            </View>
          </View>
        </View>
      </Modal>

      {/* Save Search Modal */}
      <Modal
        visible={saveModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setSaveModalVisible(false)}
      >
        <View style={[styles.centerBackdrop, { backgroundColor: t.overlayBg }]}>
          <View style={[styles.centerCard, { backgroundColor: t.cardBg, borderColor: t.border }]}>
            <Text style={[styles.modalTitle, { color: t.textPrimary, marginBottom: 10 }]}>
              Enregistrer cette recherche
            </Text>
            <InputField
              label="Nom de l'alerte"
              value={saveName}
              onChangeText={setSaveName}
              placeholder="Ex. iPhone Kinshasa < 500$"
            />
            <View style={{ flexDirection: "row", gap: 10 }}>
              <View style={{ flex: 1 }}>
                <PrimaryButton
                  title="Annuler"
                  variant="outline"
                  onPress={() => setSaveModalVisible(false)}
                />
              </View>
              <View style={{ flex: 1 }}>
                <PrimaryButton title="Enregistrer" loading={savingSearch} onPress={handleSaveSearch} />
              </View>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  headerBox: {
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 10,
    borderBottomWidth: 1,
  },
  searchRow: { flexDirection: "row", gap: 8, alignItems: "center" },
  searchBox: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    gap: 8,
  },
  searchInput: { flex: 1, fontSize: 14 },
  squareBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  miniChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 9,
    borderWidth: 1,
  },
  metaBar: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 10,
  },
  countText: { fontSize: 12, fontWeight: "600" },
  listContent: { padding: 14, paddingBottom: 30 },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
  },
  backdrop: { flex: 1, justifyContent: "flex-end" },
  modalSheet: { borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 18 },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  modalTitle: { fontSize: 17, fontWeight: "800" },
  filterLabel: { fontSize: 12, fontWeight: "700", marginBottom: 4 },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 10,
  },
  centerBackdrop: {
    flex: 1,
    justifyContent: "center",
    padding: 20,
  },
  centerCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 18,
  },
});
