import { request } from "../lib/apiClient";
import type { User } from "../types";

export async function fetchAuthConfigApi() {
  return request<{
    google_enabled: boolean;
    google_client_id: string;
    google_ios_client_id?: string;
    google_android_client_id?: string;
    cloudinary_cloud_name?: string;
    cloudinary_upload_preset?: string;
    email_provider: string;
    real_email_enabled: boolean;
  }>("/accounts/auth-config/", {
    skipAuth: true,
  });
}

export async function googleLoginApi(payload: { id_token?: string; access_token?: string }) {
  return request<{ access: string; refresh: string; is_new_user?: boolean; user: User }>(
    "/accounts/google/",
    {
      method: "POST",
      body: payload,
      skipAuth: true,
    }
  );
}

export async function loginApi(payload: { identifier: string; password: string }) {
  return request<{ access: string; refresh: string; user: User }>("/accounts/login/", {
    method: "POST",
    body: {
      email: payload.identifier,
      username: payload.identifier,
      password: payload.password,
    },
    skipAuth: true,
  });
}

export async function registerApi(payload: Record<string, unknown>) {
  return request<{ user: User }>("/accounts/register/", {
    method: "POST",
    body: payload,
    skipAuth: true,
  });
}

export async function verifyEmailApi(payload: { email: string; code: string }) {
  return request<{ detail: string }>("/accounts/email/verify/", {
    method: "POST",
    body: payload,
    skipAuth: true,
  });
}

export async function resendVerificationApi(email: string) {
  return request<{ detail: string }>("/accounts/email/resend/", {
    method: "POST",
    body: { email },
    skipAuth: true,
  });
}

export async function requestPasswordResetApi(email: string) {
  return request<{ detail: string }>("/accounts/password/reset/request/", {
    method: "POST",
    body: { email },
    skipAuth: true,
  });
}

export async function verifyPasswordResetApi(email: string, code: string) {
  return request<{ detail: string }>("/accounts/password/reset/verify/", {
    method: "POST",
    body: { email, code },
    skipAuth: true,
  });
}

export async function confirmPasswordResetApi(payload: {
  email: string;
  code: string;
  new_password: string;
}) {
  return request<{ detail: string }>("/accounts/password/reset/confirm/", {
    method: "POST",
    body: payload,
    skipAuth: true,
  });
}

export async function changePasswordApi(payload: {
  old_password: string;
  new_password: string;
}) {
  return request<{ detail: string }>("/accounts/password/change/", {
    method: "POST",
    body: payload,
  });
}

export async function logoutApi(refresh: string | null) {
  return request<{ detail: string }>("/accounts/logout/", {
    method: "POST",
    body: { refresh },
  });
}

export async function fetchMeApi() {
  return request<User>("/accounts/me/");
}

export async function updateMeApi(payload: Partial<User>) {
  return request<User>("/accounts/me/", {
    method: "PATCH",
    body: payload,
  });
}

export async function fetchPublicProfileApi(username: string) {
  return request<User>(`/accounts/users/${encodeURIComponent(username)}/`, {
    skipAuth: true,
  });
}

export async function deleteMyAccountApi(payload: {
  password?: string;
  confirmation?: string;
  refresh?: string | null;
}) {
  return request<{ detail: string }>("/accounts/me/delete/", {
    method: "POST",
    body: payload,
  });
}
