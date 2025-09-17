import { useState, useEffect, useCallback, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useWebSocketContext } from '@/providers/WebSocketProvider';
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
  const [isInitialized, setIsInitialized] = useState(false);
  const hasWsActivityRef = useRef(false);
  
  const { isConnected, subscribe, sendMessage } = useWebSocketContext();
  const { toast } = useToast();
  const wsError = isConnected ? null : 'WebSocket disconnected';

  // Persist tokens to survive component remounts
  const persistTokens = useCallback((newTokens: Token[]) => {
    try {
      sessionStorage.setItem('txsniper_tokens', JSON.stringify({
        tokens: newTokens,
        timestamp: Date.now()
      }));
    } catch (error) {
      console.warn('Failed to persist tokens:', error);
    }
  }, []);

  // Enhanced setTokens that persists to sessionStorage
  const setTokensWithPersistence = useCallback((tokensOrUpdater: Token[] | ((prev: Token[]) => Token[])) => {
    setTokens(prev => {
      const newTokens = typeof tokensOrUpdater === 'function' ? tokensOrUpdater(prev) : tokensOrUpdater;
      persistTokens(newTokens);
      return newTokens;
    });
  }, [persistTokens]);

  // Helper function to validate real memecoin tokens
  const isValidRealToken = useCallback((token: any): boolean => {
    // Reject emergency queue and fake sources
    if (!token.source || token.source === 'EMERGENCY_QUEUE' || token.source === 'TOKEN_QUEUE') {
      return false;
    }
    
    // Only allow real sources
    if (!token.source.includes('REAL_') && !token.source.includes('DEXSCREENER_') && !token.source.includes('BLOCKCHAIN_')) {
      return false;
    }
    
    // Block major crypto symbols
    const majorSymbols = ['ETH', 'ETHEREUM', 'BSC', 'WBNB', 'WETH', 'BNB', 'USDT', 'USDC', 'DAI', 'BTC'];
    if (majorSymbols.includes(token.symbol?.toUpperCase())) {
      return false;
    }
    
    // Require valid 42-char address
    if (!token.address || token.address.length !== 42 || !token.address.startsWith('0x')) {
      return false;
    }
    
    return true;
  }, []);

  // Hydrate tokens from sessionStorage on mount with strict filtering
  useEffect(() => {
    try {
      const stored = sessionStorage.getItem('txsniper_tokens');
      if (stored) {
        const { tokens: storedTokens, timestamp } = JSON.parse(stored);
        // Use stored tokens if they're less than 5 minutes old
        if (Date.now() - timestamp < 5 * 60 * 1000 && Array.isArray(storedTokens) && storedTokens.length > 0) {
          // STRICT FILTER: Only load real memecoin tokens, reject all fake tokens
          const validTokens = storedTokens.filter(isValidRealToken);
          
          console.log(`🛡️ FILTERED CACHED TOKENS: ${storedTokens.length} total → ${validTokens.length} valid real tokens`);
          
          if (validTokens.length > 0) {
            console.log('🚀 Hydrating tokens from sessionStorage:', validTokens.length);
            setTokens(validTokens);
            setIsInitialized(true);
          } else {
            console.log('🧹 No valid real tokens in cache - starting fresh');
            // Clear the cache of fake tokens
            sessionStorage.removeItem('txsniper_tokens');
          }
        }
      }
    } catch (error) {
      console.warn('Failed to hydrate tokens from sessionStorage:', error);
    }
  }, [isValidRealToken]);

  // Fetch initial data only once, don't refetch to avoid overriding WebSocket updates
  const { data: initialTokens, isLoading: tokensLoading, error: tokensError } = useQuery({
    queryKey: ['/api/tokens/recent'],
    refetchInterval: false, // Disable refetching to prevent overriding live WebSocket data
    staleTime: Infinity, // Keep initial data fresh forever since WebSocket handles updates
    select: (data) => Array.isArray(data) ? data : (data?.tokens || [])
  });

  // Process initial tokens from API when received
  useEffect(() => {
    if (initialTokens && Array.isArray(initialTokens) && !isInitialized) {
      console.log('🔄 Processing initial tokens from API:', initialTokens.length);
      setTokensWithPersistence(initialTokens);
      setIsInitialized(true);
    }
  }, [initialTokens, isInitialized, setTokensWithPersistence]);

  const { data: initialAlerts, error: alertsError } = useQuery({
    queryKey: ['/api/alerts'],
    refetchInterval: 10000, // Refetch every 10 seconds
  });

  const { data: initialStats, error: statsError } = useQuery({
    queryKey: ['/api/stats'],
    refetchInterval: 5000, // Refetch every 5 seconds
  });

  // Handle WebSocket messages using subscription pattern
  useEffect(() => {
    const unsubscribe = subscribe((message: WebSocketMessage) => {
      console.log('Received WebSocket message:', message.type, message.data);

      switch (message.type) {
        case 'new_token':
          const newTokenData = message.data as NewTokenData;
          
          // STRICT VALIDATION: Only allow real memecoin tokens
          if (!isValidRealToken(newTokenData)) {
            console.log('🚫 REJECTED FAKE TOKEN from WebSocket:', newTokenData.symbol, 'source:', newTokenData.source);
            break; // Stop processing fake tokens
          }
          
        console.log('✅ Adding REAL token:', newTokenData.name, newTokenData.address);
        hasWsActivityRef.current = true;
        setTokensWithPersistence(prev => {
          // Add new token to the beginning and limit to 50 tokens
          const updated = [newTokenData, ...prev.filter(t => t.id !== newTokenData.id)];
          return updated.slice(0, 50);
        });
        
        // Show toast notification for new token
        const safeName = newTokenData.name || newTokenData.symbol || `TOKEN_${newTokenData.address?.slice(0, 6)}` || 'Unknown Token';
        const safeSymbol = newTokenData.symbol || newTokenData.name?.slice(0, 6) || `TOKEN_${newTokenData.address?.slice(0, 6)}` || 'UNK';
        
        toast({
          title: "🚀 New Token Detected!",
          description: `${safeName} (${safeSymbol}) launched on ${newTokenData.network.toUpperCase()}`,
          duration: 5000,
        });
        break;

      case 'price_update': {
        // 🚫 CRITICAL FIX: Only update existing tokens, NEVER create new ones from price updates!
        // Price updates are for existing tokens only - they should NOT create "new" tokens
        // Real new tokens must come from new_token events with authentic blockchain launch data
        
          const updateData = message.data;
        console.log('📊 Price update received for:', updateData.address);
        hasWsActivityRef.current = true;
        
        // 🔧 Normalize incoming data to preserve real liquidity
        const normalizedUpdate = { ...updateData };
        if (normalizedUpdate.liquidity && (!normalizedUpdate.liquidityUSD || normalizedUpdate.liquidityUSD === '1')) {
          normalizedUpdate.liquidityUSD = String(normalizedUpdate.liquidity);
        }
        
        setTokensWithPersistence(prev => {
          const existingTokenIndex = prev.findIndex(token => 
            token.address.toLowerCase() === normalizedUpdate.address.toLowerCase()
          );
          
          if (existingTokenIndex >= 0) {
            // ✅ Update existing token - preserve real liquidity data
            const existingToken = prev[existingTokenIndex];
            const updatedToken = { 
              ...existingToken, 
              ...normalizedUpdate,
              // 🔒 CRITICAL: Never allow price updates to change launch times!
              // These must remain unchanged from original blockchain data
              launchedAt: existingToken.launchedAt,
              createdAt: existingToken.createdAt,  
              discoveredAt: existingToken.discoveredAt
            };
            
            // Don't overwrite real liquidity with placeholder '1'
            if (normalizedUpdate.liquidityUSD === '1' && existingToken.liquidityUSD && existingToken.liquidityUSD !== '1') {
              updatedToken.liquidityUSD = existingToken.liquidityUSD;
              updatedToken.displayLiquidity = existingToken.displayLiquidity;
            }
            
            console.log('💰 Updated existing token price:', existingToken.symbol, updatedToken.currentPrice);
            return prev.map((token, index) => 
              index === existingTokenIndex ? updatedToken : token
            );
          } else {
            // 🚫 STOP: Do NOT create tokens from price updates!
            // This was the root cause of showing old tokens as "newly launched"
            console.log('⚠️ Ignoring price update for unknown token (not creating fake token):', normalizedUpdate.address);
            return prev; // Return unchanged - no new token creation
          }
        });
        break;
      }

        case 'alert':
          const newAlert = message.data as Alert;
        setAlerts(prev => [newAlert, ...prev.slice(0, 19)]); // Keep latest 20 alerts
        
        // Show toast notification for alerts based on severity
        const alertEmoji = newAlert.severity === 'critical' ? '🚨' : 
                          newAlert.severity === 'high' ? '⚠️' : 
                          newAlert.severity === 'medium' ? '⚡' : '📊';
        
        toast({
          title: `${alertEmoji} ${newAlert.title || 'Alert'}`,
          description: newAlert.message || 'Alert notification',
          variant: newAlert.severity === 'critical' || newAlert.severity === 'high' ? 'destructive' : 'default',
          duration: newAlert.severity === 'critical' ? 8000 : 5000,
        });
        break;

        case 'stats_update':
          const statsUpdate = message.data as ScannerStats;
        setStats(statsUpdate);
        break;

        case 'connection_status':
          const statusUpdate = message.data as ConnectionStatus;
        setConnectionStatus(statusUpdate);
        break;

        case 'enhanced_price_update':
          // Handle enhanced price updates with volatility and risk data
          const enhancedUpdateData = message.data as any;
        hasWsActivityRef.current = true;
        setTokensWithPersistence(prev =>
          prev.map(token =>
            token.address.toLowerCase() === enhancedUpdateData.address.toLowerCase()
              ? { 
                  ...token, 
                  currentPrice: enhancedUpdateData.currentPrice,
                  liquidityUSD: enhancedUpdateData.liquidityUSD,
                  marketCapUSD: enhancedUpdateData.marketCapUSD,
                  volume24hUSD: enhancedUpdateData.volume24hUSD,
                  priceChange24h: enhancedUpdateData.priceChange24h,
                  volatility: enhancedUpdateData.volatility,
                  risk: enhancedUpdateData.risk,
                  enhanced: enhancedUpdateData.enhanced
                }
              : token
          )
        );
        break;

        case 'flow_indicators_update':
          // Handle real-time flow indicators updates
          const flowUpdateData = message.data as any;
        console.log('🌊 Flow indicators update received:', flowUpdateData);
        hasWsActivityRef.current = true;
        
        setTokensWithPersistence(prev =>
          prev.map(token =>
            token.address.toLowerCase() === flowUpdateData.address.toLowerCase()
              ? { 
                  ...token, 
                  flowIndicators: {
                    whaleActivity: flowUpdateData.whaleActivity,
                    poolDepth: flowUpdateData.poolDepth,
                    liquidityFlow: flowUpdateData.liquidityFlow,
                    arbitragePressure: flowUpdateData.arbitragePressure,
                    mempoolAnalysis: flowUpdateData.mempoolAnalysis,
                    derivedMetrics: flowUpdateData.derivedMetrics,
                    direction: flowUpdateData.direction,
                    strength: flowUpdateData.strength,
                    risk: flowUpdateData.risk,
                    opportunity: flowUpdateData.opportunity,
                    lastUpdated: flowUpdateData.lastUpdated
                  }
                }
              : token
          )
        );
        
        // Show toast notification for high opportunity flow indicators
        if (flowUpdateData.opportunity && flowUpdateData.opportunity > 75) {
          toast({
            title: "🌊 High Flow Opportunity",
            description: `${flowUpdateData.symbol || 'Token'} shows ${flowUpdateData.strength} ${flowUpdateData.direction} flow momentum`,
            duration: 6000,
          });
        }
        break;

        case 'trading_alert':
          // Handle volatility/trading alerts with enhanced data
          const volatilityAlert = message.data as any;
        console.log('⚡ Trading alert received:', volatilityAlert);
        
        // Safe coercion to prevent undefined values
        const token = volatilityAlert.token || 'Token';
        const priceChange = Number.isFinite(+volatilityAlert.priceChange) ? Number(volatilityAlert.priceChange) : 0;
        const riskLevel = volatilityAlert.risk?.level || 'Unknown';
        const alertType = volatilityAlert.alertType || 'price_movement';
        
        // Create alert for the alerts feed
        const newVolatilityAlert = {
          id: `volatility-${Date.now()}`,
          tokenId: null,
          type: 'trading',
          severity: Math.abs(priceChange) > 50 ? 'high' : 'medium',
          title: `${alertType === 'high_volatility' ? '⚡ High Volatility' : '📈 Price Movement'}: ${token}`,
          message: `${token} ${priceChange > 0 ? '📈' : '📉'} ${priceChange > 0 ? '+' : ''}${priceChange.toFixed(2)}% | Risk: ${riskLevel}`,
          isRead: false,
          createdAt: new Date(),
          tokenAddress: volatilityAlert.address,
          timestamp: volatilityAlert.timestamp,
          metadata: {
            priceChange: volatilityAlert.priceChange,
            oldPrice: volatilityAlert.oldPrice,
            newPrice: volatilityAlert.newPrice,
            volatility: volatilityAlert.volatility,
            risk: volatilityAlert.risk,
            alertType: volatilityAlert.alertType
          }
        };
        
        setAlerts(prev => [newVolatilityAlert, ...prev.slice(0, 19)]);
        
        // Show toast notification with safe fallbacks
        toast({
          title: newVolatilityAlert.title || '📈 Price Movement',
          description: newVolatilityAlert.message || 'No details available',
          variant: newVolatilityAlert.severity === 'high' ? 'destructive' : 'default',
          duration: 7000,
        });
        break;

        case 'token_metrics_update': {
          // Handle real-time token metrics updates from MetricsCoordinator
          const { tokenAddress, network, metrics, sources, isNewData, raceWinner, timestamp } = message.data;
        console.log('📊 Token metrics update received:', { tokenAddress, network, price: metrics.price, liquidity: metrics.liquidityUSD });
        hasWsActivityRef.current = true;
        
        setTokensWithPersistence(prev => prev.map(token => {
          if (token.address.toLowerCase() === tokenAddress.toLowerCase() && token.network === network) {
            return {
              ...token,
              currentPrice: metrics.price,               // string; keep precision
              liquidityUSD: metrics.liquidityUSD,
              volume24hUSD: metrics.volume24h,
              marketCapUSD: metrics.marketCap ?? token.marketCapUSD,
              holderCount: metrics.holderCount ?? token.holderCount,
              priceChange24h: metrics.priceChange24h ?? token.priceChange24h,
              // Store volatility data in metadata for compatibility
              metadata: {
                ...(typeof token.metadata === 'object' && token.metadata ? token.metadata : {}),
                volatility_1m: metrics.volatility_1m,
                volatility_5m: metrics.volatility_5m,
                volatility_1h: metrics.volatility_1h,
                coordinator: {
                  sources,
                  isNewData,
                  raceWinner,
                  quality: metrics.dataQuality?.quality,
                  confidence: metrics.dataQuality?.confidence,
                  freshness: metrics.dataQuality?.freshness,
                  lastUpdated: metrics.lastUpdated ?? timestamp,
                }
              },
            };
          }
          return token;
        }));
          break;
        }
      default:
        // Handle unknown message types
        break;
    }
    });
    
    // Return cleanup function to unsubscribe
    return unsubscribe;
  }, [subscribe]);

  // Initialize data from API calls only once to avoid overriding WebSocket updates
  useEffect(() => {
    if (initialTokens && Array.isArray(initialTokens) && !isInitialized && tokens.length === 0 && !hasWsActivityRef.current) {
      console.log('🚀 Initializing tokens from API (no stored tokens, no WS activity):', initialTokens.length);
      setTokensWithPersistence(initialTokens);
      setIsInitialized(true);
    }
  }, [initialTokens, isInitialized, tokens.length, setTokensWithPersistence]);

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
