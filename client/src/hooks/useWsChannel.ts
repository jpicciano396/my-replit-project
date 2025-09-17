import { useEffect, useRef, useState, useCallback } from "react";

export type WsStatus = "connecting" | "open" | "closed" | "error";

export function useWsChannel<T>(
  url: string,
  initMsg?: string,
  retryMs = 3_000
) {
  const wsRef   = useRef<WebSocket | null>(null);
  const [data,     setData]     = useState<T | null>(null);
  const [status,   setStatus]   = useState<WsStatus>("connecting");
  const [attempt,  setAttempt]  = useState(0);           // forces re-connect

  const close = useCallback(() => wsRef.current?.close(), []);

  useEffect(() => {
    const ws = new WebSocket(url);
    wsRef.current = ws;
    setStatus("connecting");

    ws.onopen = () => {
      setStatus("open");
      if (initMsg) ws.send(initMsg);
    };

    ws.onmessage = e => {
      try {
        const parsed = JSON.parse(e.data);
        setData(parsed);
      } catch {
        /* swallow malformed frames */
      }
    };

    ws.onerror = () => setStatus("error");

    ws.onclose = () => {
      setStatus("closed");
      // schedule re-connect
      setTimeout(() => setAttempt(a => a + 1), retryMs);
    };

    return () => ws.close();
  }, [url, initMsg, retryMs, attempt]);

  return { data, status, close };
}