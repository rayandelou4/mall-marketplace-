import React, { useCallback, useEffect, useState } from "react";
import { Alert, Image, ScrollView, Share, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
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
  ErrorBanner,
  LoadingState,
  PrimaryButton,
  StatusBadge,
} from "../components/FormControls";
import { StarRating } from "../components/StarRating";
import { useAuth } from "../context/AuthContext";
import { openWhatsApp } from "../lib/whatsapp";
import { useTheme } from "../theme/ThemeContext";
import type { RootStackParamList } from "../navigation/types";
import type { Product, Review, User } from "../types";

export function PublicProfileScreen() {
  const { t } = useTheme();
  const { user, isAuthenticated } = useAuth();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<RootStackParamList, "PublicProfile">>();
  const { username } = route.params;

  const [profile, setProfile] = useState<User | null>(null);
  const [listings, setListings] = useState<Product[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [followId, setFollowId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [prof, prods, revs] = await Promise.all([
        fetchPublicProfileApi(username),
        fetchProducts({ seller: username, page_size: 40 }),
        fetchReviews(username).catch(() => []),
      ]);
      setProfile(prof);
      setListings(prods.results || []);
      setReviews(revs);
      if (isAuthenticated) {
        const favSellers = await fetchSellerFavorites().catch(() => []);
        const match = favSellers.find((s) => s.seller === prof.id);
        setFollowId(match?.id || null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Profil introuvable.");
    } finally {
      setLoading(false);
    }
  }, [username, isAuthenticated]);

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

  if (!profile) {
    return (
      <View style={{ flex: 1, backgroundColor: t.pageBg, padding: 16 }}>
        <ErrorBanner message={error || "Boutique introuvable."} />
      </View>
    );
  }

  const isMe = user?.id === profile.id;

  async function toggleFollow() {
    if (!isAuthenticated) {
      navigation.navigate("Auth", { initialTab: "login" });
      return;
    }
    try {
      if (followId) {
        await unfollowSeller(followId);
        setFollowId(null);
      } else {
        const created = await followSeller(profile!.id);
        setFollowId(created.id);
      }
    } catch (err) {
      Alert.alert("Erreur", err instanceof Error ? err.message : "Action impossible.");
    }
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: t.pageBg }}
      contentContainerStyle={{ paddingBottom: 32 }}
    >
      {profile.shop_cover_url ? (
        <Image source={{ uri: profile.shop_cover_url }} style={styles.cover} />
      ) : (
        <View style={[styles.cover, { backgroundColor: t.accent }]} />
      )}

      <View style={{ padding: 16 }}>
        <View style={styles.headRow}>
          {profile.shop_logo_url || profile.avatar_url ? (
            <Image
              source={{ uri: profile.shop_logo_url || profile.avatar_url }}
              style={[styles.avatar, { borderColor: t.pageBg }]}
            />
          ) : (
            <View
              style={[
                styles.avatar,
                {
                  borderColor: t.pageBg,
                  backgroundColor: t.cardBg,
                  alignItems: "center",
                  justifyContent: "center",
                },
              ]}
            >
              <Text style={{ color: t.accent, fontWeight: "900", fontSize: 24 }}>
                {profile.username[0]?.toUpperCase()}
              </Text>
            </View>
          )}

          <View style={{ flex: 1 }}>
            <Text style={{ color: t.textPrimary, fontWeight: "900", fontSize: 20 }}>
              {profile.shop_name ||
                [profile.first_name, profile.last_name].filter(Boolean).join(" ") ||
                profile.username}
            </Text>
            <Text style={{ color: t.textMuted, fontSize: 13 }}>
              @{profile.username} · {profile.location_display || profile.city || "RDC"}
            </Text>
          </View>
        </View>

        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 10 }}>
          {profile.seller_type === "professional" ? (
            <StatusBadge label="Commerçant Pro" tone="accent" />
          ) : null}
          {(profile.verification_badges || []).map((b, i) => (
            <StatusBadge key={i} label={b.label || b.level} tone="success" />
          ))}
          {(profile.delivery_modes || []).map((mode, i) => (
            <StatusBadge key={i} label={mode} />
          ))}
        </View>

        {profile.shop_description || profile.bio ? (
          <Text style={{ color: t.textSecondary, fontSize: 14, lineHeight: 20, marginTop: 10 }}>
            {profile.shop_description || profile.bio}
          </Text>
        ) : null}

        {/* Actions */}
        {!isMe ? (
          <View style={{ flexDirection: "row", gap: 8, marginTop: 14 }}>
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
                    recipient_username: profile.username,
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
            {profile.phone_number ? (
              <PrimaryButton
                title="WhatsApp"
                icon="logo-whatsapp"
                variant="outline"
                small
                onPress={() => openWhatsApp(profile.phone_number)}
              />
            ) : null}
            <PrimaryButton
              title=""
              icon="share-outline"
              variant="outline"
              small
              onPress={() =>
                Share.share({ message: `Découvrez la boutique @${profile.username} sur Mall !` })
              }
            />
          </View>
        ) : null}

        {/* Listings */}
        <Text style={[styles.secTitle, { color: t.textPrimary }]}>
          Annonces ({listings.length})
        </Text>
        <View style={styles.grid}>
          {listings.map((p) => (
            <ProductCard
              key={p.id}
              product={p}
              showSeller={false}
              onPress={() => navigation.navigate("ProductDetail", { productId: p.id })}
            />
          ))}
        </View>

        {/* Reviews */}
        {reviews.length > 0 ? (
          <>
            <Text style={[styles.secTitle, { color: t.textPrimary }]}>
              Avis clients ({reviews.length})
            </Text>
            {reviews.map((r) => (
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
                  <Text style={{ color: t.textSecondary, fontSize: 13, marginTop: 4 }}>
                    {r.comment}
                  </Text>
                ) : null}
              </View>
            ))}
          </>
        ) : null}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  cover: { width: "100%", height: 135 },
  headRow: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: -28 },
  avatar: { width: 72, height: 72, borderRadius: 36, borderWidth: 3 },
  secTitle: { fontSize: 17, fontWeight: "800", marginTop: 22, marginBottom: 10 },
  grid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between" },
  revCard: { padding: 12, borderRadius: 12, borderWidth: 1, marginBottom: 10 },
});
