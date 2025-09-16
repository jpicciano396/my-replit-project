import { useState, useEffect, useCallback } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useWebSocket } from './useWebSocket';
import { useToast } from './use-toast';
import { Token, Alert, ScannerStats, ConnectionStatus, WebSocketMessage, NewTokenData } from '@shared/schema';

export interface UseTokenScannerReturn {
  tokens: Token[];
  alerts: Alert[];
  stats: ScannerStats | null;
  connectionStatus: ConnectionStatus | null;
  isLoading: boolean;
  error: string | null;
}

export function useTokenScanner(): UseTokenScannerReturn {
  const [tokens, setTokens] = useState<Token[]>([]);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [stats, setStats] = useState<ScannerStats | null>(null);
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus | null>(null);
  
  const { lastMessage, error: wsError } = useWebSocket();
  const { toast } = useToast();

  // Fetch initial data
  const { data: initialTokens, isLoading: tokensLoading, error: tokensError } = useQuery({
    queryKey: ['/api/tokens/recent'],
    refetchInterval: 10000, // Refetch every 10 seconds as fallback
  });

  const { data: initialAlerts, error: alertsError } = useQuery({
    queryKey: ['/api/alerts'],
    refetchInterval: 10000, // Refetch every 10 seconds
  });

  const { data: initialStats, error: statsError } = useQuery({
    queryKey: ['/api/stats'],
    refetchInterval: 5000, // Refetch every 5 seconds
  });

  // Handle WebSocket messages
  useEffect(() => {
    if (!lastMessage) return;

    console.log('Received WebSocket message:', lastMessage.type, lastMessage.data);

    switch (lastMessage.type) {
      case 'new_token':
        const newTokenData = lastMessage.data as NewTokenData;
        console.log('Adding new token:', newTokenData.name, newTokenData.address);
        setTokens(prev => {
          // Add new token to the beginning and limit to 50 tokens
          const updated = [newTokenData, ...prev.filter(t => t.id !== newTokenData.id)];
          return updated.slice(0, 50);
        });
        
        // Show toast notification for new token
        toast({
          title: "🚀 New Token Detected!",
          description: `${newTokenData.name} (${newTokenData.symbol}) launched on ${newTokenData.network.toUpperCase()}`,
          duration: 5000,
        });
        break;

      case 'price_update':
        // Handle price updates for existing tokens
        const updateData = lastMessage.data;
        setTokens(prev => 
          prev.map(token => 
            token.address === updateData.address 
              ? { ...token, ...updateData }
              : token
          )
        );
        break;

      case 'alert':
        const newAlert = lastMessage.data as Alert;
        setAlerts(prev => [newAlert, ...prev.slice(0, 19)]); // Keep latest 20 alerts
        
        // Show toast notification for alerts based on severity
        const alertEmoji = newAlert.severity === 'critical' ? '🚨' : 
                          newAlert.severity === 'high' ? '⚠️' : 
                          newAlert.severity === 'medium' ? '⚡' : '📊';
        
        toast({
          title: `${alertEmoji} ${newAlert.title}`,
          description: newAlert.message,
          variant: newAlert.severity === 'critical' || newAlert.severity === 'high' ? 'destructive' : 'default',
          duration: newAlert.severity === 'critical' ? 8000 : 5000,
        });
        break;

      case 'stats_update':
        const statsUpdate = lastMessage.data as ScannerStats;
        setStats(statsUpdate);
        break;

      case 'connection_status':
        const statusUpdate = lastMessage.data as ConnectionStatus;
        setConnectionStatus(statusUpdate);
        break;
    }
  }, [lastMessage]);

  // Initialize data from API calls
  useEffect(() => {
    if (initialTokens && Array.isArray(initialTokens)) {
      setTokens(initialTokens);
    }
  }, [initialTokens]);

  useEffect(() => {
    if (initialAlerts && Array.isArray(initialAlerts)) {
      setAlerts(initialAlerts);
    }
  }, [initialAlerts]);

  useEffect(() => {
    if (initialStats && typeof initialStats === 'object') {
      setStats(initialStats as ScannerStats);
    }
  }, [initialStats]);

  const error = wsError || tokensError || alertsError || statsError;

  return {
    tokens,
    alerts,
    stats,
    connectionStatus,
    isLoading: tokensLoading,
    error: error ? String(error) : null
  };
}
