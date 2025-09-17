// server/utils/chainFilter.ts
export class ChainFilter {
  private static readonly ALLOWED_CHAINS = {
    ethereum: ['1', 'ethereum', 'eth', 'mainnet'],
    bsc: ['56', 'bsc', 'binance', 'bnb', 'bep20']
  };

  private static readonly BLOCKED_CHAINS = [
    'solana', 'sol', 'ton', 'toncoin', 'polygon', 'matic', 
    'avalanche', 'avax', 'fantom', 'ftm', 'arbitrum', 'arb',
    'optimism', 'op', 'base', 'cronos', 'cro'
  ];

  public static isAllowedToken(token: any): boolean {
    const chainId = token.chainId?.toString().toLowerCase();
    const chain = token.chain?.toLowerCase();
    const network = token.network?.toLowerCase();

    // Check if explicitly blocked first
    if (this.isBlockedChain(chainId) || this.isBlockedChain(chain) || this.isBlockedChain(network)) {
      console.log(`🚫 BLOCKED: ${token.symbol} from chain: ${chain || chainId}`);
      return false;
    }

    // Check if explicitly allowed
    const isAllowed = this.isEthereumToken(token) || this.isBscToken(token);
    
    if (isAllowed) {
      console.log(`✅ ALLOWED: ${token.symbol} from chain: ${chain || chainId}`);
    } else {
      console.log(`🚫 REJECTED: ${token.symbol} from unknown chain: ${chain || chainId}`);
    }
    
    return isAllowed;
  }

  private static isEthereumToken(token: any): boolean {
    const identifiers = [token.chainId, token.chain, token.network]
      .filter(Boolean)
      .map(id => id.toString().toLowerCase());
    
    return identifiers.some(id => this.ALLOWED_CHAINS.ethereum.includes(id));
  }

  private static isBscToken(token: any): boolean {
    const identifiers = [token.chainId, token.chain, token.network]
      .filter(Boolean)
      .map(id => id.toString().toLowerCase());
    
    return identifiers.some(id => this.ALLOWED_CHAINS.bsc.includes(id));
  }

  private static isBlockedChain(identifier: string): boolean {
    if (!identifier) return false;
    const normalized = identifier.toString().toLowerCase();
    return this.BLOCKED_CHAINS.some(blocked => normalized.includes(blocked));
  }

  // Method to clean existing database
  public static cleanTokenStream(tokens: any[]): any[] {
    const cleaned = tokens.filter(token => this.isAllowedToken(token));
    console.log(`📊 Filtered ${tokens.length} tokens down to ${cleaned.length} ETH/BSC tokens`);
    return cleaned;
  }
}