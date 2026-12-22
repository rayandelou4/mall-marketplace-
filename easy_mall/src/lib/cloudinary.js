import { API_BASE_URL, getAccessToken } from "./apiClient";
import { fetchAuthConfig } from "./googleAuth";

const DEFAULT_CLOUDINARY_CLOUD = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME || "f63hzbo5";
const DEFAULT_CLOUDINARY_UPLOAD_PRESET =
  import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET || "easy_mall_unsigned";
const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;
const MAX_IMAGE_EDGE = 1600;

const SUPPORTED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/avif",
  "image/heic",
  "image/heif",
]);

const SUPPORTED_EXTENSIONS = [".jpg", ".jpeg", ".png", ".webp", ".avif", ".heic", ".heif"];

async function decodeImage(file) {
  if (typeof createImageBitmap === "function") {
    return createImageBitmap(file);
  }

  const url = URL.createObjectURL(file);
  const image = new Image();
  try {
    await new Promise((resolve, reject) => {
      image.onload = resolve;
      image.onerror = reject;
      image.src = url;
    });
    return {
      source: image,
      width: image.naturalWidth,
      height: image.naturalHeight,
      close: () => URL.revokeObjectURL(url),
    };
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
}

function isHeicLike(file) {
  const mime = String(file?.type || "").toLowerCase();
  const name = String(file?.name || "").toLowerCase();
  return (
    mime === "image/heic" ||
    mime === "image/heif" ||
    name.endsWith(".heic") ||
    name.endsWith(".heif")
  );
}

function isSupportedImageFile(file) {
  const mime = String(file?.type || "").toLowerCase();
  if (mime && SUPPORTED_MIME_TYPES.has(mime)) return true;
  const name = String(file?.name || "").toLowerCase();
  return SUPPORTED_EXTENSIONS.some((ext) => name.endsWith(ext));
}

async function prepareImage(file) {
  if (!isSupportedImageFile(file)) {
    throw new Error("Choisissez une image JPEG, PNG, WebP, AVIF ou HEIC.");
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error("Chaque photo doit peser moins de 20 Mo.");
  }

  let bitmap;
  try {
    bitmap = await decodeImage(file);
  } catch {
    if (isHeicLike(file)) {
      return file;
    }
    throw new Error("Cette image ne peut pas être décodée sur cet appareil.");
  }

  try {
    const scale = Math.min(1, MAX_IMAGE_EDGE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) {
      return file;
    }
    context.drawImage(bitmap.source || bitmap, 0, 0, canvas.width, canvas.height);

    const compressed = await new Promise((resolve) => {
      canvas.toBlob(resolve, "image/webp", 0.82);
    });
    if (!compressed || compressed.size >= file.size) return file;

    const extension = compressed.type === "image/webp" ? "webp" : "jpg";
    return new File([compressed], `mall-listing.${extension}`, {
      type: compressed.type,
      lastModified: Date.now(),
    });
  } finally {
    bitmap.close?.();
  }
}

async function resolveCloudinaryConfig() {
  if (import.meta.env.VITE_CLOUDINARY_CLOUD_NAME && import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET) {
    return {
      cloudName: import.meta.env.VITE_CLOUDINARY_CLOUD_NAME,
      uploadPreset: import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET,
    };
  }
  try {
    const cfg = await fetchAuthConfig();
    return {
      cloudName: cfg?.cloudinary_cloud_name || DEFAULT_CLOUDINARY_CLOUD,
      uploadPreset: cfg?.cloudinary_upload_preset || DEFAULT_CLOUDINARY_UPLOAD_PRESET,
    };
  } catch {
    return {
      cloudName: DEFAULT_CLOUDINARY_CLOUD,
      uploadPreset: DEFAULT_CLOUDINARY_UPLOAD_PRESET,
    };
  }
}

async function uploadToServerFallback(file, purpose) {
  const token = getAccessToken();
  const query = !token && purpose === "signup_avatar" ? "?purpose=signup_avatar" : "";
  const formData = new FormData();
  formData.append("file", file);

  const response = await fetch(`${API_BASE_URL}/media/upload/${query}`, {
    method: "POST",
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    body: formData,
    signal: AbortSignal.timeout(20_000),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data?.url) {
    throw new Error(data?.detail || "Le téléchargement de l'image a échoué.");
  }
  return data.url;
}

function cloudinaryUrl(url, width) {
  if (!url) return url;

  try {
    const imageUrl = new URL(url);
    if (imageUrl.hostname !== "res.cloudinary.com") return null;

    const uploadPath = "/image/upload/";
    if (!imageUrl.pathname.includes(uploadPath)) return null;

    imageUrl.pathname = imageUrl.pathname.replace(
      uploadPath,
      `${uploadPath}f_auto,q_auto,w_${width},c_limit/`
    );
    return imageUrl.toString();
  } catch {
    return null;
  }
}

export function optimizedImageUrl(url, width) {
  return cloudinaryUrl(url, width) || url;
}

export function optimizedImageSrcSet(url, widths) {
  if (!url || !Array.isArray(widths)) return undefined;
  const entries = widths
    .map((width) => {
      const optimized = cloudinaryUrl(url, width);
      return optimized ? `${optimized} ${width}w` : null;
    })
    .filter(Boolean);
  return entries.length ? entries.join(", ") : undefined;
}

export async function uploadToCloudinary(file, options = {}) {
  if (!file) {
    throw new Error("Aucun fichier sélectionné.");
  }

  const optimizedFile = await prepareImage(file);
  const { cloudName, uploadPreset } = await resolveCloudinaryConfig();

  let cloudinaryError = null;
  if (cloudName && uploadPreset) {
    try {
      const formData = new FormData();
      formData.append("file", optimizedFile);
      formData.append("upload_preset", uploadPreset);
      formData.append("cloud_name", cloudName);

      const response = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, {
        method: "POST",
        body: formData,
        signal: AbortSignal.timeout(20_000),
      });

      const data = await response.json().catch(() => ({}));
      if (response.ok && data.secure_url) {
        return data.secure_url;
      }
      cloudinaryError = data.error?.message || "Le téléchargement Cloudinary a échoué.";
    } catch (err) {
      cloudinaryError = err?.message || "Cloudinary inaccessible.";
    }
  }

  try {
    return await uploadToServerFallback(optimizedFile, options?.purpose);
  } catch (fallbackErr) {
    throw new Error(fallbackErr?.message || cloudinaryError || "Le téléchargement de l'image a échoué.");
  }
}
