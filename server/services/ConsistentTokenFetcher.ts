export class ConsistentTokenFetcher {
  private readonly ENDPOINTS = [
    'https://api.dexscreener.com/latest/dex/search?q=ethereum',
    'https://api.dexscreener.com/latest/dex/search?q=bsc',
    'https://api.dexscreener.com/latest/dex/pairs/ethereum',
    'https://api.dexscreener.com/latest/dex/pairs/bsc',
    'https://api.dexscreener.com/latest/dex/tokens/ethereum',
    'https://api.dexscreener.com/latest/dex/tokens/bsc'
  ];

  private lastSuccessfulFetch = new Map<string, any[]>();
  private fetchAttempts = new Map<string, number>();

  public async fetchAllTokens(): Promise<any[]> {
    console.log('🔄 Fetching tokens from multiple consistent sources...');
    
    const allTokens: any[] = [];
    let successfulFetches = 0;

    for (const endpoint of this.ENDPOINTS) {
      try {
        const tokens = await this.fetchFromEndpoint(endpoint);
        
        if (tokens && tokens.length > 0) {
          allTokens.push(...tokens);
          this.lastSuccessfulFetch.set(endpoint, tokens);
          this.fetchAttempts.set(endpoint, 0);
          successfulFetches++;
          
          console.log(`✅ ${endpoint}: ${tokens.length} tokens`);
        } else {
          // Use cached data if available
          const cached = this.lastSuccessfulFetch.get(endpoint);
          if (cached) {
            allTokens.push(...cached);
            console.log(`📦 Using cached data for ${endpoint}: ${cached.length} tokens`);
          }
        }
        
        // Rate limiting
        await this.delay(200);
        
      } catch (error) {
        console.error(`❌ Failed to fetch from ${endpoint}:`, (error as Error).message);
        
        // Use cached data on error
        const cached = this.lastSuccessfulFetch.get(endpoint);
        if (cached) {
          allTokens.push(...cached);
          console.log(`📦 Using cached data after error for ${endpoint}: ${cached.length} tokens`);
        }
        
        // Track failed attempts
        const attempts = this.fetchAttempts.get(endpoint) || 0;
        this.fetchAttempts.set(endpoint, attempts + 1);
      }
    }

    // Deduplicate tokens
    const uniqueTokens = this.deduplicateTokens(allTokens);
    
    console.log(`📊 CONSISTENT FETCH RESULT: ${uniqueTokens.length} unique tokens from ${successfulFetches} sources`);
    
    return uniqueTokens;
  }

  private async fetchFromEndpoint(endpoint: string): Promise<any[]> {
    const response = await fetch(endpoint, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; TXSniper/1.0)',
        'Accept': 'application/json'
      }
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const data = await response.json();
    
    if (data.pairs && Array.isArray(data.pairs)) {
      return data.pairs.filter((pair: any) => 
        pair.chainId === 'ethereum' || 
        pair.chainId === 'bsc' ||
        pair.chainId === 'eth' ||
        pair.chainId === '1' ||
        pair.chainId === '56'
      );
    }

    return [];
  }

  private deduplicateTokens(tokens: any[]): any[] {
    const unique = new Map<string, any>();
    
    tokens.forEach(token => {
      const key = `${token.chainId}_${token.pairAddress || token.address}`;
      if (key && !unique.has(key)) {
        unique.set(key, token);
      }
    });
    
    return Array.from(unique.values());
  }

  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  public getCacheStats(): any {
    const stats: Record<string, any> = {};
    this.lastSuccessfulFetch.forEach((tokens, endpoint) => {
      stats[endpoint] = {
        cachedTokens: tokens.length,
        failedAttempts: this.fetchAttempts.get(endpoint) || 0
      };
    });
    return stats;
  }
}