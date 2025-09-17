// services/dexscraperOnlyDataService.ts - MORALIS-FREE DATA SERVICE
import { Logger } from '../utils/logger';

export interface TokenDataResponse {
  address: string;
  symbol: string;
  name: string;
  priceUsd: number;
  liquidityUsd: number;
  volume24h: number;
  marketCap: number;
  chain: string;
  dex?: string;
  dataSource: string;
  fetchedAt: number;
  hasRealData: boolean;
  hasRealPriceData?: boolean;
  error?: string;
}

export class DEXScraperOnlyDataService {
  private dexscraperBridge: any;
  private fallbackSources: string[] = ['dexscreener_api', 'ethers_direct'];
  private logger = new Logger('DEXScraperOnlyDataService');

  constructor(dexscraperBridge: any) {
    this.dexscraperBridge = dexscraperBridge;
    this.logger.info('✅ DEXScraper-only data service initialized (Moralis eliminated)');
  }

  async getTokenData(address: string, chain: string): Promise<TokenDataResponse> {
    this.logger.info(`🔍 Fetching token data (Moralis-free): ${address.substring(0, 8)}... on ${chain}`);

    try {
      // Primary: DEXScraper reverse-engineered WebSocket data
      const dexscraperData = await this.getDEXScraperData(address, chain);
      if (this.isValidData(dexscraperData)) {
        const validatedData = this.validateTokenData(dexscraperData);
        this.logger.success(`✅ DEXScraper data: ${validatedData.symbol}`);
        return validatedData;
      }

      // Fallback 1: Direct DEXScreener API
      const apiData = await this.getDEXScreenerAPI(address, chain);
      if (this.isValidData(apiData)) {
        const validatedData = this.validateTokenData(apiData);
        this.logger.success(`✅ DEXScreener API data: ${validatedData.symbol}`);
        return validatedData;
      }

      // Fallback 2: Ethers.js direct blockchain call
      const ethersData = await this.getEthersDirectData(address, chain);
      if (this.isValidData(ethersData)) {
        const validatedData = this.validateTokenData(ethersData);
        this.logger.success(`✅ Ethers direct data: ${validatedData.symbol}`);
        return validatedData;
      }

      throw new Error('All data sources failed');

    } catch (error) {
      this.logger.error(`❌ All data sources failed for ${address.substring(0, 8)}...:`, (error as Error).message);
      return this.createEmptyToken(address, chain, (error as Error).message);
    }
  }

  private async getDEXScraperData(address: string, chain: string): Promise<any> {
    try {
      // Use Vincent Koc's reverse-engineered DEXScraper data
      if (this.dexscraperBridge) {
        const data = await this.dexscraperBridge.getTokenData(address, chain);
        if (data) {
          this.logger.info(`✅ DEXScraper bridge data: ${data.symbol}`);
          return {
            ...data,
            dataSource: 'dexscraper_bridge',
            fetchedAt: Date.now()
          };
        }
      }
      return null;
    } catch (error) {
      this.logger.warn(`⚠️ DEXScraper bridge failed: ${(error as Error).message}`);
      return null;
    }
  }

  private async getDEXScreenerAPI(address: string, chain: string): Promise<any> {
    try {
      const chainParam = chain === 'ethereum' ? 'ethereum' : 'bsc';
      const response = await fetch(`https://api.dexscreener.com/latest/dex/tokens/${address}`);
      
      if (response.ok) {
        const data = await response.json();
        if (data.pairs && data.pairs.length > 0) {
          const pair = data.pairs[0];
          
          // Determine which token is our target
          const isBaseToken = pair.baseToken?.address?.toLowerCase() === address.toLowerCase();
          const targetToken = isBaseToken ? pair.baseToken : pair.quoteToken;
          
          this.logger.info(`✅ DEXScreener API data: ${targetToken?.symbol}`);
          return {
            address: address.toLowerCase(),
            symbol: targetToken?.symbol || 'UNKNOWN',
            name: targetToken?.name || targetToken?.symbol || 'Unknown',
            priceUsd: parseFloat(pair.priceUsd || '0'),
            liquidityUsd: parseFloat(pair.liquidity?.usd || '0'),
            volume24h: parseFloat(pair.volume?.h24 || '0'),
            marketCap: parseFloat(pair.fdv || '0'),
            chain: chainParam,
            dex: pair.dexId || 'unknown',
            dataSource: 'dexscreener_api',
            fetchedAt: Date.now()
          };
        }
      }
      return null;
    } catch (error) {
      this.logger.warn(`⚠️ DEXScreener API failed: ${(error as Error).message}`);
      return null;
    }
  }

  private async getEthersDirectData(address: string, chain: string): Promise<any> {
    try {
      // Basic ethers.js token data fetching as last resort
      const { ethers } = require('ethers');
      
      const rpcUrl = chain === 'ethereum' 
        ? 'https://eth-mainnet.public.blastapi.io'
        : 'https://bsc-dataseed.binance.org/';
        
      const provider = new ethers.JsonRpcProvider(rpcUrl);
      
      // Basic ERC20 token contract
      const tokenAbi = [
        'function symbol() view returns (string)',
        'function name() view returns (string)',
        'function decimals() view returns (uint8)',
        'function totalSupply() view returns (uint256)'
      ];
      
      const contract = new ethers.Contract(address, tokenAbi, provider);
      
      const [symbol, name, decimals] = await Promise.all([
        contract.symbol().catch(() => 'UNKNOWN'),
        contract.name().catch(() => 'Unknown Token'),
        contract.decimals().catch(() => 18)
      ]);
      
      this.logger.info(`✅ Ethers direct data: ${symbol}`);
      return {
        address: address.toLowerCase(),
        symbol,
        name,
        decimals,
        priceUsd: 0, // Can't get price from contract alone
        liquidityUsd: 0,
        volume24h: 0,
        marketCap: 0,
        chain,
        dataSource: 'ethers_direct',
        fetchedAt: Date.now(),
        hasRealPriceData: false
      };
    } catch (error) {
      this.logger.warn(`⚠️ Ethers direct failed: ${(error as Error).message}`);
      return null;
    }
  }

  private isValidData(data: any): boolean {
    if (!data) return false;
    if (!data.symbol || data.symbol === 'UNKNOWN') return false;
    if (!data.address) return false;
    
    // Consider data valid if it has either price or basic token info
    return data.priceUsd > 0 || data.liquidityUsd > 0 || data.symbol.length > 0;
  }

  private validateTokenData(data: any): TokenDataResponse {
    return {
      address: data.address?.toLowerCase() || '',
      symbol: data.symbol || 'UNKNOWN',
      name: data.name || data.symbol || 'Unknown',
      priceUsd: parseFloat(data.priceUsd || data.price || '0') || 0,
      liquidityUsd: parseFloat(data.liquidityUsd || data.liquidity || '0') || 0,
      volume24h: parseFloat(data.volume24h || data.volume || '0') || 0,
      marketCap: parseFloat(data.marketCap || data.fdv || '0') || 0,
      chain: data.chain || 'ethereum',
      dex: data.dex || 'unknown',
      dataSource: data.dataSource || 'unknown',
      fetchedAt: data.fetchedAt || Date.now(),
      hasRealData: (data.priceUsd > 0 || data.liquidityUsd > 0 || data.volume24h > 0),
      hasRealPriceData: data.hasRealPriceData !== false
    };
  }

  private createEmptyToken(address: string, chain: string, error: string): TokenDataResponse {
    return {
      address: address.toLowerCase(),
      symbol: `TOKEN_${address.substring(2, 8).toUpperCase()}`,
      name: 'Unknown Token',
      priceUsd: 0,
      liquidityUsd: 0,
      volume24h: 0,
      marketCap: 0,
      chain,
      dataSource: 'fallback_empty',
      error,
      hasRealData: false,
      fetchedAt: Date.now()
    };
  }

  // Health check method
  getServiceHealth(): any {
    return {
      moralisEliminated: true,
      availableSources: this.fallbackSources,
      primarySource: 'dexscraper_bridge',
      fallbackSources: ['dexscreener_api', 'ethers_direct'],
      serviceStatus: 'operational'
    };
  }
}

// Create singleton instance for export
export const dexscraperOnlyDataService = new DEXScraperOnlyDataService(null);