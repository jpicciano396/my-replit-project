// services/TokenDiscoveryStrictMode.ts
import { StrictDexScreenerTokenFetcher } from './StrictDexScreenerTokenFetcher.js';

export class TokenDiscoveryStrictMode {
  private fetcher: StrictDexScreenerTokenFetcher;
  private processedSet = new Set<string>();

  constructor() {
    this.fetcher = new StrictDexScreenerTokenFetcher();
  }

  public async process(): Promise<any[]> {
    const tokens = await this.fetcher.fetchFreshTokens();
    const newOnes: any[] = [];
    for (const token of tokens) {
      const key = token.pairAddress || token.address;
      if (this.processedSet.has(key)) continue;
      // Optional: filter by PairCreated age, etc, here
      newOnes.push(token);
      this.processedSet.add(key);
    }
    // Explicitly log if nothing new—do not synthesize fakes.
    if (newOnes.length === 0) {
      console.log("🟨 No real new tokens detected this cycle (but NOT showing fakes).");
    }
    return newOnes;
  }
}