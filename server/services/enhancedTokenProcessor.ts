// services/enhancedTokenProcessor.ts - COMPLETE INTEGRATION
import { dexscreenerCoordinator } from './dexscreenerCoordinator';
import { newTokenAgeFilter } from './newTokenAgeFilter';

export class EnhancedTokenProcessor {
  
  async processTokenWithDeduplication(tokenAddress: string, network: string): Promise<any> {
    try {
      console.log(`🎯 Processing ${tokenAddress.substring(0, 8)}... on ${network}`);

      // 🔥 STEP 1: Get data with full deduplication and rate limiting
      const tokenData = await dexscreenerCoordinator.getTokenData(tokenAddress, network);
      
      if (!tokenData) {
        console.log(`❌ No data available for ${tokenAddress.substring(0, 8)}...`);
        return null;
      }

      // 🔥 STEP 2: Filter by age - only process genuinely new tokens
      const { newTokens, oldTokens } = newTokenAgeFilter.filterGenuinelyNewTokens([tokenData], 48);
      
      if (newTokens.length === 0) {
        console.log(`⏭️ Skipping old token: ${tokenData.symbol} (launched ${tokenData.ageDescription || 'unknown time'})`);
        return null;
      }

      const genuinelyNewToken = newTokens[0];
      console.log(`✅ Genuinely new token: ${genuinelyNewToken.symbol} - Launched ${genuinelyNewToken.ageDescription}`);
      
      return genuinelyNewToken;

    } catch (error: any) {
      if (error.message.includes('Rate limited') || error.message.includes('rate limit')) {
        console.log(`⏸️ Rate limited for ${tokenAddress.substring(0, 8)}... - will retry automatically`);
        return null;
      }
      
      console.error(`❌ Processing failed for ${tokenAddress.substring(0, 8)}...:`, error.message);
      return null;
    }
  }

  async processBatchOfTokens(tokenAddresses: string[], network: string = 'ethereum'): Promise<any[]> {
    console.log(`🚀 Processing batch of ${tokenAddresses.length} tokens on ${network}...`);
    
    const results = [];
    const batchDelay = 1000; // 1 second between tokens to respect rate limits
    
    for (const address of tokenAddresses) {
      try {
        const processedToken = await this.processTokenWithDeduplication(address, network);
        
        if (processedToken) {
          results.push(processedToken);
          
          // Broadcast only genuinely new tokens
          this.broadcastNewToken(processedToken);
        }
        
        // Delay between requests to avoid overwhelming DEXScreener
        if (address !== tokenAddresses[tokenAddresses.length - 1]) {
          await this.delay(batchDelay);
        }
        
      } catch (error: any) {
        console.error(`❌ Batch processing failed for ${address.substring(0, 8)}...:`, error.message);
      }
    }

    console.log(`✅ Batch complete: ${results.length}/${tokenAddresses.length} new tokens found`);
    
    // Generate age report for debugging
    if (results.length > 0) {
      newTokenAgeFilter.generateAgeReport(results);
    }
    
    return results;
  }

  private broadcastNewToken(token: any): void {
    // Only broadcast tokens that are genuinely new
    const message = {
      type: 'new_token_launch',
      data: {
        ...token,
        isVerifiedNew: token.isGenuinelyNew,
        launchedAt: token.launchTimestamp,
        ageDescription: token.ageDescription,
        source: token.source
      },
      timestamp: Date.now()
    };

    // Your WebSocket broadcast logic here
    console.log(`📡 Broadcasting genuinely new token: ${token.symbol} (${token.ageDescription})`);
  }

  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  // 📊 SYSTEM MONITORING
  getSystemStats() {
    const coordStats = dexscreenerCoordinator.getStats();
    
    return {
      dexscreenerCoordinator: coordStats,
      timestamp: new Date().toISOString()
    };
  }

  clearAllCaches(): void {
    dexscreenerCoordinator.clearCache();
    console.log('🧹 All caches cleared');
  }
}

export const enhancedTokenProcessor = new EnhancedTokenProcessor();