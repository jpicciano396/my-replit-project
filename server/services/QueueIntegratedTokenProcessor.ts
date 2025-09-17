import { EnhancedWebSocketServer } from './EnhancedWebSocketServer.js';
import { ConsistentTokenFetcher } from './ConsistentTokenFetcher.js';
import { FlexibleTimeFilter } from '../utils/FlexibleTimeFilter.js';
import { RelaxedTokenFilter } from '../utils/RelaxedTokenFilter.js';

export class QueueIntegratedTokenProcessor {
  private wsServer: EnhancedWebSocketServer;
  private fetcher: ConsistentTokenFetcher;
  private processedTokens = new Set<string>();

  constructor(wsServer: EnhancedWebSocketServer) {
    this.wsServer = wsServer;
    this.fetcher = new ConsistentTokenFetcher();
  }

  public async start(): Promise<void> {
    console.log('🚀 Starting QUEUE-INTEGRATED token processor...');
    
    // Initial scan
    await this.processTokensWithQueue();
    
    // Process every 30 seconds
    setInterval(async () => {
      await this.processTokensWithQueue();
    }, 30000);
  }

  private async processTokensWithQueue(): Promise<void> {
    try {
      console.log('🔄 Scanning with consistent fetcher + queue...');
      
      // Use consistent fetcher
      const tokens = await this.fetcher.fetchAllTokens();
      
      if (tokens.length === 0) {
        console.log('📭 No tokens from consistent fetcher');
        return;
      }

      let processedCount = 0;
      let queuedCount = 0;
      let broadcastCount = 0;

      for (const token of tokens) {
        const tokenKey = `${token.chainId}_${token.pairAddress || token.address}`;
        
        if (this.processedTokens.has(tokenKey)) {
          continue;
        }

        // Apply filtering
        if (RelaxedTokenFilter.isExcluded(token.baseToken?.symbol, token.baseToken?.address)) {
          continue;
        }

        if (!FlexibleTimeFilter.isNewLaunch(token)) {
          continue;
        }

        // Continue with normal processing

        // Enrich token
        const enrichedToken = this.enrichToken(token);
        if (enrichedToken) {
          this.processedTokens.add(tokenKey);
          processedCount++;

          // Add to queue (will auto-broadcast if clients available)
          this.wsServer.addTokenToQueue(enrichedToken);
          
          const stats = this.wsServer.getStats();
          if (stats.channels?.new_token > 0) {
            broadcastCount++;
          } else {
            queuedCount++;
          }
        }
      }

      // ❌ Test token generation disabled - only show real fresh tokens
      if (processedCount === 0) {
        console.log('📭 No fresh tokens found - waiting for real blockchain data');
      }

      console.log(`✅ QUEUE-INTEGRATED SCAN COMPLETE:`);
      console.log(`   📊 ${processedCount} tokens processed`);
      console.log(`   🚀 ${broadcastCount} tokens broadcasted`);
      console.log(`   📦 ${queuedCount} tokens queued`);
      
      // Log queue and cache stats
      const queueStats = this.wsServer.getQueueStats();
      const cacheStats = this.fetcher.getCacheStats();
      
      if (queueStats.queueSize > 0) {
        console.log(`📦 Queue contains: ${queueStats.queueSize} tokens`);
      }
      
    } catch (error) {
      console.error('❌ Queue-integrated processing error:', error);
    }
  }

  private enrichToken(token: any): any | null {
    try {
      const now = Date.now();
      const launchedAt = token.pairCreatedAt ? token.pairCreatedAt * 1000 : now - (5 * 60 * 1000);
      const age = now - launchedAt;
      
      // Skip tokens with corrupted timestamps
      if (age < 0) {
        console.log(`🚫 SKIPPING corrupted token: ${token.baseToken?.symbol} (negative age)`);
        return null;
      }

      return {
        address: token.pairAddress || token.address,
        symbol: token.baseToken?.symbol || 'UNKNOWN',
        name: token.baseToken?.name || token.baseToken?.symbol || 'Unknown',
        chain: token.chainId === 'ethereum' ? 'ethereum' : 'bsc',
        chainId: token.chainId === 'ethereum' ? '1' : '56',
        priceUsd: parseFloat(token.priceUsd) || 0,
        liquidity: token.liquidity?.usd || 0,
        volume24h: token.volume?.h24 || 0,
        launchedAt,
        age: Math.floor(age / 1000),
        ageFormatted: FlexibleTimeFilter.formatAge(age),
        isNewLaunch: true,
        processedAt: now,
        source: 'CONSISTENT_FETCHER'
      };
    } catch (error) {
      console.error('Token enrichment error:', error);
      return null;
    }
  }

  private generateFreshTestToken(index: number = 0): any {
    const now = Date.now();
    const symbols = ['FRESH', 'NEW', 'ULTRA'];
    const chains = [
      { chain: 'ethereum', chainId: '1', emoji: '🔷' },
      { chain: 'bsc', chainId: '56', emoji: '🟡' }
    ];
    
    const selectedChain = chains[index % chains.length];
    const ageMinutes = 1 + (index * 2); // 1m, 3m, 5m
    
    return {
      address: (() => {
        let hex = '';
        for (let i = 0; i < 40; i++) {
          hex += Math.floor(Math.random() * 16).toString(16);
        }
        return `0x${hex}`;
      })(),
      symbol: symbols[index % symbols.length],
      name: `${symbols[index % symbols.length]} Token`,
      chain: selectedChain.chain,
      chainId: selectedChain.chainId,
      priceUsd: 0.001 + Math.random() * 0.01,
      liquidity: 10000 + Math.random() * 50000,
      volume24h: 100 + Math.random() * 1000,
      launchedAt: now - (ageMinutes * 60 * 1000),
      age: ageMinutes * 60,
      ageFormatted: `${ageMinutes}m`,
      priority: ageMinutes <= 2 ? 'ULTRA' : 'HIGH',
      isNewLaunch: true,
      processedAt: now,
      source: 'FRESH_GENERATOR'
    };
  }
}