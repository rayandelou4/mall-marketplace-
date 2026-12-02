import { request } from "../lib/apiClient";
import type { CheckoutQuote, LoyaltyAccount, Order, OrderItem } from "../types";

export async function fetchMyOrders() {
  return request<Order[]>("/orders/orders/");
}

export async function createOrder(payload: {
  items: Array<{
    product_id: string;
    variant_id?: string | null;
    negotiation_id?: string | null;
    quantity: number;
  }>;
  private_address_id?: string;
  shipping_address?: string;
  payment_method?: string;
  points_to_redeem?: number;
}) {
  return request<Order & { orders?: Order[] }>("/orders/orders/", {
    method: "POST",
    body: payload,
  });
}

export async function cancelOrder(id: string) {
  return request<Order>(`/orders/orders/${id}/cancel/`, { method: "POST" });
}

export async function confirmOrderReceipt(id: string) {
  return request<Order>(`/orders/orders/${id}/confirm_receipt/`, { method: "POST" });
}

export async function hideOrder(id: string) {
  return request<void>(`/orders/orders/${id}/`, { method: "DELETE" });
}

export async function fetchMySales() {
  return request<OrderItem[]>("/orders/my-sales/");
}

export async function fetchConfirmedSalesCount() {
  return request<{ count: number }>("/orders/my-sales/confirmed-count/");
}

export async function markSaleShipped(id: string) {
  return request<OrderItem>(`/orders/my-sales/${id}/mark_shipped/`, { method: "POST" });
}

export async function hideSale(id: string) {
  return request<void>(`/orders/my-sales/${id}/`, { method: "DELETE" });
}

export async function fetchCheckoutQuote(payload: {
  items: Array<{
    product_id: string;
    variant_id?: string | null;
    negotiation_id?: string | null;
    quantity: number;
  }>;
  points_to_redeem?: number;
}) {
  return request<CheckoutQuote>("/promotions/checkout-quote/", {
    method: "POST",
    body: payload,
  });
}

export async function fetchLoyaltyAccount() {
  return request<LoyaltyAccount>("/promotions/loyalty/me/");
}

export async function fetchPaymentConfig() {
  return request<{ mode: string }>("/payments/config/", { skipAuth: true });
}
