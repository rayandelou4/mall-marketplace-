import React, { useCallback, useEffect, useMemo, useState } from "react";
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
import { SubscriptionBanner } from "../components/SubscriptionBanner";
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
  const { t, theme, toggleTheme } = useTheme();
  const { isAuthenticated } = useAuth();
  const { totalItems } = useCart();
  const navigation = useNavigation<HomeNav>();

  const [categories, setCategories] = useState<Category[]>([]);
  const [recentProducts, setRecentProducts] = useState<Product[]>([]);
  const [services, setServices] = useState<Product[]>([]);
  const [popular, setPopular] = useState<Product[]>([]);
  const [allPublished, setAllPublished] = useState<Product[]>([]);
  const [favIds, setFavIds] = useState<Set<string>>(new Set());
  const [searchText, setSearchText] = useState("");
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoadError(null);
    try {
      const [cats, rec, srv, pop, all] = await Promise.all([
        fetchCategories(),
        fetchProducts({ item_type: "product", page_size: 12 }),
        fetchProducts({ item_type: "service", page_size: 10 }),
        fetchProducts({ ordering: "-views_count", page_size: 10 }),
        fetchProducts({ ordering: "-created_at", page_size: 60 }).catch(() => ({
          count: 0,
          next: null,
          previous: null,
          results: [] as Product[],
        })),
      ]);
      setCategories(Array.isArray(cats) ? cats : []);
      setRecentProducts(Array.isArray(rec?.results) ? rec.results : []);
      setServices(Array.isArray(srv?.results) ? srv.results : []);
      setPopular(Array.isArray(pop?.results) ? pop.results : []);
      setAllPublished(Array.isArray(all?.results) ? all.results : []);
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

  const categorySections = useMemo(() => {
    const byCategory = new Map<
      string,
      { id: string; name: string; categoryType: "product" | "service" | "both"; items: Product[] }
    >();
    const seenIds = new Set<string>();
    const pool = [...allPublished, ...recentProducts, ...services, ...popular];

    pool.forEach((product) => {
      if (!product?.id || seenIds.has(product.id)) return;
      seenIds.add(product.id);
      const rawKey = product.category || product.category_name;
      if (!rawKey) return;
      const key = String(rawKey);
      if (!byCategory.has(key)) {
        byCategory.set(key, {
          id: product.category ? String(product.category) : "",
          name: product.category_name || "Autres annonces",
          categoryType: product.item_type === "service" ? "service" : "product",
          items: [],
        });
      }
      byCategory.get(key)!.items.push(product);
    });

    const ordered: Array<{
      id: string;
      name: string;
      categoryType: "product" | "service" | "both";
      items: Product[];
    }> = [];
    const usedKeys = new Set<string>();

    categories.forEach((cat) => {
      const idKey = String(cat.id);
      const nameKey = String(cat.name || "");
      const matchKey = byCategory.has(idKey) ? idKey : byCategory.has(nameKey) ? nameKey : null;
      if (matchKey) {
        const bucket = byCategory.get(matchKey)!;
        ordered.push({
          id: cat.id,
          name: cat.name,
          categoryType: cat.category_type || bucket.categoryType,
          items: bucket.items,
        });
        usedKeys.add(matchKey);
      }
    });

    byCategory.forEach((bucket, key) => {
      if (!usedKeys.has(key) && bucket.items.length > 0) {
        ordered.push(bucket);
      }
    });

    return ordered;
  }, [allPublished, recentProducts, services, popular, categories]);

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
        <View style={styles.brandLockup}>
          <Image
            source={require("../../assets/logo.png")}
            style={styles.brandLogo}
            resizeMode="contain"
          />
          <View>
            <Text style={[styles.brand, { color: t.accent }]}>Mall</Text>
            <Text style={[styles.brandSub, { color: t.textMuted }]}>Marketplace locale RDC</Text>
          </View>
        </View>
        <View style={styles.topIcons}>
          <TouchableOpacity
            onPress={toggleTheme}
            accessibilityLabel={theme === "dark" ? "Passer en mode clair" : "Passer en mode sombre"}
            style={[styles.iconActionBtn, { backgroundColor: t.cardBg, borderColor: t.border }]}
          >
            <Ionicons
              name={theme === "dark" ? "sunny" : "moon"}
              size={19}
              color={theme === "dark" ? "#FBBF24" : t.textPrimary}
            />
            <Text style={[styles.iconActionLabel, { color: t.textSecondary }]}>
              {theme === "dark" ? "Clair" : "Sombre"}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() =>
              isAuthenticated
                ? navigation.navigate("Notifications")
                : navigation.navigate("Auth", { initialTab: "login" })
            }
            accessibilityLabel="Notifications"
            style={[styles.iconActionBtn, { backgroundColor: t.cardBg, borderColor: t.border }]}
          >
            <Ionicons name="notifications-outline" size={19} color={t.textPrimary} />
            <Text style={[styles.iconActionLabel, { color: t.textSecondary }]}>Alertes</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => navigation.navigate("Cart")}
            accessibilityLabel="Panier"
            style={[styles.iconActionBtn, { backgroundColor: t.cardBg, borderColor: t.border }]}
          >
            <View style={{ position: "relative" }}>
              <Ionicons name="bag-handle-outline" size={19} color={t.textPrimary} />
              {totalItems > 0 ? (
                <View style={[styles.cartBadge, { backgroundColor: t.accent }]}>
                  <Text style={styles.cartBadgeText}>{totalItems > 99 ? "99+" : totalItems}</Text>
                </View>
              ) : null}
            </View>
            <Text style={[styles.iconActionLabel, { color: t.textSecondary }]}>Panier</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Search Bar with inline Camera visual search trigger */}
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
        <TouchableOpacity
          onPress={() =>
            navigation.navigate("CatalogTab", { visualSearchTrigger: Date.now() })
          }
          accessibilityLabel="Recherche par image"
          style={[styles.cameraInlineBtn, { backgroundColor: t.accentSoft }]}
        >
          <Ionicons name="camera-outline" size={18} color={t.accent} />
        </TouchableOpacity>
      </View>

      {/* Quick Actions Strip — classy icon above label */}
      <View style={styles.quickRow}>
        {[
          {
            label: "Catalogue",
            icon: "grid" as const,
            color: t.accent,
            bg: t.accentSoft,
            onPress: () => navigation.navigate("CatalogTab"),
          },
          {
            label: "Vendre",
            icon: "add-circle" as const,
            color: t.success,
            bg: t.successBg,
            onPress: () =>
              isAuthenticated
                ? navigation.navigate("SellTab")
                : navigation.navigate("Auth", { initialTab: "login" }),
          },
          {
            label: "Favoris",
            icon: "heart" as const,
            color: t.danger,
            bg: t.dangerBg,
            onPress: () =>
              isAuthenticated
                ? navigation.navigate("Favorites")
                : navigation.navigate("Auth", { initialTab: "login" }),
          },
          {
            label: "Assistant",
            icon: "sparkles" as const,
            color: t.warning,
            bg: t.warningBg,
            onPress: () => navigation.navigate("BuyerAssistant"),
          },
          {
            label: "Par photo",
            icon: "camera" as const,
            color: t.textPrimary,
            bg: t.cardAltBg,
            onPress: () =>
              navigation.navigate("CatalogTab", { visualSearchTrigger: Date.now() }),
          },
        ].map((item) => (
          <TouchableOpacity
            key={item.label}
            activeOpacity={0.82}
            onPress={item.onPress}
            style={styles.quickItem}
          >
            <View
              style={[
                styles.quickIconBox,
                { backgroundColor: item.bg, borderColor: t.border },
              ]}
            >
              <Ionicons name={item.icon} size={21} color={item.color} />
            </View>
            <Text style={[styles.quickLabel, { color: t.textSecondary }]} numberOfLines={1}>
              {item.label}
            </Text>
          </TouchableOpacity>
        ))}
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

          <SubscriptionBanner />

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

          {/* Recent Products horizontal rail */}
          {recentProducts.length > 0 ? (
            <>
              <SectionHeader
                eyebrow="Nouveautés"
                title="Produits récents"
                actionLabel="Voir plus"
                onAction={() =>
                  navigation.navigate("CatalogTab", { initialQuery: { item_type: "product" } })
                }
              />
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={{ marginBottom: 22 }}
              >
                <View style={{ flexDirection: "row", gap: 12 }}>
                  {recentProducts.map((p) => (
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
            </>
          ) : null}

          {/* Services horizontal rail */}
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
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={{ marginBottom: 22 }}
              >
                <View style={{ flexDirection: "row", gap: 12 }}>
                  {services.map((p) => (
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
            </>
          ) : null}

          {/* Published category rails (horizontal scroll) */}
          {categorySections.map((section) => (
            <View key={section.id || section.name}>
              <SectionHeader
                eyebrow={section.categoryType === "service" ? "Services" : "Catégorie"}
                title={section.name}
                actionLabel="Voir tout"
                onAction={() =>
                  navigation.navigate("CatalogTab", {
                    initialQuery: section.id
                      ? { category: section.id }
                      : { search: section.name },
                  })
                }
              />
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={{ marginBottom: 22 }}
              >
                <View style={{ flexDirection: "row", gap: 12 }}>
                  {section.items.map((p) => (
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
            </View>
          ))}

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
  brandLockup: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  brandLogo: {
    width: 40,
    height: 40,
    borderRadius: 10,
  },
  brand: { fontSize: 22, fontWeight: "900", letterSpacing: -0.5, lineHeight: 24 },
  brandSub: { fontSize: 11.5, fontWeight: "500" },
  topIcons: { flexDirection: "row", gap: 8 },
  iconActionBtn: {
    minWidth: 50,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
  },
  iconActionLabel: { fontSize: 10, fontWeight: "600", lineHeight: 12 },
  cartBadge: {
    position: "absolute",
    top: -5,
    right: -8,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  cartBadgeText: { color: "#FFFFFF", fontSize: 9, fontWeight: "800" },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderRadius: 14,
    paddingLeft: 14,
    paddingRight: 7,
    height: 48,
    gap: 8,
    marginBottom: 14,
  },
  searchInput: { flex: 1, fontSize: 14 },
  cameraInlineBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  quickRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 8,
    marginBottom: 18,
  },
  quickItem: {
    flex: 1,
    alignItems: "center",
    gap: 6,
  },
  quickIconBox: {
    width: 48,
    height: 48,
    borderRadius: 15,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  quickLabel: {
    fontSize: 11,
    fontWeight: "600",
    textAlign: "center",
  },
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
