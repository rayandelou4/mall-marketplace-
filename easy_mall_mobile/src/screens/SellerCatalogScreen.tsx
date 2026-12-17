import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation, useRoute, type RouteProp } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { fetchPublicProfileApi } from "../api/auth";
import {
  fetchCategories,
  fetchFavorites,
  fetchProducts,
  fetchSellerFavorites,
  followSeller,
  toggleFavorite,
  unfollowSeller,
} from "../api/catalog";
import { startConversation } from "../api/messaging";
import { ProductCard } from "../components/ProductCard";
import {
  ChipSelector,
  EmptyState,
  ErrorBanner,
  LoadingState,
  PrimaryButton,
} from "../components/FormControls";
import { useAuth } from "../context/AuthContext";
import { optimizedImageUrl } from "../lib/cloudinary";
import { useTheme } from "../theme/ThemeContext";
import type { RootStackParamList } from "../navigation/types";
import type { Category, Product, ProfileThemeId, User } from "../types";

type Nav = NativeStackNavigationProp<RootStackParamList>;

const PAGE_SIZE = 16;

const ACCENT_MAP: Record<ProfileThemeId, string> = {
  indigo: "#4F46E5",
  emerald: "#059669",
  amber: "#D97706",
  slate: "#334155",
  rose: "#E11D48",
};

function flattenCategories(items: Category[] = []): Category[] {
  const res: Category[] = [];
  for (const item of items) {
    res.push(item);
    const children = (item as Category & { children?: Category[] }).children;
    if (Array.isArray(children) && children.length > 0) {
      res.push(...flattenCategories(children));
    }
  }
  return res;
}

export function SellerCatalogScreen() {
  const { t } = useTheme();
  const { user, isAuthenticated } = useAuth();
  const navigation = useNavigation<Nav>();
  const route = useRoute<RouteProp<RootStackParamList, "SellerCatalog">>();
  const routeUsername = route.params?.username;

  const [scope, setScope] = useState<"seller" | "all">(routeUsername ? "seller" : "all");
  const [sellerProfile, setSellerProfile] = useState<User | null>(null);
  const [sellerFavId, setSellerFavId] = useState<string | null>(null);
  const [followSaving, setFollowSaving] = useState(false);

  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const [hasNext, setHasNext] = useState(false);
  const [favIds, setFavIds] = useState<Set<string>>(new Set());

  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [itemType, setItemType] = useState<"" | "product" | "service">("");
  const [categoryId, setCategoryId] = useState("");
  const [currency, setCurrency] = useState<"" | "USD" | "CDF">("");
  const [availableOnly, setAvailableOnly] = useState(false);
  const [ordering, setOrdering] = useState<"-created_at" | "price" | "-price" | "-views_count">(
    "-created_at"
  );

  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setScope(routeUsername ? "seller" : "all");
  }, [routeUsername]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 350);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    fetchCategories().then(setCategories).catch(() => {});
  }, []);

  // Load seller profile when routeUsername is present
  useEffect(() => {
    if (!routeUsername) {
      setSellerProfile(null);
      setSellerFavId(null);
      return;
    }
    let cancelled = false;
    Promise.all([
      fetchPublicProfileApi(routeUsername),
      isAuthenticated ? fetchSellerFavorites().catch(() => []) : Promise.resolve([]),
    ])
      .then(([profile, sellerFavs]) => {
        if (cancelled) return;
        setSellerProfile(profile);
        const found = sellerFavs.find((f) => String(f.seller) === String(profile.id));
        setSellerFavId(found ? found.id : null);
      })
      .catch(() => {
        if (!cancelled) setSellerProfile(null);
      });

    return () => {
      cancelled = true;
    };
  }, [routeUsername, isAuthenticated]);

  const loadListings = useCallback(
    async (pageToLoad = 1, append = false) => {
      if (append) setLoadingMore(true);
      else setLoading(true);
      setError(null);
      try {
        const res = await fetchProducts({
          seller: scope === "seller" && routeUsername ? routeUsername : undefined,
          search: debouncedSearch || undefined,
          item_type: itemType || undefined,
          category: categoryId || undefined,
          currency: currency || undefined,
          available: availableOnly || undefined,
          ordering,
          page: pageToLoad,
          page_size: PAGE_SIZE,
        });
        setTotalCount(res.count || 0);
        setHasNext(Boolean(res.next));
        setPage(pageToLoad);
        setProducts((prev) =>
          append ? [...prev, ...(res.results || [])] : res.results || []
        );
        if (isAuthenticated && !append) {
          const favs = await fetchFavorites().catch(() => []);
          setFavIds(new Set(favs.map((f) => f.product)));
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Erreur lors du chargement du catalogue.");
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [
      scope,
      routeUsername,
      debouncedSearch,
      itemType,
      categoryId,
      currency,
      availableOnly,
      ordering,
      isAuthenticated,
    ]
  );

  useEffect(() => {
    loadListings(1, false);
  }, [loadListings]);

  const flatCategories = useMemo(() => flattenCategories(categories), [categories]);
  const filteredCategories = useMemo(() => {
    if (!itemType) return flatCategories;
    return flatCategories.filter(
      (c) => !c.category_type || c.category_type === "both" || c.category_type === itemType
    );
  }, [flatCategories, itemType]);

  const isPro = sellerProfile?.seller_type === "professional";
  const isOwner = Boolean(
    isAuthenticated && user && sellerProfile && user.username === sellerProfile.username
  );
  const accentColor =
    (sellerProfile?.profile_theme && ACCENT_MAP[sellerProfile.profile_theme]) || t.accent;
  const displayName =
    isPro && sellerProfile?.shop_name
      ? sellerProfile.shop_name
      : `${sellerProfile?.first_name || ""} ${sellerProfile?.last_name || ""}`.trim() ||
        sellerProfile?.username ||
        routeUsername ||
        "Vendeurs Mall";

  const avatarImg =
    isPro && sellerProfile?.shop_logo_url
      ? sellerProfile.shop_logo_url
      : sellerProfile?.avatar_url;
  const coverImg = isPro && sellerProfile?.shop_cover_url ? sellerProfile.shop_cover_url : null;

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
      // ignore
    }
  }

  async function handleToggleFollow() {
    if (!sellerProfile) return;
    if (!isAuthenticated) {
      navigation.navigate("Auth", { initialTab: "login" });
      return;
    }
    setFollowSaving(true);
    try {
      if (sellerFavId) {
        await unfollowSeller(sellerFavId);
        setSellerFavId(null);
      } else {
        const created = await followSeller(sellerProfile.id);
        setSellerFavId(created.id);
      }
    } finally {
      setFollowSaving(false);
    }
  }

  async function handleContactSeller() {
    if (!sellerProfile) return;
    if (!isAuthenticated) {
      navigation.navigate("Auth", { initialTab: "login" });
      return;
    }
    try {
      const conv = await startConversation({
        recipient_username: sellerProfile.username,
        content: "Bonjour !",
      });
      navigation.navigate("ChatThread", {
        conversationId: conv.id,
        otherUsername: conv.other_username || sellerProfile.username,
        otherPhoneNumber:
          conv.other_phone_number ||
          sellerProfile.phone_number ||
          sellerProfile.shop_whatsapp ||
          null,
      });
    } catch {
      navigation.navigate("PublicProfile", { username: sellerProfile.username });
    }
  }

  function resetFilters() {
    setSearchInput("");
    setDebouncedSearch("");
    setItemType("");
    setCategoryId("");
    setCurrency("");
    setAvailableOnly(false);
    setOrdering("-created_at");
  }

  const hasActiveFilters = Boolean(
    debouncedSearch || itemType || categoryId || currency || availableOnly || ordering !== "-created_at"
  );

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: t.pageBg }}
      contentContainerStyle={{ paddingBottom: 32 }}
    >
      {/* Scope Switcher when opened from a seller */}
      {routeUsername ? (
        <View style={[styles.scopeWrap, { backgroundColor: t.cardBg, borderColor: t.border }]}>
          <TouchableOpacity
            onPress={() => setScope("seller")}
            style={[
              styles.scopeBtn,
              scope === "seller" ? { backgroundColor: accentColor } : null,
            ]}
          >
            <Text
              numberOfLines={1}
              style={[
                styles.scopeText,
                { color: scope === "seller" ? "#FFFFFF" : t.textSecondary },
              ]}
            >
              Chez {displayName}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setScope("all")}
            style={[
              styles.scopeBtn,
              scope === "all" ? { backgroundColor: t.accent } : null,
            ]}
          >
            <Text
              numberOfLines={1}
              style={[
                styles.scopeText,
                { color: scope === "all" ? "#FFFFFF" : t.textSecondary },
              ]}
            >
              Tous les vendeurs
            </Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {/* Seller Storefront Banner OR All Sellers Banner */}
      {routeUsername && scope === "seller" && sellerProfile ? (
        <View style={[styles.heroCard, { backgroundColor: t.cardBg, borderColor: t.border }]}>
          {coverImg ? (
            <Image
              source={{ uri: optimizedImageUrl(coverImg, 1000) || coverImg }}
              style={styles.heroCover}
              resizeMode="cover"
            />
          ) : (
            <View style={[styles.heroTint, { backgroundColor: t.accentSoft }]} />
          )}

          <View style={styles.heroBody}>
            <View style={styles.heroTopRow}>
              {avatarImg ? (
                <Image
                  source={{ uri: optimizedImageUrl(avatarImg, 240) || avatarImg }}
                  style={[styles.heroAvatar, { borderColor: t.cardBg }]}
                />
              ) : (
                <View style={[styles.heroAvatarFallback, { backgroundColor: accentColor, borderColor: t.cardBg }]}>
                  <Text style={{ color: "#FFFFFF", fontSize: 22, fontWeight: "800" }}>
                    {displayName.charAt(0).toUpperCase()}
                  </Text>
                </View>
              )}

              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <Text style={[styles.heroTitle, { color: t.textPrimary }]} numberOfLines={1}>
                    {displayName}
                  </Text>
                  {(sellerProfile.verification_badges?.length || 0) > 0 ? (
                    <Ionicons name="checkmark-circle" size={17} color={t.success} />
                  ) : null}
                </View>
                <Text style={[styles.heroMeta, { color: t.textMuted }]} numberOfLines={2}>
                  @{sellerProfile.username} ·{" "}
                  {isPro ? "Boutique professionnelle" : "Vendeur particulier"}
                  {sellerProfile.public_location_display || sellerProfile.city
                    ? ` · ${sellerProfile.public_location_display || sellerProfile.city}`
                    : ""}
                  {` · ★ ${Number(sellerProfile.average_rating || 0).toFixed(1)}`}
                </Text>
              </View>
            </View>

            {sellerProfile.profile_tagline ? (
              <Text style={{ color: t.textSecondary, fontSize: 13, marginTop: 10, lineHeight: 18 }}>
                {sellerProfile.profile_tagline}
              </Text>
            ) : null}

            <View style={styles.heroActions}>
              <View style={{ flex: 1 }}>
                <PrimaryButton
                  title="Profil vendeur"
                  variant="outline"
                  small
                  onPress={() =>
                    navigation.navigate("PublicProfile", { username: sellerProfile.username })
                  }
                />
              </View>
              {!isOwner ? (
                <>
                  <View style={{ flex: 1 }}>
                    <PrimaryButton
                      title="Contacter"
                      small
                      icon="chatbubble-outline"
                      onPress={handleContactSeller}
                    />
                  </View>
                  <TouchableOpacity
                    onPress={handleToggleFollow}
                    disabled={followSaving}
                    style={[
                      styles.followIconBtn,
                      {
                        borderColor: sellerFavId ? t.danger : t.borderStrong,
                        backgroundColor: t.cardAltBg,
                      },
                    ]}
                  >
                    <Ionicons
                      name={sellerFavId ? "heart" : "heart-outline"}
                      size={18}
                      color={sellerFavId ? t.danger : t.textPrimary}
                    />
                  </TouchableOpacity>
                </>
              ) : null}
            </View>
          </View>
        </View>
      ) : (
        <View style={[styles.directoryCard, { backgroundColor: t.cardBg, borderColor: t.border }]}>
          <Text style={[styles.eyebrow, { color: t.accent }]}>VITRINES VÉRIFIÉES · MALL</Text>
          <Text style={[styles.heroTitle, { color: t.textPrimary, marginTop: 2 }]}>
            Catalogue des vendeurs
          </Text>
          <Text style={{ color: t.textMuted, fontSize: 13, marginTop: 4, lineHeight: 18 }}>
            Parcourez tous les produits et services proposés par nos vendeurs particuliers et boutiques.
          </Text>
        </View>
      )}

      {/* Search & Filters Card */}
      <View style={[styles.filterCard, { backgroundColor: t.cardBg, borderColor: t.border }]}>
        <View style={[styles.searchBox, { backgroundColor: t.inputBg, borderColor: t.border }]}>
          <Ionicons name="search" size={17} color={t.textMuted} />
          <TextInput
            value={searchInput}
            onChangeText={setSearchInput}
            placeholder={
              scope === "seller" && routeUsername
                ? `Rechercher chez ${displayName}...`
                : "Rechercher un produit, service ou vendeur..."
            }
            placeholderTextColor={t.textMuted}
            style={{ flex: 1, color: t.textPrimary, fontSize: 14, paddingVertical: 10 }}
          />
          {searchInput.length > 0 ? (
            <TouchableOpacity onPress={() => setSearchInput("")}>
              <Ionicons name="close-circle" size={18} color={t.textMuted} />
            </TouchableOpacity>
          ) : null}
        </View>

        <View style={{ marginTop: 10 }}>
          <ChipSelector
            value={itemType}
            onChange={(val) => {
              setItemType(val);
              setCategoryId("");
            }}
            options={[
              { value: "", label: "Tout" },
              { value: "product", label: "Produits" },
              { value: "service", label: "Services" },
            ]}
          />
        </View>

        {filteredCategories.length > 0 ? (
          <View style={{ marginTop: 6 }}>
            <ChipSelector
              value={categoryId}
              onChange={(val) => setCategoryId(val)}
              options={[
                { value: "", label: "Toutes catégories" },
                ...filteredCategories.map((c) => ({ value: c.id, label: c.name })),
              ]}
            />
          </View>
        ) : null}

        <View style={{ marginTop: 6 }}>
          <ChipSelector
            value={ordering}
            onChange={(val) => setOrdering(val)}
            options={[
              { value: "-created_at", label: "Plus récents" },
              { value: "price", label: "Prix ↑" },
              { value: "-price", label: "Prix ↓" },
              { value: "-views_count", label: "Populaires" },
            ]}
          />
        </View>

        <View style={styles.secondaryFilterRow}>
          <View style={{ flexDirection: "row", gap: 6 }}>
            {(["", "USD", "CDF"] as const).map((cur) => {
              const active = currency === cur;
              return (
                <TouchableOpacity
                  key={cur || "ALL"}
                  onPress={() => setCurrency(cur)}
                  style={[
                    styles.miniChip,
                    {
                      backgroundColor: active ? t.accent : t.cardAltBg,
                      borderColor: active ? t.accent : t.border,
                    },
                  ]}
                >
                  <Text style={{ fontSize: 12, fontWeight: "700", color: active ? "#FFFFFF" : t.textSecondary }}>
                    {cur || "Toutes devises"}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <TouchableOpacity
            onPress={() => setAvailableOnly((v) => !v)}
            style={[
              styles.miniChip,
              {
                backgroundColor: availableOnly ? t.successBg : t.cardAltBg,
                borderColor: availableOnly ? t.success : t.border,
              },
            ]}
          >
            <Text style={{ fontSize: 12, fontWeight: "700", color: availableOnly ? t.success : t.textSecondary }}>
              Disponibles
            </Text>
          </TouchableOpacity>
        </View>

        <View style={styles.countRow}>
          <Text style={{ color: t.textMuted, fontSize: 12.5, fontWeight: "600" }}>
            {totalCount} annonce{totalCount > 1 ? "s" : ""} trouvée{totalCount > 1 ? "s" : ""}
          </Text>
          {hasActiveFilters ? (
            <TouchableOpacity onPress={resetFilters}>
              <Text style={{ color: t.accent, fontSize: 12.5, fontWeight: "700" }}>
                Réinitialiser
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </View>

      {/* Catalog Results */}
      <View style={{ paddingHorizontal: 14 }}>
        <ErrorBanner message={error} />

        {loading ? (
          <LoadingState label="Chargement du catalogue..." />
        ) : products.length === 0 ? (
          <EmptyState
            icon="storefront-outline"
            title="Aucune annonce trouvée"
            subtitle={
              scope === "seller" && routeUsername
                ? "Aucun article ne correspond aux filtres sélectionnés pour ce vendeur."
                : "Ajustez vos filtres pour découvrir d'autres produits et services."
            }
            actionLabel={
              hasActiveFilters
                ? "Réinitialiser les filtres"
                : routeUsername && scope === "seller"
                ? "Voir tous les vendeurs"
                : undefined
            }
            onAction={
              hasActiveFilters
                ? resetFilters
                : routeUsername && scope === "seller"
                ? () => setScope("all")
                : undefined
            }
          />
        ) : (
          <>
            <View style={styles.grid}>
              {products.map((item) => (
                <ProductCard
                  key={item.id}
                  product={item}
                  showSeller={scope === "all" || !routeUsername}
                  isFavorited={favIds.has(item.id)}
                  onToggleFavorite={() => handleToggleFavorite(item.id)}
                  onPress={() => navigation.navigate("ProductDetail", { productId: item.id })}
                />
              ))}
            </View>

            {hasNext ? (
              <View style={{ marginTop: 8 }}>
                <PrimaryButton
                  title={loadingMore ? "Chargement..." : "Charger plus d'annonces"}
                  variant="outline"
                  loading={loadingMore}
                  onPress={() => loadListings(page + 1, true)}
                />
              </View>
            ) : null}
          </>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scopeWrap: {
    flexDirection: "row",
    marginHorizontal: 14,
    marginTop: 12,
    padding: 4,
    borderRadius: 14,
    borderWidth: 1,
    gap: 6,
  },
  scopeBtn: {
    flex: 1,
    paddingVertical: 9,
    paddingHorizontal: 10,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  scopeText: {
    fontSize: 13,
    fontWeight: "700",
  },
  heroCard: {
    marginHorizontal: 14,
    marginTop: 12,
    borderRadius: 18,
    borderWidth: 1,
    overflow: "hidden",
  },
  heroCover: {
    width: "100%",
    height: 112,
  },
  heroTint: {
    width: "100%",
    height: 52,
  },
  heroBody: {
    paddingHorizontal: 14,
    paddingBottom: 14,
  },
  heroTopRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 12,
    marginTop: -24,
  },
  heroAvatar: {
    width: 64,
    height: 64,
    borderRadius: 18,
    borderWidth: 3,
  },
  heroAvatarFallback: {
    width: 64,
    height: 64,
    borderRadius: 18,
    borderWidth: 3,
    alignItems: "center",
    justifyContent: "center",
  },
  heroTitle: {
    fontSize: 19,
    fontWeight: "800",
    flexShrink: 1,
  },
  heroMeta: {
    fontSize: 12,
    marginTop: 2,
    lineHeight: 17,
  },
  heroActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 14,
  },
  followIconBtn: {
    width: 38,
    height: 38,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  directoryCard: {
    marginHorizontal: 14,
    marginTop: 12,
    borderRadius: 18,
    borderWidth: 1,
    padding: 16,
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.7,
  },
  filterCard: {
    margin: 14,
    borderRadius: 16,
    borderWidth: 1,
    padding: 12,
  },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
  },
  secondaryFilterRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 10,
  },
  miniChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 9,
    borderWidth: 1,
  },
  countRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "rgba(148, 163, 184, 0.25)",
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
  },
});
