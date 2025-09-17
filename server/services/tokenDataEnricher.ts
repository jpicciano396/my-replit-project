// services/tokenDataEnricher.ts - MORALIS-FREE DATA PIPELINE
import { sanitizeTokenData } from '../utils/dataSanitizer';
import { EventEmitter } from 'events';
import { dexscraperOnlyDataService } from './dexscraperOnlyDataService';
import { dataValidator } from './dataValidator';
import { Logger } from '../utils/logger';

export class TokenDataEnricher extends EventEmitter {
  private rateLimiter: Map<string, number> = new Map();
  private cache: Map<string, any> = new Map();
  private cacheExpiry: number = 300000; // 5 minutes
  private logger = new Logger('TokenDataEnricher');

  constructor() {
    super();
    this.logger.info('✅ Moralis-free token data enricher initialized');
  }

  async enrichToken(tokenAddress: string, network: string): Promise<any> {
    try {
      // Check cache first
      const cacheKey = `${network}:${tokenAddress}`;
      const cached = this.cache.get(cacheKey);
      
      if (cached && Date.now() - cached.timestamp < this.cacheExpiry) {
        this.logger.info(`📚 Using cached data for ${tokenAddress.substring(0, 8)}...`);
        return cached.data;
      }

      this.logger.info(`🔍 Enriching token: ${tokenAddress.substring(0, 8)}... on ${network}`);

      // Rate limiting check
      if (this.isRateLimited('enrichment', 2000)) {
        this.logger.warn('⏳ Rate limited, returning basic data');
        return this.getBasicTokenData(tokenAddress, network);
      }

      // Use DEXScraper-only data service instead of Moralis
      const tokenData = await dexscraperOnlyDataService.getTokenData(tokenAddress, network);

      // Validate and fix the data
      const validatedData = dataValidator.validateAndFixToken(tokenData);

      // Enrich with additional computed fields
      const enrichedData = this.enhanceTokenData(validatedData, tokenAddress, network);

      // Cache the result
      this.cache.set(cacheKey, {
        data: enrichedData,
        timestamp: Date.now()
      });

      this.logger.success(`✅ Enriched ${enrichedData.symbol} - Price: $${enrichedData.priceUsd}, Liquidity: $${enrichedData.liquidityUsd}`);
      
      // Emit enrichment success event for health monitoring
      this.emit('enrichment_success', {
        tokenAddress,
        network,
        hasRealData: enrichedData.hasRealData,
        source: 'dexscraper_only',
        timestamp: Date.now()
      });
      
      return enrichedData;

    } catch (error) {
      this.logger.error(`❌ Token enrichment failed for ${tokenAddress.substring(0, 8)}...:`, (error as Error).message);
      
      // Emit enrichment failure event for health monitoring
      this.emit('enrichment_failure', {
        tokenAddress,
        network,
        error: (error as Error).message,
        timestamp: Date.now()
      });
      
      return this.getBasicTokenData(tokenAddress, network);
    }
  }

  private enhanceTokenData(validatedData: any, tokenAddress: string, network: string): any {
    // Calculate additional metrics and flags
    const enhanced = {
      ...validatedData,
      
      // Enrichment metadata
      enrichedAt: Date.now(),
      enrichmentSource: 'dexscraper_only',
      moralisEliminated: true,
      
      // Data quality metrics
      dataQualityScore: dataValidator.getDataQualityScore(validatedData),
      
      // Token age estimation (basic)
      estimatedAge: this.estimateTokenAge(validatedData),
      
      // Risk indicators
      riskIndicators: this.calculateRiskIndicators(validatedData),
      
      // Trading indicators
      tradingIndicators: this.calculateTradingIndicators(validatedData),
      
      // Sanitized data
      sanitized: true
    };

    return sanitizeTokenData(enhanced);
  }

  private estimateTokenAge(tokenData: any): string {
    // Simple age estimation based on available data
    if (tokenData.liquidityUsd > 100000) return 'mature';
    if (tokenData.liquidityUsd > 10000) return 'established';
    if (tokenData.liquidityUsd > 1000) return 'new';
    return 'very_new';
  }

  private calculateRiskIndicators(tokenData: any): any {
    const indicators = {
      liquidityRisk: tokenData.liquidityUsd < 10000 ? 'high' : 'low',
      volumeRisk: tokenData.volume24h < 1000 ? 'high' : 'low',
      priceRisk: tokenData.priceUsd < 0.000001 ? 'high' : 'low',
      overallRisk: 'medium'
    };

    // Calculate overall risk
    const highRiskCount = Object.values(indicators).filter(risk => risk === 'high').length;
    indicators.overallRisk = highRiskCount >= 2 ? 'high' : (highRiskCount === 1 ? 'medium' : 'low');

    return indicators;
  }

  private calculateTradingIndicators(tokenData: any): any {
    return {
      liquidityScore: Math.min(100, Math.round((tokenData.liquidityUsd / 10000) * 100)),
      volumeScore: Math.min(100, Math.round((tokenData.volume24h / 1000) * 100)),
      marketCapScore: Math.min(100, Math.round((tokenData.marketCap / 100000) * 100)),
      tradability: tokenData.liquidityUsd > 5000 && tokenData.volume24h > 500 ? 'good' : 'poor'
    };
  }

  private isRateLimited(operation: string, cooldownMs: number): boolean {
    const now = Date.now();
    const lastCall = this.rateLimiter.get(operation);
    
    if (lastCall && now - lastCall < cooldownMs) {
      return true;
    }
    
    this.rateLimiter.set(operation, now);
    return false;
  }

  private getBasicTokenData(tokenAddress: string, network: string): any {
    return {
      address: tokenAddress.toLowerCase(),
      symbol: `TOKEN_${tokenAddress.substring(2, 8).toUpperCase()}`,
      name: 'Unknown Token',
      chain: network,
      priceUsd: 0,
      liquidityUsd: 0,
      volume24h: 0,
      marketCap: 0,
      hasRealData: false,
      dataSource: 'basic_fallback',
      dataQuality: 'placeholder',
      enrichedAt: Date.now(),
      moralisEliminated: true,
      enrichmentSource: 'fallback'
    };
  }

  // Health check methods
  getEnrichmentHealth(): any {
    return {
      moralisEliminated: true,
      dataSource: 'dexscraper_only',
      cacheSize: this.cache.size,
      rateLimiterSize: this.rateLimiter.size,
      status: 'operational'
    };
  }

  clearCache(): void {
    this.cache.clear();
    this.logger.info('🧹 Token enrichment cache cleared');
  }

  // Statistics
  getCacheStats(): any {
    const cacheEntries = Array.from(this.cache.values());
    const now = Date.now();
    const validEntries = cacheEntries.filter(entry => now - entry.timestamp < this.cacheExpiry);
    
    return {
      totalEntries: this.cache.size,
      validEntries: validEntries.length,
      expiredEntries: this.cache.size - validEntries.length,
      cacheHitRate: this.cache.size > 0 ? (validEntries.length / this.cache.size * 100).toFixed(2) + '%' : '0%'
    };
  }
}

// Create singleton instance for export (Moralis-free)
export const tokenDataEnricher = new TokenDataEnricher();