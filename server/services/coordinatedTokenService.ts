// coordinatedTokenService.ts - Integration point for the new solution
import { enhancedTokenProcessor } from './enhancedTokenProcessor';
import { dexscreenerCoordinator } from './dexscreenerCoordinator';
import { newTokenAgeFilter } from './newTokenAgeFilter';

/**
 * 🎯 SOLUTION INTEGRATION: Replace scattered EMERGENCY FETCH with coordinated requests
 * This service demonstrates how the new solution fixes rate limiting issues
 */
export class CoordinatedTokenService {
  
  /**
   * 🔥 MAIN METHOD: Process tokens with deduplication and age filtering
   * Replaces the current EMERGENCY FETCH spam with coordinated requests
   */
  async processTokensCoordinated(tokenAddresses: string[], network: string = 'ethereum'): Promise<any[]> {
    console.log(`🎯 COORDINATED PROCESSING: ${tokenAddresses.length} tokens (replacing EMERGENCY FETCH spam)`);
    
    // Get coordinator stats before processing
    const statsBefore = dexscreenerCoordinator.getStats();
    console.log('📊 Coordinator stats before:', {
      pendingRequests: statsBefore.pendingRequests,
      cacheSize: statsBefore.cacheSize,
      rateLimitInfo: statsBefore.globalRateLimit
    });
    
    // Use the enhanced processor to handle tokens with full coordination
    const results = await enhancedTokenProcessor.processBatchOfTokens(tokenAddresses, network);
    
    // Get coordinator stats after processing
    const statsAfter = dexscreenerCoordinator.getStats();
    console.log('📊 Coordinator stats after:', {
      pendingRequests: statsAfter.pendingRequests,
      cacheSize: statsAfter.cacheSize,
      rateLimitInfo: statsAfter.globalRateLimit,
      processedTokens: results.length
    });
    
    return results;
  }
  
  /**
   * 🎯 DEMONSTRATION: Get single token data with coordination
   * Shows the difference between old EMERGENCY FETCH and new coordinated approach
   */
  async getSingleTokenCoordinated(tokenAddress: string, network: string = 'ethereum'): Promise<any> {
    console.log(`🎯 COORDINATED FETCH: ${tokenAddress.substring(0, 8)}... (replacing EMERGENCY FETCH)`);
    
    // Step 1: Get data with deduplication and rate limiting  
    const tokenData = await dexscreenerCoordinator.getTokenData(tokenAddress, network);
    
    if (!tokenData) {
      console.log(`❌ No data available for ${tokenAddress.substring(0, 8)}...`);
      return null;
    }
    
    // Step 2: Filter by age to show only genuinely new tokens
    const { newTokens, oldTokens, stats } = newTokenAgeFilter.filterGenuinelyNewTokens([tokenData], 48);
    
    if (newTokens.length === 0) {
      console.log(`⏭️ FILTERED OUT: ${tokenData.symbol || 'Unknown'} (launched ${tokenData.ageDescription || 'unknown time'})`);
      console.log('📊 Age filtering stats:', stats.ageBreakdown);
      return null;
    }
    
    const genuinelyNewToken = newTokens[0];
    console.log(`✅ GENUINE NEW TOKEN: ${genuinelyNewToken.symbol} - Launched ${genuinelyNewToken.ageDescription}`);
    
    return genuinelyNewToken;
  }
  
  /**
   * 🎯 SYSTEM STATUS: Monitor the coordination system
   */
  getSystemStatus() {
    const coordStats = dexscreenerCoordinator.getStats();
    
    return {
      title: 'DEXScreener Request Coordination System',
      status: 'active',
      coordination: {
        pendingRequests: coordStats.pendingRequests,
        cacheSize: coordStats.cacheSize,
        cacheHitSources: coordStats.cacheSources
      },
      rateLimiting: {
        requestsThisWindow: coordStats.globalRateLimit.requestsThisWindow,
        maxPerMinute: coordStats.globalRateLimit.maxPerMinute,
        utilizationPercent: Math.round((coordStats.globalRateLimit.requestsThisWindow / coordStats.globalRateLimit.maxPerMinute) * 100),
        windowStart: coordStats.globalRateLimit.windowStart
      },
      recommendations: this.getRecommendations(coordStats)
    };
  }
  
  private getRecommendations(stats: any): string[] {
    const recommendations = [];
    const utilization = (stats.globalRateLimit.requestsThisWindow / stats.globalRateLimit.maxPerMinute) * 100;
    
    if (utilization > 80) {
      recommendations.push('⚠️ High API utilization - consider increasing cache TTL');
    }
    if (stats.pendingRequests > 10) {
      recommendations.push('⚠️ High concurrent requests - implement request queuing');
    }
    if (stats.cacheSize > 1000) {
      recommendations.push('💡 Large cache size - consider implementing cache cleanup');
    }
    if (utilization < 30) {
      recommendations.push('✅ Good API utilization - system running efficiently');
    }
    
    return recommendations;
  }
}

export const coordinatedTokenService = new CoordinatedTokenService();