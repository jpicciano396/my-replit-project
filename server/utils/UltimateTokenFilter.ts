// server/utils/UltimateTokenFilter.ts
export class UltimateTokenFilter {
  private static readonly ALLOWED_CHAINS = new Set([
    '1', 'ethereum', 'eth', 'mainnet',
    '56', 'bsc', 'binance', 'bnb'
  ]);

  private static readonly BLOCKED_CHAINS = new Set([
    'solana', 'sol', 'ton', 'toncoin', 'polygon', 'matic',
    'avalanche', 'avax', 'fantom', 'ftm', 'arbitrum', 'arb',
    'optimism', 'op', 'base', 'cronos', 'demo', 'test', 'mock'
  ]);

  private static rejectedCount = 0;
  private static allowedCount = 0;

  public static filterTokens(tokens: any[], source: string = 'unknown'): any[] {
    console.log(`🔍 FILTERING ${tokens.length} tokens from source: ${source}`);
    
    const filtered = tokens.filter(token => {
      return this.isAllowedToken(token, source);
    });

    console.log(`📊 FILTER RESULT: ${filtered.length} allowed, ${tokens.length - filtered.length} rejected from ${source}`);
    console.log(`📈 TOTAL STATS: ${this.allowedCount} allowed, ${this.rejectedCount} rejected`);
    
    return filtered;
  }

  public static isAllowedToken(token: any, source: string = 'unknown'): boolean {
    const chainId = token.chainId?.toString().toLowerCase() || '';
    const chain = token.chain?.toLowerCase() || '';
    const network = token.network?.toLowerCase() || '';
    const symbol = token.symbol || token.baseToken?.symbol || 'UNKNOWN';

    // Check for demo/test indicators first
    const tokenString = JSON.stringify(token).toLowerCase();
    if (this.isDemoToken(tokenString)) {
      console.log(`🚫 DEMO TOKEN BLOCKED: ${symbol} from ${source}`);
      this.rejectedCount++;
      return false;
    }

    // Check blocked chains
    const identifiers = [chainId, chain, network].filter(Boolean);
    for (const blocked of Array.from(this.BLOCKED_CHAINS)) {
      if (identifiers.some(id => id.includes(blocked))) {
        console.log(`🚫 BLOCKED CHAIN: ${symbol} (${chain || chainId}) from ${source}`);
        this.rejectedCount++;
        return false;
      }
    }

    // Check allowed chains
    const isAllowed = identifiers.some(id => this.ALLOWED_CHAINS.has(id));
    
    if (isAllowed) {
      console.log(`✅ ALLOWED: ${symbol} (${chain || chainId}) from ${source}`);
      this.allowedCount++;
      return true;
    } else {
      console.log(`🚫 REJECTED: ${symbol} (unknown chain: ${chain || chainId}) from ${source}`);
      this.rejectedCount++;
      return false;
    }
  }

  private static isDemoToken(tokenString: string): boolean {
    const demoIndicators = [
      'demo', 'test', 'sample', 'mock', 'fake', 'example',
      'solana', 'sol', 'ton', 'toncoin', 'bonk', 'shib'
    ];
    
    return demoIndicators.some(indicator => tokenString.includes(indicator));
  }

  public static getStats() {
    return {
      allowed: this.allowedCount,
      rejected: this.rejectedCount,
      total: this.allowedCount + this.rejectedCount
    };
  }
}