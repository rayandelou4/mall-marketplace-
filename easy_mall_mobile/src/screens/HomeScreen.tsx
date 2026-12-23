import React, { useCallback, useEffect, useState } from "react";
import {
  Image,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import type { BottomTabNavigationProp } from "@react-navigation/bottom-tabs";
import type { CompositeNavigationProp } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { fetchCategories, fetchFavorites, fetchProducts, toggleFavorite } from "../api/catalog";
import { ProductCard } from "../components/ProductCard";
import { LoadingState, SectionHeader, StatusBadge } from "../components/FormControls";
import { useAuth } from "../context/AuthContext";
import { useCart } from "../context/CartContext";
import { useTheme } from "../theme/ThemeContext";
import type { MainTabParamList, RootStackParamList } from "../navigation/types";
import type { Category, Product } from "../types";

type HomeNav = CompositeNavigationProp<
  BottomTabNavigationProp<MainTabParamList, "HomeTab">,
  NativeStackNavigationProp<RootStackParamList>
>;

const HERO_SLIDES = [
  {
    title: "Produits & Services sur Mall",
    subtitle: "Vendez vos articles ou publiez aussi vos prestations de services en quelques clics.",
    cta: "Explorer le catalogue",
    image: require("../../assets/services/service_diverse_design_studio.jpg"),
  },
  {
    title: "Services & pros de tous horizons",
    subtitle: "Trouvez des prestataires qualifiés ou proposez votre savoir-faire près de chez vous.",
    cta: "Voir les services",
    image: require("../../assets/services/service_diverse_tech_repair.jpg"),
    itemType: "service" as const,
  },
  {
    title: "Beauté, déco & artisanat",
    subtitle: "Coiffure, aménagement, photo ou dépannage : réservez votre prestation en confiance.",
    cta: "Découvrir les services",
    image: require("../../assets/services/service_diverse_beauty_salon.jpg"),
    itemType: "service" as const,
  },
];

const FAQS = [
  {
    q: "Comment fonctionne le paiement à la livraison ?",
    a: "Vous passez commande sans avancer de frais en ligne et réglez en espèces directement à la réception ou au point de retrait.",
  },
  {
    q: "Puis-je négocier le prix d'un article ?",
    a: "Oui ! Depuis la fiche d'un article, envoyez une offre de prix au vendeur. Une fois acceptée, le tarif négocié est réservé 24h.",
  },
  {
    q: "Comment ouvrir un litige ?",
    a: "Depuis Vos Commandes, sélectionnez la commande concernée pour signaler un article manquant ou non conforme avec photos à l'appui.",
  },
];

export function HomeScreen() {
  const { t } = useTheme();
  const { isAuthenticated } = useAuth();
  const { totalItems } = useCart();
  const navigation = useNavigation<HomeNav>();

  const [categories, setCategories] = useState<Category[]>([]);
  const [recentProducts, setRecentProducts] = useState<Product[]>([]);
  const [services, setServices] = useState<Product[]>([]);
  const [popular, setPopular] = useState<Product[]>([]);
  const [favIds, setFavIds] = useState<Set<string>>(new Set());
  const [searchText, setSearchText] = useState("");
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoadError(null);
    try {
      const [cats, rec, srv, pop] = await Promise.all([
        fetchCategories(),
        fetchProducts({ item_type: "product", page_size: 8 }),
        fetchProducts({ item_type: "service", page_size: 6 }),
        fetchProducts({ ordering: "-views_count", page_size: 6 }),
      ]);
      setCategories(Array.isArray(cats) ? cats : []);
      setRecentProducts(Array.isArray(rec?.results) ? rec.results : []);
      setServices(Array.isArray(srv?.results) ? srv.results : []);
      setPopular(Array.isArray(pop?.results) ? pop.results : []);
      if (isAuthenticated) {
        const favs = await fetchFavorites().catch(() => []);
        setFavIds(new Set((Array.isArray(favs) ? favs : []).map((f) => f.product)));
      } else {
        setFavIds(new Set());
      }
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? err.message
          : "Impossible de charger les données. Vérifiez votre connexion."
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleToggleFavorite(productId: string) {
    if (!isAuthenticated) {
      navigation.navigate("Auth", { initialTab: "login" });
      return;
    }
    try {
      const res = await toggleFavorite(productId);
      setFavIds((prev) => {
        const next = new Set(prev);
        if (res.favorited) next.add(productId);
        else next.delete(productId);
        return next;
      });
    } catch {
      // Ignore error silently
    }
  }

  function submitSearch() {
    navigation.navigate("CatalogTab", {
      initialQuery: { search: searchText.trim() || undefined },
    });
  }

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: t.pageBg }]}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            loadData();
          }}
          tintColor={t.accent}
        />
      }
    >
      {/* Top Bar */}
      <View style={styles.topRow}>
        <View>
          <Text style={[styles.brand, { color: t.accent }]}>Mall</Text>
          <Text style={[styles.brandSub, { color: t.textMuted }]}>Marketplace locale RDC</Text>
        </View>
        <View style={styles.topIcons}>
          <TouchableOpacity
            onPress={() =>
              isAuthenticated
                ? navigation.navigate("Notifications")
                : navigation.navigate("Auth", { initialTab: "login" })
            }
            style={[styles.iconBtn, { backgroundColor: t.cardBg, borderColor: t.border }]}
          >
            <Ionicons name="notifications-outline" size={20} color={t.textPrimary} />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => navigation.navigate("Cart")}
            style={[styles.iconBtn, { backgroundColor: t.cardBg, borderColor: t.border }]}
          >
            <Ionicons name="cart-outline" size={20} color={t.textPrimary} />
            {totalItems > 0 ? (
              <View style={[styles.cartBadge, { backgroundColor: t.accent }]}>
                <Text style={styles.cartBadgeText}>{totalItems > 99 ? "99+" : totalItems}</Text>
              </View>
            ) : null}
          </TouchableOpacity>
        </View>
      </View>

      {/* Search Bar */}
      <View style={[styles.searchBox, { backgroundColor: t.cardBg, borderColor: t.borderStrong }]}>
        <Ionicons name="search" size={18} color={t.textMuted} />
        <TextInput
          value={searchText}
          onChangeText={setSearchText}
          onSubmitEditing={submitSearch}
          returnKeyType="search"
          placeholder="Rechercher un produit, service ou ville..."
          placeholderTextColor={t.textMuted}
          style={[styles.searchInput, { color: t.textPrimary }]}
        />
        {searchText ? (
          <TouchableOpacity onPress={() => setSearchText("")}>
            <Ionicons name="close-circle" size={18} color={t.textMuted} />
          </TouchableOpacity>
        ) : null}
      </View>

      {/* Hero Carousel */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        pagingEnabled
        style={{ marginBottom: 18 }}
      >
        {HERO_SLIDES.map((slide, idx) => (
          <TouchableOpacity
            key={idx}
            activeOpacity={0.9}
            onPress={() =>
              navigation.navigate("CatalogTab", {
                initialQuery: slide.itemType ? { item_type: slide.itemType } : undefined,
              })
            }
            style={[styles.heroCard, { backgroundColor: t.accent }]}
          >
            <Image
              source={typeof slide.image === "string" ? { uri: slide.image } : slide.image}
              style={styles.heroImage}
            />
            <View style={styles.heroOverlay} />
            <View style={styles.heroTextWrap}>
              <StatusBadge label="Marketplace vérifiée" tone="accent" />
              <Text style={styles.heroTitle}>{slide.title}</Text>
              <Text style={styles.heroSub}>{slide.subtitle}</Text>
              <View style={styles.heroCta}>
                <Text style={styles.heroCtaText}>{slide.cta}</Text>
                <Ionicons name="arrow-forward" size={14} color="#0F172A" />
              </View>
            </View>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {/* Buyer Assistant Banner */}
      <TouchableOpacity
        onPress={() => navigation.navigate("BuyerAssistant")}
        style={[styles.assistantBanner, { backgroundColor: t.cardBg, borderColor: t.border }]}
      >
        <View style={[styles.assistantIcon, { backgroundColor: t.accentSoft }]}>
          <Ionicons name="sparkles" size={20} color={t.accent} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.assistantTitle, { color: t.textPrimary }]}>
            Assistant d'achat intelligent
          </Text>
          <Text style={[styles.assistantSub, { color: t.textMuted }]}>
            Décrivez votre besoin et votre budget pour comparer les offres.
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={t.textMuted} />
      </TouchableOpacity>

      {loading ? (
        <LoadingState />
      ) : (
        <>
          {loadError ? (
            <View
              style={[
                styles.errorBanner,
                { backgroundColor: t.cardBg, borderColor: t.borderStrong },
              ]}
            >
              <Ionicons name="cloud-offline-outline" size={20} color={t.accent} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.errorTitle, { color: t.textPrimary }]}>
                  Connexion au serveur impossible
                </Text>
                <Text style={[styles.errorText, { color: t.textMuted }]}>{loadError}</Text>
              </View>
              <TouchableOpacity
                onPress={() => {
                  setLoading(true);
                  loadData();
                }}
                style={[styles.retryBtn, { backgroundColor: t.accent }]}
              >
                <Text style={styles.retryBtnText}>Réessayer</Text>
              </TouchableOpacity>
            </View>
          ) : null}

          {/* Categories */}
          <SectionHeader
            eyebrow="Catégories"
            title="Parcourir par rayon"
            actionLabel="Tout voir"
            onAction={() => navigation.navigate("CatalogTab")}
          />
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{ marginBottom: 22 }}
          >
            <View style={styles.catRow}>
              {categories.map((cat) => (
                <TouchableOpacity
                  key={cat.id}
                  onPress={() =>
                    navigation.navigate("CatalogTab", {
                      initialQuery: { category: cat.id },
                    })
                  }
                  style={[styles.catChip, { backgroundColor: t.cardBg, borderColor: t.border }]}
                >
                  <Ionicons
                    name={cat.category_type === "service" ? "construct-outline" : "pricetag-outline"}
                    size={16}
                    color={t.accent}
                  />
                  <Text style={[styles.catName, { color: t.textPrimary }]}>{cat.name}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </ScrollView>

          {/* Popular / Trending */}
          <SectionHeader
            eyebrow="Tendances"
            title="Annonces populaires"
            actionLabel="Explorer"
            onAction={() =>
              navigation.navigate("CatalogTab", { initialQuery: { ordering: "-views_count" } })
            }
          />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 20 }}>
            <View style={{ flexDirection: "row", gap: 12 }}>
              {popular.map((p) => (
                <ProductCard
                  key={p.id}
                  product={p}
                  width={175}
                  isFavorited={favIds.has(p.id)}
                  onToggleFavorite={() => handleToggleFavorite(p.id)}
                  onPress={() => navigation.navigate("ProductDetail", { productId: p.id })}
                />
              ))}
            </View>
          </ScrollView>

          {/* Recent Products Grid */}
          <SectionHeader
            eyebrow="Nouveautés"
            title="Produits récents"
            actionLabel="Voir plus"
            onAction={() =>
              navigation.navigate("CatalogTab", { initialQuery: { item_type: "product" } })
            }
          />
          <View style={styles.grid}>
            {recentProducts.map((p) => (
              <ProductCard
                key={p.id}
                product={p}
                isFavorited={favIds.has(p.id)}
                onToggleFavorite={() => handleToggleFavorite(p.id)}
                onPress={() => navigation.navigate("ProductDetail", { productId: p.id })}
              />
            ))}
          </View>

          {/* Services */}
          {services.length > 0 ? (
            <>
              <SectionHeader
                eyebrow="Prestations"
                title="Services disponibles"
                actionLabel="Tous les services"
                onAction={() =>
                  navigation.navigate("CatalogTab", { initialQuery: { item_type: "service" } })
                }
              />
              <View style={styles.grid}>
                {services.map((p) => (
                  <ProductCard
                    key={p.id}
                    product={p}
                    isFavorited={favIds.has(p.id)}
                    onToggleFavorite={() => handleToggleFavorite(p.id)}
                    onPress={() => navigation.navigate("ProductDetail", { productId: p.id })}
                  />
                ))}
              </View>
            </>
          ) : null}

          {/* FAQ Accordion */}
          <SectionHeader eyebrow="Aide" title="Questions fréquentes" />
          <View style={[styles.faqCard, { backgroundColor: t.cardBg, borderColor: t.border }]}>
            {FAQS.map((item, idx) => {
              const open = openFaq === idx;
              return (
                <TouchableOpacity
                  key={idx}
                  onPress={() => setOpenFaq(open ? null : idx)}
                  style={[
                    styles.faqItem,
                    idx < FAQS.length - 1
                      ? { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: t.border }
                      : null,
                  ]}
                >
                  <View style={styles.faqHeader}>
                    <Text style={[styles.faqQ, { color: t.textPrimary }]}>{item.q}</Text>
                    <Ionicons
                      name={open ? "chevron-up" : "chevron-down"}
                      size={18}
                      color={t.textMuted}
                    />
                  </View>
                  {open ? (
                    <Text style={[styles.faqA, { color: t.textMuted }]}>{item.a}</Text>
                  ) : null}
                </TouchableOpacity>
              );
            })}
          </View>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 16, paddingBottom: 32 },
  topRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 14,
  },
  brand: { fontSize: 26, fontWeight: "900", letterSpacing: -0.5 },
  brandSub: { fontSize: 12, fontWeight: "500" },
  topIcons: { flexDirection: "row", gap: 10 },
  iconBtn: {
    width: 42,
    height: 42,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  cartBadge: {
    position: "absolute",
    top: -4,
    right: -4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  cartBadgeText: { color: "#FFFFFF", fontSize: 10, fontWeight: "800" },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    height: 48,
    gap: 10,
    marginBottom: 16,
  },
  searchInput: { flex: 1, fontSize: 14 },
  heroCard: {
    width: 320,
    height: 184,
    borderRadius: 18,
    overflow: "hidden",
    marginRight: 12,
    position: "relative",
    justifyContent: "flex-end",
  },
  heroImage: { ...StyleSheet.absoluteFillObject, width: "100%", height: "100%" },
  heroOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(15, 23, 42, 0.56)",
  },
  heroTextWrap: { padding: 16, gap: 6 },
  heroTitle: { color: "#FFFFFF", fontSize: 18, fontWeight: "800" },
  heroSub: { color: "#E2E8F0", fontSize: 12 },
  heroCta: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    gap: 6,
    marginTop: 4,
  },
  heroCtaText: { color: "#0F172A", fontSize: 12, fontWeight: "700" },
  assistantBanner: {
    flexDirection: "row",
    alignItems: "center",
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    gap: 12,
    marginBottom: 22,
  },
  assistantIcon: {
    width: 40,
    height: 40,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  assistantTitle: { fontSize: 14, fontWeight: "700" },
  assistantSub: { fontSize: 12, marginTop: 2 },
  errorBanner: {
    flexDirection: "row",
    alignItems: "center",
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    gap: 12,
    marginBottom: 18,
  },
  errorTitle: { fontSize: 13, fontWeight: "700" },
  errorText: { fontSize: 12, lineHeight: 17, marginTop: 2 },
  retryBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  retryBtnText: { color: "#FFFFFF", fontSize: 12, fontWeight: "700" },
  catRow: { flexDirection: "row", gap: 8 },
  catChip: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    gap: 8,
  },
  catName: { fontSize: 13, fontWeight: "600" },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    marginBottom: 14,
  },
  faqCard: { borderRadius: 14, borderWidth: 1, overflow: "hidden" },
  faqItem: { padding: 14 },
  faqHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 10 },
  faqQ: { fontSize: 14, fontWeight: "700", flex: 1 },
  faqA: { fontSize: 13, lineHeight: 19, marginTop: 8 },
});
