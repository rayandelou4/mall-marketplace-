import React, { useCallback, useEffect, useState } from "react";
import { Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import type { CompositeNavigationProp } from "@react-navigation/native";
import type { BottomTabNavigationProp } from "@react-navigation/bottom-tabs";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { fetchUnreadNotificationsCount } from "../api/notifications";
import { PrimaryButton, SectionHeader, StatusBadge } from "../components/FormControls";
import { useAuth } from "../context/AuthContext";
import { useCart } from "../context/CartContext";
import { useTheme } from "../theme/ThemeContext";
import type { MainTabParamList, RootStackParamList } from "../navigation/types";

type AccNav = CompositeNavigationProp<
  BottomTabNavigationProp<MainTabParamList, "AccountTab">,
  NativeStackNavigationProp<RootStackParamList>
>;

export function AccountMenuScreen() {
  const { t, theme, toggleTheme } = useTheme();
  const { user, isAuthenticated, logout } = useAuth();
  const { totalItems } = useCart();
  const navigation = useNavigation<AccNav>();
  const [unreadNotifs, setUnreadNotifs] = useState(0);

  const loadBadges = useCallback(() => {
    if (!isAuthenticated) {
      setUnreadNotifs(0);
      return;
    }
    fetchUnreadNotificationsCount()
      .then((res) => setUnreadNotifs(res.unread_count || 0))
      .catch(() => {});
  }, [isAuthenticated]);

  useFocusEffect(loadBadges);
  useEffect(() => {
    loadBadges();
  }, [loadBadges]);

  function MenuRow({
    icon,
    label,
    badge,
    iconColor,
    iconBg,
    onPress,
  }: {
    icon: keyof typeof Ionicons.glyphMap;
    label: string;
    badge?: number;
    iconColor?: string;
    iconBg?: string;
    onPress: () => void;
  }) {
    return (
      <TouchableOpacity
        onPress={onPress}
        style={[styles.row, { borderBottomColor: t.border }]}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12, flex: 1 }}>
          <View
            style={[
              styles.rowIconWrap,
              { backgroundColor: iconBg || t.accentSoft },
            ]}
          >
            <Ionicons name={icon} size={18} color={iconColor || t.accent} />
          </View>
          <Text style={{ color: t.textPrimary, fontSize: 14, fontWeight: "600" }}>{label}</Text>
        </View>
        {badge && badge > 0 ? (
          <View style={[styles.badge, { backgroundColor: t.accent }]}>
            <Text style={{ color: "#FFF", fontSize: 11, fontWeight: "800" }}>{badge}</Text>
          </View>
        ) : null}
        <Ionicons name="chevron-forward" size={17} color={t.textMuted} />
      </TouchableOpacity>
    );
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: t.pageBg }}
      contentContainerStyle={{ padding: 16, paddingBottom: 36 }}
    >
      <SectionHeader eyebrow="Espace personnel" title="Mon compte" />

      {isAuthenticated && user ? (
        <TouchableOpacity
          onPress={() => navigation.navigate("PublicProfile", { username: user.username })}
          style={[styles.profileCard, { backgroundColor: t.cardBg, borderColor: t.border }]}
        >
          {user.avatar_url ? (
            <Image source={{ uri: user.avatar_url }} style={styles.avatar} />
          ) : (
            <View style={[styles.avatar, { backgroundColor: t.accentSoft, alignItems: "center", justifyContent: "center" }]}>
              <Text style={{ color: t.accent, fontWeight: "900", fontSize: 20 }}>
                {user.username[0]?.toUpperCase()}
              </Text>
            </View>
          )}
          <View style={{ flex: 1 }}>
            <Text style={{ color: t.textPrimary, fontWeight: "800", fontSize: 16 }}>
              {[user.first_name, user.last_name].filter(Boolean).join(" ") || user.username}
            </Text>
            <Text style={{ color: t.textMuted, fontSize: 12 }}>
              @{user.username} · {user.email}
            </Text>
            <View style={{ flexDirection: "row", gap: 6, marginTop: 6 }}>
              {user.seller_type === "professional" ? (
                <StatusBadge label="Pro" tone="accent" />
              ) : null}
              {user.is_staff ? <StatusBadge label="Admin" tone="warning" /> : null}
            </View>
          </View>
          <Ionicons name="chevron-forward" size={18} color={t.textMuted} />
        </TouchableOpacity>
      ) : (
        <View style={[styles.profileCard, { backgroundColor: t.cardBg, borderColor: t.border }]}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: t.textPrimary, fontWeight: "800", fontSize: 16 }}>
              Bienvenue sur Mall
            </Text>
            <Text style={{ color: t.textMuted, fontSize: 13, marginTop: 3, marginBottom: 12 }}>
              Connectez-vous pour commander, négocier, discuter et gérer vos annonces.
            </Text>
            <PrimaryButton
              title="Se connecter / S'inscrire"
              onPress={() => navigation.navigate("Auth", { initialTab: "login" })}
            />
          </View>
        </View>
      )}

      {/* Shopping & Activity */}
      <View style={[styles.sectionCard, { backgroundColor: t.cardBg, borderColor: t.border }]}>
        <MenuRow
          icon="cart-outline"
          label="Mon panier"
          badge={totalItems}
          onPress={() => navigation.navigate("Cart")}
        />
        {isAuthenticated ? (
          <>
            <MenuRow
              icon="receipt-outline"
              label="Mes commandes"
              onPress={() => navigation.navigate("Orders")}
            />
            <MenuRow
              icon="heart-outline"
              label="Favoris & vendeurs suivis"
              onPress={() => navigation.navigate("Favorites")}
            />
            <MenuRow
              icon="pricetags-outline"
              label="Négociations"
              onPress={() => navigation.navigate("Negotiations")}
            />
            <MenuRow
              icon="notifications-outline"
              label="Notifications"
              badge={unreadNotifs}
              onPress={() => navigation.navigate("Notifications")}
            />
            <MenuRow
              icon="shield-outline"
              label="Centre des litiges"
              onPress={() => navigation.navigate("Disputes")}
            />
          </>
        ) : null}
      </View>

      {/* Seller Tools */}
      {isAuthenticated ? (
        <View style={[styles.sectionCard, { backgroundColor: t.cardBg, borderColor: t.border }]}>
          <MenuRow
            icon="storefront-outline"
            label="Tableau de bord vendeur"
            onPress={() => navigation.navigate("SellerDashboard")}
          />
          <MenuRow
            icon="add-circle-outline"
            label="Publier une annonce"
            onPress={() => navigation.navigate("ListingForm")}
          />
          <MenuRow
            icon="diamond-outline"
            iconColor="#F59E0B"
            iconBg={theme === "dark" ? "rgba(245,158,11,0.16)" : "#FEF3C7"}
            label="Abonnements & Boosts"
            onPress={() => navigation.navigate("Subscriptions")}
          />
        </View>
      ) : null}

      {/* Admin Tools */}
      {isAuthenticated && user?.is_staff ? (
        <View style={[styles.sectionCard, { backgroundColor: t.cardBg, borderColor: t.border }]}>
          <MenuRow
            icon="bar-chart-outline"
            label="Administration : Vue d'ensemble"
            onPress={() => navigation.navigate("AdminStats")}
          />
          <MenuRow
            icon="shield-checkmark-outline"
            label="Administration : Modération & Opérations"
            onPress={() => navigation.navigate("AdminModeration")}
          />
        </View>
      ) : null}

      {/* Preferences & Help */}
      <View style={[styles.sectionCard, { backgroundColor: t.cardBg, borderColor: t.border }]}>
        <MenuRow
          icon="settings-outline"
          label="Paramètres & Serveur API"
          onPress={() => navigation.navigate("Settings")}
        />
        <MenuRow
          icon={theme === "dark" ? "sunny" : "moon"}
          iconColor={theme === "dark" ? "#FBBF24" : t.accent}
          iconBg={theme === "dark" ? t.warningBg : t.accentSoft}
          label={theme === "dark" ? "Mode clair / sombre (passer en clair)" : "Mode clair / sombre (passer en sombre)"}
          onPress={toggleTheme}
        />
        <MenuRow
          icon="help-circle-outline"
          label="Aide & FAQ"
          onPress={() => navigation.navigate("HelpAndTerms", { tab: "help" })}
        />
        <MenuRow
          icon="document-text-outline"
          label="Conditions d'utilisation"
          onPress={() => navigation.navigate("HelpAndTerms", { tab: "terms" })}
        />
      </View>

      {isAuthenticated ? (
        <View style={{ marginTop: 12 }}>
          <PrimaryButton title="Se déconnecter" variant="danger" onPress={logout} />
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  profileCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 15,
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 14,
  },
  avatar: { width: 54, height: 54, borderRadius: 27 },
  sectionCard: {
    borderRadius: 16,
    borderWidth: 1,
    overflow: "hidden",
    marginBottom: 14,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 8,
  },
  rowIconWrap: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  badge: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    paddingHorizontal: 6,
    alignItems: "center",
    justifyContent: "center",
  },
});
