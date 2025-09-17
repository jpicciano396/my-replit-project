import { SingletonWebSocketServer } from './SingletonWebSocketServer.js';
import { FlexibleTimeFilter } from '../utils/FlexibleTimeFilter.js';
import { RelaxedTokenFilter } from '../utils/RelaxedTokenFilter.js';

export class FixedTokenProcessor {
  private wsServer: SingletonWebSocketServer;
  private processedTokens = new Set<string>();

  constructor() {
    this.wsServer = SingletonWebSocketServer.getInstance();
  }

  public async start(): Promise<void> {
    console.log('🚀 Starting FIXED token processor...');
    
    await this.processTokens();
    
    // Process every 30 seconds
    setInterval(() => {
      this.processTokens();
    }, 30000);
  }

  private async processTokens(): Promise<void> {
    try {
      console.log('🔄 Scanning for fresh tokens...');
      
      const tokens = await this.fetchTokensFromDexScreener();
      
      if (tokens.length === 0) {
        console.log('📭 No tokens found');
        return;
      }

      console.log(`📊 Processing ${tokens.length} raw tokens...`);
      
      let processedCount = 0;
      let broadcastCount = 0;

      for (const token of tokens) {
        const tokenKey = `${token.chainId}_${token.pairAddress || token.address}`;
        
        if (this.processedTokens.has(tokenKey)) {
          continue;
        }

        // Apply relaxed filtering
        if (RelaxedTokenFilter.isExcluded(token.baseToken?.symbol, token.baseToken?.address)) {
          continue;
        }

        // Apply flexible time filtering
        if (!FlexibleTimeFilter.isNewLaunch(token)) {
          continue;
        }

        // Enrich and broadcast
        const enrichedToken = this.enrichToken(token);
        if (enrichedToken) {
          this.processedTokens.add(tokenKey);
          processedCount++;

          // Broadcast to frontend
          const success = this.wsServer.broadcast('new_token', {
            type: 'new_token_launch',
            token: enrichedToken,
            timestamp: Date.now()
          });

          if (success) {
            broadcastCount++;
            console.log(`🚀 BROADCASTED: ${enrichedToken.symbol} (${enrichedToken.ageFormatted})`);
          }
        }
      }

      console.log(`✅ SCAN COMPLETE: ${processedCount} processed, ${broadcastCount} broadcasted`);
      
    } catch (error) {
      console.error('❌ Token processing error:', error);
    }
  }

  private async fetchTokensFromDexScreener(): Promise<any[]> {
    try {
      // Use the same URLs that found 1DREAM, AKITA, WBSC, etc.
      const searchQueries = [
        'https://api.dexscreener.com/latest/dex/search?q=trending+ethereum',
        'https://api.dexscreener.com/latest/dex/search?q=trending+bsc', 
        'https://api.dexscreener.com/latest/dex/search?q=gainers+ethereum',
        'https://api.dexscreener.com/latest/dex/search?q=gainers+bsc',
        'https://api.dexscreener.com/latest/dex/search?q=new+ethereum',
        'https://api.dexscreener.com/latest/dex/search?q=new+bsc',
        'https://api.dexscreener.com/latest/dex/search?q=volume+ethereum',
        'https://api.dexscreener.com/latest/dex/search?q=volume+bsc'
      ];

      console.log(`🔍 Fetching from ${searchQueries.length} DexScreener endpoints...`);

      const responses = await Promise.all(
        searchQueries.map(url => 
          fetch(url)
            .then(res => res.ok ? res.json() : null)
            .catch(() => null)
        )
      );

      const allTokens = [];
      responses.forEach((data, index) => {
        if (data && data.pairs) {
          console.log(`📊 ${searchQueries[index]} returned ${data.pairs.length} tokens`);
          allTokens.push(...data.pairs);
        }
      });

      // Deduplicate by pair address
      const unique = new Map();
      allTokens.forEach(token => {
        const key = token.pairAddress || token.address || `${token.baseToken?.symbol}_${token.chainId}`;
        if (key && !unique.has(key)) {
          unique.set(key, token);
        }
      });

      const uniqueTokens = Array.from(unique.values());
      console.log(`🎯 Fetched ${uniqueTokens.length} unique tokens from DexScreener`);
      
      return uniqueTokens;
      
    } catch (error) {
      console.error('❌ DexScreener fetch error:', error);
      return [];
    }
  }

  private enrichToken(token: any): any | null {
    try {
      const now = Date.now();
      const launchedAt = token.pairCreatedAt ? token.pairCreatedAt * 1000 : now - (5 * 60 * 1000);
      const age = now - launchedAt;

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
        processedAt: now
      };
    } catch (error) {
      console.error('Token enrichment error:', error);
      return null;
    }
  }
}