import React, { useCallback, useEffect, useState } from "react";
import {
  Alert,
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
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import type { CompositeNavigationProp } from "@react-navigation/native";
import type { BottomTabNavigationProp } from "@react-navigation/bottom-tabs";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { fetchConversations, hideConversation } from "../api/messaging";
import {
  EmptyState,
  ErrorBanner,
  LoadingState,
  PrimaryButton,
  SectionHeader,
} from "../components/FormControls";
import { useAuth } from "../context/AuthContext";
import { formatDateTime } from "../lib/format";
import { useTheme } from "../theme/ThemeContext";
import type { MainTabParamList, RootStackParamList } from "../navigation/types";
import type { Conversation } from "../types";

type MsgNav = CompositeNavigationProp<
  BottomTabNavigationProp<MainTabParamList, "MessagesTab">,
  NativeStackNavigationProp<RootStackParamList>
>;

export function MessagesListScreen() {
  const { t } = useTheme();
  const { isAuthenticated } = useAuth();
  const navigation = useNavigation<MsgNav>();

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!isAuthenticated) {
      setConversations([]);
      setLoading(false);
      setRefreshing(false);
      return;
    }
    setError(null);
    try {
      const list = await fetchConversations();
      setConversations(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Chargement impossible.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [isAuthenticated]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  useEffect(() => {
    load();
  }, [load]);

  if (!isAuthenticated) {
    return (
      <View style={{ flex: 1, backgroundColor: t.pageBg, padding: 16, justifyContent: "center" }}>
        <EmptyState
          icon="chatbubbles-outline"
          title="Messagerie en temps réel"
          subtitle="Connectez-vous pour discuter directement avec les vendeurs et acheteurs."
          actionLabel="Se connecter"
          onAction={() => navigation.navigate("Auth", { initialTab: "login" })}
        />
      </View>
    );
  }

  const filtered = conversations.filter((c) => {
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return (
      c.other_username.toLowerCase().includes(q) ||
      (c.product_title || "").toLowerCase().includes(q) ||
      (c.last_message?.content || "").toLowerCase().includes(q)
    );
  });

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
      <SectionHeader eyebrow="Messagerie" title="Conversations" />

      <View style={[styles.searchBox, { backgroundColor: t.cardBg, borderColor: t.borderStrong }]}>
        <Ionicons name="search" size={18} color={t.textMuted} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Rechercher un contact ou une annonce..."
          placeholderTextColor={t.textMuted}
          style={[styles.searchInput, { color: t.textPrimary }]}
        />
        {search ? (
          <TouchableOpacity
            onPress={() => setSearch("")}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Ionicons name="close-circle" size={18} color={t.textMuted} />
          </TouchableOpacity>
        ) : null}
      </View>

      <ErrorBanner message={error} />

      {loading ? (
        <LoadingState />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon="chatbubble-ellipses-outline"
          title="Aucune conversation"
          subtitle="Contactez un vendeur depuis une annonce pour démarrer un échange."
        />
      ) : (
        filtered.map((conv) => (
          <TouchableOpacity
            key={conv.id}
            onPress={() =>
              navigation.navigate("ChatThread", {
                conversationId: conv.id,
                otherUsername: conv.other_username,
                productTitle: conv.product_title,
                otherPhoneNumber: conv.other_phone_number,
              })
            }
            onLongPress={() => {
              Alert.alert("Masquer la conversation", `Masquer les échanges avec @${conv.other_username} ?`, [
                { text: "Annuler", style: "cancel" },
                {
                  text: "Masquer",
                  style: "destructive",
                  onPress: async () => {
                    await hideConversation(conv.id);
                    setConversations((prev) => prev.filter((x) => x.id !== conv.id));
                  },
                },
              ]);
            }}
            style={[styles.convCard, { backgroundColor: t.cardBg, borderColor: t.border }]}
          >
            {conv.other_avatar_url ? (
              <Image source={{ uri: conv.other_avatar_url }} style={styles.avatar} />
            ) : (
              <View style={[styles.avatar, { backgroundColor: t.accentSoft, alignItems: "center", justifyContent: "center" }]}>
                <Text style={{ color: t.accent, fontWeight: "800", fontSize: 16 }}>
                  {conv.other_username[0]?.toUpperCase()}
                </Text>
              </View>
            )}

            <View style={{ flex: 1 }}>
              <View style={styles.rowBetween}>
                <Text style={{ color: t.textPrimary, fontWeight: "800", fontSize: 15 }}>
                  @{conv.other_username}
                </Text>
                <Text style={{ color: t.textMuted, fontSize: 11 }}>
                  {formatDateTime(conv.last_message?.created_at || conv.updated_at)}
                </Text>
              </View>
              {conv.product_title ? (
                <Text style={{ color: t.accent, fontSize: 12, fontWeight: "600", marginTop: 1 }} numberOfLines={1}>
                  {conv.product_title}
                </Text>
              ) : null}
              <View style={[styles.rowBetween, { marginTop: 4 }]}>
                <Text style={{ color: t.textSecondary, fontSize: 13, flex: 1 }} numberOfLines={1}>
                  {conv.last_message?.content || "Nouvelle conversation"}
                </Text>
                {conv.unread_count > 0 ? (
                  <View style={[styles.unreadBadge, { backgroundColor: t.accent }]}>
                    <Text style={{ color: "#FFF", fontSize: 11, fontWeight: "800" }}>
                      {conv.unread_count}
                    </Text>
                  </View>
                ) : null}
              </View>
            </View>
          </TouchableOpacity>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    gap: 8,
    marginBottom: 14,
  },
  searchInput: { flex: 1, fontSize: 14 },
  convCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 13,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 10,
  },
  avatar: { width: 48, height: 48, borderRadius: 24 },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  unreadBadge: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 6,
    alignItems: "center",
    justifyContent: "center",
  },
});
