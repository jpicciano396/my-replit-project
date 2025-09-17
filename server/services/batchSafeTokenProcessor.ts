// services/batchSafeTokenProcessor.ts - BATCH SIZE COMPLIANCE
import { emergencyDataOverride } from './emergencyDataOverride';
import { EventEmitter } from 'events';
import { storage } from '../storage.js';

export class BatchSafeTokenProcessor extends EventEmitter {
  private readonly MAX_BATCH_SIZE = 50;
  private processingQueue: Array<{address: string, chain: string}> = [];
  private isProcessing: boolean = false;

  async processTokens(tokens: Array<{address: string, chain: string}>): Promise<void> {
    console.log(`🔄 Processing ${tokens.length} tokens in batch-safe mode (max ${this.MAX_BATCH_SIZE})`);

    // Add tokens to processing queue
    this.processingQueue.push(...tokens);

    // Start processing if not already running
    if (!this.isProcessing) {
      await this.processQueue();
    }
  }

  private async processQueue(): Promise<void> {
    this.isProcessing = true;

    try {
      while (this.processingQueue.length > 0) {
        // Extract batch respecting size limit
        const batch = this.processingQueue.splice(0, this.MAX_BATCH_SIZE);
        
        console.log(`🔍 Processing batch of ${batch.length} tokens...`);
        
        const validTokens = await this.processBatch(batch);
        
        if (validTokens.length > 0) {
          console.log(`✅ Batch processed: ${validTokens.length} tokens with real data`);
          
          // CRITICAL FIX: Save tokens to database storage
          await this.saveTokensToStorage(validTokens);
          
          // Emit batch completion with real data
          this.emit('batchProcessed', validTokens);
          
          // Broadcast to frontend immediately
          this.broadcastToFrontend(validTokens);
        } else {
          console.warn(`⚠️ No valid data in batch of ${batch.length} tokens`);
        }

        // Small delay between batches to prevent overwhelming
        await this.delay(1000);
      }

    } catch (error) {
      console.error('❌ Batch processing error:', error.message);
    } finally {
      this.isProcessing = false;
    }
  }

  private async processBatch(tokens: Array<{address: string, chain: string}>): Promise<any[]> {
    const validTokens: any[] = [];
    
    // Process tokens in parallel within batch (but respect batch size)
    const promises = tokens.map(async (token) => {
      try {
        console.log(`🔍 Fetching real data: ${token.address} on ${token.chain}`);
        
        const realData = await emergencyDataOverride.forceRealTokenData(
          token.address, 
          token.chain
        );

        if (realData && realData.liquidityUsd > 0) {
          console.log(`✅ Real data: ${realData.symbol} - $${realData.liquidityUsd.toLocaleString()}`);
          return {
            ...realData,
            processedAt: Date.now(),
            batchProcessed: true
          };
        } else {
          console.warn(`⚠️ No liquidity data for ${token.address}`);
          return null;
        }

      } catch (error) {
        console.error(`❌ Error processing ${token.address}: ${error.message}`);
        return null;
      }
    });

    // Wait for all tokens in batch
    const results = await Promise.allSettled(promises);
    
    // Extract successful results
    results.forEach((result) => {
      if (result.status === 'fulfilled' && result.value) {
        validTokens.push(result.value);
      }
    });

    return validTokens;
  }

  private broadcastToFrontend(tokens: any[]): void {
    console.log(`📡 Broadcasting ${tokens.length} tokens to frontend...`);
    
    tokens.forEach((token) => {
      // Emit individual token events for real-time updates
      this.emit('tokenWithRealData', token);
      
      // Log what frontend will receive
      console.log(`📊 Frontend update: ${token.symbol} - $${token.priceUsd} - $${token.liquidityUsd.toLocaleString()} liquidity`);
    });

    // Emit batch update for bulk frontend updates
    this.emit('tokensUpdate', {
      tokens,
      count: tokens.length,
      timestamp: Date.now(),
      source: 'emergency_data_override'
    });
  }

  private async saveTokensToStorage(tokens: any[]): Promise<void> {
    console.log(`💾 Saving ${tokens.length} tokens to database storage...`);
    
    for (const token of tokens) {
      try {
        // Convert token data to storage-compatible format
        const tokenForStorage = {
          id: `token-${token.address}-${Date.now()}`,
          address: token.address,
          name: token.name || `Token ${token.symbol}`,
          symbol: token.symbol,
          network: token.chain || 'ethereum',
          dexAddress: token.address,
          initialPrice: token.priceUsd?.toString() || '0',
          currentPrice: token.priceUsd?.toString() || '0',
          liquidityUSD: token.liquidityUsd?.toString() || '0',
          marketCapUSD: token.marketCap?.toString() || '0',
          volume24hUSD: token.volume24h?.toString() || '0',
          riskScore: token.riskScore || 50,
          potentialScore: token.potentialScore || 50,
          holderCount: token.holderCount || 0,
          contractVerified: token.isVerified || false,
          isRugPull: false,
          priceChange24h: token.priceChange24h?.toString() || '0',
          launchedAt: token.launchedAt || new Date().toISOString(),
          discoveredAt: new Date().toISOString(),
          metadata: {
            source: 'batch_processor',
            processedAt: token.processedAt,
            batchProcessed: token.batchProcessed
          }
        };

        await storage.createToken(tokenForStorage);
        console.log(`✅ Saved ${token.symbol} to storage`);
        
      } catch (error) {
        console.error(`❌ Error saving token ${token.symbol} to storage:`, error);
      }
    }
  }

  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  getStatus(): any {
    return {
      isProcessing: this.isProcessing,
      queueLength: this.processingQueue.length,
      maxBatchSize: this.MAX_BATCH_SIZE,
      processingMode: 'emergency_override'
    };
  }

  clearQueue(): void {
    this.processingQueue = [];
    console.log('🧹 Processing queue cleared');
  }
}

export const batchSafeTokenProcessor = new BatchSafeTokenProcessor();