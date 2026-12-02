import React, { useCallback, useEffect, useState } from "react";
import { Alert, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import {
  fetchFavorites,
  fetchSellerFavorites,
  removeFavorite,
  unfollowSeller,
  updateFavoriteTargetPrice,
} from "../api/catalog";
import {
  ChipSelector,
  EmptyState,
  ErrorBanner,
  InputField,
  LoadingState,
  PrimaryButton,
  SectionHeader,
} from "../components/FormControls";
import { formatPrice } from "../lib/format";
import { useTheme } from "../theme/ThemeContext";
import type { RootStackParamList } from "../navigation/types";
import type { Favorite, SellerFavorite } from "../types";

export function FavoritesScreen() {
  const { t } = useTheme();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const [tab, setTab] = useState<"products" | "sellers">("products");
  const [favorites, setFavorites] = useState<Favorite[]>([]);
  const [sellers, setSellers] = useState<SellerFavorite[]>([]);
  const [targetPrices, setTargetPrices] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [fList, sList] = await Promise.all([
        fetchFavorites(),
        fetchSellerFavorites(),
      ]);
      setFavorites(fList);
      setSellers(sList);
      const map: Record<string, string> = {};
      fList.forEach((f) => {
        map[f.id] = f.target_price ? String(f.target_price) : "";
      });
      setTargetPrices(map);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Chargement impossible.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function handleSaveAlert(favId: string) {
    const val = targetPrices[favId]?.trim() || null;
    try {
      const updated = await updateFavoriteTargetPrice(favId, val);
      setFavorites((prev) => prev.map((f) => (f.id === favId ? updated : f)));
      Alert.alert("Alerte enregistrée", "Vous serez notifié si le prix baisse sous ce seuil.");
    } catch (err) {
      Alert.alert("Erreur", err instanceof Error ? err.message : "Sauvegarde impossible.");
    }
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: t.pageBg }}
      contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            load();
          }}
          tintColor={t.accent}
        />
      }
    >
      <SectionHeader eyebrow="Sauvegardes" title="Mes favoris" />

      <ChipSelector
        value={tab}
        onChange={setTab}
        options={[
          { value: "products", label: `Annonces (${favorites.length})` },
          { value: "sellers", label: `Vendeurs (${sellers.length})` },
        ]}
      />

      <ErrorBanner message={error} />

      {loading ? (
        <LoadingState />
      ) : tab === "products" ? (
        favorites.length === 0 ? (
          <EmptyState
            icon="heart-outline"
            title="Aucun article en favori"
            subtitle="Touchez le cœur sur une annonce pour la retrouver ici."
          />
        ) : (
          favorites.map((fav) => (
            <View
              key={fav.id}
              style={[styles.card, { backgroundColor: t.cardBg, borderColor: t.border }]}
            >
              <TouchableOpacity
                onPress={() =>
                  navigation.navigate("ProductDetail", { productId: fav.product })
                }
              >
                <Text style={{ color: t.textPrimary, fontWeight: "800", fontSize: 15 }}>
                  {fav.product_detail?.title}
                </Text>
                <Text style={{ color: t.accent, fontWeight: "800", fontSize: 15, marginTop: 4 }}>
                  {formatPrice(fav.product_detail?.price, fav.product_detail?.currency)}
                </Text>
              </TouchableOpacity>

              <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-end", marginTop: 10 }}>
                <View style={{ flex: 1 }}>
                  <InputField
                    label={`Alerte baisse de prix (${fav.product_detail?.currency || "USD"})`}
                    value={targetPrices[fav.id] ?? ""}
                    onChangeText={(v) => setTargetPrices((prev) => ({ ...prev, [fav.id]: v }))}
                    keyboardType="numeric"
                    placeholder="Ex. 120"
                  />
                </View>
                <View style={{ marginBottom: 12 }}>
                  <PrimaryButton title="OK" small onPress={() => handleSaveAlert(fav.id)} />
                </View>
                <View style={{ marginBottom: 12 }}>
                  <PrimaryButton
                    title="Retirer"
                    variant="outline"
                    small
                    onPress={async () => {
                      await removeFavorite(fav.id);
                      setFavorites((prev) => prev.filter((f) => f.id !== fav.id));
                    }}
                  />
                </View>
              </View>
            </View>
          ))
        )
      ) : sellers.length === 0 ? (
        <EmptyState
          icon="storefront-outline"
          title="Aucun vendeur suivi"
          subtitle="Suivez vos boutiques préférées pour les retrouver rapidement."
        />
      ) : (
        sellers.map((sf) => (
          <View
            key={sf.id}
            style={[styles.card, { backgroundColor: t.cardBg, borderColor: t.border }]}
          >
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <TouchableOpacity
                onPress={() =>
                  navigation.navigate("PublicProfile", { username: sf.seller_username })
                }
              >
                <Text style={{ color: t.textPrimary, fontWeight: "800", fontSize: 15 }}>
                  {sf.seller_full_name || sf.seller_username}
                </Text>
                <Text style={{ color: t.textMuted, fontSize: 12 }}>
                  @{sf.seller_username} · {sf.city || "RDC"} · ★ {Number(sf.average_rating || 0).toFixed(1)}
                </Text>
              </TouchableOpacity>
              <PrimaryButton
                title="Ne plus suivre"
                variant="outline"
                small
                onPress={async () => {
                  await unfollowSeller(sf.id);
                  setSellers((prev) => prev.filter((x) => x.id !== sf.id));
                }}
              />
            </View>
          </View>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  card: { padding: 14, borderRadius: 16, borderWidth: 1, marginTop: 12 },
});
