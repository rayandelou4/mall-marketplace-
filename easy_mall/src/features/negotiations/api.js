import { apiRequest } from "../../lib/apiClient";

export const fetchNegotiations = ({ productId, status } = {}) => {
  const params = new URLSearchParams();
  if (productId) params.set("product_id", productId);
  if (status) params.set("status", status);
  const qs = params.toString();
  return apiRequest(`/negotiations/${qs ? `?${qs}` : ""}`);
};

export const createNegotiation = ({ productId, variantId, amount, quantity = 1, note = "" }) =>
  apiRequest("/negotiations/", {
    method: "POST",
    body: {
      product_id: productId,
      ...(variantId ? { variant_id: variantId } : {}),
      amount,
      quantity,
      ...(note ? { note } : {}),
    },
  });

export const acceptNegotiation = (id, note = "") =>
  apiRequest(`/negotiations/${id}/accept/`, {
    method: "POST",
    body: note ? { note } : {},
  });

export const rejectNegotiation = (id, note = "") =>
  apiRequest(`/negotiations/${id}/reject/`, {
    method: "POST",
    body: note ? { note } : {},
  });

export const withdrawNegotiation = (id, note = "") =>
  apiRequest(`/negotiations/${id}/withdraw/`, {
    method: "POST",
    body: note ? { note } : {},
  });

export const counterNegotiation = (id, amount, note = "") =>
  apiRequest(`/negotiations/${id}/counter/`, {
    method: "POST",
    body: { amount, ...(note ? { note } : {}) },
  });