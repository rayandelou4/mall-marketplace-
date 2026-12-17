import React from "react";
import { Ionicons } from "@expo/vector-icons";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { DarkTheme, DefaultTheme, NavigationContainer } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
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
import type { MainTabParamList, RootStackParamList } from "./types";

const Tab = createBottomTabNavigator<MainTabParamList>();
const Stack = createNativeStackNavigator<RootStackParamList>();

function MainTabs() {
  const { t } = useTheme();
  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerStyle: { backgroundColor: t.headerBg },
        headerTintColor: t.textPrimary,
        headerShadowVisible: false,
        tabBarStyle: {
          backgroundColor: t.tabBarBg,
          borderTopColor: t.border,
          height: 62,
          paddingBottom: 8,
          paddingTop: 6,
        },
        tabBarActiveTintColor: t.accent,
        tabBarInactiveTintColor: t.textMuted,
        tabBarIcon: ({ color, size }) => {
          const iconMap: Record<keyof MainTabParamList, keyof typeof Ionicons.glyphMap> = {
            HomeTab: "home-outline",
            CatalogTab: "grid-outline",
            SellTab: "add-circle-outline",
            MessagesTab: "chatbubbles-outline",
            AccountTab: "person-outline",
          };
          return <Ionicons name={iconMap[route.name]} size={size} color={color} />;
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
        component={ListingFormScreen}
        options={{ title: "Vendre" }}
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

  return (
    <NavigationContainer theme={navTheme}>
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
      </Stack.Navigator>
    </NavigationContainer>
  );
}
