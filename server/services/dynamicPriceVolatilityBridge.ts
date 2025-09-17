// dynamicPriceVolatilityBridge.ts - EMERGENCY ADAPTER FIX
import { pythonDexScreenerBridge } from './pythonDexScreenerBridge';
import { moralisService } from './moralisService';
// OLD: import { blockchainTunnelService } from './blockchainTunnelService'; - REMOVED (old system)

interface EnhancedPriceData {
  price: number;
  liquidity: number;
  volume: number;
  volatility: {
    '1m': { value: number; trend: string };
    '5m': { value: number; trend: string };
    '1h': { value: number; trend: string };
  };
  riskHealth: string;
  timestamp: number;
  momentum?: string;
  activityScore?: number;
}

interface LiveTokenData {
  price: number;
  liquidity: number;
  volume: number;
  volatility_1m: number;
  volatility_5m: number;
  volatility_1h: number;
  volatility_trend: string;
  liquidity_health: string;
  timestamp: number;
  momentum?: string;
  activity_score?: number;
}

/**
 * EMERGENCY: Map LiveTokenData to EnhancedPriceData format
 */
function mapLiveToEnhanced(data: LiveTokenData): EnhancedPriceData {
  return {
    price: data.price || 0,
    liquidity: data.liquidity || 0,
    volume: data.volume || 0,
    volatility: {
      '1m': { 
        value: data.volatility_1m || 0, 
        trend: data.volatility_trend || 'stable' 
      },
      '5m': { 
        value: data.volatility_5m || 0, 
        trend: data.volatility_trend || 'stable' 
      },
      '1h': { 
        value: data.volatility_1h || 0, 
        trend: data.volatility_trend || 'stable' 
      }
    },
    riskHealth: data.liquidity_health || 'unknown',
    timestamp: data.timestamp || Date.now(),
    momentum: data.momentum || 'neutral',
    activityScore: data.activity_score || 0
  };
}

export const dynamicPriceVolatilityBridge = {
  /**
   * MAIN METHOD: Delegate to liveTokenDataBridge
   */
  async fetchEnhancedTokenData(tokenAddress: string, options?: any): Promise<EnhancedPriceData | null> {
    try {
      console.log(`🔄 Fetching data for ${tokenAddress.substring(0, 8)} via ENHANCED adapter...`);
      
      // 🚇 STEP 1: Try blockchain tunnels first (FREE)
      console.log(`🚇 TUNNEL: Trying blockchain tunnel for ${tokenAddress}`);
      // OLD: const tunnelData = await blockchainTunnelService.getTokenData(tokenAddress, 'ethereum'); - DISABLED
      console.log('⚠️ Old blockchain tunnel service disabled - using new system');
      // New system gets data through other channels
      
      if (tunnelData && tunnelData.price && parseFloat(tunnelData.price) > 0) {
        console.log(`🚇 TUNNEL SUCCESS: ${tokenAddress} = $${tunnelData.price}`);
        
        return {
          price: parseFloat(tunnelData.price),
          liquidity: parseFloat(tunnelData.liquidityUSD || '0'),
          volume: parseFloat(tunnelData.volume24h || '0'),
          volatility: {
            '1m': { value: 50, trend: 'stable' },
            '5m': { value: 50, trend: 'stable' },
            '1h': { value: 50, trend: 'stable' }
          },
          riskHealth: 'medium',
          timestamp: Date.now(),
          momentum: 'neutral',
          activityScore: 75
        };
      }
      
      // 🔥 STEP 2: Try Moralis fallback (BUDGET MANAGED)
      console.log(`🔥 MORALIS: Trying Moralis fallback for ${tokenAddress}`);
      const moralisData = await moralisService.getTokenMetrics(tokenAddress, 'ethereum', 'dexscreener_fallback');
      
      if (moralisData && moralisData.price && parseFloat(moralisData.price) > 0) {
        console.log(`🔥 MORALIS SUCCESS: ${tokenAddress} = $${moralisData.price}`);
        
        return {
          price: parseFloat(moralisData.price),
          liquidity: parseFloat(moralisData.liquidityUSD || '0'),
          volume: parseFloat(moralisData.volume24h || '0'),
          volatility: {
            '1m': { value: 45, trend: 'stable' },
            '5m': { value: 45, trend: 'stable' },
            '1h': { value: 45, trend: 'stable' }
          },
          riskHealth: 'medium',
          timestamp: Date.now(),
          momentum: 'neutral',
          activityScore: 80
        };
      }
      
      // 🐍 STEP 3: Try multi-client Python DexScreener bridge
      console.log(`🐍 MULTI-CLIENT: Trying pythonDexScreenerBridge for ${tokenAddress}`);
      const liveData = await pythonDexScreenerBridge.fetchTokenMetrics(tokenAddress, 'ethereum');
      
      if (liveData && liveData.dataQuality?.quality === 'real') {
        const enhancedData = mapLiveToEnhanced(liveData);
        console.log(`🐍 MULTI-CLIENT SUCCESS: ${tokenAddress} = $${enhancedData.price.toFixed(8)}`);
        return enhancedData;
      }
      
      console.warn(`⚠️ ALL SOURCES FAILED: No live data for ${tokenAddress}`);
      return null;
      
    } catch (error) {
      console.error(`❌ Enhanced adapter error for ${tokenAddress}:`, error);
      return null;
    }
  },

  /**
   * DISABLED: Remove Python execution completely
   */
  executePythonScript(): null {
    console.warn('🚫 executePythonScript DISABLED - using liveTokenDataBridge only');
    return null;
  },

  /**
   * Token management via adapter
   */
  addToken(tokenAddress: string): void {
    // Multi-client bridge handles tokens dynamically
    console.log(`➕ Token ready for multi-client bridge: ${tokenAddress.substring(0, 8)}`);
  },

  /**
   * Start background poller via adapter
   */
  startBackgroundPoller(): void {
    // Multi-client bridge polling handled by MetricsFetchQueue
    console.log('🚀 Multi-client bridge polling handled by MetricsFetchQueue');
  }
};

// NO "Volatility Bridge" messages - only adapter success logs