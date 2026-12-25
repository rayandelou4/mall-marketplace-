import { apiDownload, apiRequest } from "../../lib/apiClient";

export function fetchSubscriptionPlans(platform = "web") {
  return apiRequest(`/subscriptions/plans/?platform=${encodeURIComponent(platform)}`);
}

export function fetchSubscriptionPoster(platform = "web") {
  return apiRequest(`/subscriptions/poster/?platform=${encodeURIComponent(platform)}`);
}

export function fetchMySubscription() {
  return apiRequest("/subscriptions/me/");
}

export function createSubscriptionCheckout(payload) {
  return apiRequest("/subscriptions/checkout/", {
    method: "POST",
    body: payload,
  });
}

export function simulateSubscriptionEvent(transaction_id, outcome) {
  return apiRequest("/subscriptions/simulate-event/", {
    method: "POST",
    body: { transaction_id, outcome },
  });
}

export function activateListingBoost(product_id, duration = "24h") {
  return apiRequest("/subscriptions/boosts/activate/", {
    method: "POST",
    body: { product_id, duration },
  });
}

export function downloadSellerStatsCsv() {
  return apiDownload("/subscriptions/stats-export/");
}

export function fetchAdminSubscriptionsOverview(channel = "all", status = "all") {
  return apiRequest(
    `/admin/subscriptions/overview/?channel=${encodeURIComponent(channel)}&status=${encodeURIComponent(status)}`
  );
}

export function updateAdminSubscriptionPlan(code, payload) {
  return apiRequest(`/admin/subscriptions/plans/${encodeURIComponent(code)}/`, {
    method: "PATCH",
    body: payload,
  });
}

export function updateAdminSubscriptionAddon(code, payload) {
  return apiRequest(`/admin/subscriptions/addons/${encodeURIComponent(code)}/`, {
    method: "PATCH",
    body: payload,
  });
}

export function updateAdminPaymentChannel(code, payload) {
  return apiRequest(`/admin/subscriptions/channels/${encodeURIComponent(code)}/`, {
    method: "PATCH",
    body: payload,
  });
}

export function manualActivateSubscription(payload) {
  return apiRequest("/admin/subscriptions/manual-activate/", {
    method: "POST",
    body: payload,
  });
}

export function updateAdminSubscriptionPoster(payload) {
  return apiRequest("/admin/subscriptions/poster/", {
    method: "PATCH",
    body: payload,
  });
}

export function runAdminSubscriptionLifecycle() {
  return apiRequest("/admin/subscriptions/run-lifecycle/", {
    method: "POST",
  });
}
