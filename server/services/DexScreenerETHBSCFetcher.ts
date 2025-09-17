// server/services/DexScreenerETHBSCFetcher.ts
export class DexScreenerETHBSCFetcher {
  private readonly BASE_URL = 'https://api.dexscreener.com/latest/dex';
  private readonly RATE_LIMIT_DELAY = 200; // 5 requests per second
  private lastRequestTime = 0;

  public async fetchETHBSCTokens(): Promise<any[]> {
    console.log('🎯 Fetching fresh tokens from ETH and BSC chains...');
    
    try {
      // Fetch from multiple endpoints to get fresh tokens
      const [ethPairs, bscPairs, ethGainers, bscGainers] = await Promise.all([
        this.fetchChainPairs('ethereum'),
        this.fetchChainPairs('bsc'),
        this.fetchTrendingTokens('ethereum'),
        this.fetchTrendingTokens('bsc')
      ]);

      // Combine and deduplicate
      const allPairs = [...ethPairs, ...bscPairs, ...ethGainers, ...bscGainers];
      const uniquePairs = this.deduplicateTokens(allPairs);
      
      console.log(`✅ Fetched ${uniquePairs.length} unique ETH/BSC tokens`);
      return uniquePairs;
      
    } catch (error) {
      console.error('❌ Error fetching ETH/BSC tokens:', error);
      return [];
    }
  }

  private async fetchChainPairs(chainId: string): Promise<any[]> {
    await this.rateLimit();
    
    try {
      // Get recent pairs from specific chains
      const url = `${this.BASE_URL}/pairs/${chainId}`;
      console.log(`📡 Fetching from: ${url}`);
      
      const response = await fetch(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; TXSniper/1.0)',
          'Accept': 'application/json'
        }
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      const data = await response.json();
      
      if (data.pairs && data.pairs.length > 0) {
        console.log(`✅ ${chainId}: ${data.pairs.length} pairs fetched`);
        return this.filterRecentTokens(data.pairs, chainId);
      } else {
        console.warn(`⚠️ No pairs returned for ${chainId}`);
        return [];
      }
    } catch (error) {
      console.error(`❌ Error fetching ${chainId} pairs:`, error);
      return [];
    }
  }

  private async fetchTrendingTokens(chainId: string): Promise<any[]> {
    await this.rateLimit();
    
    try {
      // Search for trending tokens on specific chain
      const queries = ['volume', 'new', 'trending', 'gainers'];
      const results = [];

      for (const query of queries) {
        const searchUrl = `${this.BASE_URL}/search?q=${query}+${chainId}`;
        console.log(`🔍 Searching: ${searchUrl}`);
        
        const response = await fetch(searchUrl);
        if (response.ok) {
          const data = await response.json();
          if (data.pairs) {
            // Filter for exact chain match
            const chainMatches = data.pairs.filter(pair => 
              pair.chainId === chainId || 
              pair.chainId === (chainId === 'ethereum' ? 'eth' : chainId)
            );
            results.push(...chainMatches);
          }
        }
        
        await this.rateLimit(); // Respect rate limits
      }

      console.log(`🔥 ${chainId} trending: ${results.length} tokens found`);
      return this.filterRecentTokens(results, chainId);
      
    } catch (error) {
      console.error(`❌ Error fetching trending ${chainId}:`, error);
      return [];
    }
  }

  private filterRecentTokens(pairs: any[], chainId: string): any[] {
    const now = Date.now();
    const maxAge = 24 * 60 * 60 * 1000; // 24 hours
    
    return pairs.filter(pair => {
      // Check if token was created recently
      if (pair.pairCreatedAt) {
        const tokenAge = now - (pair.pairCreatedAt * 1000);
        if (tokenAge > maxAge) {
          return false; // Too old
        }
      }

      // Verify chain
      const validChain = pair.chainId === chainId || 
                        (chainId === 'ethereum' && (pair.chainId === 'eth' || pair.chainId === '1')) ||
                        (chainId === 'bsc' && pair.chainId === '56');

      if (!validChain) {
        console.log(`🚫 Wrong chain: ${pair.baseToken?.symbol} on ${pair.chainId} (expected ${chainId})`);
        return false;
      }

      // Basic quality filters
      if (!pair.baseToken?.symbol || pair.baseToken.symbol.length > 20) {
        return false;
      }

      if (pair.liquidity?.usd && pair.liquidity.usd < 1000) {
        return false; // Too low liquidity
      }

      console.log(`✅ Valid token: ${pair.baseToken.symbol} on ${pair.chainId}`);
      return true;
    });
  }

  private deduplicateTokens(pairs: any[]): any[] {
    const seen = new Set<string>();
    return pairs.filter(pair => {
      const key = `${pair.chainId}_${pair.pairAddress}`;
      if (seen.has(key)) {
        return false;
      }
      seen.add(key);
      return true;
    });
  }

  private async rateLimit(): Promise<void> {
    const now = Date.now();
    const timeSinceLastRequest = now - this.lastRequestTime;
    
    if (timeSinceLastRequest < this.RATE_LIMIT_DELAY) {
      const delay = this.RATE_LIMIT_DELAY - timeSinceLastRequest;
      await new Promise(resolve => setTimeout(resolve, delay));
    }
    
    this.lastRequestTime = Date.now();
  }
}