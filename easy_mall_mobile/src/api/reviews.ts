import { request } from "../lib/apiClient";
import type { Review } from "../types";

export async function fetchReviews(username?: string) {
  const q = username ? `?user=${encodeURIComponent(username)}` : "";
  return request<Review[]>(`/reviews/reviews/${q}`, { skipAuth: true });
}

export async function createReview(payload: {
  reviewed_username: string;
  order_id?: string | null;
  rating: number;
  comment: string;
}) {
  return request<Review>("/reviews/reviews/", {
    method: "POST",
    body: payload,
  });
}
