import { request } from "../lib/apiClient";
import type { ChatMessage, Conversation } from "../types";

export async function fetchConversations() {
  return request<Conversation[]>("/messaging/conversations/");
}

export async function startConversation(payload: {
  recipient_username: string;
  content: string;
  product_id?: string | null;
}) {
  return request<Conversation>("/messaging/conversations/start/", {
    method: "POST",
    body: payload,
  });
}

export async function hideConversation(id: string) {
  return request<void>(`/messaging/conversations/${id}/hide/`, {
    method: "DELETE",
  });
}

export async function fetchConversationMessages(id: string, page = 1) {
  return request<{ page: number; has_more: boolean; results: ChatMessage[] }>(
    `/messaging/conversations/${id}/messages/?page=${page}`
  );
}

export async function sendMessage(
  conversationId: string,
  payload:
    | FormData
    | {
        content?: string;
        image_url?: string | null;
        voice_url?: string | null;
        reply_to_id?: string | null;
      }
) {
  return request<ChatMessage>(`/messaging/conversations/${conversationId}/messages/`, {
    method: "POST",
    body: payload,
  });
}

export async function editMessage(
  conversationId: string,
  messageId: string,
  content: string
) {
  return request<ChatMessage>(
    `/messaging/conversations/${conversationId}/messages/${messageId}/`,
    {
      method: "PATCH",
      body: { content },
    }
  );
}

export async function deleteMessage(
  conversationId: string,
  messageId: string,
  scope: "me" | "all" = "me"
) {
  return request<void>(
    `/messaging/conversations/${conversationId}/messages/?message_id=${encodeURIComponent(
      messageId
    )}&scope=${scope}`,
    { method: "DELETE" }
  );
}

export async function clearConversationMessages(conversationId: string) {
  return request<{ cleared: number }>(
    `/messaging/conversations/${conversationId}/messages/clear/`,
    { method: "POST" }
  );
}
