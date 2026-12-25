import React, { useCallback, useEffect, useRef } from "react";
import { Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as Notifications from "expo-notifications";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import {
  createNavigationContainerRef,
  DarkTheme,
  DefaultTheme,
  NavigationContainer,
  useNavigation,
} from "@react-navigation/native";
import { createNativeStackNavigator, type NativeStackNavigationProp } from "@react-navigation/native-stack";
import { fetchConversations } from "../api/messaging";
import { useAuth } from "../context/AuthContext";
import {
  configureAndroidNotificationChannels,
  parseNotificationLink,
} from "../lib/pushNotifications";
import { useTheme } from "../theme/ThemeContext";
import { AccountMenuScreen } from "../screens/AccountMenuScreen";
import { AdminModerationScreen } from "../screens/AdminModerationScreen";
import { AdminStatsScreen } from "../screens/AdminStatsScreen";
import { AuthScreen } from "../screens/AuthScreen";
import { BuyerAssistantScreen } from "../screens/BuyerAssistantScreen";
import { CartScreen } from "../screens/CartScreen";
import { CatalogScreen } from "../screens/CatalogScreen";
import { ChatThreadScreen } from "../screens/ChatThreadScreen";
import { CheckoutScreen } from "../screens/CheckoutScreen";
import { DisputesScreen } from "../screens/DisputesScreen";
import { FavoritesScreen } from "../screens/FavoritesScreen";
import { HelpAndTermsScreen } from "../screens/HelpAndTermsScreen";
import { HomeScreen } from "../screens/HomeScreen";
import { ListingFormScreen } from "../screens/ListingFormScreen";
import { MessagesListScreen } from "../screens/MessagesListScreen";
import { NegotiationsScreen } from "../screens/NegotiationsScreen";
import { NotificationsScreen } from "../screens/NotificationsScreen";
import { OrdersScreen } from "../screens/OrdersScreen";
import { ProductDetailScreen } from "../screens/ProductDetailScreen";
import { PublicProfileScreen } from "../screens/PublicProfileScreen";
import { SellerCatalogScreen } from "../screens/SellerCatalogScreen";
import { SellerDashboardScreen } from "../screens/SellerDashboardScreen";
import { SettingsScreen } from "../screens/SettingsScreen";
import { SignupAddressScreen } from "../screens/SignupAddressScreen";
import { SubscriptionsScreen } from "../screens/SubscriptionsScreen";
import type { MainTabParamList, RootStackParamList } from "./types";

const Tab = createBottomTabNavigator<MainTabParamList>();
const Stack = createNativeStackNavigator<RootStackParamList>();
const navigationRef = createNavigationContainerRef<RootStackParamList>();

function SellTabScreen() {
  const { isAuthenticated } = useAuth();
  const { t } = useTheme();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  if (!isAuthenticated) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: t.pageBg,
          alignItems: "center",
          justifyContent: "center",
          padding: 24,
          gap: 12,
        }}
      >
        <View
          style={{
            width: 56,
            height: 56,
            borderRadius: 28,
            backgroundColor: t.accentSoft,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Ionicons name="storefront-outline" size={28} color={t.accent} />
        </View>
        <Text style={{ color: t.textPrimary, fontSize: 18, fontWeight: "700", textAlign: "center" }}>
          Espace vendeur
        </Text>
        <Text style={{ color: t.textMuted, fontSize: 14, textAlign: "center", lineHeight: 20 }}>
          Connectez-vous pour consulter vos annonces publiées et en ajouter de nouvelles.
        </Text>
        <TouchableOpacity
          onPress={() => navigation.navigate("Auth", { initialTab: "login" })}
          style={{
            marginTop: 4,
            backgroundColor: t.accent,
            paddingHorizontal: 22,
            paddingVertical: 12,
            borderRadius: 12,
          }}
        >
          <Text style={{ color: "#FFFFFF", fontSize: 14, fontWeight: "700" }}>Se connecter</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return <SellerDashboardScreen />;
}

function MainTabs() {
  const { t } = useTheme();
  const { isAuthenticated } = useAuth();
  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerStyle: { backgroundColor: t.headerBg },
        headerTintColor: t.textPrimary,
        headerShadowVisible: false,
        tabBarStyle: {
          backgroundColor: t.tabBarBg,
          borderTopColor: t.border,
          height: 68,
          paddingBottom: 8,
          paddingTop: 6,
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: "600",
          marginTop: 2,
        },
        tabBarActiveTintColor: t.accent,
        tabBarInactiveTintColor: t.textSecondary,
        tabBarIcon: ({ focused, color }) => {
          const iconMap: Record<
            keyof MainTabParamList,
            { active: keyof typeof Ionicons.glyphMap; idle: keyof typeof Ionicons.glyphMap }
          > = {
            HomeTab: { active: "home", idle: "home-outline" },
            CatalogTab: { active: "grid", idle: "grid-outline" },
            SellTab: { active: "add-circle", idle: "add-circle-outline" },
            MessagesTab: { active: "chatbubbles", idle: "chatbubbles-outline" },
            AccountTab: { active: "person", idle: "person-outline" },
          };
          const chosen = iconMap[route.name];
          return (
            <View
              style={{
                width: 44,
                height: 30,
                borderRadius: 15,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: focused ? t.accentSoft : "transparent",
              }}
            >
              <Ionicons
                name={focused ? chosen.active : chosen.idle}
                size={21}
                color={color}
              />
            </View>
          );
        },
      })}
    >
      <Tab.Screen
        name="HomeTab"
        component={HomeScreen}
        options={{ title: "Accueil", headerShown: false }}
      />
      <Tab.Screen
        name="CatalogTab"
        component={CatalogScreen}
        options={{ title: "Catalogue" }}
      />
      <Tab.Screen
        name="SellTab"
        component={SellTabScreen}
        options={{ title: "Vendre" }}
        listeners={({ navigation }) => ({
          tabPress: (e) => {
            if (!isAuthenticated) {
              e.preventDefault();
              navigation.getParent()?.navigate("Auth", { initialTab: "login" });
            }
          },
        })}
      />
      <Tab.Screen
        name="MessagesTab"
        component={MessagesListScreen}
        options={{ title: "Messages" }}
      />
      <Tab.Screen
        name="AccountTab"
        component={AccountMenuScreen}
        options={{ title: "Compte" }}
      />
    </Tab.Navigator>
  );
}

export function AppNavigator() {
  const { theme, t } = useTheme();
  const { isAuthenticated } = useAuth();
  const handledResponseIdRef = useRef<string | null>(null);
  const pendingResponseRef = useRef<Notifications.NotificationResponse | null>(null);
  const baseTheme = theme === "dark" ? DarkTheme : DefaultTheme;
  const navTheme = {
    ...baseTheme,
    colors: {
      ...baseTheme.colors,
      background: t.pageBg,
      card: t.headerBg,
      text: t.textPrimary,
      border: t.border,
      primary: t.accent,
    },
  };

  const navigateFromNotification = useCallback(
    async (response: Notifications.NotificationResponse | null) => {
      if (!response) return;
      if (!navigationRef.isReady()) {
        pendingResponseRef.current = response;
        return;
      }
      const responseId = response.notification.request.identifier;
      if (handledResponseIdRef.current === responseId) return;
      handledResponseIdRef.current = responseId;

      const data = response.notification.request.content.data as { link_path?: string } | undefined;
      const parsed = parseNotificationLink(data?.link_path);

      if (!isAuthenticated && parsed.screen !== "ProductDetail") {
        navigationRef.navigate("Auth", { initialTab: "login" });
        return;
      }

      if (parsed.screen === "ProductDetail" && parsed.productId) {
        navigationRef.navigate("ProductDetail", { productId: parsed.productId });
      } else if (parsed.screen === "ChatThreadLookup" && parsed.conversationId) {
        try {
          const convs = await fetchConversations();
          const match = convs.find((c) => c.id === parsed.conversationId);
          if (match) {
            navigationRef.navigate("ChatThread", {
              conversationId: match.id,
              otherUsername: match.other_username,
              productTitle: match.product_title,
              otherPhoneNumber: match.other_phone_number,
            });
            return;
          }
        } catch {
          // Fall through to Messages tab
        }
        navigationRef.navigate("MainTabs");
      } else if (parsed.screen === "MessagesTab") {
        navigationRef.navigate("MainTabs");
      } else if (parsed.screen === "Orders") {
        navigationRef.navigate("Orders");
      } else if (parsed.screen === "SellerDashboard") {
        navigationRef.navigate("SellerDashboard", { initialSection: parsed.initialSection });
      } else if (parsed.screen === "Negotiations") {
        navigationRef.navigate("Negotiations");
      } else if (parsed.screen === "Disputes") {
        navigationRef.navigate("Disputes");
      } else if (parsed.screen === "Settings") {
        navigationRef.navigate("Settings");
      } else {
        navigationRef.navigate("Notifications");
      }
    },
    [isAuthenticated]
  );

  useEffect(() => {
    configureAndroidNotificationChannels().catch(() => {});
    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      navigateFromNotification(response).catch(() => {});
    });
    Notifications.getLastNotificationResponseAsync()
      .then((initialResponse) => {
        if (initialResponse) {
          navigateFromNotification(initialResponse).catch(() => {});
        }
      })
      .catch(() => {});
    return () => {
      sub.remove();
    };
  }, [navigateFromNotification]);

  return (
    <NavigationContainer
      ref={navigationRef}
      theme={navTheme}
      onReady={() => {
        if (pendingResponseRef.current) {
          const queued = pendingResponseRef.current;
          pendingResponseRef.current = null;
          navigateFromNotification(queued).catch(() => {});
        }
      }}
    >
      <Stack.Navigator
        screenOptions={{
          headerStyle: { backgroundColor: t.headerBg },
          headerTintColor: t.textPrimary,
          headerShadowVisible: false,
        }}
      >
        <Stack.Screen
          name="MainTabs"
          component={MainTabs}
          options={{ headerShown: false }}
        />
        <Stack.Screen name="ProductDetail" component={ProductDetailScreen} options={{ title: "Détail annonce" }} />
        <Stack.Screen name="Auth" component={AuthScreen} options={{ title: "Authentification" }} />
        <Stack.Screen name="SignupAddress" component={SignupAddressScreen} options={{ title: "Adresse de livraison" }} />
        <Stack.Screen name="Cart" component={CartScreen} options={{ title: "Mon panier" }} />
        <Stack.Screen name="Checkout" component={CheckoutScreen} options={{ title: "Validation commande" }} />
        <Stack.Screen name="Orders" component={OrdersScreen} options={{ title: "Mes commandes" }} />
        <Stack.Screen name="Disputes" component={DisputesScreen} options={{ title: "Centre des litiges" }} />
        <Stack.Screen name="Favorites" component={FavoritesScreen} options={{ title: "Mes favoris" }} />
        <Stack.Screen name="Negotiations" component={NegotiationsScreen} options={{ title: "Négociations" }} />
        <Stack.Screen name="Notifications" component={NotificationsScreen} options={{ title: "Notifications" }} />
        <Stack.Screen name="SellerDashboard" component={SellerDashboardScreen} options={{ title: "Espace vendeur" }} />
        <Stack.Screen name="ListingForm" component={ListingFormScreen} options={{ title: "Annonce" }} />
        <Stack.Screen name="PublicProfile" component={PublicProfileScreen} options={{ title: "Boutique vendeur" }} />
        <Stack.Screen name="SellerCatalog" component={SellerCatalogScreen} options={{ title: "Catalogue vendeur" }} />
        <Stack.Screen name="ChatThread" component={ChatThreadScreen} options={{ title: "Conversation" }} />
        <Stack.Screen name="Settings" component={SettingsScreen} options={{ title: "Paramètres" }} />
        <Stack.Screen name="BuyerAssistant" component={BuyerAssistantScreen} options={{ title: "Assistant d'achat" }} />
        <Stack.Screen name="AdminStats" component={AdminStatsScreen} options={{ title: "Admin · Pilotage" }} />
        <Stack.Screen name="AdminModeration" component={AdminModerationScreen} options={{ title: "Admin · Opérations" }} />
        <Stack.Screen name="HelpAndTerms" component={HelpAndTermsScreen} options={{ title: "Aide & Conditions" }} />
        <Stack.Screen name="Subscriptions" component={SubscriptionsScreen} options={{ title: "Abonnements" }} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}
