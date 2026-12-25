import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";

const extraConfig = Constants.expoConfig?.extra as { apiUrl?: string } | undefined;

const DEFAULT_API_BASE = (
  process.env.EXPO_PUBLIC_API_URL ||
  extraConfig?.apiUrl ||
  "https://mall-marketplace.ai.studio"
).replace(/\/+$/, "");

const REFRESH_STORAGE_KEY = "mall_refresh_token";
const API_URL_STORAGE_KEY = "mall_api_base_url";

let accessToken: string | null = null;
let refreshTokenCache: string | null = null;
let configuredBaseUrl: string = DEFAULT_API_BASE;
let refreshPromise: Promise<string | null> | null = null;

export async function initApiClient(): Promise<{ baseUrl: string; refresh: string | null }> {
  const [savedUrl, savedRefresh] = await Promise.all([
    AsyncStorage.getItem(API_URL_STORAGE_KEY).catch(() => null),
    AsyncStorage.getItem(REFRESH_STORAGE_KEY).catch(() => null),
  ]);
  if (__DEV__ && savedUrl) {
    configuredBaseUrl = savedUrl.replace(/\/+$/, "");
  }
  refreshTokenCache = savedRefresh;
  return { baseUrl: configuredBaseUrl, refresh: savedRefresh };
}

export function getApiBaseOrigin(): string {
  return configuredBaseUrl;
}

export function getApiV1Base(): string {
  return `${configuredBaseUrl}/api/v1`;
}

export function getWsBaseOrigin(): string {
  return configuredBaseUrl.replace(/^http:/i, "ws:").replace(/^https:/i, "wss:");
}

export async function setApiBaseOrigin(url: string): Promise<string> {
  const normalized = url.trim().replace(/\/+$/, "");
  if (normalized) {
    let parsed: URL;
    try {
      parsed = new URL(normalized);
    } catch {
      throw new Error("URL de serveur invalide.");
    }
    if (!__DEV__ && parsed.protocol !== "https:") {
      throw new Error("Seules les connexions HTTPS sont autorisées en production.");
    }
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      throw new Error("Protocole de serveur non pris en charge.");
    }
    configuredBaseUrl = parsed.origin;
    await AsyncStorage.setItem(API_URL_STORAGE_KEY, configuredBaseUrl);
  } else {
    configuredBaseUrl = DEFAULT_API_BASE;
    await AsyncStorage.removeItem(API_URL_STORAGE_KEY);
  }
  return configuredBaseUrl;
}

export function getAccessToken(): string | null {
  return accessToken;
}

export function getRefreshToken(): string | null {
  return refreshTokenCache;
}

export async function setSessionTokens(tokens: { access?: string | null; refresh?: string | null }) {
  if (tokens.access !== undefined) {
    accessToken = tokens.access;
  }
  if (tokens.refresh !== undefined) {
    refreshTokenCache = tokens.refresh;
    if (tokens.refresh) {
      await AsyncStorage.setItem(REFRESH_STORAGE_KEY, tokens.refresh).catch(() => {});
    } else {
      await AsyncStorage.removeItem(REFRESH_STORAGE_KEY).catch(() => {});
    }
  }
}

export async function clearSessionTokens() {
  accessToken = null;
  refreshTokenCache = null;
  await AsyncStorage.removeItem(REFRESH_STORAGE_KEY).catch(() => {});
}

async function refreshAccessToken(): Promise<string | null> {
  const refresh = refreshTokenCache || (await AsyncStorage.getItem(REFRESH_STORAGE_KEY).catch(() => null));
  if (!refresh) return null;

  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        const res = await fetch(`${getApiV1Base()}/accounts/login/refresh/`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ refresh }),
        });
        if (!res.ok) {
          await clearSessionTokens();
          return null;
        }
        const data = await res.json();
        await setSessionTokens({
          access: data.access || null,
          ...(data.refresh ? { refresh: data.refresh } : {}),
        });
        return accessToken;
      } catch {
        return null;
      } finally {
        refreshPromise = null;
      }
    })();
  }

  return refreshPromise;
}

function extractErrorMessage(payload: unknown, status: number): string {
  if (!payload || typeof payload !== "object") {
    return status >= 500
      ? "Le serveur ne répond pas correctement."
      : `Erreur réseau (${status}).`;
  }
  const obj = payload as Record<string, unknown>;
  if (typeof obj.detail === "string") return obj.detail;
  for (const [, val] of Object.entries(obj)) {
    if (Array.isArray(val) && typeof val[0] === "string") return val[0];
    if (typeof val === "string") return val;
  }
  return `Erreur (${status}).`;
}

export interface RequestOptions {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown;
  headers?: Record<string, string>;
  skipAuth?: boolean;
}

export async function request<T = unknown>(
  path: string,
  options: RequestOptions = {}
): Promise<T> {
  const { method = "GET", body, headers = {}, skipAuth = false } = options;
  const isFormData = typeof FormData !== "undefined" && body instanceof FormData;

  const buildHeaders = (token: string | null): Record<string, string> => {
    const out: Record<string, string> = { Accept: "application/json", ...headers };
    if (!isFormData && body !== undefined && !out["Content-Type"]) {
      out["Content-Type"] = "application/json";
    }
    if (!skipAuth && token) {
      out["Authorization"] = `Bearer ${token}`;
    }
    return out;
  };

  const url = `${getApiV1Base()}${path}`;
  const serializedBody =
    body === undefined ? undefined : isFormData ? (body as BodyInit) : JSON.stringify(body);

  let response = await fetch(url, {
    method,
    headers: buildHeaders(accessToken),
    body: serializedBody,
  });

  if (response.status === 401 && !skipAuth) {
    const renewed = await refreshAccessToken();
    if (renewed) {
      response = await fetch(url, {
        method,
        headers: buildHeaders(renewed),
        body: serializedBody,
      });
    }
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const contentType = (response.headers.get("content-type") || "").toLowerCase();
  const responseUrl = response.url || "";
  const text = await response.text();
  const trimmed = text.trim();
  const looksLikeHtml =
    contentType.includes("text/html") ||
    responseUrl.includes("__cookie_check") ||
    /^<!doctype html|^<html/i.test(trimmed);

  if (looksLikeHtml) {
    const message = responseUrl.includes("__cookie_check")
      ? "Le serveur de prévisualisation exige une session navigateur (cookie_check). Publiez l'application ou utilisez une URL backend publique."
      : "Le serveur backend a renvoyé une page HTML au lieu de données JSON. Vérifiez l'URL de l'API.";
    const err = new Error(message) as Error & {
      status?: number;
      data?: unknown;
      isHtmlResponse?: boolean;
    };
    err.status = response.status;
    err.isHtmlResponse = true;
    throw err;
  }

  let data: unknown = null;
  if (trimmed) {
    try {
      data = JSON.parse(trimmed);
    } catch {
      if (response.ok) {
        const err = new Error(
          "Réponse invalide du serveur backend (format JSON attendu)."
        ) as Error & { status?: number };
        err.status = response.status;
        throw err;
      }
      data = trimmed;
    }
  }

  if (!response.ok) {
    const err = new Error(extractErrorMessage(data, response.status)) as Error & {
      status?: number;
      data?: unknown;
    };
    err.status = response.status;
    err.data = data;
    throw err;
  }

  return data as T;
}

export function resolveBackendAssetUrl(pathOrUrl?: string | null): string | null {
  if (!pathOrUrl) return null;
  if (/^(https?:|data:|file:)/i.test(pathOrUrl)) return pathOrUrl;
  return `${getApiBaseOrigin()}${pathOrUrl.startsWith("/") ? "" : "/"}${pathOrUrl}`;
}
