import { EventEmitter } from 'events';
import { storage } from '../storage';
import { TokenLite, InsertTokenEnriched } from '@shared/schema';

interface EnrichmentAttempt {
  address: string;
  attempt: number;
  nextRetryTime: number;
}

export class TokenEnrichmentService extends EventEmitter {
  private enrichmentQueue: Map<string, EnrichmentAttempt> = new Map();
  private isProcessing: boolean = false;
  private processingInterval: NodeJS.Timeout | null = null;
  private broadcastCallback?: (channel: string, data: any) => void;

  // Retry schedule: 30s, 90s, 180s
  private readonly RETRY_DELAYS = [30000, 90000, 180000]; // milliseconds
  private readonly MAX_ATTEMPTS = 3;

  constructor(broadcastCallback?: (channel: string, data: any) => void) {
    super();
    this.broadcastCallback = broadcastCallback;
  }

  /**
   * Start the enrichment service
   */
  async start(): Promise<void> {
    console.log('🔄 Starting TokenEnrichmentService...');
    
    // Load existing pending tokens into queue
    await this.loadPendingTokens();
    
    // Start processing loop
    this.processingInterval = setInterval(() => {
      this.processEnrichmentQueue();
    }, 10000); // Process every 10 seconds
    
    console.log('✅ TokenEnrichmentService started');
  }

  /**
   * Stop the enrichment service
   */
  stop(): void {
    if (this.processingInterval) {
      clearInterval(this.processingInterval);
      this.processingInterval = null;
    }
    console.log('🛑 TokenEnrichmentService stopped');
  }

  /**
   * Add a token to enrichment queue
   */
  async enqueueToken(tokenLite: TokenLite): Promise<void> {
    const existing = this.enrichmentQueue.get(tokenLite.address);
    
    if (!existing) {
      this.enrichmentQueue.set(tokenLite.address, {
        address: tokenLite.address,
        attempt: 0,
        nextRetryTime: Date.now()
      });
      
      console.log(`📥 QUEUED FOR ENRICHMENT: ${tokenLite.symbol} (${tokenLite.address})`);
    }
  }

  /**
   * Load all pending tokens from storage into enrichment queue
   */
  private async loadPendingTokens(): Promise<void> {
    try {
      const pendingTokens = await storage.getPendingTokens(50);
      
      for (const token of pendingTokens) {
        const attempt = token.enrichmentAttempts || 0;
        const nextRetryTime = this.calculateNextRetryTime(attempt, token.lastEnrichmentAttempt);
        
        this.enrichmentQueue.set(token.address, {
          address: token.address,
          attempt,
          nextRetryTime
        });
      }
      
      console.log(`📥 LOADED ${pendingTokens.length} pending tokens for enrichment`);
    } catch (error) {
      console.error('❌ Error loading pending tokens:', (error as Error).message);
    }
  }

  /**
   * Process enrichment queue
   */
  private async processEnrichmentQueue(): Promise<void> {
    if (this.isProcessing) return;
    
    this.isProcessing = true;
    const now = Date.now();
    
    try {
      const readyForProcessing = Array.from(this.enrichmentQueue.values())
        .filter(item => item.nextRetryTime <= now && item.attempt < this.MAX_ATTEMPTS);
      
      if (readyForProcessing.length === 0) {
        this.isProcessing = false;
        return;
      }

      console.log(`🔄 Processing ${readyForProcessing.length} tokens for enrichment`);
      
      // Process tokens in batches to avoid overwhelming APIs
      const batchSize = 3;
      for (let i = 0; i < readyForProcessing.length; i += batchSize) {
        const batch = readyForProcessing.slice(i, i + batchSize);
        await Promise.all(batch.map(item => this.attemptEnrichment(item.address)));
        
        // Small delay between batches
        if (i + batchSize < readyForProcessing.length) {
          await new Promise(resolve => setTimeout(resolve, 1000));
        }
      }
      
    } catch (error) {
      console.error('❌ Error processing enrichment queue:', (error as Error).message);
    } finally {
      this.isProcessing = false;
    }
  }

  /**
   * Attempt to enrich a token
   */
  private async attemptEnrichment(address: string): Promise<void> {
    const queueItem = this.enrichmentQueue.get(address);
    if (!queueItem) return;

    try {
      console.log(`🔍 ENRICHMENT ATTEMPT ${queueItem.attempt + 1}/${this.MAX_ATTEMPTS}: ${address}`);
      
      // Try to fetch token data from DexScreener API
      const enrichmentData = await this.fetchEnrichmentData(address);
      
      if (enrichmentData) {
        // Success! Enrich the token
        const enrichedToken = await storage.enrichToken(address, enrichmentData);
        
        if (enrichedToken) {
          console.log(`✅ TOKEN ENRICHED: ${enrichedToken.symbol} - $${enrichedToken.currentPrice} - $${enrichedToken.liquidityUSD} liquidity`);
          
          // Broadcast enriched token to frontend
          if (this.broadcastCallback) {
            this.broadcastCallback('new_token', enrichedToken);
          }
          
          // Remove from queue
          this.enrichmentQueue.delete(address);
          
          this.emit('tokenEnriched', enrichedToken);
        } else {
          // Failed to enrich in storage
          this.handleEnrichmentFailure(address, 'Storage enrichment failed');
        }
      } else {
        // No data available yet
        this.handleEnrichmentFailure(address, 'No API data available');
      }
      
    } catch (error) {
      this.handleEnrichmentFailure(address, (error as Error).message);
    }
  }

  /**
   * Fetch enrichment data from DexScreener API
   */
  private async fetchEnrichmentData(address: string): Promise<Partial<InsertTokenEnriched> | null> {
    try {
      const response = await fetch(`https://api.dexscreener.com/latest/dex/tokens/${address}`);
      if (!response.ok) return null;
      
      const data = await response.json();
      const pairs = data.pairs;
      
      if (!pairs || pairs.length === 0) return null;
      
      // Find the best pair (highest liquidity)
      const bestPair = pairs.reduce((best: any, current: any) => {
        const currentLiquidity = parseFloat(current.liquidity?.usd || '0');
        const bestLiquidity = parseFloat(best?.liquidity?.usd || '0');
        return currentLiquidity > bestLiquidity ? current : best;
      }, pairs[0]);
      
      if (!bestPair) return null;
      
      const price = parseFloat(bestPair.priceUsd || '0');
      const liquidity = parseFloat(bestPair.liquidity?.usd || '0');
      const volume24h = parseFloat(bestPair.volume?.h24 || '0');
      const marketCap = parseFloat(bestPair.fdv || '0');
      const priceChange24h = parseFloat(bestPair.priceChange?.h24 || '0');
      
      // Basic data quality check
      if (price <= 0 || liquidity < 1000) return null;
      
      return {
        currentPrice: price,
        liquidityUSD: liquidity,
        volume24hUSD: volume24h,
        marketCapUSD: marketCap,
        priceChange24h: priceChange24h,
        contractVerified: bestPair.info?.websites?.length > 0,
        // Calculate basic risk score based on liquidity and volume
        riskScore: this.calculateRiskScore(liquidity, volume24h, marketCap),
        potentialScore: this.calculatePotentialScore(liquidity, volume24h, priceChange24h),
        // Use transaction count as proxy for holder count
        holderCount: parseInt(bestPair.txns?.h24?.buys || '0') + parseInt(bestPair.txns?.h24?.sells || '0')
      };
      
    } catch (error) {
      console.error(`❌ Error fetching enrichment data for ${address}:`, (error as Error).message);
      return null;
    }
  }

  /**
   * Calculate risk score (0-100, lower is better)
   */
  private calculateRiskScore(liquidity: number, volume24h: number, marketCap: number): number {
    let riskScore = 50; // Base risk
    
    // Lower liquidity = higher risk
    if (liquidity < 10000) riskScore += 30;
    else if (liquidity < 50000) riskScore += 15;
    else if (liquidity > 500000) riskScore -= 10;
    
    // Low volume relative to liquidity = higher risk
    const volumeToLiquidityRatio = volume24h / liquidity;
    if (volumeToLiquidityRatio < 0.1) riskScore += 20;
    else if (volumeToLiquidityRatio > 2) riskScore -= 10;
    
    return Math.max(0, Math.min(100, riskScore));
  }

  /**
   * Calculate potential score (0-100, higher is better)
   */
  private calculatePotentialScore(liquidity: number, volume24h: number, priceChange24h: number): number {
    let potentialScore = 50; // Base potential
    
    // Higher liquidity = better potential (up to a point)
    if (liquidity > 100000) potentialScore += 15;
    else if (liquidity > 50000) potentialScore += 10;
    else if (liquidity < 10000) potentialScore -= 20;
    
    // Good volume/liquidity ratio = better potential
    const volumeToLiquidityRatio = volume24h / liquidity;
    if (volumeToLiquidityRatio > 1 && volumeToLiquidityRatio < 5) potentialScore += 15;
    else if (volumeToLiquidityRatio > 0.5) potentialScore += 5;
    
    // Recent positive price movement = better potential
    if (priceChange24h > 10) potentialScore += 10;
    else if (priceChange24h > 0) potentialScore += 5;
    else if (priceChange24h < -20) potentialScore -= 15;
    
    return Math.max(0, Math.min(100, potentialScore));
  }

  /**
   * Handle enrichment failure
   */
  private async handleEnrichmentFailure(address: string, reason: string): Promise<void> {
    const queueItem = this.enrichmentQueue.get(address);
    if (!queueItem) return;
    
    queueItem.attempt++;
    await storage.incrementEnrichmentAttempts(address);
    
    if (queueItem.attempt >= this.MAX_ATTEMPTS) {
      // Max attempts reached, reject token
      await storage.rejectToken(address, `Failed enrichment after ${this.MAX_ATTEMPTS} attempts: ${reason}`);
      this.enrichmentQueue.delete(address);
      
      console.log(`❌ TOKEN REJECTED: ${address} - ${reason}`);
    } else {
      // Schedule next retry
      queueItem.nextRetryTime = Date.now() + this.RETRY_DELAYS[queueItem.attempt - 1];
      
      console.log(`⏳ RETRY SCHEDULED: ${address} - Attempt ${queueItem.attempt}/${this.MAX_ATTEMPTS} in ${this.RETRY_DELAYS[queueItem.attempt - 1] / 1000}s`);
    }
  }

  /**
   * Calculate next retry time based on attempt number
   */
  private calculateNextRetryTime(attempt: number, lastAttempt: Date | null): number {
    if (attempt === 0) return Date.now();
    if (!lastAttempt) return Date.now();
    
    const lastAttemptTime = lastAttempt.getTime();
    const delayIndex = Math.min(attempt - 1, this.RETRY_DELAYS.length - 1);
    return lastAttemptTime + this.RETRY_DELAYS[delayIndex];
  }

  /**
   * Get enrichment queue status
   */
  getStatus() {
    const pending = this.enrichmentQueue.size;
    const ready = Array.from(this.enrichmentQueue.values())
      .filter(item => item.nextRetryTime <= Date.now()).length;
    
    return {
      totalPending: pending,
      readyForProcessing: ready,
      isProcessing: this.isProcessing
    };
  }
}

// Export singleton instance
export const tokenEnrichmentService = new TokenEnrichmentService();