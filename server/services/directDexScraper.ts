// server/services/directDexScraper.ts
import WebSocket from 'ws';
// Removed broken broadcast import - using injected callback instead

interface TokenPair {
  chainId: string;
  dexId: string;
  url: string;
  pairAddress: string;
  baseToken: {
    address: string;
    name: string;
    symbol: string;
  };
  quoteToken: {
    address: string;
    name: string;
    symbol: string;
  };
  priceNative: string;
  priceUsd: string;
  txns: {
    m5: { buys: number; sells: number };
    h1: { buys: number; sells: number };
    h6: { buys: number; sells: number };
    h24: { buys: number; sells: number };
  };
  volume: {
    h24: number;
    h6: number;
    h1: number;
    m5: number;
  };
  priceChange: {
    m5: number;
    h1: number;
    h6: number;
    h24: number;
  };
  liquidity?: {
    usd: number;
    base: number;
    quote: number;
  };
  fdv?: number;
  pairCreatedAt: number;
}


export class DirectDexScraper {
  private ws: WebSocket | null = null;
  private reconnectTimeout: NodeJS.Timeout | null = null;
  private isRunning = false;
  private broadcastCallback?: (type: string, data: any) => boolean;
  private stats = {
    totalScanned: 0,
    newToday: 0,
    runtime: 0,
    startTime: Date.now()
  };

  constructor(broadcastCallback?: (type: string, data: any) => boolean) {
    this.broadcastCallback = broadcastCallback;
    this.startScanning();
  }

  private async startScanning() {
    this.isRunning = true;
    this.stats.startTime = Date.now();
    console.log('🚀 DirectDexScraper starting...');

    // Start with REST API polling for immediate results
    this.startRestPolling();

    // Then try WebSocket for real-time updates
    this.connectWebSocket();

    // Update runtime stats every 2 minutes - RATE LIMITED
    setInterval(() => {
      this.stats.runtime = Math.floor((Date.now() - this.stats.startTime) / 1000);
      this.broadcastStats();
    }, 120000);
  }

  private async startRestPolling() {
    const pollInterval = setInterval(async () => {
      if (!this.isRunning) {
        clearInterval(pollInterval);
        return;
      }

      try {
        await this.fetchTrendingPairs();
      } catch (error) {
        console.error('❌ REST polling error:', error);
      }
    }, 60000); // Poll every 60 seconds - RATE LIMITED

    // Initial fetch with delay
    setTimeout(() => this.fetchTrendingPairs(), 5000);
  }

  private async fetchTrendingPairs() {
    try {
      // Use improved search queries targeting popular chains and tokens
      const searchQueries = [
        // Search for popular token names on Ethereum and BSC
        'https://api.dexscreener.com/latest/dex/search?q=USDC',
        'https://api.dexscreener.com/latest/dex/search?q=WETH', 
        'https://api.dexscreener.com/latest/dex/search?q=BNB',
        'https://api.dexscreener.com/latest/dex/search?q=PEPE',
        'https://api.dexscreener.com/latest/dex/search?q=DOGE',
        // General searches that often return new memecoins
        'https://api.dexscreener.com/latest/dex/search?q=meme',
        'https://api.dexscreener.com/latest/dex/search?q=coin'
      ];
      
      console.log('🔍 Fetching REAL memecoin tokens from DexScreener...');
      
      for (const [index, searchUrl] of searchQueries.entries()) {
        // Add delay between requests to respect rate limits
        if (index > 0) {
          await new Promise(resolve => setTimeout(resolve, 1000));
        }
        
        try {
          const response = await fetch(searchUrl, {
            headers: {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
              'Accept': 'application/json'
            },
            timeout: 10000
          });

          if (response.ok) {
            const data = await response.json();
            const pairs = data.pairs || [];
            console.log(`✅ SEARCH QUERY ${index + 1}: Found ${pairs.length} token pairs`);
            
            if (pairs.length > 0) {
              // Improved filtering - more inclusive of different chains but focused on quality
              const filteredPairs = pairs.filter((pair: TokenPair) => {
                // Accept multiple chain formats for Ethereum and BSC
                const chainId = pair.chainId?.toLowerCase() || '';
                const isTargetChain = chainId === 'ethereum' || chainId === 'bsc' || 
                                     chainId === 'eth' || chainId === 'bnb' ||
                                     chainId === '1' || chainId === '56';
                
                // More relaxed volume requirement for new tokens
                const hasVolume = pair.volume?.h24 > 100; // Reduced from 500 to 100
                const hasPrice = pair.priceUsd && parseFloat(pair.priceUsd) > 0;
                
                // STRICT timeframe for truly NEW tokens only
                const isRecentLaunch = pair.pairCreatedAt && 
                                     pair.pairCreatedAt > Date.now() - (6 * 60 * 60 * 1000); // Last 6 hours ONLY
                
                // Basic quality filters
                const hasBasicInfo = pair.baseToken?.symbol && pair.baseToken?.address;
                
                const passes = hasBasicInfo && hasPrice && hasVolume && isTargetChain && isRecentLaunch;
                
                if (passes) {
                  console.log(`🎯 APPROVED TOKEN: ${pair.baseToken.symbol} on ${pair.chainId} - Volume: $${pair.volume?.h24 || 0}, Price: $${pair.priceUsd}`);
                }
                
                return passes;
              });
              
              console.log(`🛡️ FILTERED: ${pairs.length} → ${filteredPairs.length} quality tokens`);
              
              if (filteredPairs.length > 0) {
                this.processPairs(filteredPairs, 'REAL_DEXSCREENER_SEARCH');
              }
            }
          } else {
            console.warn(`⚠️ SEARCH QUERY ${index + 1}: API returned ${response.status}`);
          }
        } catch (fetchError) {
          console.error(`❌ Error fetching from query ${index + 1}:`, fetchError);
        }
      }
    } catch (error) {
      console.error('❌ Error in fetchTrendingPairs:', error);
    }
  }

  private connectWebSocket() {
    // DISABLED WebSocket - causing 502 spam errors  
    console.log('🚫 WebSocket disabled to prevent API spam - using REST only');
    return;
  }

  private async processPairs(pairs: TokenPair[], source: string) {
    const now = Date.now();
    const todayStart = new Date().setHours(0, 0, 0, 0);
    let newTokensToday = 0;
    let successfulScans = 0;
    const scanStartTime = Date.now();

    pairs.forEach(pair => {
      try {
        this.stats.totalScanned++;
        
        // Check if token was created today
        if (pair.pairCreatedAt && pair.pairCreatedAt > todayStart) {
          newTokensToday++;
          this.stats.newToday++;
        }

        // Analyze for pump patterns
        this.analyzePumpPattern(pair);

        // Send to frontend
        this.broadcastTokenData(pair, source);
        
        successfulScans++;
      } catch (error) {
        console.error(`❌ Error processing pair ${pair.baseToken.symbol}:`, error);
      }
    });

    // Update performance metrics
    const scanDuration = Date.now() - scanStartTime;
    await this.updateScannerPerformance(pairs.length, successfulScans, scanDuration);

    console.log(`📊 Processed ${pairs.length} pairs from ${source}, ${newTokensToday} new today`);
  }

  private async updateScannerPerformance(totalScans: number, successfulScans: number, scanDuration: number) {
    try {
      const { storage } = await import('../storage.js');
      
      // Calculate metrics with safe defaults
      const safeSuccessRate = (totalScans > 0 && successfulScans >= 0) ? 
        Math.round((successfulScans / totalScans) * 100) : 0;
      const safeAvgResponseTime = (scanDuration > 0 && totalScans > 0) ? 
        Math.round(scanDuration / totalScans) : 100;
      const safeScansPerMinute = (scanDuration > 0 && totalScans > 0) ? 
        Math.min(Math.round((totalScans / (scanDuration / 1000)) * 60), 100) : 1;
      
      // Update storage with safe integer values only
      await storage.updateScannerStats({
        tokensScanned: Math.max(this.stats.totalScanned, 0),
        scansPerMinute: Math.max(safeScansPerMinute, 1),
        avgResponseTimeMs: Math.max(safeAvgResponseTime, 10),
        successRate: safeSuccessRate.toString(),
        lastUpdated: new Date()
      });
      
      console.log(`📊 PERF UPDATE: ${safeScansPerMinute}/min, ${safeAvgResponseTime}ms avg, ${safeSuccessRate}% success`);
      
    } catch (error) {
      console.error('❌ Failed to update scanner performance:', error);
    }
  }

  private analyzePumpPattern(pair: TokenPair) {
    const { priceChange, volume, liquidity } = pair;
    
    // Detect significant price movements
    if (priceChange?.h1 > 50 || priceChange?.m5 > 20) {
      console.log(`🚀 Pump Pattern Detected: ${pair.baseToken.symbol} +${priceChange.h1}% (1h)`);
      
      // Broadcast pump alert
      this.broadcastCallback?.('security', {
        alerts: [{
          id: `pump_${Date.now()}`,
          level: 'warn',
          msg: `🚀 Pump Pattern Detected: ${pair.baseToken.symbol} +${priceChange.h1?.toFixed(1)}% in 1h`,
          timestamp: Date.now(),
          token: pair.baseToken.symbol,
          change: priceChange.h1
        }]
      });
    }

    // Detect significant price movement on new tokens
    if (pair.pairCreatedAt > Date.now() - 24 * 60 * 60 * 1000 && priceChange?.h1 > 10) {
      console.log(`🔥 Significant price movement detected on new token: ${pair.baseToken.symbol}`);
      
      this.broadcastCallback?.('security', {
        alerts: [{
          id: `newtoken_${Date.now()}`,
          level: 'info',
          msg: `🔥 Significant price movement detected on new token: ${pair.baseToken.symbol} +${priceChange.h1?.toFixed(1)}%`,
          timestamp: Date.now(),
          token: pair.baseToken.symbol
        }]
      });
    }
  }

  private broadcastTokenData(pair: TokenPair, source: string) {
    const tokenData = {
      address: pair.baseToken.address,  // Use token address, not pair address
      symbol: pair.baseToken.symbol,
      name: pair.baseToken.name,
      price: parseFloat(pair.priceUsd) || 0,
      volume24h: pair.volume?.h24 || 0,
      liquidity: pair.liquidity?.usd || 0,
      priceChange1h: pair.priceChange?.h1 || 0,
      priceChange24h: pair.priceChange?.h24 || 0,
      chain: pair.chainId,
      dex: pair.dexId,
      createdAt: pair.pairCreatedAt,
      source,
      timestamp: Date.now()
    };

    console.log(`🚀 REAL MEMECOIN FOUND: ${pair.baseToken.symbol} on ${pair.chainId} - $${tokenData.price}`);

    // Single broadcast attempt - queue handling is done by the server
    const delivered = this.broadcastCallback?.('new_token', {
      scanning: true,
      tokensFound: this.stats.totalScanned,
      lastScan: Date.now(),
      pairs: [tokenData],
      newToken: tokenData
    });

    if (delivered) {
      console.log(`✅ Successfully broadcasted real memecoin: ${pair.baseToken.symbol}`);
    } else {
      console.log(`📦 Token queued (no subscribers): ${pair.baseToken.symbol}`);
    }

    // Also update analytics with retry
    setTimeout(() => {
      this.broadcastCallback?.('analytics', {
        totals: {
          tvlUsd: pair.liquidity?.usd || 0,
          tx24h: (pair.txns?.h24?.buys || 0) + (pair.txns?.h24?.sells || 0)
        },
        pairs: [{
          symbol: `${pair.baseToken.symbol}/${pair.quoteToken.symbol}`,
          vol24hUsd: pair.volume?.h24 || 0
        }],
        lastUpdate: Date.now()
      });
    }, 2000);
  }

  private broadcastStats() {
    console.log(`📊 DEXScraper Stats: ${this.stats.totalScanned} scanned, ${this.stats.newToday} new today, ${this.stats.runtime}s runtime`);
    
    this.broadcastCallback?.('stats_update', {
      totalScanned: this.stats.totalScanned,
      newToday: this.stats.newToday,
      runtime: this.stats.runtime,
      lastScan: Date.now(),
      stats: this.stats
    });
  }

  public stop() {
    this.isRunning = false;
    if (this.ws) {
      this.ws.close();
    }
    if (this.reconnectTimeout) {
      clearTimeout(this.reconnectTimeout);
    }
    console.log('🛑 DirectDexScraper stopped');
  }

  public getStats() {
    return {
      ...this.stats,
      runtime: Math.floor((Date.now() - this.stats.startTime) / 1000)
    };
  }
}