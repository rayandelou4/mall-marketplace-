import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { registerPushToken, unregisterPushToken } from "../api/notifications";

const PUSH_TOKEN_STORAGE_KEY = "mall_expo_push_token";

// Display notifications cleanly even when the app is open in the foreground.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
  }),
});

export type PushRegistrationStatus =
  | "registered"
  | "denied"
  | "unsupported_device"
  | "missing_project_id"
  | "web"
  | "error";

export interface PushRegistrationResult {
  status: PushRegistrationStatus;
  token?: string;
  message: string;
}

export interface ParsedNotificationRoute {
  screen:
    | "Notifications"
    | "Orders"
    | "SellerDashboard"
    | "Negotiations"
    | "Disputes"
    | "Settings"
    | "ProductDetail"
    | "MessagesTab"
    | "ChatThreadLookup";
  productId?: string;
  conversationId?: string;
  initialSection?: string;
}

export async function configureAndroidNotificationChannels(): Promise<void> {
  if (Platform.OS !== "android") return;

  await Promise.all([
    Notifications.setNotificationChannelAsync("default", {
      name: "Alertes générales",
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 200, 120, 200],
      lightColor: "#362EBF",
    }),
    Notifications.setNotificationChannelAsync("messages", {
      name: "Messages",
      description: "Nouveaux messages de vendeurs et d'acheteurs",
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 180, 100, 180],
      lightColor: "#362EBF",
    }),
    Notifications.setNotificationChannelAsync("orders", {
      name: "Commandes et livraisons",
      description: "Nouvelles ventes, expéditions, réceptions et litiges",
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 150, 250],
      lightColor: "#059669",
    }),
    Notifications.setNotificationChannelAsync("alerts", {
      name: "Offres et baisses de prix",
      description: "Négociations, contre-offres et alertes de prix",
      importance: Notifications.AndroidImportance.DEFAULT,
      lightColor: "#D97706",
    }),
  ]).catch(() => {});
}

function resolveEasProjectId(): string | undefined {
  const fromExtra = (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)
    ?.eas?.projectId;
  const fromEasConfig = (Constants as unknown as { easConfig?: { projectId?: string } }).easConfig
    ?.projectId;
  const fromEnv = process.env.EXPO_PUBLIC_EAS_PROJECT_ID;
  const candidate = String(fromExtra || fromEasConfig || fromEnv || "").trim();
  return candidate || undefined;
}

export async function getStoredPushToken(): Promise<string | null> {
  return AsyncStorage.getItem(PUSH_TOKEN_STORAGE_KEY).catch(() => null);
}

export async function registerDeviceForPushNotifications(): Promise<PushRegistrationResult> {
  if (Platform.OS === "web") {
    return {
      status: "web",
      message: "Les notifications push Expo sont disponibles sur Android et iOS.",
    };
  }

  await configureAndroidNotificationChannels();

  if (!Device.isDevice) {
    return {
      status: "unsupported_device",
      message: "Testez sur un téléphone physique pour recevoir les notifications push.",
    };
  }

  const existing = await Notifications.getPermissionsAsync();
  let finalStatus = existing.status;

  if (finalStatus !== "granted") {
    const requested = await Notifications.requestPermissionsAsync();
    finalStatus = requested.status;
  }

  if (finalStatus !== "granted") {
    return {
      status: "denied",
      message:
        "Autorisation refusée. Activez les notifications dans les réglages de votre téléphone.",
    };
  }

  try {
    const projectId = resolveEasProjectId();
    const tokenRes = projectId
      ? await Notifications.getExpoPushTokenAsync({ projectId })
      : await Notifications.getExpoPushTokenAsync();
    const token = tokenRes?.data;
    if (!token) {
      return {
        status: "error",
        message: "Impossible de récupérer le jeton de notification Expo.",
      };
    }

    const deviceName = Device.modelName || Device.deviceName || `${Platform.OS.toUpperCase()} Mobile`;
    await registerPushToken({
      token,
      platform: Platform.OS,
      device_name: deviceName,
    });
    await AsyncStorage.setItem(PUSH_TOKEN_STORAGE_KEY, token).catch(() => {});

    return {
      status: "registered",
      token,
      message: "Notifications push activées sur cet appareil.",
    };
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : "";
    if (/projectId|EAS/i.test(rawMsg)) {
      return {
        status: "missing_project_id",
        message:
          "Ajoutez votre identifiant de projet Expo (EXPO_PUBLIC_EAS_PROJECT_ID) pour activer les push dans ce build.",
      };
    }
    return {
      status: "error",
      message: rawMsg || "Erreur lors de l'activation des notifications push.",
    };
  }
}

export async function unregisterDevicePushToken(): Promise<void> {
  if (Platform.OS === "web") return;
  const savedToken = await getStoredPushToken();
  if (!savedToken) return;
  try {
    await unregisterPushToken(savedToken);
  } catch {
    // Non-blocking during logout or account deletion
  } finally {
    await AsyncStorage.removeItem(PUSH_TOKEN_STORAGE_KEY).catch(() => {});
  }
}

export function parseNotificationLink(linkPath?: string | null): ParsedNotificationRoute {
  const path = String(linkPath || "").trim();
  if (!path) return { screen: "Notifications" };

  if (path.startsWith("/messages/")) {
    const conversationId = path.slice("/messages/".length).split(/[/?#]/)[0];
    if (conversationId) {
      return { screen: "ChatThreadLookup", conversationId };
    }
    return { screen: "MessagesTab" };
  }
  if (path === "/messages") return { screen: "MessagesTab" };

  if (path.startsWith("/produit/")) {
    const productId = path.slice("/produit/".length).split(/[/?#]/)[0];
    if (productId) {
      return { screen: "ProductDetail", productId };
    }
  }

  if (path.startsWith("/mes-commandes")) return { screen: "Orders" };
  if (path.startsWith("/vendeur")) {
    return {
      screen: "SellerDashboard",
      initialSection: path.includes("section=sales") ? "sales" : undefined,
    };
  }
  if (path.startsWith("/negociations")) return { screen: "Negotiations" };
  if (path.startsWith("/litiges")) return { screen: "Disputes" };
  if (path.startsWith("/parametres")) return { screen: "Settings" };

  return { screen: "Notifications" };
}
