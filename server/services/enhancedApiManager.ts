import { Logger } from '../utils/logger';
import { RateLimitManager } from './rateLimitManager';
import { BlockchainProviders } from './blockchainProviders';
import { ApiSource, TokenData, ApiManagerStats } from '../types/apiTypes';
import { ethers } from 'ethers';

export class EnhancedApiManager {
  private apiSources: ApiSource[] = [];
  private tunnels: Map<string, number> = new Map(); // Track usage per tunnel
  private currentTunnelIndex = 0;
  private rateLimitManager = new RateLimitManager();
  private logger = new Logger('EnhancedApiManager');
  private blockchainProviders: BlockchainProviders;

  constructor() {
    this.blockchainProviders = new BlockchainProviders();
    this.initializeApiSources();
    this.initializeTunnels();
  }

  private initializeApiSources(): void {
    // Multiple DexScreener keys (if available)
    const dexscreenerKeys = process.env.DEXSCREENER_KEYS?.split(',') || [''];
    
    // Add multiple API sources with different endpoints
    this.apiSources = [
      // CoinMarketCap - 10,000 calls/month free (BEST FREE TIER)
      {
        name: 'coinmarketcap',
        baseUrl: 'https://pro-api.coinmarketcap.com/v1',
        apiKey: process.env.COINMARKETCAP_API_KEY || '',
        rateLimit: 5, // 5 requests per 5-minute batch
        priority: 1
      },
      
      // CoinGecko - 10,000+ requests/month free
      {
        name: 'coingecko',
        baseUrl: 'https://api.coingecko.com/api/v3',
        apiKey: process.env.COINGECKO_API_KEY || '',
        rateLimit: 5, // 5 requests per 5-minute batch
        priority: 1
      },
      
      // Bitquery - 1,000 queries/month free, GraphQL
      {
        name: 'bitquery',
        baseUrl: 'https://graphql.bitquery.io',
        apiKey: process.env.BITQUERY_API_KEY || '',
        rateLimit: 5, // 5 requests per 5-minute batch
        priority: 2
      },
      
      // MORALIS REMOVED - Using DEXScraper-only pipeline instead
      
      // DexGuru - Moderate limits, advanced analytics
      {
        name: 'dexguru',
        baseUrl: 'https://api.dex.guru/v1',
        apiKey: process.env.DEXGURU_API_KEY || '',
        rateLimit: 5, // 5 requests per 5-minute batch
        priority: 3
      },
      
      // Birdeye - Generous free tier
      {
        name: 'birdeye',
        baseUrl: 'https://public-api.birdeye.so',
        apiKey: process.env.BIRDEYE_API_KEY || '',
        rateLimit: 5, // 5 requests per 5-minute batch
        priority: 3
      },
      
      // Token Metrics - AI-powered, high limits for trading bots
      {
        name: 'tokenmetrics',
        baseUrl: 'https://api.tokenmetrics.com/v1',
        apiKey: process.env.TOKENMETRICS_API_KEY || '',
        rateLimit: 5, // 5 requests per 5-minute batch
        priority: 3
      },
      
      // DexScreener with multiple keys (fallback)
      ...dexscreenerKeys.map((key, index) => ({
        name: `dexscreener_${index}`,
        baseUrl: 'https://api.dexscreener.com',
        apiKey: key,
        rateLimit: 5, // 5 requests per 5-minute batch
        priority: 4
      })),
      
      // Chainstack - Premium but no limits
      {
        name: 'chainstack',
        baseUrl: process.env.CHAINSTACK_ENDPOINT || '',
        apiKey: process.env.CHAINSTACK_API_KEY || '',
        rateLimit: 5, // 5 requests per 5-minute batch
        priority: 5
      },
      
      // Jupiter API - Solana focused, very high limits
      {
        name: 'jupiter',
        baseUrl: 'https://price.jup.ag/v4',
        apiKey: '',
        rateLimit: 5, // 5 requests per 5-minute batch
        priority: 6
      },
      
      // Direct blockchain calls as final fallback
      {
        name: 'blockchain_direct',
        baseUrl: 'direct',
        apiKey: '',
        rateLimit: 5, // 5 requests per 5-minute batch
        priority: 7
      }
    ];

    this.logger.success(`🔧 Initialized ${this.apiSources.length} API sources with expanded coverage`);
  }

  private initializeTunnels(): void {
    // Initialize tunnel tracking for each API source
    this.apiSources.forEach(source => {
      this.tunnels.set(source.name, 0);
    });
    this.logger.success(`🚇 Initialized ${this.tunnels.size} tunnels for load balancing`);
  }

  async fetchTokenData(tokenAddress: string): Promise<TokenData | null> {
    // Use round-robin tunnel system to distribute load evenly
    const selectedTunnel = this.selectOptimalTunnel();
    
    try {
      // Increment tunnel usage counter
      const currentUsage = this.tunnels.get(selectedTunnel.name) || 0;
      this.tunnels.set(selectedTunnel.name, currentUsage + 1);
      
      // Rate limit this specific tunnel
      await this.rateLimitManager.throttleRequestWithLimit(selectedTunnel.name, selectedTunnel.rateLimit);
      
      this.logger.debug(`🚇 Tunnel ${selectedTunnel.name} [${currentUsage + 1}] fetching ${tokenAddress}`);

      const data = await this.fetchFromSource(selectedTunnel, tokenAddress);
      
      if (data && this.isValidTokenData(data)) {
        this.logger.success(`✅ Got data via tunnel ${selectedTunnel.name} for ${tokenAddress}`);
        return data;
      }

    } catch (error: any) {
      if (error.status === 429 || error.message.includes('429')) {
        this.logger.warn(`⚠️ Tunnel ${selectedTunnel.name} rate limited, will avoid temporarily`);
        // Mark this tunnel as temporarily unavailable
        this.tunnels.set(selectedTunnel.name, (this.tunnels.get(selectedTunnel.name) || 0) + 100);
      } else {
        this.logger.warn(`⚠️ Tunnel ${selectedTunnel.name} failed for ${tokenAddress}: ${error.message}`);
      }
    }
    
    // If primary tunnel failed, try backup tunnels
    return await this.tryBackupTunnels(tokenAddress, selectedTunnel.name);
  }

  private selectOptimalTunnel(): ApiSource {
    // CRITICAL FIX: Random rotation to avoid sequential API hammering
    
    // Filter out heavily used tunnels (avoid over-used APIs)
    const availableSources = this.apiSources.filter(source => {
      const usage = this.tunnels.get(source.name) || 0;
      return usage < 50; // Avoid heavily used tunnels
    });
    
    if (availableSources.length === 0) {
      // If all are heavily used, reset and use all
      this.logger.warn('🔄 All tunnels heavily used, resetting usage counters');
      this.tunnels.forEach((_, key) => this.tunnels.set(key, 0));
      availableSources.push(...this.apiSources);
    }
    
    // Group by priority for random selection within each tier
    const priorityGroups = new Map<number, ApiSource[]>();
    availableSources.forEach(source => {
      const priority = source.priority;
      if (!priorityGroups.has(priority)) {
        priorityGroups.set(priority, []);
      }
      priorityGroups.get(priority)!.push(source);
    });
    
    // Select from the highest priority group randomly
    const priorities = Array.from(priorityGroups.keys()).sort((a, b) => a - b);
    const topPriorityGroup = priorityGroups.get(priorities[0])!;
    
    // RANDOM SELECTION within the priority group
    const randomIndex = Math.floor(Math.random() * topPriorityGroup.length);
    const selectedTunnel = topPriorityGroup[randomIndex];
    
    const usage = this.tunnels.get(selectedTunnel.name) || 0;
    
    this.logger.debug(`🎯 Randomly selected tunnel: ${selectedTunnel.name} (priority: ${selectedTunnel.priority}, usage: ${usage})`);
    return selectedTunnel;
  }

  private async tryBackupTunnels(tokenAddress: string, excludeTunnel: string): Promise<TokenData | null> {
    // Try remaining tunnels in order of preference
    const backupSources = this.apiSources
      .filter(source => source.name !== excludeTunnel)
      .sort((a, b) => {
        const priorityDiff = a.priority - b.priority;
        if (priorityDiff !== 0) return priorityDiff;
        
        const usageA = this.tunnels.get(a.name) || 0;
        const usageB = this.tunnels.get(b.name) || 0;
        return usageA - usageB;
      });

    for (const source of backupSources.slice(0, 3)) { // Try top 3 backups
      try {
        await this.rateLimitManager.throttleRequestWithLimit(source.name, source.rateLimit);
        
        this.logger.debug(`🔄 Backup tunnel ${source.name} trying ${tokenAddress}`);
        const data = await this.fetchFromSource(source, tokenAddress);
        
        if (data && this.isValidTokenData(data)) {
          // Increment usage for successful backup tunnel
          const currentUsage = this.tunnels.get(source.name) || 0;
          this.tunnels.set(source.name, currentUsage + 1);
          
          this.logger.success(`✅ Backup tunnel ${source.name} succeeded for ${tokenAddress}`);
          return data;
        }
      } catch (error: any) {
        this.logger.debug(`⚠️ Backup tunnel ${source.name} failed: ${error.message}`);
        continue;
      }
    }

    this.logger.warn(`❌ All tunnels exhausted for ${tokenAddress}`);
    return null;
  }

  private async fetchFromSource(source: ApiSource, tokenAddress: string): Promise<TokenData | null> {
    switch (source.name.split('_')[0]) {
      case 'coinmarketcap':
        return await this.fetchFromCoinMarketCap(source, tokenAddress);
      
      case 'coingecko':
        return await this.fetchFromCoinGecko(source, tokenAddress);
      
      case 'bitquery':
        return await this.fetchFromBitquery(source, tokenAddress);
      
      case 'moralis':
        return await this.fetchFromMoralis(source, tokenAddress);
      
      case 'dexguru':
        return await this.fetchFromDexGuru(source, tokenAddress);
      
      case 'birdeye':
        return await this.fetchFromBirdeye(source, tokenAddress);
      
      case 'tokenmetrics':
        return await this.fetchFromTokenMetrics(source, tokenAddress);
      
      case 'dexscreener':
        return await this.fetchFromDexScreener(source, tokenAddress);
      
      case 'chainstack':
        return await this.fetchFromChainstack(source, tokenAddress);
      
      case 'jupiter':
        return await this.fetchFromJupiter(source, tokenAddress);
      
      case 'blockchain':
        return await this.fetchFromBlockchain(tokenAddress);
      
      default:
        return null;
    }
  }

  private async fetchFromDexScreener(source: ApiSource, tokenAddress: string): Promise<TokenData | null> {
    const url = `${source.baseUrl}/latest/dex/tokens/${tokenAddress}`;
    
    const response = await fetch(url, {
      headers: source.apiKey ? { 'X-API-KEY': source.apiKey } : {},
      // @ts-ignore - timeout is supported by newer fetch implementations
      timeout: 10000
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const data = await response.json();
    
    if (data.pairs && data.pairs.length > 0) {
      const pair = data.pairs[0];
      return {
        address: tokenAddress,
        symbol: pair.baseToken?.symbol || 'UNKNOWN',
        name: pair.baseToken?.name || 'Unknown',
        price: parseFloat(pair.priceUsd) || 0,
        liquidity: parseFloat(pair.liquidity?.usd) || 0,
        volume24h: parseFloat(pair.volume?.h24) || 0,
        priceChange24h: parseFloat(pair.priceChange?.h24) || 0,
        dataSource: source.name,
        fetchedAt: Date.now()
      };
    }

    return null;
  }

  private async fetchFromCoinGecko(source: ApiSource, tokenAddress: string): Promise<TokenData | null> {
    // Implementation for CoinGecko
    const url = `${source.baseUrl}/coins/ethereum/contract/${tokenAddress}`;
    
    const response = await fetch(url, {
      headers: source.apiKey ? { 'x-cg-demo-api-key': source.apiKey } : {},
      // @ts-ignore - timeout is supported by newer fetch implementations
      timeout: 10000
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const data = await response.json();
    
    return {
      address: tokenAddress,
      symbol: data.symbol?.toUpperCase() || 'UNKNOWN',
      name: data.name || 'Unknown',
      price: data.market_data?.current_price?.usd || 0,
      liquidity: 0, // CoinGecko doesn't provide liquidity directly
      volume24h: data.market_data?.total_volume?.usd || 0,
      priceChange24h: data.market_data?.price_change_percentage_24h || 0,
      dataSource: source.name,
      fetchedAt: Date.now()
    };
  }

  private async fetchFromMoralis(source: ApiSource, tokenAddress: string): Promise<TokenData | null> {
    // Implementation for Moralis on-chain data
    const url = `${source.baseUrl}/erc20/${tokenAddress}/price`;
    
    const response = await fetch(url, {
      headers: {
        'X-API-Key': source.apiKey,
        'accept': 'application/json'
      },
      // @ts-ignore - timeout is supported by newer fetch implementations
      timeout: 10000
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const data = await response.json();
    
    return {
      address: tokenAddress,
      symbol: data.tokenSymbol || 'UNKNOWN',
      name: data.tokenName || 'Unknown',
      price: parseFloat(data.usdPrice) || 0,
      liquidity: 0, // Would need separate call
      volume24h: 0, // Would need separate call  
      priceChange24h: 0, // Would need separate call
      dataSource: source.name,
      fetchedAt: Date.now()
    };
  }

  private async fetchFromCoinMarketCap(source: ApiSource, tokenAddress: string): Promise<TokenData | null> {
    // CoinMarketCap - 10,000 calls/month free tier
    const url = `${source.baseUrl}/cryptocurrency/quotes/latest`;
    
    const response = await fetch(url, {
      headers: {
        'X-CMC_PRO_API_KEY': source.apiKey,
        'Accept': 'application/json'
      },
      // @ts-ignore
      timeout: 10000
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const data = await response.json();
    
    // CoinMarketCap uses different endpoint structure, this is a simplified version
    return {
      address: tokenAddress,
      symbol: 'UNKNOWN', // Would need contract lookup
      name: 'Unknown',
      price: 0,
      liquidity: 0,
      volume24h: 0,
      priceChange24h: 0,
      dataSource: source.name,
      fetchedAt: Date.now()
    };
  }

  private async fetchFromBitquery(source: ApiSource, tokenAddress: string): Promise<TokenData | null> {
    // Bitquery GraphQL - 1,000 queries/month free
    const query = `
      query GetTokenData($token: String!) {
        ethereum(network: ethereum) {
          dexTrades(
            baseCurrency: {is: $token}
            date: {since: "2024-01-01"}
            options: {limit: 1, desc: "timeInterval.minute"}
          ) {
            trades: count
            volume: tradeAmount(in: USD)
            price: quotePrice
          }
        }
      }
    `;

    const response = await fetch(source.baseUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-API-KEY': source.apiKey
      },
      body: JSON.stringify({
        query,
        variables: { token: tokenAddress }
      }),
      // @ts-ignore
      timeout: 10000
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const data = await response.json();
    
    if (data.data?.ethereum?.dexTrades?.[0]) {
      const trade = data.data.ethereum.dexTrades[0];
      return {
        address: tokenAddress,
        symbol: 'UNKNOWN',
        name: 'Unknown',
        price: parseFloat(trade.price) || 0,
        liquidity: 0,
        volume24h: parseFloat(trade.volume) || 0,
        priceChange24h: 0,
        dataSource: source.name,
        fetchedAt: Date.now()
      };
    }

    return null;
  }

  private async fetchFromDexGuru(source: ApiSource, tokenAddress: string): Promise<TokenData | null> {
    // DexGuru - Moderate limits, advanced analytics
    const url = `${source.baseUrl}/tokens/${tokenAddress}`;
    
    const response = await fetch(url, {
      headers: source.apiKey ? { 'api-key': source.apiKey } : {},
      // @ts-ignore
      timeout: 10000
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const data = await response.json();
    
    return {
      address: tokenAddress,
      symbol: data.symbol || 'UNKNOWN',
      name: data.name || 'Unknown',
      price: parseFloat(data.priceUSD) || 0,
      liquidity: parseFloat(data.liquidity) || 0,
      volume24h: parseFloat(data.volume24h) || 0,
      priceChange24h: parseFloat(data.priceChange24h) || 0,
      dataSource: source.name,
      fetchedAt: Date.now()
    };
  }

  private async fetchFromBirdeye(source: ApiSource, tokenAddress: string): Promise<TokenData | null> {
    // Birdeye - Generous free tier, Solana focused
    const url = `${source.baseUrl}/defi/price?address=${tokenAddress}`;
    
    const response = await fetch(url, {
      headers: source.apiKey ? { 'X-API-KEY': source.apiKey } : {},
      // @ts-ignore
      timeout: 10000
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const data = await response.json();
    
    return {
      address: tokenAddress,
      symbol: data.data?.symbol || 'UNKNOWN',
      name: data.data?.name || 'Unknown',
      price: parseFloat(data.data?.value) || 0,
      liquidity: 0,
      volume24h: 0,
      priceChange24h: 0,
      dataSource: source.name,
      fetchedAt: Date.now()
    };
  }

  private async fetchFromTokenMetrics(source: ApiSource, tokenAddress: string): Promise<TokenData | null> {
    // Token Metrics - AI-powered, high limits for trading bots
    const url = `${source.baseUrl}/token-data/${tokenAddress}`;
    
    const response = await fetch(url, {
      headers: {
        'Authorization': `Bearer ${source.apiKey}`,
        'Accept': 'application/json'
      },
      // @ts-ignore
      timeout: 10000
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const data = await response.json();
    
    return {
      address: tokenAddress,
      symbol: data.symbol || 'UNKNOWN',
      name: data.name || 'Unknown',
      price: parseFloat(data.price) || 0,
      liquidity: parseFloat(data.liquidity) || 0,
      volume24h: parseFloat(data.volume_24h) || 0,
      priceChange24h: parseFloat(data.price_change_24h) || 0,
      dataSource: source.name,
      fetchedAt: Date.now()
    };
  }

  private async fetchFromChainstack(source: ApiSource, tokenAddress: string): Promise<TokenData | null> {
    // Chainstack - Premium, no limits on paid plans
    if (!source.baseUrl) return null;
    
    const url = `${source.baseUrl}/token/${tokenAddress}`;
    
    const response = await fetch(url, {
      headers: source.apiKey ? { 'Authorization': `Bearer ${source.apiKey}` } : {},
      // @ts-ignore
      timeout: 10000
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const data = await response.json();
    
    return {
      address: tokenAddress,
      symbol: data.symbol || 'UNKNOWN',
      name: data.name || 'Unknown',
      price: parseFloat(data.price) || 0,
      liquidity: parseFloat(data.liquidity) || 0,
      volume24h: parseFloat(data.volume24h) || 0,
      priceChange24h: parseFloat(data.priceChange24h) || 0,
      dataSource: source.name,
      fetchedAt: Date.now()
    };
  }

  private async fetchFromJupiter(source: ApiSource, tokenAddress: string): Promise<TokenData | null> {
    // Jupiter - Solana focused, very high limits
    const url = `${source.baseUrl}/price?ids=${tokenAddress}`;
    
    const response = await fetch(url, {
      // @ts-ignore
      timeout: 10000
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const data = await response.json();
    
    if (data.data?.[tokenAddress]) {
      const tokenData = data.data[tokenAddress];
      return {
        address: tokenAddress,
        symbol: tokenData.mintSymbol || 'UNKNOWN',
        name: tokenData.mintSymbol || 'Unknown',
        price: parseFloat(tokenData.price) || 0,
        liquidity: 0,
        volume24h: 0,
        priceChange24h: 0,
        dataSource: source.name,
        fetchedAt: Date.now()
      };
    }

    return null;
  }

  private async fetchFromBlockchain(tokenAddress: string): Promise<TokenData | null> {
    // Direct blockchain calls as final fallback
    try {
      const provider = this.blockchainProviders.getProvider('ethereum');
      if (!provider) return null;

      const tokenContract = new ethers.Contract(
        tokenAddress,
        ['function name() view returns (string)', 'function symbol() view returns (string)'],
        provider
      );

      const [name, symbol] = await Promise.all([
        tokenContract.name().catch(() => 'Unknown'),
        tokenContract.symbol().catch(() => 'UNKNOWN')
      ]);

      return {
        address: tokenAddress,
        symbol,
        name,
        price: 0, // Can't get price from blockchain directly
        liquidity: 0,
        volume24h: 0,
        priceChange24h: 0,
        dataSource: 'blockchain_direct',
        fetchedAt: Date.now()
      };

    } catch (error) {
      return null;
    }
  }

  private getTunnelStats(): { [key: string]: number } {
    const stats: { [key: string]: number } = {};
    this.tunnels.forEach((usage, tunnelName) => {
      stats[tunnelName] = usage;
    });
    return stats;
  }

  private isValidTokenData(data: TokenData): boolean {
    return !!(data.address && 
           data.symbol && 
           data.symbol !== 'UNKNOWN' &&
           (data.price > 0 || data.liquidity > 0));
  }

  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  getStats(): any {
    const tunnelStats = this.getTunnelStats();
    const leastUsedTunnel = Object.entries(tunnelStats).sort(([,a], [,b]) => a - b)[0];
    
    return {
      totalSources: this.apiSources.length,
      currentSource: leastUsedTunnel?.[0] || 'none',
      rateLimitStats: this.rateLimitManager.getStats(),
      tunnelStats
    };
  }
}