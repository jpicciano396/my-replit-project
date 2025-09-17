import { useEffect, useRef, useState } from 'react';

export function useWebSocket<T>(channel: string | undefined, defaultData: T) {
  const [data, setData] = useState<T>(defaultData);
  const [connected, setConnected] = useState(false);
  const [connectionType, setConnectionType] = useState<'websocket' | 'polling'>('websocket');
  const wsRef = useRef<WebSocket | null>(null);
  const pollIntervalRef = useRef<NodeJS.Timeout>();
  const reconnectAttemptsRef = useRef(0);

  useEffect(() => {
    // Don't connect if channel is undefined
    if (!channel) {
      console.warn('❌ WebSocket channel is undefined, skipping connection');
      setConnected(false);
      return;
    }

    const tryWebSocket = () => {
      try {
        const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
        const wsUrl = `${protocol}//${window.location.host}/ws?ch=${channel}`;
        console.log(`🔌 Connecting to: ${wsUrl}`);
        const ws = new WebSocket(wsUrl);
        wsRef.current = ws;

        const timeout = setTimeout(() => {
          if (ws.readyState !== WebSocket.OPEN) {
            console.log('🔄 WebSocket timeout, falling back to polling...');
            ws.close();
            startPolling();
          }
        }, 5000); // 5 second timeout

        ws.onopen = () => {
          clearTimeout(timeout);
          console.log(`✅ WebSocket connected to ${channel}`);
          
          // Send subscription message to receive data on this channel
          ws.send(JSON.stringify({
            action: "subscribe",
            channel: channel
          }));
          console.log(`📡 Subscribed to channel: ${channel}`);
          
          setConnected(true);
          setConnectionType('websocket');
          reconnectAttemptsRef.current = 0;
        };

        ws.onmessage = (event) => {
          try {
            const message = JSON.parse(event.data);
            if (message.data) setData(message.data);
          } catch (err) {
            console.warn('Parse error:', err);
          }
        };

        ws.onclose = () => {
          clearTimeout(timeout);
          console.log(`❌ WebSocket disconnected from ${channel}`);
          setConnected(false);
          
          // Try to reconnect up to 3 times, then fallback to polling
          if (reconnectAttemptsRef.current < 3) {
            reconnectAttemptsRef.current++;
            setTimeout(tryWebSocket, 2000);
          } else {
            console.log('🔄 Max WebSocket reconnection attempts reached, switching to polling...');
            startPolling();
          }
        };

      } catch (error) {
        console.error('WebSocket creation failed:', error);
        startPolling();
      }
    };

    const startPolling = () => {
      setConnectionType('polling');
      
      const poll = async () => {
        try {
          const response = await fetch(`/api/${channel}`);
          if (response.ok) {
            const result = await response.json();
            setData(result);
            setConnected(true);
          }
        } catch (error) {
          console.error(`Polling error for ${channel}:`, error);
          setConnected(false);
        }
      };

      poll(); // Initial poll
      pollIntervalRef.current = setInterval(poll, 3000);
    };

    // Start with WebSocket attempt
    tryWebSocket();

    return () => {
      if (wsRef.current) {
        wsRef.current.close();
      }
      if (pollIntervalRef.current) {
        clearInterval(pollIntervalRef.current);
      }
    };
  }, [channel]);

  return { data, connected, connectionType };
}