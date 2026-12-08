import { getApiBaseOrigin } from "./apiClient";

const CLOUDINARY_CLOUD = process.env.EXPO_PUBLIC_CLOUDINARY_CLOUD_NAME || "f63hzbo5";
const CLOUDINARY_UPLOAD_PRESET = process.env.EXPO_PUBLIC_CLOUDINARY_UPLOAD_PRESET || "easy_mall_unsigned";

export interface PickedImageAsset {
  uri: string;
  fileName?: string | null;
  mimeType?: string | null;
  base64?: string | null;
}

export async function uploadImageAsset(asset: PickedImageAsset): Promise<string> {
  if (!asset?.uri) {
    throw new Error("Aucune image sélectionnée.");
  }

  const filename = asset.fileName || `mall-${Date.now()}.jpg`;
  const mimeType = asset.mimeType || "image/jpeg";

  try {
    const formData = new FormData();
    formData.append("file", {
      uri: asset.uri,
      name: filename,
      type: mimeType,
    } as unknown as Blob);
    formData.append("upload_preset", CLOUDINARY_UPLOAD_PRESET);
    formData.append("cloud_name", CLOUDINARY_CLOUD);

    const response = await fetch(
      `https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD}/image/upload`,
      {
        method: "POST",
        body: formData,
      }
    );
    const data = await response.json().catch(() => ({}));
    if (response.ok && data.secure_url) {
      return data.secure_url as string;
    }
  } catch {
    // Fall back to embedded data URI if Cloudinary upload fails in offline/sandbox mode
  }

  if (asset.base64) {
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
