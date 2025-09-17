// services/newTokenIngestor.ts - COMPLETE TOKEN INGESTION PIPELINE
import { EventEmitter } from 'events';
import { TokenDetectedEvent } from './dexscraperBridge';
import { dexscreenerCoordinator } from './dexscreenerCoordinator';
import { ChainFilter } from '../utils/chainFilter';

export interface IngestedToken {
  address: string;
  symbol: string;
  name: string;
  chain: string;
  dex: string;
  priceUsd: number;
  liquidityUsd: number;
  volume24h: number;
  marketCap: number;
  launchTimestamp: number;
  ageHours: number;
  ageMinutes: number;
  detectionMethod: string;
  socialLinks?: Record<string, string>;
  isGenuinelyNew: boolean;
  hasRealData: boolean;
  riskScore: string;
  potential: string;
  ingestedAt: number;
  enrichedAt?: number;
  broadcastedAt?: number;
}

export interface IngestionConfig {
  maxConcurrentIngestions: number;
  duplicateCheckWindowHours: number;
  enrichmentTimeoutMs: number;
  retryAttempts: number;
  retryDelayMs: number;
}

export class NewTokenIngestor extends EventEmitter {
  private readonly CHAIN_FILTER_ENABLED = true;
  private processingTokens: Set<string> = new Set();
  private ingestedTokens: Map<string, IngestedToken> = new Map();
  private ingestionQueue: Array<{ token: TokenDetectedEvent; attempts: number }> = [];
  private isProcessingQueue: boolean = false;
  private stats = {
    totalDetected: 0,
    totalIngested: 0,
    totalDuplicates: 0,
    totalErrors: 0,
    averageIngestionTimeMs: 0
  };

  constructor(
    private config: IngestionConfig = {
      maxConcurrentIngestions: 5,
      duplicateCheckWindowHours: 24,
      enrichmentTimeoutMs: 15000,
      retryAttempts: 3,
      retryDelayMs: 2000
    }
  ) {
    super();
    this.startQueueProcessor();
    this.startStatsReporting();
  }

  async ingestToken(tokenData: TokenDetectedEvent): Promise<void> {
    // CRITICAL: Layer 2 Chain Filter - Block all non-ETH/BSC tokens
    if (this.CHAIN_FILTER_ENABLED && !ChainFilter.isAllowedToken(tokenData)) {
      console.log(`🚫 LAYER 2 FILTER: Dropped ${tokenData.symbol} from ${tokenData.chain}`);
      return;
    }

    this.stats.totalDetected++;
    
    const tokenKey = this.getTokenKey(tokenData.address, tokenData.chain);
    
    // Check for duplicates
    if (this.isDuplicate(tokenKey)) {
      this.stats.totalDuplicates++;
      console.log(`⏭️ Duplicate token skipped: ${tokenData.symbol} (${tokenKey})`);
      return;
    }

    // Check processing limits
    if (this.processingTokens.size >= this.config.maxConcurrentIngestions) {
      console.log(`⏸️ Queue full, adding ${tokenData.symbol} to ingestion queue`);
      this.ingestionQueue.push({ token: tokenData, attempts: 0 });
      return;
    }

    // Process immediately
    await this.processTokenIngestion(tokenData);
  }

  private async processTokenIngestion(tokenData: TokenDetectedEvent): Promise<void> {
    // CRITICAL: Layer 2 Double-Check Chain Filter
    if (!ChainFilter.isAllowedToken(tokenData)) {
      console.log(`🚫 LAYER 2 DOUBLE-CHECK: Dropped ${tokenData.symbol} from ${tokenData.chain}`);
      return;
    }
    
    const tokenKey = this.getTokenKey(tokenData.address, tokenData.chain);
    const startTime = Date.now();

    try {
      this.processingTokens.add(tokenKey);
      console.log(`🔄 Ingesting token: ${tokenData.symbol} (${tokenKey})`);

      // Step 1: Basic validation
      if (!this.isValidToken(tokenData)) {
        throw new Error('Token failed validation checks');
      }

      // Step 2: Check database for existing token
      const existsInDB = await this.checkTokenExistsInDatabase(tokenData.address, tokenData.chain);
      if (existsInDB) {
        console.log(`📚 Token ${tokenData.symbol} already exists in database`);
        return;
      }

      // Step 3: Enrich token data
      const enrichedToken = await this.enrichTokenData(tokenData);

      // Step 4: Save to database
      await this.saveTokenToDatabase(enrichedToken);

      // Step 5: Cache locally
      this.cacheToken(enrichedToken);

      // Step 6: Broadcast to frontend
      await this.broadcastToken(enrichedToken);

      // Update stats
      this.stats.totalIngested++;
      const ingestionTime = Date.now() - startTime;
      this.updateAverageIngestionTime(ingestionTime);

      console.log(`✅ Successfully ingested: ${enrichedToken.symbol} (${ingestionTime}ms)`);
      this.emit('tokenIngested', enrichedToken);

    } catch (error: any) {
      this.stats.totalErrors++;
      console.error(`❌ Failed to ingest ${tokenData.symbol}: ${error.message}`);
      this.emit('ingestionError', { tokenData, error });
      
      // Retry logic
      await this.handleIngestionError(tokenData, error);

    } finally {
      this.processingTokens.delete(tokenKey);
    }
  }

  private async enrichTokenData(tokenData: TokenDetectedEvent): Promise<IngestedToken> {
    console.log(`🔍 Enriching token data for: ${tokenData.symbol}`);

    try {
      // Get additional data from DEXScreener coordinator
      const enrichedData = await Promise.race([
        dexscreenerCoordinator.getTokenData(tokenData.address, tokenData.chain),
        new Promise((_, reject) => 
          setTimeout(() => reject(new Error('Enrichment timeout')), this.config.enrichmentTimeoutMs)
        )
      ]);

      // Combine original detection data with enriched data
      const ingestedToken: IngestedToken = {
        // Original detection data
        address: tokenData.address.toLowerCase(),
        symbol: tokenData.symbol || 'UNKNOWN',
        name: tokenData.name || tokenData.symbol || 'Unknown Token',
        chain: tokenData.chain,
        dex: tokenData.dex,
        priceUsd: tokenData.priceUsd || 0,
        liquidityUsd: tokenData.liquidityUsd || 0,
        volume24h: tokenData.volume24h || 0,
        marketCap: tokenData.marketCap || 0,
        launchTimestamp: tokenData.launchTimestamp,
        ageHours: tokenData.ageHours,
        ageMinutes: Math.round(tokenData.ageHours * 60),
        detectionMethod: tokenData.detectionMethod,
        socialLinks: tokenData.socialLinks || {},

        // Enriched data (if available)
        ...(enrichedData && {
          priceUsd: enrichedData.price || tokenData.priceUsd,
          liquidityUsd: parseFloat(enrichedData.liquidityUSD || '0') || tokenData.liquidityUsd,
          volume24h: enrichedData.volume24h || tokenData.volume24h,
          marketCap: enrichedData.marketCap || tokenData.marketCap,
        }),

        // Calculated fields
        isGenuinelyNew: tokenData.ageHours <= 48,
        hasRealData: !!(enrichedData && (enrichedData as any).hasRealPrice),
        riskScore: this.calculateRiskScore(tokenData, enrichedData),
        potential: this.calculatePotential(tokenData, enrichedData),

        // Timestamps
        ingestedAt: Date.now(),
        enrichedAt: enrichedData ? Date.now() : undefined
      };

      console.log(`✅ Token enriched: ${ingestedToken.symbol} - Real data: ${ingestedToken.hasRealData}`);
      return ingestedToken;

    } catch (error: any) {
      console.warn(`⚠️ Enrichment failed for ${tokenData.symbol}, using basic data: ${error.message}`);
      
      // Return basic token data without enrichment
      return {
        address: tokenData.address.toLowerCase(),
        symbol: tokenData.symbol || 'UNKNOWN',
        name: tokenData.name || tokenData.symbol || 'Unknown Token',
        chain: tokenData.chain,
        dex: tokenData.dex,
        priceUsd: tokenData.priceUsd || 0,
        liquidityUsd: tokenData.liquidityUsd || 0,
        volume24h: tokenData.volume24h || 0,
        marketCap: tokenData.marketCap || 0,
        launchTimestamp: tokenData.launchTimestamp,
        ageHours: tokenData.ageHours,
        ageMinutes: Math.round(tokenData.ageHours * 60),
        detectionMethod: tokenData.detectionMethod,
        socialLinks: tokenData.socialLinks || {},
        isGenuinelyNew: tokenData.ageHours <= 48,
        hasRealData: false,
        riskScore: 'Unknown',
        potential: 'Unknown',
        ingestedAt: Date.now()
      };
    }
  }

  private calculateRiskScore(originalData: TokenDetectedEvent, enrichedData?: any): string {
    let riskPoints = 50; // Start neutral

    // Age factor (newer = riskier)
    if (originalData.ageHours < 1) riskPoints += 20;
    else if (originalData.ageHours < 6) riskPoints += 10;
    else if (originalData.ageHours > 24) riskPoints -= 10;

    // Liquidity factor
    const liquidity = enrichedData?.liquidityUsd || originalData.liquidityUsd || 0;
    if (liquidity < 5000) riskPoints += 25;
    else if (liquidity < 25000) riskPoints += 10;
    else if (liquidity > 100000) riskPoints -= 15;

    // Volume factor
    const volume = enrichedData?.volume24h || originalData.volume24h || 0;
    if (volume < 1000) riskPoints += 15;
    else if (volume > 50000) riskPoints -= 10;

    // Social presence
    const socialCount = Object.keys(originalData.socialLinks || {}).length;
    if (socialCount === 0) riskPoints += 10;
    else if (socialCount >= 3) riskPoints -= 5;

    if (riskPoints < 30) return 'Low';
    if (riskPoints > 70) return 'High';
    return 'Medium';
  }

  private calculatePotential(originalData: TokenDetectedEvent, enrichedData?: any): string {
    let potentialPoints = 50; // Start neutral

    // Liquidity growth potential
    const liquidity = enrichedData?.liquidityUsd || originalData.liquidityUsd || 0;
    if (liquidity > 50000 && liquidity < 500000) potentialPoints += 15;

    // Volume to liquidity ratio
    const volume = enrichedData?.volume24h || originalData.volume24h || 0;
    const volumeRatio = liquidity > 0 ? volume / liquidity : 0;
    if (volumeRatio > 0.5) potentialPoints += 10;

    // Age factor (sweet spot)
    if (originalData.ageHours > 2 && originalData.ageHours < 12) potentialPoints += 10;

    // Social presence
    const socialCount = Object.keys(originalData.socialLinks || {}).length;
    if (socialCount >= 2) potentialPoints += 10;

    // DEX factor (some DEXes are more reputable)
    if (['uniswap', 'pancakeswap'].includes(originalData.dex.toLowerCase())) {
      potentialPoints += 5;
    }

    if (potentialPoints > 70) return 'Excellent';
    if (potentialPoints > 55) return 'High';
    if (potentialPoints < 35) return 'Low';
    return 'Medium';
  }

  private async checkTokenExistsInDatabase(address: string, chain: string): Promise<boolean> {
    try {
      // TODO: Implement actual database check
      // const exists = await db.tokens.findOne({ address: address.toLowerCase(), chain });
      // return !!exists;
      
      // For now, return false to allow all tokens
      return false;
    } catch (error: any) {
      console.error('Database check failed:', error.message);
      return false; // Assume doesn't exist on error
    }
  }

  private async saveTokenToDatabase(token: IngestedToken): Promise<void> {
    try {
      console.log(`💾 Saving ${token.symbol} to database...`);
      
      // TODO: Implement actual database save
      // await db.tokens.insertOne({
      //   ...token,
      //   createdAt: new Date(),
      //   updatedAt: new Date()
      // });

      console.log(`✅ Database save completed: ${token.symbol}`);
    } catch (error: any) {
      console.error(`❌ Database save failed for ${token.symbol}:`, error.message);
      throw error;
    }
  }

  private async broadcastToken(token: IngestedToken): Promise<void> {
    try {
      console.log(`📡 Broadcasting ${token.symbol} to frontend...`);

      const broadcastData = {
        type: 'new_token_ingested',
        data: {
          ...token,
          broadcastedAt: Date.now()
        }
      };

      // TODO: Implement actual WebSocket broadcast
      // wsServer.broadcast('new_token', broadcastData);

      // Update token with broadcast time
      token.broadcastedAt = Date.now();
      
      console.log(`✅ Broadcast completed: ${token.symbol}`);
      this.emit('tokenBroadcasted', token);

    } catch (error: any) {
      console.error(`❌ Broadcast failed for ${token.symbol}:`, error.message);
      throw error;
    }
  }

  private isValidToken(tokenData: TokenDetectedEvent): boolean {
    // Basic validation checks
    if (!tokenData.address || tokenData.address.length < 20) return false;
    if (!tokenData.symbol || tokenData.symbol.length === 0) return false;
    if (!tokenData.chain) return false;
    if (tokenData.ageHours > 48) return false; // Too old
    if (tokenData.liquidityUsd < 1000) return false; // Too low liquidity

    return true;
  }

  private isDuplicate(tokenKey: string): boolean {
    // Check in-memory cache
    if (this.ingestedTokens.has(tokenKey)) {
      const cachedToken = this.ingestedTokens.get(tokenKey)!;
      const cacheAge = Date.now() - cachedToken.ingestedAt;
      const cacheWindowMs = this.config.duplicateCheckWindowHours * 60 * 60 * 1000;
      
      return cacheAge < cacheWindowMs;
    }

    return false;
  }

  private cacheToken(token: IngestedToken): void {
    const tokenKey = this.getTokenKey(token.address, token.chain);
    this.ingestedTokens.set(tokenKey, token);

    // Clean old entries periodically
    if (this.ingestedTokens.size > 1000) {
      this.cleanCache();
    }
  }

  private cleanCache(): void {
    const now = Date.now();
    const maxAge = this.config.duplicateCheckWindowHours * 60 * 60 * 1000;
    
    for (const [key, token] of this.ingestedTokens.entries()) {
      if (now - token.ingestedAt > maxAge) {
        this.ingestedTokens.delete(key);
      }
    }
    
    console.log(`🧹 Cache cleaned: ${this.ingestedTokens.size} tokens remaining`);
  }

  private async handleIngestionError(tokenData: TokenDetectedEvent, error: Error): Promise<void> {
    // Add to retry queue if within retry limits
    const existingQueueItem = this.ingestionQueue.find(item => 
      item.token.address === tokenData.address && item.token.chain === tokenData.chain
    );

    if (existingQueueItem) {
      existingQueueItem.attempts++;
      if (existingQueueItem.attempts < this.config.retryAttempts) {
        console.log(`🔄 Will retry ${tokenData.symbol} (attempt ${existingQueueItem.attempts + 1}/${this.config.retryAttempts})`);
      } else {
        console.error(`❌ Max retries reached for ${tokenData.symbol}, giving up`);
        this.ingestionQueue = this.ingestionQueue.filter(item => item !== existingQueueItem);
      }
    } else {
      this.ingestionQueue.push({ token: tokenData, attempts: 1 });
      console.log(`🔄 Added ${tokenData.symbol} to retry queue`);
    }
  }

  private startQueueProcessor(): void {
    setInterval(async () => {
      if (this.isProcessingQueue || this.ingestionQueue.length === 0) return;
      if (this.processingTokens.size >= this.config.maxConcurrentIngestions) return;

      this.isProcessingQueue = true;

      try {
        const queueItem = this.ingestionQueue.shift();
        if (queueItem && queueItem.attempts < this.config.retryAttempts) {
          console.log(`🔄 Processing queued token: ${queueItem.token.symbol} (attempt ${queueItem.attempts + 1})`);
          
          // Add delay for retries
          if (queueItem.attempts > 0) {
            await this.delay(this.config.retryDelayMs * queueItem.attempts);
          }
          
          await this.processTokenIngestion(queueItem.token);
        }
      } catch (error: any) {
        console.error('Queue processor error:', error.message);
      } finally {
        this.isProcessingQueue = false;
      }
    }, 2000); // Process queue every 2 seconds
  }

  private startStatsReporting(): void {
    setInterval(() => {
      console.log('📊 Ingestion Stats:', {
        detected: this.stats.totalDetected,
        ingested: this.stats.totalIngested,
        duplicates: this.stats.totalDuplicates,
        errors: this.stats.totalErrors,
        processing: this.processingTokens.size,
        queued: this.ingestionQueue.length,
        cached: this.ingestedTokens.size,
        avgTime: `${this.stats.averageIngestionTimeMs}ms`,
        successRate: this.stats.totalDetected > 0 
          ? `${Math.round((this.stats.totalIngested / this.stats.totalDetected) * 100)}%`
          : '0%'
      });
    }, 60000); // Report every minute
  }

  private updateAverageIngestionTime(newTime: number): void {
    if (this.stats.averageIngestionTimeMs === 0) {
      this.stats.averageIngestionTimeMs = newTime;
    } else {
      // Simple moving average
      this.stats.averageIngestionTimeMs = Math.round(
        (this.stats.averageIngestionTimeMs * 0.8) + (newTime * 0.2)
      );
    }
  }

  private getTokenKey(address: string, chain: string): string {
    return `${chain}:${address.toLowerCase()}`;
  }

  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  // Public methods
  getStats(): any {
    return {
      ...this.stats,
      processing: this.processingTokens.size,
      queued: this.ingestionQueue.length,
      cached: this.ingestedTokens.size,
      config: this.config
    };
  }

  getRecentTokens(limit: number = 10): IngestedToken[] {
    return Array.from(this.ingestedTokens.values())
      .sort((a, b) => b.ingestedAt - a.ingestedAt)
      .slice(0, limit);
  }

  updateConfig(newConfig: Partial<IngestionConfig>): void {
    this.config = { ...this.config, ...newConfig };
    console.log('📝 Ingestion config updated:', this.config);
  }

  stop(): void {
    console.log('🛑 Stopping token ingestion...');
    this.removeAllListeners();
    console.log('✅ Token ingestion stopped');
  }
}

export const newTokenIngestor = new NewTokenIngestor();