import { request } from "../lib/apiClient";
import type {
  NotificationItem,
  NotificationPreferences,
  PushTokenStatus,
} from "../types";

export async function fetchNotifications() {
  return request<NotificationItem[]>("/notifications/notifications/");
}

export async function fetchUnreadNotificationsCount() {
  return request<{ unread_count: number }>("/notifications/notifications/unread_count/");
}

export async function markNotificationRead(id: string) {
  return request<NotificationItem>(`/notifications/notifications/${id}/mark_read/`, {
    method: "POST",
  });
}

export async function markAllNotificationsRead() {
  return request<{ detail: string }>("/notifications/notifications/mark_all_read/", {
    method: "POST",
  });
}

export async function deleteNotification(id: string) {
  return request<void>(`/notifications/notifications/${id}/`, { method: "DELETE" });
}

export async function fetchNotificationPreferences() {
  return request<NotificationPreferences>("/notifications/preferences/");
}

export async function updateNotificationPreferences(payload: Partial<NotificationPreferences>) {
  return request<NotificationPreferences>("/notifications/preferences/", {
    method: "PATCH",
    body: payload,
  });
}

export async function fetchPushTokenStatus() {
  return request<PushTokenStatus>("/notifications/push-tokens/status/");
}

export async function registerPushToken(payload: {
  token: string;
  platform: string;
  device_name?: string;
}) {
  return request<PushTokenStatus & { detail: string }>("/notifications/push-tokens/", {
    method: "POST",
    body: payload,
  });
}

export async function unregisterPushToken(token?: string | null) {
  return request<PushTokenStatus & { removed: number }>("/notifications/push-tokens/", {
    method: "DELETE",
    body: token ? { token } : undefined,
  });
}

export async function sendTestPushNotification() {
  return request<{
    detail: string;
    delivery?: { sent?: number; failed?: number; removed?: number; skipped?: boolean; reason?: string };
  }>("/notifications/push-tokens/test/", {
    method: "POST",
  });
}
