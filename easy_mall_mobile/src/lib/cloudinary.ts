import Constants from "expo-constants";
import { fetchAuthConfigApi } from "../api/auth";
import { getAccessToken, getApiBaseOrigin, getApiV1Base } from "./apiClient";

const extraConfig = Constants.expoConfig?.extra as
  | { cloudinaryCloudName?: string; cloudinaryUploadPreset?: string }
  | undefined;

const ENV_CLOUDINARY_CLOUD =
  process.env.EXPO_PUBLIC_CLOUDINARY_CLOUD_NAME || extraConfig?.cloudinaryCloudName || "";
const ENV_CLOUDINARY_UPLOAD_PRESET =
  process.env.EXPO_PUBLIC_CLOUDINARY_UPLOAD_PRESET || extraConfig?.cloudinaryUploadPreset || "";

const DEFAULT_CLOUDINARY_CLOUD = ENV_CLOUDINARY_CLOUD || "f63hzbo5";
const DEFAULT_CLOUDINARY_UPLOAD_PRESET = ENV_CLOUDINARY_UPLOAD_PRESET || "easy_mall_unsigned";

let cachedMediaCfg: { cloudName: string; uploadPreset: string } | null = null;

async function resolveCloudinaryConfig(): Promise<{ cloudName: string; uploadPreset: string }> {
  if (ENV_CLOUDINARY_CLOUD && ENV_CLOUDINARY_UPLOAD_PRESET) {
    return {
      cloudName: ENV_CLOUDINARY_CLOUD,
      uploadPreset: ENV_CLOUDINARY_UPLOAD_PRESET,
    };
  }
  if (cachedMediaCfg) return cachedMediaCfg;
  try {
    const cfg = await fetchAuthConfigApi();
    cachedMediaCfg = {
      cloudName: cfg?.cloudinary_cloud_name || DEFAULT_CLOUDINARY_CLOUD,
      uploadPreset: cfg?.cloudinary_upload_preset || DEFAULT_CLOUDINARY_UPLOAD_PRESET,
    };
    return cachedMediaCfg;
  } catch {
    return {
      cloudName: DEFAULT_CLOUDINARY_CLOUD,
      uploadPreset: DEFAULT_CLOUDINARY_UPLOAD_PRESET,
    };
  }
}

export interface PickedImageAsset {
  uri: string;
  fileName?: string | null;
  mimeType?: string | null;
  base64?: string | null;
}

export async function uploadImageAsset(
  asset: PickedImageAsset,
  options?: { purpose?: "signup_avatar" }
): Promise<string> {
  if (!asset?.uri) {
    throw new Error("Aucune image sélectionnée.");
  }

  const filename = asset.fileName || `mall-${Date.now()}.jpg`;
  const mimeType = asset.mimeType || "image/jpeg";
  const { cloudName, uploadPreset } = await resolveCloudinaryConfig();

  if (cloudName && uploadPreset) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20_000);
    try {
      const formData = new FormData();
      formData.append("file", {
        uri: asset.uri,
        name: filename,
        type: mimeType,
      } as unknown as Blob);
      formData.append("upload_preset", uploadPreset);
      formData.append("cloud_name", cloudName);

      const response = await fetch(
        `https://api.cloudinary.com/v1_1/${cloudName}/image/upload`,
        {
          method: "POST",
          body: formData,
          signal: controller.signal,
        }
      );
      const data = await response.json().catch(() => ({}));
      if (response.ok && data.secure_url) {
        return data.secure_url as string;
      }
    } catch {
      // Fall through to backend media upload fallback
    } finally {
      clearTimeout(timer);
    }
  }

  const token = getAccessToken();
  const query = !token && options?.purpose === "signup_avatar" ? "?purpose=signup_avatar" : "";
  const serverController = new AbortController();
  const serverTimer = setTimeout(() => serverController.abort(), 20_000);
  try {
    const formData = new FormData();
    formData.append("file", {
      uri: asset.uri,
      name: filename,
      type: mimeType,
    } as unknown as Blob);

    const headers: Record<string, string> = {};
    if (token) headers.Authorization = `Bearer ${token}`;

    const res = await fetch(`${getApiV1Base()}/media/upload/${query}`, {
      method: "POST",
      headers,
      body: formData,
      signal: serverController.signal,
    });
    const payload = await res.json().catch(() => ({}));
    if (res.ok && payload?.url) {
      return payload.url as string;
    }
  } catch {
    // Final safe fallback below for tiny inline avatars/images in offline preview
  } finally {
    clearTimeout(serverTimer);
  }

  if (asset.base64 && asset.base64.length <= 1_800_000) {
    return `data:${mimeType};base64,${asset.base64}`;
  }

  throw new Error("Le téléchargement de l'image a échoué.");
}

export function optimizedImageUrl(url?: string | null, width = 640): string | undefined {
  if (!url) return undefined;
  try {
    if (url.startsWith("/")) {
      return `${getApiBaseOrigin()}${url}`;
    }
    if (!url.startsWith("http")) return url;
    const parsed = new URL(url);
    if (parsed.hostname !== "res.cloudinary.com") return url;
    const uploadPath = "/image/upload/";
    if (!parsed.pathname.includes(uploadPath)) return url;
    parsed.pathname = parsed.pathname.replace(
      uploadPath,
      `${uploadPath}f_auto,q_auto,w_${width},c_limit/`
    );
    return parsed.toString();
  } catch {
    return url;
  }
}
