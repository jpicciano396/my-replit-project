// server/utils/MajorTokenExclusionList.ts
export class MajorTokenExclusionList {
  // Major token symbols to exclude
  private static readonly MAJOR_SYMBOLS = new Set([
    'ETH', 'WETH', 'BTC', 'WBTC', 'USDT', 'USDC', 'BUSD', 'DAI', 'BNB', 'WBNB',
    'MATIC', 'LINK', 'UNI', 'SUSHI', 'AAVE', 'CRV', 'YFI', 'COMP', 'MKR',
    'SNX', 'BAL', 'REN', '1INCH', 'ALPHA', 'CAKE', 'ADA', 'DOT', 'SOL',
    'AVAX', 'FTM', 'LUNA', 'ATOM', 'NEAR', 'ICP', 'VET', 'ALGO', 'XTZ',
    'EGLD', 'HBAR', 'FLOW', 'MANA', 'SAND', 'AXS', 'CHZ', 'ENJ', 'THETA'
  ]);

  // Major token addresses to exclude (common wrapped/bridge tokens)
  private static readonly MAJOR_ADDRESSES = new Set([
    '0x0000000000000000000000000000000000000000', // ETH
    '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2', // WETH
    '0x2170ed0880ac9a755fd29b2688956bd959f933f8', // ETH on BSC
    '0xa0b86a33e6441b435e76b20a57a03b2a5e3a3d0e', // WETH on BSC
    '0xdac17f958d2ee523a2206206994597c13d831ec7', // USDT
    '0xa0b86a33e6441435e76b20a57a03b2a5e3a3d0e', // USDT on BSC
    '0x55d398326f99059ff775485246999027b3197955', // USDT on BSC
    '0xa0b86a33e6441435e76b20a57a03b2a5e3a3d0e', // USDC
    '0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d', // USDC on BSC
    '0x4fabb145d64652a948d72533023f6e7a623c7c53', // BUSD
    '0xe9e7cea3dedca5984780bafc599bd69add087d56', // BUSD on BSC
    '0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c', // WBNB
  ]);

  public static isMajorToken(symbol?: string, address?: string): boolean {
    if (!symbol && !address) {
      return false;
    }

    // Check symbol
    if (symbol && this.MAJOR_SYMBOLS.has(symbol.toUpperCase())) {
      console.log(`🚫 MAJOR TOKEN (symbol): ${symbol} - excluding`);
      return true;
    }

    // Check address
    if (address && this.MAJOR_ADDRESSES.has(address.toLowerCase())) {
      console.log(`🚫 MAJOR TOKEN (address): ${address} - excluding`);
      return true;
    }

    return false;
  }

  public static shouldExcludeByMarketCap(marketCap?: number): boolean {
    // Exclude tokens with market cap > $100M (likely established tokens)
    const maxMarketCap = 100_000_000; // $100M
    
    if (marketCap && marketCap > maxMarketCap) {
      console.log(`🚫 HIGH MARKET CAP: $${(marketCap / 1_000_000).toFixed(1)}M - excluding`);
      return true;
    }

    return false;
  }
}