import { useState, useEffect, useRef } from 'react';

export function useNewTokenWebSocket() {
  const [tokens, setTokens] = useState<any[]>([]);
  const [connected, setConnected] = useState(false);
  const [subscribed, setSubscribed] = useState(false);
  const [reconnectAttempts, setReconnectAttempts] = useState(0);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    connectToWebSocket();
    return () => {
      cleanup();
    };
  }, []);

  const connectToWebSocket = () => {
    try {
      // Prevent multiple connections
      if (wsRef.current && wsRef.current.readyState === WebSocket.CONNECTING) {
        return;
      }

      cleanup();

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/ws`;
      
      console.log('🔌 Connecting to WebSocket...', wsUrl);
      wsRef.current = new WebSocket(wsUrl);

      wsRef.current.onopen = () => {
        console.log('✅ WebSocket connected successfully');
        setConnected(true);
        setReconnectAttempts(0);
        
        // Wait a moment before subscribing to prevent immediate disconnection
        setTimeout(() => {
          subscribeToChannel();
        }, 100);
      };

      wsRef.current.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          handleMessage(data);
        } catch (error) {
          console.error('❌ Parse error:', error);
        }
      };

      wsRef.current.onclose = () => {
        console.log('❌ WebSocket disconnected');
        setConnected(false);
        setSubscribed(false);
        scheduleReconnect();
      };

      wsRef.current.onerror = (error) => {
        console.error('💥 WebSocket error:', error);
        setConnected(false);
        setSubscribed(false);
      };

    } catch (error) {
      console.error('❌ Connection failed:', error);
      scheduleReconnect();
    }
  };

  const subscribeToChannel = () => {
    if (wsRef.current?.readyState === WebSocket.OPEN && !subscribed) {
      console.log('📡 Subscribing to new_token channel...');
      
      wsRef.current.send(JSON.stringify({
        action: 'subscribe',
        channel: 'new_token'
      }));
    }
  };

  const handleMessage = (data: any) => {
    switch (data.type) {
      case 'welcome':
        console.log('👋 Welcome:', data.instruction);
        break;

      case 'subscription_confirmed':
        if (data.channel === 'new_token') {
          console.log('✅ Subscribed to new_token channel');
          setSubscribed(true);
        }
        break;

      case 'new_token_launch':
        console.log('🚀 NEW TOKEN:', data.token.symbol, data.token);
        
        setTokens(prevTokens => {
          // Prevent duplicates by address or symbol+chain combination
          const exists = prevTokens.some(t => 
            t.address === data.token.address || 
            (t.symbol === data.token.symbol && t.chain === data.token.chain)
          );
          if (exists) {
            console.log('⚠️ Duplicate token detected:', data.token.symbol);
            return prevTokens;
          }
          
          const newTokens = [data.token, ...prevTokens.slice(0, 49)];
          console.log('✅ Token added to list. Total tokens:', newTokens.length);
          return newTokens;
        });
        break;

      default:
        console.log('ℹ️ Unknown message:', data.type);
    }
  };

  const scheduleReconnect = () => {
    if (reconnectTimeoutRef.current) return;

    const delay = Math.min(1000 * Math.pow(2, reconnectAttempts), 30000);
    console.log(`🔄 Reconnecting in ${delay}ms...`);

    reconnectTimeoutRef.current = setTimeout(() => {
      setReconnectAttempts(prev => prev + 1);
      connectToWebSocket();
    }, delay);
  };

  const cleanup = () => {
    if (reconnectTimeoutRef.current) {
      clearTimeout(reconnectTimeoutRef.current);
      reconnectTimeoutRef.current = null;
    }
    
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
  };

  const retryConnection = () => {
    setReconnectAttempts(0);
    connectToWebSocket();
  };

  return {
    tokens,
    connected,
    subscribed,
    retrySubscription: retryConnection,
    disconnect: cleanup
  };
}