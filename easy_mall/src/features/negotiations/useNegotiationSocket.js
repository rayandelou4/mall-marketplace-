import { useEffect, useRef } from "react";
import { API_BASE_URL, getAccessToken } from "../../lib/apiClient";

const WS_BASE_URL = API_BASE_URL.replace(/^http/, "ws").replace(/\/api\/v1\/?$/, "");

export function useNegotiationSocket(enabled, onEvent) {
  const onEventRef = useRef(onEvent);
  onEventRef.current = onEvent;

  useEffect(() => {
    if (!enabled) return undefined;
    let closed = false;
    let ws = null;
    let retryTimer = null;
    let delay = 1000;

    function connect() {
      if (closed) return;
      const token = getAccessToken();
      if (!token) {
        retryTimer = setTimeout(connect, delay);
        delay = Math.min(delay * 2, 15000);
        return;
      }
      ws = new WebSocket(`${WS_BASE_URL}/ws/negotiations/?token=${encodeURIComponent(token)}`);
      ws.onopen = () => {
        delay = 1000;
      };
      ws.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data);
          onEventRef.current?.(payload);
        } catch {
          // ignore malformed frames
        }
      };
      ws.onclose = () => {
        if (closed) return;
        retryTimer = setTimeout(connect, delay);
        delay = Math.min(delay * 2, 15000);
      };
      ws.onerror = () => {
        ws?.close();
      };
    }

    connect();
    return () => {
      closed = true;
      if (retryTimer) clearTimeout(retryTimer);
      ws?.close();
    };
  }, [enabled]);
}
