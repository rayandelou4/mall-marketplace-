import { apiRequest } from "./apiClient";

let cachedAuthConfig = null;
let authConfigPromise = null;
let gsiLoadPromise = null;

export async function fetchAuthConfig() {
  if (cachedAuthConfig) return cachedAuthConfig;
  const fallbackConfig = () => {
    const envClientId = String(import.meta.env.VITE_GOOGLE_CLIENT_ID || "").trim();
    return {
      google_enabled: Boolean(envClientId),
      google_client_id: envClientId,
      google_ios_client_id: "",
      google_android_client_id: "",
      cloudinary_cloud_name: String(import.meta.env.VITE_CLOUDINARY_CLOUD_NAME || "f63hzbo5").trim(),
      cloudinary_upload_preset: String(import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET || "easy_mall_unsigned").trim(),
      email_provider: "demo",
      real_email_enabled: false,
    };
  };

  if (!authConfigPromise) {
    authConfigPromise = apiRequest("/accounts/auth-config/")
      .then((data) => {
        const envClientId = String(import.meta.env.VITE_GOOGLE_CLIENT_ID || "").trim();
        const clientId = data?.google_client_id || envClientId;
        cachedAuthConfig = {
          google_enabled: Boolean(data?.google_enabled ?? clientId),
          google_client_id: clientId,
          google_ios_client_id: data?.google_ios_client_id || "",
          google_android_client_id: data?.google_android_client_id || "",
          cloudinary_cloud_name: String(
            import.meta.env.VITE_CLOUDINARY_CLOUD_NAME || data?.cloudinary_cloud_name || "f63hzbo5"
          ).trim(),
          cloudinary_upload_preset: String(
            import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET || data?.cloudinary_upload_preset || "easy_mall_unsigned"
          ).trim(),
          email_provider: data?.email_provider || "demo",
          real_email_enabled: Boolean(data?.real_email_enabled),
        };
        return cachedAuthConfig;
      })
      .catch(fallbackConfig)
      .finally(() => {
        authConfigPromise = null;
      });
  }
  return authConfigPromise;
}

export function loadGoogleIdentityScript() {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Navigateur requis."));
  }
  if (window.google?.accounts?.id) {
    return Promise.resolve(window.google);
  }
  if (!gsiLoadPromise) {
    gsiLoadPromise = new Promise((resolve, reject) => {
      const existing = document.querySelector('script[data-mall-gsi="true"]');
      if (existing) {
        existing.addEventListener("load", () => resolve(window.google));
        existing.addEventListener("error", () =>
          reject(new Error("Impossible de charger Google Sign-In."))
        );
        return;
      }
      const script = document.createElement("script");
      script.src = "https://accounts.google.com/gsi/client";
      script.async = true;
      script.defer = true;
      script.dataset.mallGsi = "true";
      script.onload = () => {
        if (window.google?.accounts?.id) {
          resolve(window.google);
        } else {
          reject(new Error("Service Google Sign-In indisponible."));
        }
      };
      script.onerror = () => {
        gsiLoadPromise = null;
        reject(new Error("Impossible de charger le script Google Sign-In."));
      };
      document.head.appendChild(script);
    });
  }
  return gsiLoadPromise;
}
