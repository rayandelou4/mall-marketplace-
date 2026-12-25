import React, { useEffect, useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { fetchMobileSubscriptionPoster, type SubscriptionPoster } from "../api/subscriptions";
import { useTheme } from "../theme/ThemeContext";
import type { RootStackParamList } from "../navigation/types";

export function SubscriptionBanner() {
  const { t, theme } = useTheme();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const [poster, setPoster] = useState<SubscriptionPoster | null>(null);

  useEffect(() => {
    let active = true;
    fetchMobileSubscriptionPoster()
      .then((res) => {
        if (active && res?.poster?.is_published) {
          setPoster(res.poster);
        }
      })
      .catch(() => {
        // Silent fallback
      });
    return () => {
      active = false;
    };
  }, []);

  if (!poster) return null;

  const isDark = theme === "dark";

  return (
    <TouchableOpacity
      activeOpacity={0.9}
      onPress={() => navigation.navigate("Subscriptions")}
      style={[
        styles.card,
        {
          backgroundColor: isDark ? "#1E293B" : "#2563EB",
          borderColor: isDark ? "#334155" : "#3B82F6",
        },
      ]}
    >
      <View style={styles.left}>
        <View style={styles.badgeRow}>
          <Ionicons name="diamond" size={14} color="#FCD34D" />
          <Text style={styles.badgeText}>{poster.badge_label || "FORMULES MALL"}</Text>
        </View>
        <Text style={styles.title} numberOfLines={2}>
          {poster.title || "Passez à Mall Plus ou Mall Premium"}
        </Text>
        <Text style={styles.subtitle} numberOfLines={2}>
          {poster.subtitle || "Plus d'annonces, aide IA illimitée, boosts mensuels et badge Boutique Pro."}
        </Text>
      </View>
      <View style={[styles.cta, { backgroundColor: isDark ? t.accent : "#FFFFFF" }]}>
        <Text style={[styles.ctaText, { color: isDark ? "#FFFFFF" : "#1D4ED8" }]}>Découvrir</Text>
        <Ionicons name="arrow-forward" size={14} color={isDark ? "#FFFFFF" : "#1D4ED8"} />
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 16,
    marginBottom: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  left: {
    flex: 1,
    gap: 4,
  },
  badgeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  badgeText: {
    color: "#FDE68A",
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.6,
  },
  title: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "800",
  },
  subtitle: {
    color: "rgba(255,255,255,0.88)",
    fontSize: 12,
    lineHeight: 16,
  },
  cta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
  },
  ctaText: {
    fontSize: 12,
    fontWeight: "800",
  },
});
