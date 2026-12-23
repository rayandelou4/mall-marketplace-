import { request } from "../lib/apiClient";
import type {
  Category,
  Favorite,
  PaginatedResponse,
  Product,
  SavedSearch,
  SellerFavorite,
  StockMovement,
} from "../types";

export interface CatalogQuery {
  search?: string;
  category?: string;
  city?: string;
  condition?: string;
  item_type?: string;
  price_min?: string;
  price_max?: string;
  currency?: string;
  seller_type?: string;
  available?: boolean;
  seller?: string;
  ordering?: string;
  page?: number;
  page_size?: number;
}

function buildQuery(params: CatalogQuery): string {
  const sp = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v === undefined || v === null || v === "") return;
    if (typeof v === "boolean") {
      if (v) sp.set(k, "true");
      return;
    }
    sp.set(k, String(v));
  });
  const str = sp.toString();
  return str ? `?${str}` : "";
}

export async function fetchCategories(): Promise<Category[]> {
  const data = await request<unknown>("/catalog/categories/", { skipAuth: true });
  if (Array.isArray(data)) return data as Category[];
  if (data && typeof data === "object" && Array.isArray((data as { results?: unknown }).results)) {
    return (data as { results: Category[] }).results;
  }
  return [];
}

export async function fetchProducts(params: CatalogQuery = {}): Promise<PaginatedResponse<Product>> {
  const data = await request<PaginatedResponse<Product>>(`/catalog/products/${buildQuery(params)}`);
  if (data && typeof data === "object" && Array.isArray(data.results)) {
    return data;
  }
  return { count: 0, next: null, previous: null, results: [] };
}

export async function fetchMyProducts(): Promise<Product[]> {
  const data = await request<unknown>("/catalog/products/mine/");
  return Array.isArray(data) ? (data as Product[]) : [];
}

export async function fetchProductDetail(id: string) {
  return request<Product>(`/catalog/products/${id}/`);
}

export async function createProduct(payload: Record<string, unknown>) {
  return request<Product>("/catalog/products/", {
    method: "POST",
    body: payload,
  });
}

export async function updateProduct(id: string, payload: Record<string, unknown>) {
  return request<Product>(`/catalog/products/${id}/`, {
    method: "PATCH",
    body: payload,
  });
}

export async function deleteProduct(id: string) {
  return request<void>(`/catalog/products/${id}/`, { method: "DELETE" });
}

export async function trackProductActivity(
  id: string,
  activityType: "view" | "cart_add",
  visitorId: string
) {
  return request<{ status: string }>(`/catalog/products/${id}/track_activity/`, {
    method: "POST",
    body: {
      activity_type: activityType,
      visitor_id: visitorId,
    },
  });
}

export async function fetchProductComparisons(id: string, page = 1) {
  return request<{
    exact: {
      identity: { id: string; name?: string } | null;
      offer_count: number;
      seller_count: number;
      currency: string;
      lowest_price: string | null;
      results: Product[];
    } | null;
    similar: Product[];
  }>(`/catalog/products/${id}/comparisons/?page=${page}`);
}

export async function fetchStockHistory(id: string) {
  return request<StockMovement[]>(`/catalog/products/${id}/stock_history/`);
}

export async function toggleFavorite(id: string) {
  return request<{ favorited: boolean; favorites_count: number }>(
    `/catalog/products/${id}/toggle_favorite/`,
    { method: "POST" }
  );
}

export async function fetchFavorites(): Promise<Favorite[]> {
  const data = await request<unknown>("/catalog/favorites/");
  return Array.isArray(data) ? (data as Favorite[]) : [];
}

export async function updateFavoriteTargetPrice(id: string, targetPrice: string | null) {
  return request<Favorite>(`/catalog/favorites/${id}/`, {
    method: "PATCH",
    body: { target_price: targetPrice },
  });
}

export async function removeFavorite(id: string) {
  return request<void>(`/catalog/favorites/${id}/`, { method: "DELETE" });
}

export async function fetchSellerFavorites(): Promise<SellerFavorite[]> {
  const data = await request<unknown>("/catalog/seller-favorites/");
  return Array.isArray(data) ? (data as SellerFavorite[]) : [];
}

export async function followSeller(sellerId: string) {
  return request<SellerFavorite>("/catalog/seller-favorites/", {
    method: "POST",
    body: { seller: sellerId },
  });
}

export async function unfollowSeller(id: string) {
  return request<void>(`/catalog/seller-favorites/${id}/`, { method: "DELETE" });
}

export async function fetchSavedSearches(): Promise<SavedSearch[]> {
  const data = await request<unknown>("/catalog/saved-searches/");
  return Array.isArray(data) ? (data as SavedSearch[]) : [];
}

export async function createSavedSearch(name: string, queryParams: Record<string, unknown>) {
  return request<SavedSearch>("/catalog/saved-searches/", {
    method: "POST",
    body: { name, query_params: queryParams },
  });
}

export async function deleteSavedSearch(id: string) {
  return request<void>(`/catalog/saved-searches/${id}/`, { method: "DELETE" });
}

export async function fetchBuyerAssistantConfig() {
  return request<{ enabled: boolean }>("/buyer-assistant/config/", { skipAuth: true });
}

export async function askBuyerAssistant(payload: {
  message: string;
  item_type?: string;
  max_price?: string | number;
  currency?: string;
  city?: string;
}) {
  return request<{
    criteria: {
      max_price?: number;
      currency?: string;
      item_type?: string;
      city?: string;
      important_features?: string[];
      keywords?: string[];
      assistant_summary?: string;
    };
    offers: Array<{ product: Product; reasons: string[] }>;
  }>("/buyer-assistant/search/", {
    method: "POST",
    body: payload,
  });
}

export async function fetchVisualSearchConfig() {
  return request<{ enabled: boolean }>("/visual-search/config/", { skipAuth: true });
}

export async function runVisualSearch(formData: FormData) {
  return request<{
    detected_label?: string;
    keywords?: string[];
    results: Product[];
  }>("/visual-search/search/", {
    method: "POST",
    body: formData,
  });
}
