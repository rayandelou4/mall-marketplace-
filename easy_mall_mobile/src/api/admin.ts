import { getAccessToken, getApiV1Base, request } from "../lib/apiClient";
import type {
  AdminAuditLog,
  AdminCategoryRecord,
  AdminOrderRecord,
  AdminProductRecord,
  AdminStats,
  AdminUserRecord,
  PlatformSettings,
} from "../types";

export function fetchAdminOverview() {
  return request<AdminStats>("/admin/overview/");
}

export function fetchAdminUsers(params: { search?: string; role?: string; status?: string } = {}) {
  const qs = new URLSearchParams();
  if (params.search) qs.set("search", params.search);
  if (params.role && params.role !== "all") qs.set("role", params.role);
  if (params.status && params.status !== "all") qs.set("status", params.status);
  const query = qs.toString();
  return request<AdminUserRecord[]>(`/admin/users/${query ? `?${query}` : ""}`);
}

export function updateAdminUserRole(
  userId: string,
  payload: { is_staff: boolean; reason: string }
) {
  return request<{ user: AdminUserRecord }>(`/admin/users/${userId}/role/`, {
    method: "POST",
    body: payload,
  });
}

export function revokeAdminUserSessions(userId: string, reason?: string) {
  return request<{ detail: string; user: AdminUserRecord }>(
    `/admin/users/${userId}/revoke-sessions/`,
    {
      method: "POST",
      body: { reason: reason || "Déconnexion de sécurité déclenchée depuis mobile" },
    }
  );
}

export function fetchAdminProducts(
  params: { search?: string; moderation?: string; item_type?: string } = {}
) {
  const qs = new URLSearchParams();
  if (params.search) qs.set("search", params.search);
  if (params.moderation && params.moderation !== "all") qs.set("moderation", params.moderation);
  if (params.item_type && params.item_type !== "all") qs.set("item_type", params.item_type);
  const query = qs.toString();
  return request<AdminProductRecord[]>(`/admin/products/${query ? `?${query}` : ""}`);
}

export function moderateAdminProduct(
  productId: string,
  payload: { action: "approve" | "reject" | "suspend" | "unsuspend"; reason?: string }
) {
  return request<AdminProductRecord>(`/admin/products/${productId}/moderate/`, {
    method: "POST",
    body: payload,
  });
}

export function fetchAdminCategories() {
  return request<AdminCategoryRecord[]>("/admin/categories/");
}

export function createAdminCategory(payload: { name: string; category_type: "product" | "service" }) {
  return request<AdminCategoryRecord>("/admin/categories/", {
    method: "POST",
    body: payload,
  });
}

export function deleteAdminCategory(categoryId: string) {
  return request<void>(`/admin/categories/${categoryId}/`, {
    method: "DELETE",
  });
}

export function fetchAdminOrders(params: { search?: string; status?: string } = {}) {
  const qs = new URLSearchParams();
  if (params.search) qs.set("search", params.search);
  if (params.status && params.status !== "all") qs.set("status", params.status);
  const query = qs.toString();
  return request<AdminOrderRecord[]>(`/admin/orders/${query ? `?${query}` : ""}`);
}

export function moderateAdminOrder(
  orderId: string,
  payload: {
    action: "mark_paid" | "mark_shipped" | "mark_delivered" | "cancel" | "refund";
    reason?: string;
  }
) {
  return request<AdminOrderRecord>(`/admin/orders/${orderId}/moderate/`, {
    method: "POST",
    body: payload,
  });
}

export function fetchAdminSettings() {
  return request<PlatformSettings>("/admin/settings/");
}

export function updateAdminSettings(payload: Partial<PlatformSettings> & { reason?: string }) {
  return request<PlatformSettings>("/admin/settings/", {
    method: "PATCH",
    body: payload,
  });
}

export function fetchAdminAuditLogs(
  params: { search?: string; target_type?: string; limit?: number } = {}
) {
  const qs = new URLSearchParams();
  if (params.search) qs.set("search", params.search);
  if (params.target_type && params.target_type !== "all") qs.set("target_type", params.target_type);
  if (params.limit) qs.set("limit", String(params.limit));
  const query = qs.toString();
  return request<AdminAuditLog[]>(`/admin/audit-logs/${query ? `?${query}` : ""}`);
}

export async function fetchAuthorizedDocumentPreview(
  documentId: string
): Promise<{ contentType: string; dataUri: string | null; byteLength: number }> {
  const token = getAccessToken();
  const res = await fetch(
    `${getApiV1Base()}/seller-verification/documents/${documentId}/download/`,
    {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    }
  );
  if (!res.ok) {
    throw new Error(`Impossible de charger le justificatif (${res.status}).`);
  }
  const contentType = res.headers.get("content-type") || "application/octet-stream";
  const blob = await res.blob();
  const byteLength = blob.size || 0;

  if (!contentType.startsWith("image/") || typeof FileReader === "undefined") {
    return { contentType, dataUri: null, byteLength };
  }

  const dataUri = await new Promise<string | null>((resolve) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(typeof reader.result === "string" ? reader.result : null);
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(blob);
  });

  return { contentType, dataUri, byteLength };
}
