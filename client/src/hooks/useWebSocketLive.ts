import { useEffect, useRef, useState, useCallback } from 'react';

export function useWebSocketLive<T>(channel: string, defaultData: T) {
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimeoutRef = useRef<NodeJS.Timeout>();
  const [data, setData] = useState<T>(defaultData);
  const [connected, setConnected] = useState(false);
  const [lastUpdate, setLastUpdate] = useState<number>(0);

  const connect = useCallback(() => {
    try {
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        return; // Already connected
      }

      // Use proper WebSocket URL for Replit environment
      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const wsUrl = `${protocol}//${window.location.host}/ws?ch=${channel}`;
      console.log(`🔌 Connecting to ${channel}...`);
      
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        console.log(`✅ Connected to ${channel}`);
        setConnected(true);
      };

      ws.onmessage = (event) => {
        try {
          const message = JSON.parse(event.data);
          console.log(`📨 ${channel} update:`, message);
          
          if (message.data) {
            setData(message.data);
            setLastUpdate(Date.now());
          }
        } catch (err) {
          console.warn(`Failed to parse message on ${channel}:`, err);
        }
      };

      ws.onclose = (event) => {
        console.log(`❌ Disconnected from ${channel} (${event.code}: ${event.reason})`);
        setConnected(false);
        
        // Auto-reconnect with exponential backoff
        const delay = Math.min(1000 * Math.pow(2, Math.random()), 10000);
        reconnectTimeoutRef.current = setTimeout(connect, delay);
      };

      ws.onerror = (error) => {
        console.error(`💥 WebSocket error on ${channel}:`, error);
        setConnected(false);
      };

    } catch (error) {
      console.error(`Failed to create WebSocket for ${channel}:`, error);
      // Retry after delay
      reconnectTimeoutRef.current = setTimeout(connect, 3000);
    }
  }, [channel]);

  useEffect(() => {
    connect();
    
    return () => {
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
      }
      if (wsRef.current) {
        wsRef.current.close(1000, 'Component unmounting');
      }
    };
  }, [connect]);

  const reconnect = useCallback(() => {
    if (wsRef.current) {
      wsRef.current.close();
    }
    setTimeout(connect, 100);
  }, [connect]);

  return { 
    data, 
    connected, 
    lastUpdate,
    reconnect 
  };
}