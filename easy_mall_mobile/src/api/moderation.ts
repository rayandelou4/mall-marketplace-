import { request } from "../lib/apiClient";
import type { Dispute, MessageReport, ProductReport } from "../types";

export const PRODUCT_REPORT_REASONS: Array<[string, string]> = [
  ["misleading_description", "Description trompeuse"],
  ["misleading_photos", "Photos trompeuses"],
  ["counterfeit_product", "Produit potentiellement contrefait"],
  ["prohibited_product", "Produit interdit"],
  ["scam_suspected", "Suspicion d'arnaque"],
  ["misleading_pricing", "Prix ou caractéristiques trompeurs"],
  ["duplicate_or_spam", "Annonce dupliquée ou spam"],
  ["other", "Autre motif"],
];

export const DISPUTE_REASONS: Array<[string, string]> = [
  ["not_received", "Article non reçu"],
  ["damaged_item", "Produit endommagé"],
  ["not_as_described", "Produit différent de la description"],
  ["counterfeit_suspected", "Produit contrefait ou suspect"],
  ["seller_fraud", "Vendeur frauduleux"],
  ["other", "Autre problème lié à la transaction"],
];

export const MESSAGE_REPORT_REASONS: Array<[string, string]> = [
  ["inappropriate", "Comportement ou propos inappropriés"],
  ["scam_suspected", "Tentative d'arnaque"],
  ["harassment", "Harcèlement ou menaces"],
  ["spam", "Spam ou publicité"],
  ["other", "Autre motif"],
];

export async function fetchProductReports() {
  return request<ProductReport[]>("/moderation/reports/");
}

export async function submitProductReport(payload: {
  product_id: string;
  reason: string;
  description: string;
}) {
  return request<ProductReport>("/moderation/reports/", {
    method: "POST",
    body: payload,
  });
}

export async function decideProductReport(
  id: string,
  decision: "valid" | "reject" | "under_review",
  reason?: string
) {
  return request<ProductReport>(`/moderation/reports/${id}/decide/`, {
    method: "POST",
    body: { decision, reason: reason || "" },
  });
}

export async function fetchDisputes() {
  return request<Dispute[]>("/moderation/disputes/");
}

export async function openDispute(payload: {
  order_id: string;
  reason: string;
  description: string;
  evidence_urls?: string[];
}) {
  return request<Dispute>("/moderation/disputes/", {
    method: "POST",
    body: payload,
  });
}

export async function replyDispute(id: string, payload: { body: string; evidence_urls?: string[] }) {
  return request<Dispute>(`/moderation/disputes/${id}/reply/`, {
    method: "POST",
    body: payload,
  });
}

export async function appealDispute(id: string, payload: { body: string; evidence_urls?: string[] }) {
  return request<Dispute>(`/moderation/disputes/${id}/appeal/`, {
    method: "POST",
    body: payload,
  });
}

export async function reviewDispute(
  id: string,
  payload: {
    status: string;
    resolution: string;
    refund_action?: "none" | "full" | "partial";
    refund_amount?: string;
  }
) {
  return request<Dispute>(`/moderation/disputes/${id}/review/`, {
    method: "POST",
    body: payload,
  });
}

export async function fetchMessageReports() {
  return request<MessageReport[]>("/moderation/message-reports/");
}

export async function submitMessageReport(payload: {
  message_id: string;
  reason: string;
  description: string;
}) {
  return request<MessageReport>("/moderation/message-reports/", {
    method: "POST",
    body: payload,
  });
}

export async function reviewMessageReport(
  id: string,
  payload: { status: string; review_notes: string; delete_message?: boolean }
) {
  return request<MessageReport>(`/moderation/message-reports/${id}/review/`, {
    method: "POST",
    body: payload,
  });
}

export async function toggleAccountSuspension(
  accountId: string,
  suspended: boolean,
  reason: string
) {
  return request<{ account: unknown }>(`/moderation/accounts/${accountId}/suspension/`, {
    method: "POST",
    body: { suspended, reason },
  });
}
