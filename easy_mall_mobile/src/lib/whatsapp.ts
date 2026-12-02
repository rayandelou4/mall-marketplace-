import { Linking } from "react-native";

export function createWhatsAppUrl(phoneNumber?: string | null, message = ""): string | null {
  let digits = String(phoneNumber || "").replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.length < 8 || digits.length > 15) return null;

  const text = message ? `?text=${encodeURIComponent(message)}` : "";
  return `https://wa.me/${digits}${text}`;
}

export async function openWhatsApp(phoneNumber?: string | null, message = ""): Promise<boolean> {
  const url = createWhatsAppUrl(phoneNumber, message);
  if (!url) return false;
  const supported = await Linking.canOpenURL(url).catch(() => false);
  if (!supported) {
    await Linking.openURL(url).catch(() => {});
    return true;
  }
  await Linking.openURL(url);
  return true;
}
