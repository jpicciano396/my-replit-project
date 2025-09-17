import { useEffect, useRef, useState } from "react";

export function useWebSocketChannel<T>(channel: string, defaultData: T) {
  const wsRef = useRef<WebSocket | null>(null);
  const [data, setData] = useState<T>(defaultData);
  const [connected, setConnected] = useState(false);
  const [reconnectCount, setReconnectCount] = useState(0);

  useEffect(() => {
    const connect = () => {
      try {
        const wsUrl = `ws://${window.location.hostname}:5000/ws?ch=${channel}`;
        const ws = new WebSocket(wsUrl);
        wsRef.current = ws;

        ws.onopen = () => {
          console.log(`🔌 Connected to ${channel} channel`);
          setConnected(true);
          setReconnectCount(0);
        };

        ws.onmessage = (event) => {
          try {
            const parsed = JSON.parse(event.data);
            setData(parsed);
          } catch (err) {
            console.warn(`Failed to parse message on ${channel}:`, err);
          }
        };

        ws.onclose = () => {
          console.log(`🔌 Disconnected from ${channel} channel`);
          setConnected(false);
          
          // Auto-reconnect after delay
          setTimeout(() => {
            setReconnectCount(prev => prev + 1);
          }, 2000);
        };

        ws.onerror = (err) => {
          console.error(`WebSocket error on ${channel}:`, err);
          setConnected(false);
        };

      } catch (err) {
        console.error(`Failed to connect to ${channel}:`, err);
        setTimeout(() => setReconnectCount(prev => prev + 1), 2000);
      }
    };

    connect();

    return () => {
      if (wsRef.current) {
        wsRef.current.close();
      }
    };
  }, [channel, reconnectCount]);

  return { data, connected };
}