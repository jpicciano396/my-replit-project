export class RelaxedTokenFilter {
  // Only exclude the biggest, most obvious tokens
  private static readonly MAJOR_EXCLUSIONS = new Set([
    'ETH', 'WETH', 'BNB', 'WBNB', 'USDT', 'USDC', 'DAI', 'BUSD'
  ]);

  public static isExcluded(symbol: string, address?: string): boolean {
    const normalizedSymbol = symbol?.toUpperCase().trim();
    
    if (this.MAJOR_EXCLUSIONS.has(normalizedSymbol)) {
      console.log(`🚫 EXCLUDED MAJOR: ${symbol}`);
      return true;
    }

    return false; // Allow everything else through
  }
}