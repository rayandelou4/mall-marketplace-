import { request } from "../lib/apiClient";
import type { Negotiation } from "../types";

export async function fetchNegotiations(params?: { product_id?: string; status?: string }) {
  const qs = new URLSearchParams();
  if (params?.product_id) qs.set("product_id", params.product_id);
  if (params?.status) qs.set("status", params.status);
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return request<Negotiation[]>(`/negotiations/${suffix}`);
}

export async function createNegotiation(payload: {
  product_id: string;
  amount: number;
  variant_id?: string | null;
  quantity?: number;
  note?: string;
}) {
  return request<Negotiation>("/negotiations/", {
    method: "POST",
    body: payload,
  });
}

export async function acceptNegotiation(id: string, note = "") {
  return request<Negotiation>(`/negotiations/${id}/accept/`, {
    method: "POST",
    body: note ? { note } : {},
  });
}

export async function rejectNegotiation(id: string, note = "") {
  return request<Negotiation>(`/negotiations/${id}/reject/`, {
    method: "POST",
    body: note ? { note } : {},
  });
}

export async function withdrawNegotiation(id: string, note = "") {
  return request<Negotiation>(`/negotiations/${id}/withdraw/`, {
    method: "POST",
    body: note ? { note } : {},
  });
}

export async function counterNegotiation(id: string, amount: number, note = "") {
  return request<Negotiation>(`/negotiations/${id}/counter/`, {
    method: "POST",
    body: { amount, ...(note ? { note } : {}) },
  });
}
