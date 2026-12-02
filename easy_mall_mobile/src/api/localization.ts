import { request } from "../lib/apiClient";
import type {
  AdministrativeArea,
  Country,
  DeliveryOption,
  LocationPreferences,
  PickupLocation,
  PrivateAddress,
  SellerLocation,
} from "../types";

export async function fetchCountries() {
  return request<Country[]>("/localization/countries/", { skipAuth: true });
}

export async function resolveCountry(code: string, name: string) {
  return request<Country>("/localization/countries/resolve/", {
    method: "POST",
    body: { code, name },
  });
}

export async function fetchAreas(params: {
  country?: string;
  level?: string;
  parent?: string;
  search?: string;
} = {}) {
  const sp = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v) sp.set(k, v);
  });
  const q = sp.toString();
  return request<AdministrativeArea[]>(`/localization/areas/${q ? `?${q}` : ""}`);
}

export async function fetchMySellerLocation() {
  return request<SellerLocation>("/localization/seller-location/me/");
}

export async function saveMySellerLocation(payload: Record<string, unknown>) {
  return request<SellerLocation>("/localization/seller-location/me/", {
    method: "PUT",
    body: payload,
  });
}

export async function fetchLocationPreferences() {
  return request<LocationPreferences>("/localization/seller-location/preferences/");
}

export async function updateLocationPreferences(payload: Partial<LocationPreferences>) {
  return request<LocationPreferences>("/localization/seller-location/preferences/", {
    method: "PATCH",
    body: payload,
  });
}

export async function fetchDeliveryOptions() {
  return request<DeliveryOption[]>("/localization/delivery-options/");
}

export async function createDeliveryOption(payload: Record<string, unknown>) {
  return request<DeliveryOption>("/localization/delivery-options/", {
    method: "POST",
    body: payload,
  });
}

export async function deleteDeliveryOption(id: string) {
  return request<void>(`/localization/delivery-options/${id}/`, { method: "DELETE" });
}

export async function fetchPickupLocations() {
  return request<PickupLocation[]>("/localization/pickup-locations/");
}

export async function createPickupLocation(payload: Record<string, unknown>) {
  return request<PickupLocation>("/localization/pickup-locations/", {
    method: "POST",
    body: payload,
  });
}

export async function deletePickupLocation(id: string) {
  return request<void>(`/localization/pickup-locations/${id}/`, { method: "DELETE" });
}

export async function fetchPrivateAddresses() {
  return request<PrivateAddress[]>("/localization/addresses/");
}

export async function createPrivateAddress(payload: Record<string, unknown>) {
  return request<PrivateAddress>("/localization/addresses/", {
    method: "POST",
    body: payload,
  });
}

export async function updatePrivateAddress(id: string, payload: Record<string, unknown>) {
  return request<PrivateAddress>(`/localization/addresses/${id}/`, {
    method: "PATCH",
    body: payload,
  });
}

export async function deletePrivateAddress(id: string) {
  return request<void>(`/localization/addresses/${id}/`, { method: "DELETE" });
}
