import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Image,
  Linking,
  Modal,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { useNavigation, useRoute, type RouteProp } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { fetchPublicProfileApi } from "../api/auth";
import {
  fetchProducts,
  fetchSellerFavorites,
  followSeller,
  unfollowSeller,
} from "../api/catalog";
import { startConversation } from "../api/messaging";
import { fetchReviews } from "../api/reviews";
import { ProductCard } from "../components/ProductCard";
import {
  ChipSelector,
  ErrorBanner,
  InputField,
  LoadingState,
  PrimaryButton,
} from "../components/FormControls";
import { StarRating } from "../components/StarRating";
import { useAuth } from "../context/AuthContext";
import { optimizedImageUrl, uploadImageAsset } from "../lib/cloudinary";
import { formatPrice } from "../lib/format";
import { openWhatsApp } from "../lib/whatsapp";
import { useTheme } from "../theme/ThemeContext";
import type { RootStackParamList } from "../navigation/types";
import type {
  Product,
  ProfileLayoutMode,
  ProfileThemeId,
  Review,
  User,
} from "../types";

const PROFILE_THEME_SWATCHES: Record<
  ProfileThemeId,
  { id: ProfileThemeId; label: string; color: string; tintBg: string }
> = {
  indigo: { id: "indigo", label: "Indigo", color: "#4F46E5", tintBg: "rgba(79, 70, 229, 0.12)" },
  emerald: { id: "emerald", label: "Émeraude", color: "#059669", tintBg: "rgba(5, 150, 105, 0.12)" },
  amber: { id: "amber", label: "Ambre", color: "#D97706", tintBg: "rgba(217, 119, 6, 0.12)" },
  slate: { id: "slate", label: "Ardoise", color: "#334155", tintBg: "rgba(51, 65, 85, 0.12)" },
  rose: { id: "rose", label: "Rubis", color: "#E11D48", tintBg: "rgba(225, 29, 72, 0.12)" },
};

function safeExternalUrl(raw?: string | null): string | null {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

interface CustomDraft {
  profile_theme: ProfileThemeId;
  profile_layout: ProfileLayoutMode;
  profile_tagline: string;
  profile_hours: string;
  shop_cover_url: string;
  shop_description: string;
  bio: string;
  profile_featured_ids: string[];
  profile_sections: {
    show_stats: boolean;
    show_bio: boolean;
    show_delivery: boolean;
    show_reviews: boolean;
  };
  profile_links: {
    website: string;
    instagram: string;
    facebook: string;
    tiktok: string;
  };
}

function buildDraft(profile: User): CustomDraft {
  return {
    profile_theme: profile.profile_theme || "indigo",
    profile_layout: profile.profile_layout || "grid",
    profile_tagline: profile.profile_tagline || "",
    profile_hours: profile.profile_hours || "",
    shop_cover_url: profile.shop_cover_url || "",
    shop_description: profile.shop_description || "",
    bio: profile.bio || "",
    profile_featured_ids: Array.isArray(profile.profile_featured_ids)
      ? profile.profile_featured_ids
      : [],
    profile_sections: {
      show_stats: profile.profile_sections?.show_stats !== false,
      show_bio: profile.profile_sections?.show_bio !== false,
      show_delivery: profile.profile_sections?.show_delivery !== false,
      show_reviews: profile.profile_sections?.show_reviews !== false,
    },
    profile_links: {
      website: profile.profile_links?.website || "",
      instagram: profile.profile_links?.instagram || "",
      facebook: profile.profile_links?.facebook || "",
      tiktok: profile.profile_links?.tiktok || "",
    },
  };
}

export function PublicProfileScreen() {
  const { t } = useTheme();
  const { user, isAuthenticated, updateMe } = useAuth();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<RootStackParamList, "PublicProfile">>();
  const { username, openCustomizer } = route.params;

  const [profile, setProfile] = useState<User | null>(null);
  const [listings, setListings] = useState<Product[]>([]);
  const [totalListingsCount, setTotalListingsCount] = useState(0);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [followId, setFollowId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<"catalogue" | "avis" | "apropos">("catalogue");
  const [searchQuery, setSearchQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<"all" | "product" | "service">("all");
  const [photoViewerOpen, setPhotoViewerOpen] = useState(false);

  const [customizerOpen, setCustomizerOpen] = useState(false);
  const [draft, setDraft] = useState<CustomDraft | null>(null);
  const [savingCustom, setSavingCustom] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [prof, prods, revs] = await Promise.all([
        fetchPublicProfileApi(username),
        fetchProducts({ seller: username, page_size: 24 }),
        fetchReviews(username).catch(() => []),
      ]);
      setProfile(prof);
      setDraft(buildDraft(prof));
      const results = prods.results || [];
      setListings(results);
      setTotalListingsCount(typeof prods.count === "number" ? prods.count : results.length);
      setReviews(revs);
      if (isAuthenticated && user?.id !== prof.id) {
        const favSellers = await fetchSellerFavorites().catch(() => []);
        const match = favSellers.find((s) => s.seller === prof.id);
        setFollowId(match?.id || null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Profil introuvable.");
    } finally {
      setLoading(false);
    }
  }, [username, isAuthenticated, user?.id]);

  useEffect(() => {
    load();
  }, [load]);

  const isMe = Boolean(isAuthenticated && profile && user?.id === profile.id);

  useEffect(() => {
    if (openCustomizer && isMe && profile) {
      setDraft(buildDraft(profile));
      setCustomizerOpen(true);
    }
  }, [openCustomizer, isMe, profile]);

  const viewProfile = useMemo(() => {
    if (!profile) return null;
    if (isMe && customizerOpen && draft) {
      return { ...profile, ...draft };
    }
    return profile;
  }, [profile, isMe, customizerOpen, draft]);

  const accent =
    PROFILE_THEME_SWATCHES[viewProfile?.profile_theme || "indigo"] ||
    PROFILE_THEME_SWATCHES.indigo;
  const layoutMode = viewProfile?.profile_layout || "grid";
  const sections = viewProfile?.profile_sections || {
    show_stats: true,
    show_bio: true,
    show_delivery: true,
    show_reviews: true,
  };

  const isPro = viewProfile?.seller_type === "professional";
  const displayName =
    viewProfile?.shop_name ||
    [viewProfile?.first_name, viewProfile?.last_name].filter(Boolean).join(" ") ||
    viewProfile?.username ||
    "Profil";
  const storyText = isPro
    ? viewProfile?.shop_description || viewProfile?.bio
    : viewProfile?.bio || viewProfile?.shop_description;

  const avatarUri = optimizedImageUrl(
    viewProfile?.shop_logo_url || viewProfile?.avatar_url,
    360
  );
  const coverUri = optimizedImageUrl(viewProfile?.shop_cover_url, 1080);
  const whatsappNumber = viewProfile?.public_whatsapp || viewProfile?.phone_number || null;

  const hasBothTypes =
    listings.some((p) => p.item_type === "product") &&
    listings.some((p) => p.item_type === "service");

  const featuredProducts = useMemo(() => {
    const ids = viewProfile?.profile_featured_ids || [];
    if (!ids.length) return [];
    const byId = new Map(listings.map((p) => [p.id, p]));
    return ids.map((id) => byId.get(id)).filter((item): item is Product => Boolean(item));
  }, [listings, viewProfile?.profile_featured_ids]);

  const visibleListings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return listings.filter((item) => {
      if (typeFilter !== "all" && item.item_type !== typeFilter) return false;
      if (q) {
        const hay = `${item.title || ""} ${item.description || ""} ${item.category_name || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [listings, searchQuery, typeFilter]);

  const externalLinks = useMemo(() => {
    const links = viewProfile?.profile_links || {};
    return [
      { id: "website", label: "Site web", icon: "globe-outline" as const, url: safeExternalUrl(links.website) },
      { id: "instagram", label: "Instagram", icon: "logo-instagram" as const, url: safeExternalUrl(links.instagram) },
      { id: "facebook", label: "Facebook", icon: "logo-facebook" as const, url: safeExternalUrl(links.facebook) },
      { id: "tiktok", label: "TikTok", icon: "logo-tiktok" as const, url: safeExternalUrl(links.tiktok) },
    ].filter((l): l is { id: string; label: string; icon: "globe-outline" | "logo-instagram" | "logo-facebook" | "logo-tiktok"; url: string } => Boolean(l.url));
  }, [viewProfile?.profile_links]);

  async function toggleFollow() {
    if (!isAuthenticated) {
      navigation.navigate("Auth", { initialTab: "login" });
      return;
    }
    try {
      if (followId) {
        await unfollowSeller(followId);
        setFollowId(null);
      } else if (profile) {
        const created = await followSeller(profile.id);
        setFollowId(created.id);
      }
    } catch (err) {
      Alert.alert("Erreur", err instanceof Error ? err.message : "Action impossible.");
    }
  }

  async function handleOpenExternalLink(url: string) {
    try {
      const supported = await Linking.canOpenURL(url);
      if (supported) {
        await Linking.openURL(url);
      } else {
        Alert.alert("Lien indisponible", "Impossible d'ouvrir ce lien sur cet appareil.");
      }
    } catch {
      Alert.alert("Lien indisponible", "Impossible d'ouvrir ce lien.");
    }
  }

  async function handlePickCover() {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert("Permission requise", "Autorisez l'accès à la galerie pour choisir une bannière.");
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.78,
      base64: true,
    });
    if (res.canceled || !res.assets[0]) return;
    setUploadingCover(true);
    try {
      const url = await uploadImageAsset(res.assets[0]);
      setDraft((prev) => (prev ? { ...prev, shop_cover_url: url } : prev));
    } catch (err) {
      Alert.alert("Erreur", err instanceof Error ? err.message : "Envoi impossible.");
    } finally {
      setUploadingCover(false);
    }
  }

  async function handleSaveCustomization() {
    if (!draft) return;
    setSavingCustom(true);
    try {
      const updated = await updateMe(draft);
      setProfile((prev) => (prev ? { ...prev, ...updated } : updated));
      setDraft(buildDraft(updated));
      setCustomizerOpen(false);
      Alert.alert("Enregistré", "Votre page publique a été mise à jour.");
    } catch (err) {
      Alert.alert("Erreur", err instanceof Error ? err.message : "Enregistrement impossible.");
    } finally {
      setSavingCustom(false);
    }
  }

  async function handleResetCustomization() {
    const resetPayload: Partial<User> = {
      profile_theme: "indigo",
      profile_layout: "grid",
      profile_tagline: "",
      profile_hours: "",
      profile_featured_ids: [],
      profile_sections: {
        show_stats: true,
        show_bio: true,
        show_delivery: true,
        show_reviews: true,
      },
      profile_links: { website: "", instagram: "", facebook: "", tiktok: "" },
    };
    setSavingCustom(true);
    try {
      const updated = await updateMe(resetPayload);
      setProfile((prev) => (prev ? { ...prev, ...updated } : updated));
      setDraft(buildDraft(updated));
      setCustomizerOpen(false);
      Alert.alert("Réinitialisé", "La mise en page par défaut a été restaurée.");
    } catch (err) {
      Alert.alert("Erreur", err instanceof Error ? err.message : "Action impossible.");
    } finally {
      setSavingCustom(false);
    }
  }

  function toggleFeaturedId(id: string) {
    setDraft((prev) => {
      if (!prev) return prev;
      const cur = prev.profile_featured_ids || [];
      if (cur.includes(id)) {
        return { ...prev, profile_featured_ids: cur.filter((x) => x !== id) };
      }
      if (cur.length >= 3) {
        return { ...prev, profile_featured_ids: [...cur.slice(1), id] };
      }
      return { ...prev, profile_featured_ids: [...cur, id] };
    });
  }

  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: t.pageBg }}>
        <LoadingState />
      </View>
    );
  }

  if (!viewProfile) {
    return (
      <View style={{ flex: 1, backgroundColor: t.pageBg, padding: 16 }}>
        <ErrorBanner message={error || "Profil introuvable."} />
      </View>
    );
  }

  const tabs: Array<{ id: "catalogue" | "avis" | "apropos"; label: string }> = [
    { id: "catalogue", label: `Catalogue (${totalListingsCount || listings.length})` },
    ...(sections.show_reviews !== false || isMe
      ? [{ id: "avis" as const, label: `Avis (${reviews.length})` }]
      : []),
    { id: "apropos", label: "À propos" },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: t.pageBg }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 36 }}>
        {/* Cover */}
        {coverUri ? (
          <Image source={{ uri: coverUri }} style={styles.cover} resizeMode="cover" />
        ) : (
          <View style={[styles.coverDefault, { backgroundColor: accent.color }]} />
        )}

        <View style={{ paddingHorizontal: 16 }}>
          {/* Avatar + Identity */}
          <View style={styles.headRow}>
            <TouchableOpacity
              activeOpacity={0.85}
              disabled={!avatarUri}
              onPress={() => avatarUri && setPhotoViewerOpen(true)}
            >
              {avatarUri ? (
                <Image
                  source={{ uri: avatarUri }}
                  style={[styles.avatar, { borderColor: t.pageBg }]}
                />
              ) : (
                <View
                  style={[
                    styles.avatar,
                    {
                      borderColor: t.pageBg,
                      backgroundColor: accent.color,
                      alignItems: "center",
                      justifyContent: "center",
                    },
                  ]}
                >
                  <Text style={{ color: "#FFFFFF", fontWeight: "900", fontSize: 26 }}>
                    {viewProfile.username[0]?.toUpperCase()}
                  </Text>
                </View>
              )}
            </TouchableOpacity>

            <View style={{ flex: 1, paddingTop: 28 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <Text
                  style={{ color: t.textPrimary, fontWeight: "900", fontSize: 21, flexShrink: 1 }}
                  numberOfLines={2}
                >
                  {displayName}
                </Text>
                {viewProfile.verification_badges?.some((b) => b.level === "level_3") ? (
                  <Ionicons name="checkmark-circle" size={18} color={accent.color} />
                ) : null}
              </View>

              {viewProfile.profile_tagline ? (
                <Text style={{ color: t.textSecondary, fontSize: 13, fontWeight: "600", marginTop: 2 }}>
                  {viewProfile.profile_tagline}
                </Text>
              ) : null}

              <Text style={{ color: t.textMuted, fontSize: 12, marginTop: 4 }}>
                @{viewProfile.username} ·{" "}
                {viewProfile.seller_type_display ||
                  (isPro ? "Boutique professionnelle" : "Vendeur particulier")}
                {isPro && viewProfile.shop_category ? ` · ${viewProfile.shop_category}` : ""} ·{" "}
                {viewProfile.public_location_display || viewProfile.location_display || viewProfile.city || "RDC"}
              </Text>
            </View>
          </View>

          {/* Optional Bio / Hours / Links */}
          {(sections.show_bio !== false && storyText) ||
          viewProfile.profile_hours ||
          (isPro && (viewProfile.shop_address || viewProfile.shop_email)) ||
          externalLinks.length > 0 ? (
            <View style={[styles.introBox, { borderTopColor: t.border }]}>
              {sections.show_bio !== false && storyText ? (
                <Text style={{ color: t.textSecondary, fontSize: 13.5, lineHeight: 20 }}>
                  {storyText}
                </Text>
              ) : null}

              {isPro && viewProfile.shop_address ? (
                <View style={styles.metaInlineRow}>
                  <Ionicons name="storefront-outline" size={14} color={accent.color} />
                  <Text style={{ color: t.textMuted, fontSize: 12 }}>
                    {viewProfile.shop_address}
                  </Text>
                </View>
              ) : null}

              {viewProfile.profile_hours ? (
                <View style={styles.metaInlineRow}>
                  <Ionicons name="time-outline" size={14} color={accent.color} />
                  <Text style={{ color: t.textMuted, fontSize: 12 }}>
                    {viewProfile.profile_hours}
                  </Text>
                </View>
              ) : null}

              {isPro && viewProfile.shop_email ? (
                <TouchableOpacity
                  onPress={() => handleOpenExternalLink(`mailto:${viewProfile.shop_email}`)}
                  style={styles.metaInlineRow}
                >
                  <Ionicons name="mail-outline" size={14} color={accent.color} />
                  <Text style={{ color: accent.color, fontSize: 12, fontWeight: "600" }}>
                    {viewProfile.shop_email}
                  </Text>
                </TouchableOpacity>
              ) : null}

              {externalLinks.length > 0 ? (
                <View style={styles.linksRow}>
                  {externalLinks.map((lnk) => (
                    <TouchableOpacity
                      key={lnk.id}
                      onPress={() => handleOpenExternalLink(lnk.url)}
                      style={[styles.linkBtn, { borderColor: t.border, backgroundColor: t.cardBg }]}
                    >
                      <Ionicons name={lnk.icon} size={13} color={accent.color} />
                      <Text style={{ color: t.textPrimary, fontSize: 12, fontWeight: "600" }}>
                        {lnk.label}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              ) : null}
            </View>
          ) : null}

          {/* Action Row */}
          {isMe ? (
            <View style={styles.actionsRow}>
              <View style={{ flex: 1.3 }}>
                <PrimaryButton
                  title="Personnaliser"
                  icon="color-palette-outline"
                  small
                  onPress={() => {
                    if (profile) setDraft(buildDraft(profile));
                    setCustomizerOpen(true);
                  }}
                />
              </View>
              <View style={{ flex: 1 }}>
                <PrimaryButton
                  title="Publier"
                  icon="add-circle-outline"
                  variant="outline"
                  small
                  onPress={() => navigation.navigate("ListingForm", {})}
                />
              </View>
              <PrimaryButton
                title=""
                icon="settings-outline"
                variant="outline"
                small
                onPress={() => navigation.navigate("Settings")}
              />
              <PrimaryButton
                title=""
                icon="share-outline"
                variant="outline"
                small
                onPress={() =>
                  Share.share({ message: `Découvrez la page @${viewProfile.username} sur Mall !` })
                }
              />
            </View>
          ) : (
            <View style={styles.actionsRow}>
              <View style={{ flex: 1 }}>
                <PrimaryButton
                  title={followId ? "Suivi ✓" : "Suivre"}
                  variant={followId ? "secondary" : "primary"}
                  small
                  onPress={toggleFollow}
                />
              </View>
              <View style={{ flex: 1 }}>
                <PrimaryButton
                  title="Message"
                  variant="outline"
                  small
                  onPress={async () => {
                    if (!isAuthenticated) {
                      navigation.navigate("Auth", { initialTab: "login" });
                      return;
                    }
                    const conv = await startConversation({
                      recipient_username: viewProfile.username,
                      content: "Bonjour !",
                    });
                    navigation.navigate("ChatThread", {
                      conversationId: conv.id,
                      otherUsername: conv.other_username,
                      otherPhoneNumber: conv.other_phone_number,
                    });
                  }}
                />
              </View>
              {whatsappNumber ? (
                <PrimaryButton
                  title="WhatsApp"
                  icon="logo-whatsapp"
                  variant="outline"
                  small
                  onPress={() => openWhatsApp(whatsappNumber)}
                />
              ) : null}
              <PrimaryButton
                title=""
                icon="share-outline"
                variant="outline"
                small
                onPress={() =>
                  Share.share({ message: `Découvrez la boutique @${viewProfile.username} sur Mall !` })
                }
              />
            </View>
          )}

          {/* 3-Column Metrics Strip */}
          {(sections.show_stats !== false || isMe) ? (
            <View
              style={[
                styles.statsRow,
                {
                  backgroundColor: t.cardBg,
                  borderColor: t.border,
                  opacity: sections.show_stats === false && isMe ? 0.55 : 1,
                },
              ]}
            >
              <View style={styles.statCell}>
                <Text style={[styles.statVal, { color: t.textPrimary }]}>
                  {Number(viewProfile.average_rating || 0).toFixed(1)}
                </Text>
                <Text style={[styles.statLabel, { color: t.textMuted }]}>Note / 5</Text>
              </View>
              <View style={[styles.statDivider, { backgroundColor: t.border }]} />
              <View style={styles.statCell}>
                <Text style={[styles.statVal, { color: t.textPrimary }]}>
                  {viewProfile.total_sales ?? 0}
                </Text>
                <Text style={[styles.statLabel, { color: t.textMuted }]}>Ventes</Text>
              </View>
              <View style={[styles.statDivider, { backgroundColor: t.border }]} />
              <View style={styles.statCell}>
                <Text style={[styles.statVal, { color: t.textPrimary }]}>
                  {totalListingsCount || listings.length}
                </Text>
                <Text style={[styles.statLabel, { color: t.textMuted }]}>Annonces</Text>
              </View>
            </View>
          ) : null}

          {/* Navigation Tabs */}
          <View style={[styles.tabBar, { borderBottomColor: t.border }]}>
            {tabs.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <TouchableOpacity
                  key={tab.id}
                  onPress={() => setActiveTab(tab.id)}
                  style={[
                    styles.tabBtn,
                    active && { borderBottomColor: accent.color, borderBottomWidth: 2 },
                  ]}
                >
                  <Text
                    style={{
                      fontSize: 13.5,
                      fontWeight: active ? "800" : "600",
                      color: active ? accent.color : t.textMuted,
                    }}
                  >
                    {tab.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* TAB 1: Catalogue */}
          {activeTab === "catalogue" ? (() => {
            const PREVIEW_LIMIT = 6;
            const catalogTotal = totalListingsCount || listings.length;
            const previewListings = visibleListings.slice(0, PREVIEW_LIMIT);
            const hasMoreThanPreview =
              visibleListings.length > PREVIEW_LIMIT || catalogTotal > PREVIEW_LIMIT;

            return (
              <View style={{ marginTop: 14 }}>
                {featuredProducts.length > 0 ? (
                  <View style={{ marginBottom: 16 }}>
                    <Text style={[styles.secTitle, { color: t.textPrimary }]}>
                      Sélection mise en avant
                    </Text>
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={{ gap: 10, paddingVertical: 4 }}
                    >
                      {featuredProducts.map((p) => (
                        <ProductCard
                          key={p.id}
                          product={p}
                          width={175}
                          showSeller={false}
                          onPress={() => navigation.navigate("ProductDetail", { productId: p.id })}
                        />
                      ))}
                    </ScrollView>
                  </View>
                ) : null}

                {listings.length > 0 ? (
                  <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
                    <Text style={{ color: t.textPrimary, fontSize: 15, fontWeight: "800" }}>
                      Produits & services
                    </Text>
                    <TouchableOpacity
                      onPress={() =>
                        navigation.navigate("SellerCatalog", { username: viewProfile.username })
                      }
                      style={{ flexDirection: "row", alignItems: "center", gap: 4, paddingVertical: 4 }}
                    >
                      <Text style={{ color: accent.color, fontSize: 12.5, fontWeight: "700" }}>
                        Tout voir
                      </Text>
                      <Ionicons name="arrow-forward" size={14} color={accent.color} />
                    </TouchableOpacity>
                  </View>
                ) : null}

                {listings.length > 0 ? (
                  <View style={{ gap: 10, marginBottom: 12 }}>
                    <View
                      style={[
                        styles.searchBox,
                        { backgroundColor: t.inputBg, borderColor: t.border },
                      ]}
                    >
                      <Ionicons name="search" size={16} color={t.textMuted} />
                      <TextInput
                        value={searchQuery}
                        onChangeText={setSearchQuery}
                        placeholder={`Rechercher chez ${displayName}...`}
                        placeholderTextColor={t.textMuted}
                        style={{ flex: 1, color: t.textPrimary, fontSize: 13.5, paddingVertical: 8 }}
                      />
                    </View>

                    {hasBothTypes ? (
                      <ChipSelector
                        value={typeFilter}
                        onChange={setTypeFilter}
                        options={[
                          { value: "all", label: "Tout" },
                          { value: "product", label: "Produits" },
                          { value: "service", label: "Services" },
                        ]}
                      />
                    ) : null}
                  </View>
                ) : null}

                {visibleListings.length === 0 ? (
                  <View style={[styles.emptyBox, { borderColor: t.border, backgroundColor: t.cardBg }]}>
                    <Text style={{ color: t.textMuted, fontSize: 13.5, textAlign: "center" }}>
                      {listings.length === 0
                        ? "Aucune annonce publiée pour le moment."
                        : "Aucune annonce ne correspond à votre recherche."}
                    </Text>
                  </View>
                ) : (
                  <>
                    {layoutMode === "editorial" ? (
                      <View style={{ gap: 12 }}>
                        {previewListings.map((p) => {
                          const img = optimizedImageUrl(p.primary_image, 640);
                          return (
                            <TouchableOpacity
                              key={p.id}
                              activeOpacity={0.85}
                              onPress={() => navigation.navigate("ProductDetail", { productId: p.id })}
                              style={[
                                styles.editorialCard,
                                { backgroundColor: t.cardBg, borderColor: t.border },
                              ]}
                            >
                              {img ? (
                                <Image source={{ uri: img }} style={styles.editorialImg} resizeMode="cover" />
                              ) : (
                                <View
                                  style={[
                                    styles.editorialImg,
                                    { backgroundColor: t.cardAltBg, alignItems: "center", justifyContent: "center" },
                                  ]}
                                >
                                  <Ionicons name="image-outline" size={28} color={t.textMuted} />
                                </View>
                              )}
                              <View style={{ padding: 12 }}>
                                <Text style={{ color: t.textMuted, fontSize: 11.5 }}>
                                  {p.category_name || "Annonce"} · {p.city || "RDC"}
                                </Text>
                                <Text
                                  style={{ color: t.textPrimary, fontSize: 15.5, fontWeight: "800", marginTop: 3 }}
                                  numberOfLines={2}
                                >
                                  {p.title}
                                </Text>
                                {p.description ? (
                                  <Text
                                    style={{ color: t.textSecondary, fontSize: 12.5, marginTop: 4 }}
                                    numberOfLines={2}
                                  >
                                    {p.description}
                                  </Text>
                                ) : null}
                                <Text style={{ color: accent.color, fontSize: 15.5, fontWeight: "900", marginTop: 8 }}>
                                  {formatPrice(p.price, p.currency)}
                                </Text>
                              </View>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    ) : (
                      <View style={styles.grid}>
                        {previewListings.map((p) => (
                          <ProductCard
                            key={p.id}
                            product={p}
                            showSeller={false}
                            onPress={() => navigation.navigate("ProductDetail", { productId: p.id })}
                          />
                        ))}
                      </View>
                    )}

                    <View
                      style={[
                        styles.seeMoreCard,
                        { backgroundColor: t.cardBg, borderColor: t.border },
                      ]}
                    >
                      <Text style={{ color: t.textPrimary, fontSize: 14, fontWeight: "800" }}>
                        {hasMoreThanPreview
                          ? `${previewListings.length} sur ${catalogTotal} annonces affichées`
                          : `Catalogue complet (${catalogTotal})`}
                      </Text>
                      <Text style={{ color: t.textMuted, fontSize: 12.5, marginTop: 3, lineHeight: 18 }}>
                        Parcourez tous les produits et services de ce vendeur ou explorez l'ensemble des vendeurs.
                      </Text>
                      <View style={{ flexDirection: "row", gap: 8, marginTop: 12 }}>
                        <View style={{ flex: 1 }}>
                          <PrimaryButton
                            title={hasMoreThanPreview ? `Voir plus (${catalogTotal})` : "Voir plus"}
                            icon="grid-outline"
                            small
                            onPress={() =>
                              navigation.navigate("SellerCatalog", {
                                username: viewProfile.username,
                              })
                            }
                          />
                        </View>
                        <View style={{ flex: 1 }}>
                          <PrimaryButton
                            title="Tous les vendeurs"
                            variant="outline"
                            small
                            onPress={() => navigation.navigate("SellerCatalog", {})}
                          />
                        </View>
                      </View>
                    </View>
                  </>
                )}
              </View>
            );
          })() : null}

          {/* TAB 2: Reviews */}
          {activeTab === "avis" ? (
            <View style={{ marginTop: 14 }}>
              {sections.show_reviews === false && isMe ? (
                <Text style={{ color: t.textMuted, fontSize: 12, marginBottom: 8 }}>
                  Section masquée aux visiteurs selon vos préférences.
                </Text>
              ) : null}
              {reviews.length === 0 ? (
                <View style={[styles.emptyBox, { borderColor: t.border, backgroundColor: t.cardBg }]}>
                  <Text style={{ color: t.textMuted, fontSize: 13.5 }}>Aucun avis reçu pour l'instant.</Text>
                </View>
              ) : (
                reviews.map((r) => (
                  <View
                    key={r.id}
                    style={[styles.revCard, { backgroundColor: t.cardBg, borderColor: t.border }]}
                  >
                    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                      <Text style={{ color: t.textPrimary, fontWeight: "700", fontSize: 13 }}>
                        @{r.reviewer_username}
                      </Text>
                      <StarRating value={r.rating} size={14} />
                    </View>
                    {r.comment ? (
                      <Text style={{ color: t.textSecondary, fontSize: 13, marginTop: 5, lineHeight: 19 }}>
                        {r.comment}
                      </Text>
                    ) : null}
                  </View>
                ))
              )}
            </View>
          ) : null}

          {/* TAB 3: About & Delivery */}
          {activeTab === "apropos" ? (
            <View style={{ marginTop: 14, gap: 12 }}>
              <View style={[styles.infoCard, { backgroundColor: t.cardBg, borderColor: t.border }]}>
                <Text style={{ color: t.textPrimary, fontWeight: "800", fontSize: 15 }}>
                  {isPro ? "À propos de la boutique" : "Présentation & Confiance"}
                </Text>
                <Text style={{ color: t.textSecondary, fontSize: 13.5, lineHeight: 20, marginTop: 6 }}>
                  {storyText || "Aucune présentation ajoutée pour le moment."}
                </Text>

                {isPro && viewProfile.shop_category ? (
                  <View style={[styles.metaInlineRow, { marginTop: 10 }]}>
                    <Ionicons name="pricetag-outline" size={15} color={accent.color} />
                    <Text style={{ color: t.textPrimary, fontSize: 13 }}>
                      Spécialité : {viewProfile.shop_category}
                    </Text>
                  </View>
                ) : null}

                {isPro && viewProfile.shop_address ? (
                  <View style={[styles.metaInlineRow, { marginTop: 8 }]}>
                    <Ionicons name="storefront-outline" size={15} color={accent.color} />
                    <Text style={{ color: t.textPrimary, fontSize: 13, flex: 1 }}>
                      Point de vente : {viewProfile.shop_address}
                    </Text>
                  </View>
                ) : null}

                {viewProfile.profile_hours ? (
                  <View style={[styles.metaInlineRow, { marginTop: 8 }]}>
                    <Ionicons name="time-outline" size={15} color={accent.color} />
                    <Text style={{ color: t.textPrimary, fontSize: 13 }}>
                      Horaires : {viewProfile.profile_hours}
                    </Text>
                  </View>
                ) : null}

                {isPro && viewProfile.shop_email ? (
                  <View style={[styles.metaInlineRow, { marginTop: 8 }]}>
                    <Ionicons name="mail-outline" size={15} color={accent.color} />
                    <Text style={{ color: t.textPrimary, fontSize: 13 }}>
                      Contact pro : {viewProfile.shop_email}
                    </Text>
                  </View>
                ) : null}

                {isPro && viewProfile.shop_rccm ? (
                  <View style={[styles.metaInlineRow, { marginTop: 8 }]}>
                    <Ionicons name="document-text-outline" size={15} color={accent.color} />
                    <Text style={{ color: t.textPrimary, fontSize: 12.5 }}>
                      RCCM / ID Nat. : {viewProfile.shop_rccm}
                    </Text>
                  </View>
                ) : null}

                {(viewProfile.verification_badges || []).map((b, idx) => (
                  <View key={idx} style={[styles.metaInlineRow, { marginTop: 8 }]}>
                    <Ionicons name="checkmark-circle" size={15} color="#059669" />
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: t.textPrimary, fontSize: 13, fontWeight: "600" }}>
                        {b.label || b.level}
                      </Text>
                      {b.meaning ? (
                        <Text style={{ color: t.textMuted, fontSize: 11.5 }}>{b.meaning}</Text>
                      ) : null}
                    </View>
                  </View>
                ))}
              </View>

              {isPro &&
              (viewProfile.shop_policies?.preparation_time ||
                viewProfile.shop_policies?.return_policy ||
                viewProfile.shop_policies?.warranty_info ||
                viewProfile.shop_policies?.languages ||
                (viewProfile.shop_policies?.payment_methods?.length ?? 0) > 0) ? (
                <View style={[styles.infoCard, { backgroundColor: t.cardBg, borderColor: t.border }]}>
                  <Text style={{ color: t.textPrimary, fontWeight: "800", fontSize: 15 }}>
                    Engagements & Services de la boutique
                  </Text>
                  <View style={{ gap: 8, marginTop: 10 }}>
                    {viewProfile.shop_policies?.preparation_time ? (
                      <View style={styles.metaInlineRow}>
                        <Ionicons name="flash-outline" size={15} color={accent.color} />
                        <Text style={{ color: t.textPrimary, fontSize: 13, flex: 1 }}>
                          Préparation : {viewProfile.shop_policies.preparation_time}
                        </Text>
                      </View>
                    ) : null}
                    {viewProfile.shop_policies?.return_policy ? (
                      <View style={styles.metaInlineRow}>
                        <Ionicons name="refresh-outline" size={15} color={accent.color} />
                        <Text style={{ color: t.textPrimary, fontSize: 13, flex: 1 }}>
                          Retours : {viewProfile.shop_policies.return_policy}
                        </Text>
                      </View>
                    ) : null}
                    {viewProfile.shop_policies?.warranty_info ? (
                      <View style={styles.metaInlineRow}>
                        <Ionicons name="shield-checkmark-outline" size={15} color={accent.color} />
                        <Text style={{ color: t.textPrimary, fontSize: 13, flex: 1 }}>
                          Garantie : {viewProfile.shop_policies.warranty_info}
                        </Text>
                      </View>
                    ) : null}
                    {viewProfile.shop_policies?.languages ? (
                      <View style={styles.metaInlineRow}>
                        <Ionicons name="language-outline" size={15} color={accent.color} />
                        <Text style={{ color: t.textPrimary, fontSize: 13, flex: 1 }}>
                          Langues : {viewProfile.shop_policies.languages}
                        </Text>
                      </View>
                    ) : null}
                    {viewProfile.shop_policies?.payment_methods &&
                    viewProfile.shop_policies.payment_methods.length > 0 ? (
                      <View style={styles.metaInlineRow}>
                        <Ionicons name="card-outline" size={15} color={accent.color} />
                        <Text style={{ color: t.textPrimary, fontSize: 13, flex: 1 }}>
                          Paiements : {viewProfile.shop_policies.payment_methods.join(" · ")}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                </View>
              ) : null}

              <View style={[styles.infoCard, { backgroundColor: t.cardBg, borderColor: t.border }]}>
                <Text style={{ color: t.textPrimary, fontWeight: "800", fontSize: 15 }}>
                  Modes de livraison et remise
                </Text>
                {sections.show_delivery === false ? (
                  <Text style={{ color: t.textMuted, fontSize: 13, marginTop: 6 }}>
                    Informations de livraison masquées par le vendeur. Contactez-le par message.
                  </Text>
                ) : viewProfile.delivery_options && viewProfile.delivery_options.length > 0 ? (
                  <View style={{ gap: 8, marginTop: 10 }}>
                    {viewProfile.delivery_options.map((opt) => (
                      <View
                        key={opt.id}
                        style={[styles.deliveryItem, { borderColor: t.border, backgroundColor: t.pageBg }]}
                      >
                        <Text style={{ color: t.textPrimary, fontWeight: "700", fontSize: 13 }}>
                          {opt.mode_label || opt.mode}
                        </Text>
                        <Text style={{ color: t.textMuted, fontSize: 12, marginTop: 2 }}>
                          {Number(opt.fees || 0) > 0
                            ? `${Number(opt.fees).toFixed(2)} $`
                            : "Gratuit / selon accord"}
                          {opt.estimated_delivery_days
                            ? ` · Délai ~ ${opt.estimated_delivery_days} j`
                            : ""}
                        </Text>
                        {opt.conditions ? (
                          <Text style={{ color: t.textSecondary, fontSize: 12, marginTop: 3 }}>
                            {opt.conditions}
                          </Text>
                        ) : null}
                      </View>
                    ))}
                  </View>
                ) : viewProfile.delivery_modes && viewProfile.delivery_modes.length > 0 ? (
                  <Text style={{ color: t.textSecondary, fontSize: 13, marginTop: 6 }}>
                    {viewProfile.delivery_modes.join(" · ")}
                  </Text>
                ) : (
                  <Text style={{ color: t.textMuted, fontSize: 13, marginTop: 6 }}>
                    Modalités à convenir directement par message.
                  </Text>
                )}
              </View>
            </View>
          ) : null}
        </View>
      </ScrollView>

      {/* Fullscreen Avatar Preview Modal */}
      <Modal
        visible={photoViewerOpen && Boolean(avatarUri)}
        transparent
        animationType="fade"
        onRequestClose={() => setPhotoViewerOpen(false)}
      >
        <TouchableOpacity
          activeOpacity={1}
          onPress={() => setPhotoViewerOpen(false)}
          style={styles.photoBackdrop}
        >
          {avatarUri ? (
            <Image source={{ uri: avatarUri }} style={styles.photoFull} resizeMode="contain" />
          ) : null}
        </TouchableOpacity>
      </Modal>

      {/* Optional Owner Customizer Modal */}
      <Modal
        visible={customizerOpen && Boolean(draft)}
        animationType="slide"
        onRequestClose={() => setCustomizerOpen(false)}
      >
        <View style={{ flex: 1, backgroundColor: t.pageBg }}>
          <View style={[styles.modalHeader, { borderBottomColor: t.border, backgroundColor: t.cardBg }]}>
            <View>
              <Text style={{ color: t.textPrimary, fontSize: 17, fontWeight: "800" }}>
                Personnaliser ma page publique
              </Text>
              <Text style={{ color: t.textMuted, fontSize: 12 }}>
                Optionnel : adaptez votre vitrine à votre style
              </Text>
            </View>
            <TouchableOpacity onPress={() => setCustomizerOpen(false)} style={{ padding: 6 }}>
              <Ionicons name="close" size={22} color={t.textPrimary} />
            </TouchableOpacity>
          </View>

          {draft ? (
            <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
              <Text style={[styles.fieldHeading, { color: t.textMuted }]}>COULEUR D'ACCENT</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 16 }}>
                {Object.values(PROFILE_THEME_SWATCHES).map((swatch) => {
                  const selected = draft.profile_theme === swatch.id;
                  return (
                    <TouchableOpacity
                      key={swatch.id}
                      onPress={() => setDraft((prev) => (prev ? { ...prev, profile_theme: swatch.id } : prev))}
                      style={[
                        styles.swatchBtn,
                        {
                          borderColor: selected ? swatch.color : t.border,
                          backgroundColor: selected ? swatch.tintBg : t.cardBg,
                        },
                      ]}
                    >
                      <View style={[styles.swatchDot, { backgroundColor: swatch.color }]} />
                      <Text style={{ color: t.textPrimary, fontSize: 12.5, fontWeight: "700" }}>
                        {swatch.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <Text style={[styles.fieldHeading, { color: t.textMuted }]}>DISPOSITION DU CATALOGUE</Text>
              <View style={{ marginBottom: 16 }}>
                <ChipSelector<ProfileLayoutMode>
                  value={draft.profile_layout}
                  onChange={(val) => setDraft((prev) => (prev ? { ...prev, profile_layout: val } : prev))}
                  options={[
                    { value: "grid", label: "Grille" },
                    { value: "editorial", label: "Éditorial" },
                    { value: "compact", label: "Compact" },
                  ]}
                />
              </View>

              <Text style={[styles.fieldHeading, { color: t.textMuted }]}>BANNIÈRE (OPTIONNELLE)</Text>
              <View style={{ flexDirection: "row", gap: 8, marginBottom: 16 }}>
                <View style={{ flex: 1 }}>
                  <PrimaryButton
                    title={uploadingCover ? "Envoi..." : draft.shop_cover_url ? "Changer la bannière" : "Ajouter une bannière"}
                    variant="outline"
                    small
                    loading={uploadingCover}
                    onPress={handlePickCover}
                  />
                </View>
                {draft.shop_cover_url ? (
                  <PrimaryButton
                    title="Retirer"
                    variant="outline"
                    small
                    onPress={() => setDraft((prev) => (prev ? { ...prev, shop_cover_url: "" } : prev))}
                  />
                ) : null}
              </View>

              <InputField
                label="Phrase d'accroche (optionnelle)"
                value={draft.profile_tagline}
                onChangeText={(v) => setDraft((prev) => (prev ? { ...prev, profile_tagline: v } : prev))}
                placeholder="Ex. Livraison rapide à Kinshasa"
              />
              <InputField
                label="Disponibilité / Horaires"
                value={draft.profile_hours}
                onChangeText={(v) => setDraft((prev) => (prev ? { ...prev, profile_hours: v } : prev))}
                placeholder="Ex. Lun–Sam · 8h–18h"
              />
              <InputField
                label={isPro ? "Présentation de la boutique" : "À propos de vous"}
                value={isPro ? draft.shop_description : draft.bio}
                onChangeText={(v) =>
                  setDraft((prev) =>
                    prev ? { ...prev, [isPro ? "shop_description" : "bio"]: v } : prev
                  )
                }
                multiline
              />

              <Text style={[styles.fieldHeading, { color: t.textMuted, marginTop: 6 }]}>
                LIENS EXTERNES (OPTIONNELS)
              </Text>
              <InputField
                label="Site web"
                value={draft.profile_links.website}
                onChangeText={(v) =>
                  setDraft((prev) =>
                    prev ? { ...prev, profile_links: { ...prev.profile_links, website: v } } : prev
                  )
                }
                autoCapitalize="none"
                placeholder="https://maboutique.cd"
              />
              <InputField
                label="Instagram"
                value={draft.profile_links.instagram}
                onChangeText={(v) =>
                  setDraft((prev) =>
                    prev ? { ...prev, profile_links: { ...prev.profile_links, instagram: v } } : prev
                  )
                }
                autoCapitalize="none"
                placeholder="@maboutique"
              />
              <InputField
                label="Facebook"
                value={draft.profile_links.facebook}
                onChangeText={(v) =>
                  setDraft((prev) =>
                    prev ? { ...prev, profile_links: { ...prev.profile_links, facebook: v } } : prev
                  )
                }
                autoCapitalize="none"
                placeholder="@maboutique"
              />
              <InputField
                label="TikTok"
                value={draft.profile_links.tiktok}
                onChangeText={(v) =>
                  setDraft((prev) =>
                    prev ? { ...prev, profile_links: { ...prev.profile_links, tiktok: v } } : prev
                  )
                }
                autoCapitalize="none"
                placeholder="@maboutique"
              />

              <Text style={[styles.fieldHeading, { color: t.textMuted, marginTop: 8 }]}>
                SECTIONS VISIBLES AUX VISITEURS
              </Text>
              {(
                [
                  ["show_stats", "Indicateurs (note, ventes)"],
                  ["show_bio", "Présentation / À propos"],
                  ["show_delivery", "Modes de livraison"],
                  ["show_reviews", "Avis clients"],
                ] as const
              ).map(([key, label]) => (
                <View key={key} style={[styles.switchRow, { borderBottomColor: t.border }]}>
                  <Text style={{ color: t.textPrimary, fontSize: 13.5, fontWeight: "600", flex: 1 }}>
                    {label}
                  </Text>
                  <Switch
                    value={draft.profile_sections[key]}
                    onValueChange={(val) =>
                      setDraft((prev) =>
                        prev
                          ? { ...prev, profile_sections: { ...prev.profile_sections, [key]: val } }
                          : prev
                      )
                    }
                    trackColor={{ true: accent.color, false: t.borderStrong }}
                  />
                </View>
              ))}

              {listings.length > 0 ? (
                <View style={{ marginTop: 14 }}>
                  <Text style={[styles.fieldHeading, { color: t.textMuted }]}>
                    ARTICLES ÉPINGLÉS EN VITRINE ({draft.profile_featured_ids.length}/3)
                  </Text>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                    {listings.slice(0, 12).map((item) => {
                      const picked = draft.profile_featured_ids.includes(item.id);
                      return (
                        <TouchableOpacity
                          key={item.id}
                          onPress={() => toggleFeaturedId(item.id)}
                          style={[
                            styles.pinBtn,
                            {
                              borderColor: picked ? accent.color : t.border,
                              backgroundColor: picked ? accent.color : t.cardBg,
                            },
                          ]}
                        >
                          <Text
                            numberOfLines={1}
                            style={{
                              fontSize: 12,
                              fontWeight: "600",
                              color: picked ? "#FFFFFF" : t.textPrimary,
                              maxWidth: 165,
                            }}
                          >
                            {picked ? "✓ " : ""}
                            {item.title}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
              ) : null}

              <View style={{ gap: 10, marginTop: 22 }}>
                <PrimaryButton
                  title="Enregistrer la personnalisation"
                  loading={savingCustom}
                  onPress={handleSaveCustomization}
                />
                <PrimaryButton
                  title="Réinitialiser par défaut"
                  variant="outline"
                  small
                  disabled={savingCustom}
                  onPress={handleResetCustomization}
                />
              </View>
            </ScrollView>
          ) : null}
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  cover: { width: "100%", height: 165 },
  coverDefault: { width: "100%", height: 96 },
  headRow: { flexDirection: "row", alignItems: "flex-start", gap: 12, marginTop: -34 },
  avatar: { width: 82, height: 82, borderRadius: 41, borderWidth: 3 },
  introBox: { marginTop: 12, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth, gap: 8 },
  metaInlineRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  linksRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 2 },
  linkBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  actionsRow: { flexDirection: "row", gap: 8, marginTop: 14, alignItems: "center" },
  statsRow: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderRadius: 16,
    marginTop: 14,
    paddingVertical: 12,
  },
  statCell: { flex: 1, alignItems: "center" },
  statVal: { fontSize: 18, fontWeight: "900" },
  statLabel: { fontSize: 11.5, marginTop: 2 },
  statDivider: { width: 1, height: 28 },
  tabBar: { flexDirection: "row", gap: 18, borderBottomWidth: 1, marginTop: 18 },
  tabBtn: { paddingVertical: 10 },
  secTitle: { fontSize: 16, fontWeight: "800", marginBottom: 8 },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
  },
  emptyBox: { borderWidth: 1, borderRadius: 14, padding: 24, alignItems: "center" },
  grid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between" },
  editorialCard: { borderRadius: 16, borderWidth: 1, overflow: "hidden" },
  editorialImg: { width: "100%", height: 185 },
  revCard: { padding: 14, borderRadius: 14, borderWidth: 1, marginBottom: 10 },
  infoCard: { padding: 15, borderRadius: 16, borderWidth: 1 },
  deliveryItem: { padding: 10, borderRadius: 12, borderWidth: 1 },
  photoBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.92)",
    alignItems: "center",
    justifyContent: "center",
    padding: 20,
  },
  photoFull: { width: "100%", height: "80%" },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  fieldHeading: { fontSize: 11, fontWeight: "800", letterSpacing: 0.6, marginBottom: 8 },
  swatchBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  swatchDot: { width: 12, height: 12, borderRadius: 6 },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  pinBtn: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  seeMoreCard: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 15,
    marginTop: 14,
  },
});
