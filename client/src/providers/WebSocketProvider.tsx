import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';

export interface WebSocketMessage {
  type: string;
  data: any;
  timestamp?: number;
}

interface WebSocketContextType {
  isConnected: boolean;
  lastMessage: WebSocketMessage | null;
  sendMessage: (message: any) => void;
  subscribe: (callback: (message: WebSocketMessage) => void) => () => void;
}

const WebSocketContext = createContext<WebSocketContextType | undefined>(undefined);

export function useWebSocketContext() {
  const context = useContext(WebSocketContext);
  if (context === undefined) {
    throw new Error('useWebSocketContext must be used within WebSocketProvider');
  }
  return context;
}

export function WebSocketProvider({ children }: { children: React.ReactNode }) {
  const [isConnected, setIsConnected] = useState(false);
  const [lastMessage, setLastMessage] = useState<WebSocketMessage | null>(null);
  const subscribersRef = useRef<Set<(message: WebSocketMessage) => void>>(new Set());
  const intervalsRef = useRef<NodeJS.Timeout[]>([]);
  const lastDataRef = useRef<any>({});

  const emit = useCallback((message: WebSocketMessage) => {
    setLastMessage(message);
    subscribersRef.current.forEach(callback => {
      try {
        callback(message);
      } catch (error) {
        console.error('WebSocket subscriber error:', error);
      }
    });
  }, []);

  const subscribe = useCallback((callback: (message: WebSocketMessage) => void) => {
    subscribersRef.current.add(callback);
    return () => {
      subscribersRef.current.delete(callback);
    };
  }, []);

  const sendMessage = useCallback((message: any) => {
    // No-op since we're using HTTP polling
    console.log('SendMessage (no-op in polling mode):', message);
  }, []);

  // Set up HTTP polling
  useEffect(() => {
    console.log('🔄 Starting HTTP polling WebSocket provider');
    setIsConnected(true);
    
    // Connection status polling
    const connectionInterval = setInterval(async () => {
      try {
        const response = await fetch('/api/test');
        if (response.ok) {
          setIsConnected(true);
          emit({
            type: 'connection_status',
            data: { isConnected: true, status: 'polling', lastUpdate: Date.now() },
            timestamp: Date.now()
          });
        } else {
          throw new Error('Connection test failed');
        }
      } catch (error) {
        console.error('Connection polling error:', error);
        setIsConnected(false);
      }
    }, 5000);

    // Real token data polling from blockchain monitoring
    const tokensInterval = setInterval(async () => {
      try {
        // Fetch real token data from DEX monitoring API
        const response = await fetch('/api/tokens/stream');
        if (response.ok) {
          const data = await response.json();
          
          // Emit real tokens if available
          if (data.tokens && data.tokens.length > 0) {
            data.tokens.forEach((token: any) => {
              emit({
                type: 'new_token',
                data: token,
                timestamp: Date.now()
              });
            });
          }

          // Emit real stats
          if (data.stats) {
            emit({
              type: 'stats_update',
              data: data.stats,
              timestamp: Date.now()
            });
          }
        }
      } catch (error) {
        console.error('Real token polling error:', error);
        // No fallback mock data - system waits for real data
      }
    }, 5000);

    // Real alerts polling
    const alertsInterval = setInterval(async () => {
      try {
        const response = await fetch('/api/alerts/stream');
        if (response.ok) {
          const data = await response.json();
          if (data.alerts && data.alerts.length > 0) {
            data.alerts.forEach((alert: any) => {
              emit({
                type: 'alert',
                data: alert,
                timestamp: Date.now()
              });
            });
          }
        }
      } catch (error) {
        console.error('Real alerts polling error:', error);
      }
    }, 10000);

    intervalsRef.current = [connectionInterval, tokensInterval, alertsInterval];

    // Initial connection message
    setTimeout(() => {
      emit({
        type: 'connected',
        data: { status: 'polling', provider: 'HTTP' },
        timestamp: Date.now()
      });
    }, 100);

    return () => {
      console.log('🧹 Cleaning up HTTP polling WebSocket provider');
      intervalsRef.current.forEach(interval => clearInterval(interval));
      intervalsRef.current = [];
      setIsConnected(false);
    };
  }, [emit]);

  const contextValue: WebSocketContextType = {
    isConnected,
    lastMessage,
    sendMessage,
    subscribe
  };

  return (
    <WebSocketContext.Provider value={contextValue}>
      {children}
    </WebSocketContext.Provider>
  );
}