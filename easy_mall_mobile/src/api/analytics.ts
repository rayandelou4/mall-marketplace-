import { request } from "../lib/apiClient";
import type { AdminStats } from "../types";

export async function fetchAdminStats() {
  return request<AdminStats>("/analytics/stats/");
}
