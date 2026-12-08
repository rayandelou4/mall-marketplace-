import { useEffect, useRef } from "react";
import { getAccessToken, getWsBaseOrigin } from "../lib/apiClient";

export function useNegotiationSocket(
  enabled: boolean,
  onEvent: (payload: Record<string, unknown>) => void
) {
  const onEventRef = useRef(onEvent);
  onEventRef.current = onEvent;

  useEffect(() => {
    if (!enabled) return undefined;
    let active = true;
    let ws: WebSocket | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;

    function connect() {
      if (!active) return;
      const token = getAccessToken();
      if (!token) {
        retryTimer = setTimeout(connect, 3000);
        return;
      }
      ws = new WebSocket(`${getWsBaseOrigin()}/ws/negotiations/?token=${encodeURIComponent(token)}`);
      ws.onmessage = (event) => {
        try {
          onEventRef.current(JSON.parse(String(event.data)));
        } catch {
          // ignore malformed frames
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
      try {
        ws?.close();
      } catch {
        // ignore close errors
      }
    };
  }, [enabled]);
}
