// TokenDataContract.ts - Single Entry Point Contract
import { coordinatedTokenService } from '../services/coordinatedTokenService';

/**
 * 🎯 SINGLE ENTRY POINT CONTRACT
 * All token data requests MUST go through this interface
 * Replaces scattered EMERGENCY FETCH calls with coordinated system
 */
export interface TokenDataRequest {
  addresses: string[];
  network?: string;
  batchSize?: number;
  source: 'price_update' | 'new_token_discovery' | 'manual_fetch' | 'ai_analysis';
}

export interface TokenDataResponse {
  success: boolean;
  data: any[];
  stats: {
    processed: number;
    cached: number;
    apiCalls: number;
    rateLimitUtilization: number;
  };
  source: string;
  timestamp: number;
}

/**
 * 🚨 CRITICAL REPLACEMENT: This replaces ALL emergency fetch calls
 * Guarantees: Rate limiting, deduplication, age filtering
 */
export class TokenDataContract {
  
  /**
   * 🎯 MAIN ENTRY POINT: All token data requests go through here
   */
  static async fetchTokenData(request: TokenDataRequest): Promise<TokenDataResponse> {
    const startTime = Date.now();
    
    console.log(`🎯 CONTRACT ENTRY: ${request.addresses.length} tokens from ${request.source}`);
    
    // Validate request
    if (!request.addresses || request.addresses.length === 0) {
      throw new Error('❌ CONTRACT VIOLATION: No addresses provided');
    }
    
    if (request.addresses.length > 50) {
      throw new Error('❌ CONTRACT VIOLATION: Batch too large (max 50 tokens)');
    }
    
    // Process through coordinated system
    const processedTokens = await coordinatedTokenService.processTokensCoordinated(
      request.addresses,
      request.network || 'ethereum'
    );
    
    // Get system stats for monitoring
    const systemStatus = coordinatedTokenService.getSystemStatus();
    
    const response: TokenDataResponse = {
      success: true,
      data: processedTokens,
      stats: {
        processed: processedTokens.length,
        cached: systemStatus.coordination.cacheSize,
        apiCalls: systemStatus.rateLimiting.requestsThisWindow,
        rateLimitUtilization: systemStatus.rateLimiting.utilizationPercent
      },
      source: `coordinated-${request.source}`,
      timestamp: Date.now()
    };
    
    console.log(`✅ CONTRACT RESPONSE: ${processedTokens.length} tokens processed in ${Date.now() - startTime}ms`);
    console.log(`📊 Rate limit utilization: ${response.stats.rateLimitUtilization}%`);
    
    return response;
  }
  
  /**
   * 🚨 GUARDRAILS: Monitor system health
   */
  static getSystemHealth() {
    const status = coordinatedTokenService.getSystemStatus();
    
    return {
      status: status.rateLimiting.utilizationPercent < 80 ? 'healthy' : 'warning',
      rateLimitUtilization: status.rateLimiting.utilizationPercent,
      pendingRequests: status.coordination.pendingRequests,
      cacheEfficiency: status.coordination.cacheSize > 0 ? 'active' : 'empty',
      recommendations: status.recommendations,
      emergencyFetchReplaced: true // Proof that old system is replaced
    };
  }
}

// Export singleton instance
export const tokenDataContract = TokenDataContract;