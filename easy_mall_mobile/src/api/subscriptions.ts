import { Platform } from "react-native";
import { request } from "../lib/apiClient";

export interface SubscriptionPlan {
  code: "free" | "plus" | "premium" | string;
  name: string;
  subtitle: string;
  tagline: string;
  sort_order: number;
  is_active: boolean;
  google_product_id_monthly: string;
  google_product_id_quarterly: string;
  apple_product_id_monthly: string;
  apple_product_id_quarterly: string;
  max_active_listings: number;
  max_photos_per_listing: number;
  max_visual_searches_per_month: number;
  included_boosts_per_month: number;
  features: Record<string, boolean>;
  highlights: string[];
}

export interface SubscriptionAddon {
  code: string;
  name: string;
  description: string;
  is_enabled: boolean;
  duration_hours?: number;
  google_product_id: string;
  apple_product_id: string;
}

export interface PaymentChannelInfo {
  code: string;
  label: string;
  platform: string;
  is_enabled: boolean;
  configured: boolean;
  missing_env?: string[];
}

export interface SubscriptionPoster {
  title: string;
  subtitle: string;
  badge_label: string;
  image_url?: string;
  is_published: boolean;
}

export interface SubscriptionTransaction {
  id: string;
  item_type: string;
  item_code: string;
  item_name: string;
  billing_cycle: string;
  channel: string;
  amount: number;
  currency: string;
  status: "pending" | "succeeded" | "failed" | "expired" | "refunded" | string;
  provider_reference: string;
  created_at: string;
}

export interface MySubscriptionSummary {
  effective_plan: SubscriptionPlan;
  subscription: {
    id: string;
    plan_code: string;
    status: "active" | "grace" | "expired" | "cancelled" | "refunded" | string;
    channel: string;
    current_period_end: string;
    grace_period_end?: string | null;
    auto_renew?: boolean;
  } | null;
  quotas: {
    active_listings_used: number;
    active_listings_limit: number;
    photos_per_listing_limit: number;
    visual_searches_used: number;
    visual_searches_limit: number;
    boosts_used: number;
    boosts_included_limit: number;
  };
  addon_credits: {
    boost_24h: number;
    boost_7d: number;
  };
  transactions: SubscriptionTransaction[];
}

export interface PlansCatalogResponse {
  plans: SubscriptionPlan[];
  addons: SubscriptionAddon[];
  channels: PaymentChannelInfo[];
  poster: SubscriptionPoster | null;
  simulation_allowed: boolean;
}

export function getMobilePlatformKey(): "android" | "ios" {
  return Platform.OS === "ios" ? "ios" : "android";
}

export function fetchMobileSubscriptionPlans() {
  return request<PlansCatalogResponse>(
    `/subscriptions/plans/?platform=${getMobilePlatformKey()}`
  );
}

export function fetchMobileSubscriptionPoster() {
  return request<{ poster: SubscriptionPoster | null }>(
    `/subscriptions/poster/?platform=${getMobilePlatformKey()}`
  );
}

export function fetchMySubscription() {
  return request<MySubscriptionSummary>("/subscriptions/me/");
}

export function verifyStorePurchase(payload: {
  channel: "google_play" | "apple_iap" | "simulation";
  item_type: "plan" | "addon";
  item_code: string;
  billing_cycle?: "monthly" | "quarterly" | "one_time";
  purchase_token?: string;
  signed_transaction?: string;
  product_id?: string;
}) {
  return request<{ ok?: boolean; summary: MySubscriptionSummary }>(
    "/subscriptions/verify-store-purchase/",
    {
      method: "POST",
      body: payload,
    }
  );
}

export function restoreStoreSubscriptions() {
  return request<{ restored: boolean; detail: string; summary: MySubscriptionSummary }>(
    "/subscriptions/restore/",
    {
      method: "POST",
    }
  );
}

export function activateBoostOnListing(product_id: string, duration: "24h" | "7d" = "24h") {
  return request<{ boost: { id: string; ends_at: string }; summary: MySubscriptionSummary }>(
    "/subscriptions/boosts/activate/",
    {
      method: "POST",
      body: { product_id, duration },
    }
  );
}
