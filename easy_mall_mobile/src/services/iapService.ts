import { Platform } from "react-native";

export interface StoreProductPrice {
  productId: string;
  localizedPrice: string | null;
  currency: string | null;
  available: boolean;
}

export interface NativePurchaseResult {
  ok: boolean;
  cancelled?: boolean;
  purchaseToken?: string;
  signedTransaction?: string;
  productId: string;
  errorMessage?: string;
}

/**
 * Passerelle de facturation boutique native :
 * - Android : Google Play Billing uniquement
 * - iOS : Achats intégrés Apple (StoreKit 2) uniquement
 *
 * Aucun SDK natif de paiement externe n'est utilisé dans l'application mobile.
 * Lorsque le module natif de boutique (react-native-iap / expo-iap) n'est pas
 * encore compilé dans le build de développement ou que les identifiants ne sont
 * pas encore configurés dans Play Console / App Store Connect, ce service retourne
 * proprement une indisponibilité afin d'afficher « Paiement bientôt disponible ».
 */
export function getNativeStoreChannel(): "google_play" | "apple_iap" {
  return Platform.OS === "ios" ? "apple_iap" : "google_play";
}

export function getStoreDisplayName(): string {
  return Platform.OS === "ios" ? "App Store" : "Google Play";
}

export function isNativeBillingModuleLinked(): boolean {
  // Retournera true dès que react-native-iap ou expo-iap est lié dans un build EAS/natif.
  return false;
}

export async function fetchStoreProductPrices(productIds: string[]): Promise<Record<string, StoreProductPrice>> {
  const map: Record<string, StoreProductPrice> = {};
  for (const id of productIds.filter(Boolean)) {
    map[id] = {
      productId: id,
      localizedPrice: null,
      currency: null,
      available: false,
    };
  }
  return map;
}

export async function startNativePurchase(productId: string): Promise<NativePurchaseResult> {
  if (!isNativeBillingModuleLinked()) {
    return {
      ok: false,
      productId,
      errorMessage: "Paiement bientôt disponible.",
    };
  }
  return {
    ok: false,
    productId,
    errorMessage: "Paiement bientôt disponible.",
  };
}

export async function triggerNativeRestorePurchases(): Promise<{ ok: boolean; errorMessage?: string }> {
  if (!isNativeBillingModuleLinked()) {
    // La synchronisation serveur Mall reste effectuée via /subscriptions/restore/.
    return { ok: true };
  }
  return { ok: true };
}
