import { request } from "../lib/apiClient";
import type {
  SellerAnalytics,
  VerificationDocument,
  VerificationLevel,
  VerificationRequest,
  VerificationStatus,
} from "../types";

export async function fetchSellerAnalytics(period: "daily" | "weekly" | "monthly" | "yearly" = "weekly") {
  return request<SellerAnalytics>(`/analytics/seller/?period=${period}`);
}

export async function fetchSellerAssistantConfig() {
  return request<{ enabled: boolean }>("/seller-assistant/config/");
}

export interface ListingSuggestions {
  item_type: "product" | "service";
  title: string;
  description: string;
  category_id?: string;
  condition?: string;
  suggested_price?: number | null;
  suggested_currency?: "USD" | "CDF";
  price_rationale?: string;
  visual_attributes?: string[];
  keywords?: string[];
  quality_suggestions?: string[];
  disclaimer?: string;
}

export async function requestListingSuggestions(
  payload: FormData | {
    image_urls?: string[];
    notes?: string;
    item_type?: string;
    title?: string;
    description?: string;
    category_id?: string | null;
    currency?: string;
    price?: string;
  }
) {
  return request<ListingSuggestions>("/seller-assistant/suggestions/", {
    method: "POST",
    body: payload,
  });
}

export async function fetchVerificationLevels() {
  return request<{ levels: VerificationLevel[] }>("/seller-verification/levels/", {
    skipAuth: true,
  });
}

export async function fetchVerificationStatus() {
  return request<VerificationStatus>("/seller-verification/status/");
}

export async function createVerificationRequest(payload: {
  verification_type: "identity" | "business_registration";
  target_level: string;
  description: string;
}) {
  return request<VerificationRequest>("/seller-verification/requests/", {
    method: "POST",
    body: payload,
  });
}

export async function uploadVerificationDocument(
  requestId: string,
  formData: FormData
) {
  return request<VerificationDocument>(
    `/seller-verification/requests/${requestId}/documents/`,
    {
      method: "POST",
      body: formData,
    }
  );
}

export async function submitVerificationRequest(requestId: string) {
  return request<VerificationRequest>(
    `/seller-verification/requests/${requestId}/submit/`,
    { method: "POST" }
  );
}

export async function fetchAdminVerificationRequests() {
  return request<VerificationRequest[]>("/seller-verification/admin/verification-requests/");
}

export async function reviewVerificationRequest(
  requestId: string,
  payload: {
    decision: "approve" | "reject" | "request_more_info";
    notes?: string;
    rejection_reason?: string;
    seller_message?: string;
  }
) {
  return request<VerificationRequest>(
    `/seller-verification/admin/verification-requests/${requestId}/review/`,
    {
      method: "POST",
      body: payload,
    }
  );
}
