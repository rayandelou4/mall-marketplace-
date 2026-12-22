import { apiRequest } from "../../lib/apiClient";

export function fetchAdminOverview() {
  return apiRequest("/admin/overview/");
}

export function fetchAdminUsers({ search = "", role = "all", status = "all" } = {}) {
  const params = new URLSearchParams();
  if (search) params.set("search", search);
  if (role && role !== "all") params.set("role", role);
  if (status && status !== "all") params.set("status", status);
  const qs = params.toString();
  return apiRequest(`/admin/users/${qs ? `?${qs}` : ""}`);
}

export function updateAdminUserRole(userId, payload) {
  return apiRequest(`/admin/users/${userId}/role/`, { method: "POST", body: payload });
}

export function revokeAdminUserSessions(userId, payload = {}) {
  return apiRequest(`/admin/users/${userId}/revoke-sessions/`, { method: "POST", body: payload });
}

export function fetchAdminProducts({ search = "", moderation = "all", item_type = "all" } = {}) {
  const params = new URLSearchParams();
  if (search) params.set("search", search);
  if (moderation && moderation !== "all") params.set("moderation", moderation);
  if (item_type && item_type !== "all") params.set("item_type", item_type);
  const qs = params.toString();
  return apiRequest(`/admin/products/${qs ? `?${qs}` : ""}`);
}

export function moderateAdminProduct(productId, payload) {
  return apiRequest(`/admin/products/${productId}/moderate/`, { method: "POST", body: payload });
}

export function fetchAdminCategories() {
  return apiRequest("/admin/categories/");
}

export function createAdminCategory(payload) {
  return apiRequest("/admin/categories/", { method: "POST", body: payload });
}

export function updateAdminCategory(categoryId, payload) {
  return apiRequest(`/admin/categories/${categoryId}/`, { method: "PATCH", body: payload });
}

export function deleteAdminCategory(categoryId) {
  return apiRequest(`/admin/categories/${categoryId}/`, { method: "DELETE" });
}

export function fetchAdminOrders({ search = "", status = "all" } = {}) {
  const params = new URLSearchParams();
  if (search) params.set("search", search);
  if (status && status !== "all") params.set("status", status);
  const qs = params.toString();
  return apiRequest(`/admin/orders/${qs ? `?${qs}` : ""}`);
}

export function moderateAdminOrder(orderId, payload) {
  return apiRequest(`/admin/orders/${orderId}/moderate/`, { method: "POST", body: payload });
}

export function fetchAdminSettings() {
  return apiRequest("/admin/settings/");
}

export function updateAdminSettings(payload) {
  return apiRequest("/admin/settings/", { method: "PATCH", body: payload });
}

export function fetchAdminAuditLogs({ search = "", target_type = "all", limit = 100 } = {}) {
  const params = new URLSearchParams();
  if (search) params.set("search", search);
  if (target_type && target_type !== "all") params.set("target_type", target_type);
  if (limit) params.set("limit", String(limit));
  const qs = params.toString();
  return apiRequest(`/admin/audit-logs/${qs ? `?${qs}` : ""}`);
}

export function safeHref(rawUrl) {
  const val = String(rawUrl || "").trim();
  if (!val) return null;
  if (val.startsWith("/")) return val;
  try {
    const parsed = new URL(val);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") return val;
  } catch {
    return null;
  }
  return null;
}
