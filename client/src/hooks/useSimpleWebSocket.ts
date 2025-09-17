import { useEffect, useRef, useState } from 'react';

export function useSimpleWebSocket<T>(channel: string, defaultData: T) {
  const wsRef = useRef<WebSocket | null>(null);
  const [data, setData] = useState<T>(defaultData);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    // Use proper WebSocket URL for Replit environment  
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const wsUrl = `${protocol}//${window.location.host}/ws?ch=${channel}`;
    console.log(`🔌 Connecting to: ${wsUrl}`);
    
    try {
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        console.log(`✅ ${channel} connected`);
        setConnected(true);
      };

      ws.onmessage = (event) => {
        try {
          const message = JSON.parse(event.data);
          console.log(`📨 ${channel} received:`, message);
          if (message.data) {
            setData(message.data);
          }
        } catch (err) {
          console.log(`Parse error on ${channel}:`, err);
        }
      };

      ws.onclose = (event) => {
        console.log(`❌ ${channel} disconnected (${event.code})`);
        setConnected(false);
      };

      ws.onerror = (error) => {
        console.error(`💥 ${channel} error:`, error);
        setConnected(false);
      };

    } catch (error) {
      console.error(`Failed to connect to ${channel}:`, error);
    }

    return () => {
      if (wsRef.current) {
        wsRef.current.close();
      }
    };
  }, [channel]);

  return { data, connected };
}