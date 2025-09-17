// services/batchInterceptor.ts - AUTOMATIC BATCH SIZE COMPLIANCE
import { emergencyDataOverride } from './emergencyDataOverride';
import { EventEmitter } from 'events';

export class BatchInterceptor extends EventEmitter {
  private readonly MAX_BATCH_SIZE = 50;
  private processingStats = {
    totalTokens: 0,
    batchesProcessed: 0,
    tokensWithData: 0,
    errors: 0
  };

  async interceptAndProcessTokens(tokens: Array<{address: string, chain: string}>): Promise<void> {
    const originalCount = tokens.length;
    
    console.log(`🔄 BATCH INTERCEPTOR: Processing ${originalCount} tokens (max batch: ${this.MAX_BATCH_SIZE})`);

    if (originalCount > this.MAX_BATCH_SIZE) {
      console.log(`⚠️ Large batch detected: ${originalCount} > ${this.MAX_BATCH_SIZE}, splitting...`);
      await this.processBatchesSafely(tokens);
    } else {
      console.log(`✅ Safe batch size: ${originalCount} <= ${this.MAX_BATCH_SIZE}, processing normally`);
      await this.processSingleBatch(tokens);
    }

    this.updateStats(originalCount);
  }

  private async processBatchesSafely(tokens: Array<{address: string, chain: string}>): Promise<void> {
    const batches = this.splitIntoBatches(tokens, this.MAX_BATCH_SIZE);
    
    console.log(`📦 Split into ${batches.length} batches of max ${this.MAX_BATCH_SIZE} tokens each`);

    for (let i = 0; i < batches.length; i++) {
      const batch = batches[i];
      console.log(`🔄 Processing batch ${i + 1}/${batches.length} (${batch.length} tokens)`);
      
      await this.processSingleBatch(batch);
      
      // Small delay between batches to prevent overwhelming
      if (i < batches.length - 1) {
        await this.delay(500);
      }
    }
  }

  private async processSingleBatch(tokens: Array<{address: string, chain: string}>): Promise<void> {
    const validTokens: any[] = [];

    // Process tokens in parallel within the safe batch size
    const promises = tokens.map(async (token, index) => {
      try {
        console.log(`🔍 [${index + 1}/${tokens.length}] Processing: ${token.address} on ${token.chain}`);
        
        const realData = await emergencyDataOverride.forceRealTokenData(
          token.address, 
          token.chain
        );

        if (realData && realData.liquidityUsd > 0) {
          console.log(`✅ Real data: ${realData.symbol} - $${realData.liquidityUsd.toLocaleString()} liquidity`);
          
          const processedToken = {
            ...realData,
            processedAt: Date.now(),
            batchProcessed: true,
            originalIndex: index
          };

          validTokens.push(processedToken);
          this.processingStats.tokensWithData++;

          // Emit individual token event
          this.emit('tokenProcessed', processedToken);

          return processedToken;

        } else {
          console.warn(`⚠️ No liquidity data: ${token.address}`);
          return null;
        }

      } catch (error) {
        console.error(`❌ Error processing ${token.address}: ${error.message}`);
        this.processingStats.errors++;
        return null;
      }
    });

    // Wait for all tokens in batch
    const results = await Promise.allSettled(promises);
    const successfulTokens = results
      .filter(result => result.status === 'fulfilled' && result.value)
      .map(result => (result as any).value);

    if (successfulTokens.length > 0) {
      console.log(`📡 Broadcasting ${successfulTokens.length} tokens from batch`);
      
      // Emit batch completion
      this.emit('batchCompleted', {
        tokens: successfulTokens,
        batchSize: tokens.length,
        successCount: successfulTokens.length,
        timestamp: Date.now()
      });
    }

    this.processingStats.batchesProcessed++;
  }

  private splitIntoBatches<T>(array: T[], batchSize: number): T[][] {
    const batches: T[][] = [];
    for (let i = 0; i < array.length; i += batchSize) {
      batches.push(array.slice(i, i + batchSize));
    }
    return batches;
  }

  private updateStats(tokenCount: number): void {
    this.processingStats.totalTokens += tokenCount;
    
    const successRate = this.processingStats.totalTokens > 0 
      ? Math.round((this.processingStats.tokensWithData / this.processingStats.totalTokens) * 100)
      : 0;

    console.log(`📊 BATCH INTERCEPTOR STATS:`, {
      totalProcessed: this.processingStats.totalTokens,
      batchesProcessed: this.processingStats.batchesProcessed,
      tokensWithData: this.processingStats.tokensWithData,
      errors: this.processingStats.errors,
      successRate: `${successRate}%`
    });
  }

  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  getStats(): any {
    return {
      ...this.processingStats,
      maxBatchSize: this.MAX_BATCH_SIZE,
      isActive: true
    };
  }

  clearStats(): void {
    this.processingStats = {
      totalTokens: 0,
      batchesProcessed: 0,
      tokensWithData: 0,
      errors: 0
    };
    console.log('📊 Batch interceptor stats cleared');
  }
}

export const batchInterceptor = new BatchInterceptor();