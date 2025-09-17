export interface ApiSource {
  name: string;
  baseUrl: string;
  apiKey: string;
  rateLimit: number; // requests per minute
  priority: number;
}

export interface TokenData {
  address: string;
  symbol: string;
  name: string;
  price: number;
  liquidity: number;
  volume24h: number;
  priceChange24h: number;
  dataSource: string;
  fetchedAt: number;
}

export interface RateLimitStats {
  [sourceName: string]: {
    requestCount: number;
    lastRequest: number;
    isThrottled: boolean;
  };
}

export interface ApiManagerStats {
  totalSources: number;
  currentSource: string;
  rateLimitStats: RateLimitStats;
}

export interface ContinuousDiscoveryStatus {
  queueLength: number;
  isProcessing: boolean;
  apiStats: ApiManagerStats;
}