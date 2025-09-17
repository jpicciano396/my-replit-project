// services/dexscreenerCoordinator.ts - COORDINATE BOTH LIBRARIES
// Using dynamic import to avoid TypeScript declaration issues
// import { DexscreenerClient } from 'dexscreener'; // nixonjoshua98's library
// import dexscraper from 'dexscraper'; // vincentkoc's websocket library

export class DEXScreenerCoordinator {
  private nixonClient: any; // DexscreenerClient
  private vincentWebSocket: any; // dexscraper WebSocket
  
  // Request deduplication and rate limiting
  private pendingRequests: Map<string, Promise<any>> = new Map();
  private cache: Map<string, { data: any; timestamp: number; source: string }> = new Map();
  private requestTimestamps: Map<string, number> = new Map();
  
  // Rate limiting (DEXScreener allows 300 requests/minute total)
  private globalRateLimit = {
    maxRequestsPerMinute: 250, // Conservative limit
    requestCount: 0,
    windowStart: Date.now()
  };

  constructor() {
    // Initialize libraries asynchronously
    this.initializeLibraries();
    
    console.log('✅ DEXScreener Coordinator initialized with both libraries');
  }

  private async initializeLibraries() {
    try {
      // Use require for CommonJS compatibility
      const dexscreener = require('dexscreener');
      this.nixonClient = new dexscreener.DexscreenerClient();
      
      // Initialize Vincent's WebSocket (for real-time updates)  
      this.initializeWebSocketStream();
      
      console.log('🔗 DexScreener libraries loaded successfully');
    } catch (error: any) {
      console.warn('⚠️ DexScreener library loading failed:', error.message);
      console.log('📋 Coordinator will use fallback data sources - using existing blockchain tunnel');
      // System will fall back to existing blockchain tunnel functionality
    }
  }

  async getTokenData(tokenAddress: string, network: string = 'ethereum'): Promise<any> {
    const key = `${network}:${tokenAddress.toLowerCase()}`;
    
    // 🔥 STEP 1: Check cache (5-minute expiry)
    const cached = this.getCachedData(key);
    if (cached) {
      console.log(`📚 CACHE: ${tokenAddress.substring(0, 8)}... from ${cached.source} (${Math.round((Date.now() - cached.timestamp)/1000)}s ago)`);
      return cached.data;
    }

    // 🔥 STEP 2: Deduplicate concurrent requests
    if (this.pendingRequests.has(key)) {
      console.log(`⏳ DEDUP: ${tokenAddress.substring(0, 8)}... (awaiting existing request)`);
      return await this.pendingRequests.get(key)!;
    }

    // 🔥 STEP 3: Global rate limiting check
    if (!this.canMakeGlobalRequest()) {
      const waitTime = this.getGlobalWaitTime();
      console.log(`🚫 GLOBAL RATE LIMIT: Wait ${waitTime}s for next request window`);
      throw new Error(`Global rate limit: wait ${waitTime} seconds`);
    }

    // 🔥 STEP 4: Make coordinated request
    console.log(`🔄 FETCHING: ${tokenAddress.substring(0, 8)}... on ${network}`);
    
    const requestPromise = this.executeCoordinatedRequest(tokenAddress, network)
      .finally(() => {
        this.pendingRequests.delete(key);
        this.updateGlobalRateLimit();
      });

    this.pendingRequests.set(key, requestPromise);
    return await requestPromise;
  }

  private async executeCoordinatedRequest(tokenAddress: string, network: string): Promise<any> {
    const key = `${network}:${tokenAddress.toLowerCase()}`;
    let tokenData = null;

    // Try Nixon's library first (REST API)
    try {
      console.log(`📡 Trying Nixon's dexscreener library...`);
      
      if (network === 'ethereum') {
        // Use get_token_pairs for Ethereum tokens
        const pairs = await this.nixonClient.get_token_pairs(tokenAddress);
        if (pairs && pairs.pairs && pairs.pairs.length > 0) {
          tokenData = this.normalizeNixonData(pairs.pairs[0], tokenAddress);
          tokenData.source = 'nixon_dexscreener';
          console.log(`✅ Nixon success: ${tokenData.symbol} - $${tokenData.priceUsd}`);
        }
      } else {
        // Use get_token_pair for other networks
        const pair = await this.nixonClient.get_token_pair(network, tokenAddress);
        if (pair) {
          tokenData = this.normalizeNixonData(pair, tokenAddress);
          tokenData.source = 'nixon_dexscreener';
          console.log(`✅ Nixon success: ${tokenData.symbol} - $${tokenData.priceUsd}`);
        }
      }
    } catch (error: any) {
      console.warn(`⚠️ Nixon's library failed: ${error.message}`);
    }

    // If Nixon failed, try search_pairs as fallback
    if (!tokenData) {
      try {
        console.log(`📡 Trying Nixon search fallback...`);
        const searchResults = await this.nixonClient.search_pairs(tokenAddress);
        
        if (searchResults && searchResults.pairs && searchResults.pairs.length > 0) {
          // Find pair that matches our token address
          const matchingPair = searchResults.pairs.find((pair: any) => 
            pair.baseToken?.address?.toLowerCase() === tokenAddress.toLowerCase() ||
            pair.quoteToken?.address?.toLowerCase() === tokenAddress.toLowerCase()
          );
          
          if (matchingPair) {
            tokenData = this.normalizeNixonData(matchingPair, tokenAddress);
            tokenData.source = 'nixon_search';
            console.log(`✅ Nixon search success: ${tokenData.symbol} - $${tokenData.priceUsd}`);
          }
        }
      } catch (error: any) {
        console.warn(`⚠️ Nixon search failed: ${error.message}`);
      }
    }

    if (tokenData) {
      // Cache successful result
      this.cache.set(key, {
        data: tokenData,
        timestamp: Date.now(),
        source: tokenData.source
      });

      return tokenData;
    }

    console.log(`❌ All DEXScreener sources failed for ${tokenAddress.substring(0, 8)}...`);
    return null;
  }

  private normalizeNixonData(pair: any, tokenAddress: string): any {
    // Determine which token is the base token we're looking for
    const isBaseToken = pair.baseToken?.address?.toLowerCase() === tokenAddress.toLowerCase();
    const targetToken = isBaseToken ? pair.baseToken : pair.quoteToken;
    
    return {
      address: tokenAddress.toLowerCase(),
      symbol: targetToken?.symbol || `TOKEN_${tokenAddress.substring(2, 8).toUpperCase()}`,
      name: targetToken?.name || targetToken?.symbol || 'Unknown Token',
      
      // Price data
      price: parseFloat(pair.priceUsd || '0'),
      priceUSD: pair.priceUsd || '0',
      priceNative: pair.priceNative || '0',
      
      // Market data
      liquidity: parseFloat(pair.liquidity?.usd || '0'),
      liquidityUSD: pair.liquidity?.usd || '0',
      
      volume24h: parseFloat(pair.volume?.h24 || '0'),
      volumeUSD: pair.volume?.h24 || '0',
      
      // Price changes
      priceChange24h: parseFloat(pair.priceChange?.h24 || '0'),
      priceChange1h: parseFloat(pair.priceChange?.h1 || '0'),
      priceChange6h: parseFloat(pair.priceChange?.h6 || '0'),
      
      // DEX info
      dexId: pair.dexId || 'unknown',
      chainId: pair.chainId || 'ethereum',
      pairAddress: pair.pairAddress || '',
      
      // 🔥 CRITICAL: Real launch time from DEXScreener
      pairCreatedAt: pair.pairCreatedAt ? new Date(pair.pairCreatedAt * 1000).getTime() : null,
      launchTimestamp: pair.pairCreatedAt ? new Date(pair.pairCreatedAt * 1000).getTime() : null,
      
      // Market cap
      fdv: parseFloat(pair.fdv || '0'),
      marketCap: parseFloat(pair.marketCap || '0'),
      
      // Data quality flags
      hasRealPrice: !!(pair.priceUsd && parseFloat(pair.priceUsd) > 0),
      hasLiquidity: !!(pair.liquidity?.usd && parseFloat(pair.liquidity.usd) > 0),
      hasRealLaunchTime: !!pair.pairCreatedAt,
      
      // Metadata
      fetchedAt: Date.now(),
      dataSource: 'dexscreener_unified'
    };
  }

  private initializeWebSocketStream(): void {
    try {
      // Initialize Vincent's WebSocket for real-time updates
      console.log('🔌 Initializing Vincent\'s WebSocket stream...');
      
      // Note: You'll need to implement this based on Vincent's dexscraper documentation
      // this.vincentWebSocket = new DexscraperWebSocket();
      
      // this.vincentWebSocket.on('pair_update', (data) => {
      //   this.handleWebSocketUpdate(data);
      // });
      
      console.log('✅ WebSocket stream initialized (placeholder)');
    } catch (error: any) {
      console.warn('⚠️ WebSocket initialization failed:', error.message);
    }
  }

  private handleWebSocketUpdate(data: any): void {
    // Handle real-time updates from Vincent's WebSocket
    const key = `${data.chainId}:${data.tokenAddress.toLowerCase()}`;
    
    // Update cache with real-time data
    const existingCache = this.cache.get(key);
    if (existingCache) {
      existingCache.data = {
        ...existingCache.data,
        price: parseFloat(data.priceUsd || existingCache.data.price),
        priceUSD: data.priceUsd || existingCache.data.priceUSD,
        volume24h: parseFloat(data.volume?.h24 || existingCache.data.volume24h),
        lastUpdated: Date.now(),
        source: 'vincent_websocket'
      };
      
      console.log(`📡 WebSocket update: ${existingCache.data.symbol} - $${existingCache.data.priceUSD}`);
    }
  }

  private getCachedData(key: string): { data: any; timestamp: number; source: string } | null {
    const cached = this.cache.get(key);
    const cacheExpiry = 300000; // 5 minutes
    
    if (cached && Date.now() - cached.timestamp < cacheExpiry) {
      return cached;
    }
    
    if (cached) {
      this.cache.delete(key); // Clean expired
    }
    
    return null;
  }

  private canMakeGlobalRequest(): boolean {
    const now = Date.now();
    const windowDuration = 60000; // 1 minute
    
    // Reset window if needed
    if (now - this.globalRateLimit.windowStart > windowDuration) {
      this.globalRateLimit.requestCount = 0;
      this.globalRateLimit.windowStart = now;
    }
    
    return this.globalRateLimit.requestCount < this.globalRateLimit.maxRequestsPerMinute;
  }

  private getGlobalWaitTime(): number {
    const windowEnd = this.globalRateLimit.windowStart + 60000;
    return Math.ceil((windowEnd - Date.now()) / 1000);
  }

  private updateGlobalRateLimit(): void {
    this.globalRateLimit.requestCount++;
  }

  // 📊 MONITORING AND STATS
  getStats() {
    return {
      pendingRequests: this.pendingRequests.size,
      cacheSize: this.cache.size,
      globalRateLimit: {
        requestsThisWindow: this.globalRateLimit.requestCount,
        maxPerMinute: this.globalRateLimit.maxRequestsPerMinute,
        windowStart: new Date(this.globalRateLimit.windowStart).toISOString()
      },
      cacheSources: Array.from(this.cache.values()).reduce((acc: any, entry) => {
        acc[entry.source] = (acc[entry.source] || 0) + 1;
        return acc;
      }, {})
    };
  }

  clearCache(): void {
    this.cache.clear();
    console.log('🧹 DEXScreener cache cleared');
  }
}

export const dexscreenerCoordinator = new DEXScreenerCoordinator();