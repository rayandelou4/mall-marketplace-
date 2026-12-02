import { request } from "../lib/apiClient";
import type { Negotiation } from "../types";

export async function fetchNegotiations() {
  return request<Negotiation[]>("/negotiations/");
}

export async function createNegotiation(payload: {
  product_id: string;
  amount: number;
  variant_id?: string | null;
}) {
  return request<Negotiation>("/negotiations/", {
    method: "POST",
    body: payload,
  });
}

export async function acceptNegotiation(id: string) {
  return request<Negotiation>(`/negotiations/${id}/accept/`, { method: "POST" });
}

export async function rejectNegotiation(id: string) {
  return request<Negotiation>(`/negotiations/${id}/reject/`, { method: "POST" });
}

export async function counterNegotiation(id: string, amount: number) {
  return request<Negotiation>(`/negotiations/${id}/counter/`, {
    method: "POST",
    body: { amount },
  });
}
