import { request } from "../lib/apiClient";
import type { Promotion } from "../types";

export async function fetchMyPromotions() {
  return request<Promotion[]>("/promotions/mine/");
}

export async function createPromotion(payload: Record<string, unknown>) {
  return request<Promotion>("/promotions/mine/", {
    method: "POST",
    body: payload,
  });
}

export async function updatePromotion(id: string, payload: Record<string, unknown>) {
  return request<Promotion>(`/promotions/mine/${id}/`, {
    method: "PATCH",
    body: payload,
  });
}

export async function deletePromotion(id: string) {
  return request<void>(`/promotions/mine/${id}/`, { method: "DELETE" });
}
