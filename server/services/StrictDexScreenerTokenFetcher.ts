// services/StrictDexScreenerTokenFetcher.ts
export class StrictDexScreenerTokenFetcher {
  private readonly ENDPOINTS = [
    // Use correct DexScreener API endpoints for new token discovery
    'https://api.dexscreener.com/latest/dex/search?q=volume:>10000',
    'https://api.dexscreener.com/latest/dex/search?q=liquidity:>5000',
    'https://api.dexscreener.com/latest/dex/search?q=txns.h24:>100',
    'https://api.dexscreener.com/latest/dex/search?q=priceChange.h24:>5',
  ];

  private fallbackEnabled = false;
  private lastSuccessfulFetch = 0;
  private readonly fallbackLockDuration = 15 * 60 * 1000; // 15 minutes

  // Attempt all endpoints, return the union of unique new tokens (prefer freshest)
  public async fetchFreshTokens(): Promise<any[]> {
    let tokens: any[] = [];
    for (const url of this.ENDPOINTS) {
      try {
        const res = await fetch(url, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (Sniper/1.0)',
            'Accept': 'application/json'
          },
          timeout: 10000
        });
        if (!res.ok) {
          console.warn(`[DexScreener 404] URL failed: ${url} Status: ${res.status}`);
          continue;
        }
        const data = await res.json();
        if (data.pairs && Array.isArray(data.pairs)) {
          tokens = tokens.concat(data.pairs);
        }
        this.lastSuccessfulFetch = Date.now();
        this.fallbackEnabled = false;
      } catch (err) {
        console.warn(`[DexScreener ERROR] Endpoint: ${url}\n${err}`);
      }
    }
    // Deduplicate by pair or token address
    const seen = new Set<string>();
    const realTokens = tokens.filter(t => {
      const key = t.pairAddress || t.address;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    // Activate fallback only if ZERO tokens and all endpoints failed for 15 minutes
    if (realTokens.length === 0) {
      if (Date.now() - this.lastSuccessfulFetch > this.fallbackLockDuration) {
        this.fallbackEnabled = true;
      }
      if (this.fallbackEnabled) {
        console.warn("🟧 DexScreener failed persistently, but fallback/test tokens DISABLED for safety.");
        // Instead of generating test tokens, return [];
        return [];
      }
    }
    // Return ONLY real tokens
    return realTokens;
  }
}