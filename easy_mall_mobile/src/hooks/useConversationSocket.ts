import { useEffect, useRef } from "react";
import { getAccessToken, getWsBaseOrigin } from "../lib/apiClient";

export function useConversationSocket(
  conversationId: string | null | undefined,
  onEvent: (payload: Record<string, unknown>) => void
) {
  const onEventRef = useRef(onEvent);
  onEventRef.current = onEvent;

  useEffect(() => {
    if (!conversationId) return undefined;
    const token = getAccessToken();
    if (!token) return undefined;

    let active = true;
    let ws: WebSocket | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;

    function connect() {
      if (!active) return;
      const latestToken = getAccessToken();
      if (!latestToken) return;
      const url = `${getWsBaseOrigin()}/ws/messaging/${conversationId}/?token=${encodeURIComponent(
        latestToken
      )}`;
      ws = new WebSocket(url);

      ws.onmessage = (event) => {
        try {
          const payload = JSON.parse(String(event.data));
          onEventRef.current(payload);
        } catch {
          // Ignore malformed frame
        }
      };

      ws.onclose = () => {
        if (!active) return;
        retryTimer = setTimeout(connect, 3500);
      };
    }

    connect();

    return () => {
      active = false;
      if (retryTimer) clearTimeout(retryTimer);
      if (ws) {
        try {
          ws.close();
        } catch {
          // Ignore close errors
        }
      }
    };
  }, [conversationId]);
}
