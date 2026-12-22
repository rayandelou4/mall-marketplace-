import { apiRequest } from "../../lib/apiClient";

export const fetchBuyerAssistantConfig = () => apiRequest("/buyer-assistant/config/");

export const askBuyerAssistant = (payload) => {
  const body = typeof payload === "string" ? { message: payload } : payload;
  return apiRequest("/buyer-assistant/search/", { method: "POST", body });
};