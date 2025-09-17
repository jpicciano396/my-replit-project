// services/pairQueue.ts - NEW PAIR EVENT QUEUE SYSTEM
import { EventEmitter } from 'events';
import { batchSafeTokenProcessor } from './batchSafeTokenProcessor';
import { emergencyDataOverride } from './emergencyDataOverride';
import { loadMonitoringConfig } from '../config/monitoring';

interface PairEvent {
  network: string;
  dex: string;
  token0: string;
  token1: string;
  pairAddress: string;
  factoryAddress: string;
  blockNumber: number;
  transactionHash: string;
  launchTimestamp: number;
  detectedAt: number;
  detectionSource: string;
}

interface ProcessedToken {
  address: string;
  network: string;
  dex: string;
  pairAddress: string;
  blockNumber: number;
  launchTimestamp: number;
  detectedAt: number;
  ageMinutes: number;
  ageHours: number;
  isGenuinelyNew: boolean;
  detectionSource: string;
}

interface PairQueueConfig {
  maxQueueSize: number;
  processingIntervalMs: number;
  batchSize: number;
  maxTokenAge: number; // hours
  skipKnownTokens: boolean;
  enableDuplicateCheck: boolean;
}

export class PairQueue extends EventEmitter {
  private queue: PairEvent[] = [];
  private processedPairs: Set<string> = new Set();
  private isProcessing: boolean = false;
  private processingInterval?: NodeJS.Timeout;
  
  private config: PairQueueConfig = {
    maxQueueSize: 1000,
    processingIntervalMs: 5000, // 5 seconds
    batchSize: 50, // Match existing batch system
    maxTokenAge: 48, // 48 hours
    skipKnownTokens: true,
    enableDuplicateCheck: true
  };

  private stats = {
    totalPairsAdded: 0,
    totalPairsProcessed: 0,
    totalTokensExtracted: 0,
    totalTokensFiltered: 0,
    duplicatesSkipped: 0,
    errors: 0
  };

  // Known base tokens to skip
  private readonly KNOWN_BASE_TOKENS = new Set([
    '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2', // WETH
    '0xa0b86a33e6824307e5397b5312f1899bcca9d36c', // USDC
    '0xdac17f958d2ee523a2206206994597c13d831ec7', // USDT
    '0x6b175474e89094c44da98b954eedeac495271d0f', // DAI
    '0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c', // WBNB (BSC)
    '0x55d398326f99059ff775485246999027b3197955', // USDT (BSC)
    '0xe9e7cea3dedca5984780bafc599bd69add087d56', // BUSD (BSC)
    '0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d'  // USDC (BSC)
  ]);

  constructor() {
    super();
    
    // Load configuration from environment
    const monitoringConfig = loadMonitoringConfig();
    this.config = {
      ...this.config,
      maxQueueSize: monitoringConfig.maxQueueSize,
      processingIntervalMs: monitoringConfig.processingIntervalMs,
      batchSize: monitoringConfig.batchSize,
      maxTokenAge: monitoringConfig.maxTokenAge
    };
    
    this.startProcessing();
    console.log('🗂️ PairQueue initialized with environment config:', this.config);
  }

  async addNewPair(pairEvent: PairEvent): Promise<void> {
    try {
      console.log(`📥 New pair queued: ${pairEvent.network}/${pairEvent.dex} - Block ${pairEvent.blockNumber}`);
      
      // Check queue size limit
      if (this.queue.length >= this.config.maxQueueSize) {
        console.warn(`⚠️ Queue full (${this.config.maxQueueSize}), dropping oldest pair`);
        this.queue.shift(); // Remove oldest
      }

      // Check for duplicates if enabled
      if (this.config.enableDuplicateCheck) {
        const pairKey = `${pairEvent.network}:${pairEvent.pairAddress}`;
        if (this.processedPairs.has(pairKey)) {
          console.log(`⏭️ Duplicate pair skipped: ${pairKey}`);
          this.stats.duplicatesSkipped++;
          return;
        }
      }

      // Add to queue
      this.queue.push(pairEvent);
      this.stats.totalPairsAdded++;
      
      console.log(`📊 Queue status: ${this.queue.length} pairs pending`);
      this.emit('pairQueued', pairEvent);

    } catch (error: any) {
      console.error('❌ Error adding pair to queue:', error.message);
      this.stats.errors++;
      this.emit('error', { type: 'queue_add', error, pairEvent });
    }
  }

  private startProcessing(): void {
    console.log(`🔄 Starting pair queue processing every ${this.config.processingIntervalMs}ms`);
    
    this.processingInterval = setInterval(async () => {
      if (!this.isProcessing && this.queue.length > 0) {
        await this.processQueue();
      }
    }, this.config.processingIntervalMs);
  }

  private async processQueue(): Promise<void> {
    if (this.isProcessing) return;
    
    this.isProcessing = true;
    
    try {
      console.log(`🔄 Processing queue: ${this.queue.length} pairs pending`);
      
      // Extract batch from queue
      const batchSize = Math.min(this.config.batchSize, this.queue.length);
      const pairBatch = this.queue.splice(0, batchSize);
      
      console.log(`📦 Processing batch of ${pairBatch.length} pairs`);
      
      // Extract tokens from pairs
      const tokens: ProcessedToken[] = [];
      
      for (const pair of pairBatch) {
        try {
          const extractedTokens = await this.extractTokensFromPair(pair);
          tokens.push(...extractedTokens);
        } catch (error: any) {
          console.error(`❌ Error extracting tokens from pair ${pair.pairAddress}:`, error.message);
          this.stats.errors++;
        }
      }
      
      if (tokens.length > 0) {
        console.log(`🎯 Extracted ${tokens.length} tokens for processing`);
        await this.sendTokensToProcessing(tokens);
      } else {
        console.log('📭 No valid tokens extracted from batch');
      }
      
      // Update stats
      this.stats.totalPairsProcessed += pairBatch.length;
      this.emit('batchProcessed', { pairsProcessed: pairBatch.length, tokensExtracted: tokens.length });
      
    } catch (error: any) {
      console.error('❌ Error processing queue:', error.message);
      this.stats.errors++;
      this.emit('error', { type: 'queue_processing', error });
      
    } finally {
      this.isProcessing = false;
    }
  }

  private async extractTokensFromPair(pair: PairEvent): Promise<ProcessedToken[]> {
    const tokens: ProcessedToken[] = [];
    const currentTime = Date.now();
    
    // Process both tokens in the pair
    for (const tokenAddress of [pair.token0, pair.token1]) {
      try {
        const normalizedAddress = tokenAddress.toLowerCase();
        
        // Skip known base tokens if configured
        if (this.config.skipKnownTokens && this.KNOWN_BASE_TOKENS.has(normalizedAddress)) {
          console.log(`⏭️ Skipping known base token: ${normalizedAddress}`);
          continue;
        }
        
        // Calculate token age
        const ageMs = currentTime - pair.launchTimestamp;
        const ageHours = ageMs / (1000 * 60 * 60);
        const ageMinutes = Math.round(ageHours * 60);
        
        // Skip tokens that are too old
        if (ageHours > this.config.maxTokenAge) {
          console.log(`⏭️ Skipping old token: ${normalizedAddress} (${Math.round(ageHours)}h old)`);
          this.stats.totalTokensFiltered++;
          continue;
        }
        
        const processedToken: ProcessedToken = {
          address: normalizedAddress,
          network: pair.network,
          dex: pair.dex,
          pairAddress: pair.pairAddress,
          blockNumber: pair.blockNumber,
          launchTimestamp: pair.launchTimestamp,
          detectedAt: pair.detectedAt,
          ageMinutes,
          ageHours: Math.round(ageHours * 100) / 100,
          isGenuinelyNew: ageHours <= 48,
          detectionSource: pair.detectionSource
        };
        
        tokens.push(processedToken);
        this.stats.totalTokensExtracted++;
        
        console.log(`✅ Token extracted: ${normalizedAddress} (${ageMinutes}min old)`);
        
        // Mark pair as processed for duplicate checking
        if (this.config.enableDuplicateCheck) {
          const pairKey = `${pair.network}:${pair.pairAddress}`;
          this.processedPairs.add(pairKey);
        }
        
      } catch (error: any) {
        console.error(`❌ Error processing token ${tokenAddress}:`, error.message);
        this.stats.errors++;
      }
    }
    
    return tokens;
  }

  private async sendTokensToProcessing(tokens: ProcessedToken[]): Promise<void> {
    try {
      console.log(`📡 Sending ${tokens.length} tokens to batch processing system`);
      
      // Convert to format expected by existing batch system
      const batchTokens = tokens.map(token => ({
        address: token.address,
        chain: token.network
      }));
      
      // Send to existing batch-safe processor
      await batchSafeTokenProcessor.processTokens(batchTokens);
      
      // Also emit for other listeners
      this.emit('tokensExtracted', tokens);
      
      console.log(`✅ ${tokens.length} tokens sent to batch processing`);
      
    } catch (error: any) {
      console.error('❌ Error sending tokens to processing:', error.message);
      this.stats.errors++;
      throw error;
    }
  }

  // Configuration and status methods
  updateConfig(newConfig: Partial<PairQueueConfig>): void {
    this.config = { ...this.config, ...newConfig };
    console.log('📝 PairQueue config updated:', this.config);
    
    // Restart processing with new interval if changed
    if (newConfig.processingIntervalMs) {
      this.stopProcessing();
      this.startProcessing();
    }
  }

  getStatus(): any {
    return {
      config: this.config,
      stats: this.stats,
      queue: {
        length: this.queue.length,
        maxSize: this.config.maxQueueSize,
        utilizationPercent: Math.round((this.queue.length / this.config.maxQueueSize) * 100)
      },
      processing: {
        isActive: this.isProcessing,
        intervalMs: this.config.processingIntervalMs
      },
      duplicateCheck: {
        enabled: this.config.enableDuplicateCheck,
        processedPairs: this.processedPairs.size
      }
    };
  }

  getRecentTokens(limit: number = 10): ProcessedToken[] {
    // This would need to be implemented with a token history cache
    // For now, return empty array
    return [];
  }

  clearQueue(): void {
    const cleared = this.queue.length;
    this.queue = [];
    console.log(`🧹 Cleared ${cleared} pairs from queue`);
    this.emit('queueCleared', { clearedCount: cleared });
  }

  clearStats(): void {
    this.stats = {
      totalPairsAdded: 0,
      totalPairsProcessed: 0,
      totalTokensExtracted: 0,
      totalTokensFiltered: 0,
      duplicatesSkipped: 0,
      errors: 0
    };
    console.log('📊 PairQueue stats cleared');
  }

  stopProcessing(): void {
    if (this.processingInterval) {
      clearInterval(this.processingInterval);
      this.processingInterval = undefined;
    }
    console.log('🛑 PairQueue processing stopped');
  }

  // Clean up processed pairs cache to prevent memory leak
  cleanupProcessedPairs(): void {
    if (this.processedPairs.size > 10000) {
      console.log('🧹 Cleaning processed pairs cache to prevent memory leak');
      this.processedPairs.clear();
    }
  }

  // Health check method
  isHealthy(): boolean {
    const errorRate = this.stats.totalPairsProcessed > 0 
      ? this.stats.errors / this.stats.totalPairsProcessed 
      : 0;
    
    return (
      this.queue.length < this.config.maxQueueSize &&
      errorRate < 0.1 && // Less than 10% error rate
      (this.processingInterval !== undefined) // Processing is active
    );
  }

  shutdown(): void {
    this.stopProcessing();
    this.clearQueue();
    this.removeAllListeners();
    console.log('🛑 PairQueue shutdown complete');
  }
}

export const pairQueue = new PairQueue();

// Export types for use in other modules
export type { PairEvent, ProcessedToken, PairQueueConfig };