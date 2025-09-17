// Type-only file - no runtime imports needed

export interface BlockchainConfig {
  ethereum: {
    rpcUrl: string;
    uniswapV2Factory: string;
    uniswapV3Factory: string;
  };
  bsc: {
    rpcUrl: string;
    pancakeSwapFactory: string;
  };
}

export interface TokenLaunchEvent {
  network: 'ethereum' | 'bsc';
  tokenAddress: string;
  pairAddress: string;
  token0: string;
  token1: string;
  blockNumber: number;
  transactionHash: string;
  timestamp: number;
}

export interface TokenMetrics {
  price: string;
  liquidityUSD: string;
  volume24h: string;
  marketCap?: string;
  holderCount?: number;
}

// BlockchainMonitor class moved to server/services/blockchainMonitor.ts
// This file now only contains interfaces and types for better architecture