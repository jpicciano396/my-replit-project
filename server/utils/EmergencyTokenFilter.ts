export class EmergencyTokenFilter {
  // MINIMAL exclusions - only the most obvious major tokens
  private static readonly MAJOR_EXCLUSIONS = new Set([
    'ETH', 'WETH', 'BNB', 'WBNB', 'USDT', 'USDC'
  ]);

  public static isAllowed(token: any): boolean {
    const symbol = token.baseToken?.symbol?.toUpperCase() || '';
    
    // Only block the biggest tokens
    if (this.MAJOR_EXCLUSIONS.has(symbol)) {
      console.log(`🚫 BLOCKED MAJOR: ${symbol}`);
      return false;
    }

    // Must have basic token data
    if (!symbol || symbol.length > 20) {
      console.log(`🚫 INVALID SYMBOL: ${symbol}`);
      return false;
    }

    // ALLOW EVERYTHING ELSE
    console.log(`✅ ALLOWED: ${symbol}`);
    return true;
  }
}