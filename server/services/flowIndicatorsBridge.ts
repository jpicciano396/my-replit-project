// TypeScript Bridge for Real-Time Flow Indicators Engine
// Executes Python flow analysis and returns comprehensive flow data
// Integrates with existing TX Sniper WebSocket broadcasting system

import { spawn } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface WhaleActivityData {
  whale_net_flow: number;  // Net whale buying/selling in USD
  whale_transaction_count: number;
  whale_avg_size: number;
  smart_money_flow: number;
  retail_vs_whale_ratio: number;
}

export interface PoolDepthData {
  bid_liquidity_5pct: number;  // Available liquidity within 5% below price
  ask_liquidity_5pct: number;  // Available liquidity within 5% above price
  depth_imbalance: number;     // Ratio of bid to ask liquidity
  support_resistance_score: number;
}

export interface PriceImpactData {
  price_impact_1k: number;     // Price impact for $1000 trade
  price_impact_10k: number;    // Price impact for $10000 trade
  optimal_trade_size: number;
  slippage_momentum: number;
}

export interface LiquidityFlowData {
  lp_net_flow: number;         // Net LP additions/removals in USD
  liquidity_concentration: number;
  pool_health_score: number;
  lp_behavior_score: number;
}

export interface ArbitrageData {
  cross_dex_spread: number;    // Price difference across DEXs
  arbitrage_pressure: number;  // How much arb pressure exists
  price_convergence_time: number;
}

export interface MempoolData {
  pending_buy_volume: number;
  pending_sell_volume: number;
  mev_activity_score: number;
  transaction_priority_avg: number;
}

export interface DerivedFlowMetrics {
  flow_momentum: number;       // Overall flow momentum (-100 to 100)
  liquidity_health: number;    // Overall liquidity health (0 to 100)
  manipulation_risk: number;   // Risk of price manipulation (0 to 100)
  opportunity_score: number;   // Trading opportunity score (0 to 100)
}

export interface FlowIndicatorData {
  token_address: string;
  timestamp: number;
  
  // Component data
  whale_activity: WhaleActivityData;
  pool_depth: PoolDepthData;
  price_impact: PriceImpactData;
  liquidity_flow: LiquidityFlowData;
  arbitrage: ArbitrageData;
  mempool: MempoolData;
  
  // Derived metrics
  derived_metrics: DerivedFlowMetrics;
  
  // Metadata
  data_quality: 'real' | 'simulated' | 'error';
  analysis_time_ms: number;
  error?: string;
}

export interface PythonFlowResponse {
  success: boolean;
  data?: FlowIndicatorData;
  error?: string;
}

export class FlowIndicatorsBridge {
  private pythonScriptPath: string;
  private isAvailable: boolean = true;
  private lastErrorTime: number = 0;
  private consecutiveErrors: number = 0;
  private maxConsecutiveErrors: number = 3;
  private cache: Map<string, { data: FlowIndicatorData; timestamp: number }> = new Map();
  private cacheTimeout: number = 45000; // 45 seconds cache (flow indicators need fresher data)
  
  constructor() {
    this.pythonScriptPath = path.join(__dirname, 'realTimeFlowIndicators.py');
    console.log('🌊 Flow Indicators Bridge initialized');
  }

  // 🌟 MAIN METHOD: Fetch comprehensive flow indicators for a token
  async fetchFlowIndicators(
    tokenAddress: string, 
    network: 'ethereum' | 'bsc'
  ): Promise<FlowIndicatorData | null> {
    
    // Check cache first
    const cacheKey = `${tokenAddress}_${network}`;
    const cached = this.cache.get(cacheKey);
    if (cached && (Date.now() - cached.timestamp) < this.cacheTimeout) {
      console.log(`💾 Flow indicators cache hit: ${tokenAddress}`);
      return cached.data;
    }

    // Circuit breaker: skip if too many consecutive errors
    if (!this.isAvailable) {
      const timeSinceError = Date.now() - this.lastErrorTime;
      if (timeSinceError < 90000) { // 90 second cooldown
        console.log(`🚫 Flow indicators bridge unavailable (cooldown: ${(90000 - timeSinceError) / 1000}s)`);
        return null;
      } else {
        this.isAvailable = true;
        this.consecutiveErrors = 0;
        console.log('🟢 Flow indicators bridge cooldown ended, retrying...');
      }
    }

    try {
      console.log(`🌊 Flow Bridge: Analyzing flow indicators for ${tokenAddress} on ${network}`);
      const startTime = Date.now();
      
      const result = await this.executePythonScript(tokenAddress, network);
      const analysisTime = Date.now() - startTime;
      
      if (!result.success) {
        console.log(`❌ Flow Bridge: ${result.error}`);
        this.handleError();
        return null;
      }

      if (!result.data) {
        console.log(`❌ Flow Bridge: No data returned for ${tokenAddress}`);
        this.handleError();
        return null;
      }

      // Add analysis timing
      result.data.analysis_time_ms = analysisTime;

      // Cache the result
      this.cache.set(cacheKey, {
        data: result.data,
        timestamp: Date.now()
      });

      console.log(`✅ Flow Bridge: Analysis complete for ${tokenAddress}:`, {
        whale_net_flow: `$${result.data.whale_activity.whale_net_flow.toFixed(0)}`,
        flow_momentum: `${result.data.derived_metrics.flow_momentum.toFixed(1)}%`,
        liquidity_health: `${result.data.derived_metrics.liquidity_health.toFixed(1)}%`,
        opportunity_score: `${result.data.derived_metrics.opportunity_score.toFixed(1)}%`,
        analysis_time: `${analysisTime}ms`
      });
      
      // Reset error tracking on success
      this.consecutiveErrors = 0;
      
      return result.data;

    } catch (error) {
      console.error(`💥 Flow Bridge Error for ${tokenAddress}:`, error);
      this.handleError();
      return null;
    }
  }

  // Batch processing for multiple tokens
  async fetchMultipleTokensFlowIndicators(
    tokenAddresses: string[], 
    network: 'ethereum' | 'bsc'
  ): Promise<(FlowIndicatorData | null)[]> {
    console.log(`🌊 Flow Bridge: Batch analyzing ${tokenAddresses.length} tokens`);
    
    // Process in parallel for better performance
    const promises = tokenAddresses.map(address => 
      this.fetchFlowIndicators(address, network)
    );
    
    const results = await Promise.all(promises);
    
    const successful = results.filter(r => r !== null).length;
    console.log(`✅ Flow Batch: ${successful}/${tokenAddresses.length} tokens analyzed successfully`);
    
    return results;
  }

  // Execute Python script and parse JSON output
  private async executePythonScript(
    tokenAddress: string, 
    network: string
  ): Promise<PythonFlowResponse> {
    
    return new Promise((resolve, reject) => {
      // Spawn Python process with arguments
      const pythonProcess = spawn('python3', [
        this.pythonScriptPath,
        tokenAddress,
        network
      ], {
        stdio: ['pipe', 'pipe', 'pipe'],
        timeout: 60000 // 60 second timeout for comprehensive flow analysis
      });

      let stdout = '';
      let stderr = '';

      pythonProcess.stdout.on('data', (data) => {
        stdout += data.toString();
      });

      pythonProcess.stderr.on('data', (data) => {
        stderr += data.toString();
      });

      pythonProcess.on('close', (code) => {
        if (code === 0) {
          try {
            // Parse JSON output from Python script (last valid JSON line)
            const lines = stdout.trim().split('\n');
            let jsonResult = null;
            
            // Find the last valid JSON line (should start with '{' and be parseable)
            for (let i = lines.length - 1; i >= 0; i--) {
              const line = lines[i].trim();
              if (line.startsWith('{')) {
                try {
                  jsonResult = JSON.parse(line);
                  break; // Found valid JSON, stop searching
                } catch (e) {
                  // Not valid JSON, continue searching
                  continue;
                }
              }
            }
            
            if (!jsonResult) {
              throw new Error('No valid JSON found in Python output');
            }
            
            resolve(jsonResult);
          } catch (parseError) {
            console.error('Flow Python JSON parse error:', parseError);
            console.error('Python stdout:', stdout);
            console.error('Python stderr:', stderr);
            reject(new Error(`JSON parse error: ${parseError}`));
          }
        } else {
          console.error(`Flow Python process exited with code ${code}`);
          console.error('Python stderr:', stderr);
          reject(new Error(`Python process failed with code ${code}`));
        }
      });

      pythonProcess.on('error', (error) => {
        console.error('Flow Python process spawn error:', error);
        reject(error);
      });

      // Handle timeout
      setTimeout(() => {
        if (!pythonProcess.killed) {
          pythonProcess.kill();
          reject(new Error('Flow Python script timeout'));
        }
      }, 60000);
    });
  }

  // Error handling with circuit breaker pattern
  private handleError(): void {
    this.consecutiveErrors++;
    this.lastErrorTime = Date.now();
    
    if (this.consecutiveErrors >= this.maxConsecutiveErrors) {
      this.isAvailable = false;
      console.log(`🚫 Flow indicators bridge disabled after ${this.maxConsecutiveErrors} consecutive errors`);
    }
  }

  // Clear cache for specific token or all tokens
  clearCache(tokenAddress?: string): void {
    if (tokenAddress) {
      // Clear cache for specific token on both networks
      this.cache.delete(`${tokenAddress}_ethereum`);
      this.cache.delete(`${tokenAddress}_bsc`);
      console.log(`🗑️ Flow indicators cache cleared for ${tokenAddress}`);
    } else {
      // Clear all cache
      this.cache.clear();
      console.log('🗑️ All flow indicators cache cleared');
    }
  }

  // Get cache statistics
  getCacheStats(): { size: number; hitRate: number } {
    // Simplified cache stats - in production would track hits/misses
    return {
      size: this.cache.size,
      hitRate: 0.8 // Mock hit rate
    };
  }

  // Check if bridge is healthy
  isHealthy(): boolean {
    return this.isAvailable && this.consecutiveErrors < this.maxConsecutiveErrors;
  }

  // Get bridge status for monitoring
  getStatus(): {
    available: boolean;
    consecutiveErrors: number;
    lastErrorTime: number;
    cacheSize: number;
  } {
    return {
      available: this.isAvailable,
      consecutiveErrors: this.consecutiveErrors,
      lastErrorTime: this.lastErrorTime,
      cacheSize: this.cache.size
    };
  }

  // Format flow data for WebSocket broadcast
  formatForBroadcast(flowData: FlowIndicatorData): any {
    return {
      address: flowData.token_address,
      timestamp: flowData.timestamp,
      
      // Whale activity indicators
      whaleNetFlow: flowData.whale_activity.whale_net_flow,
      whaleCount: flowData.whale_activity.whale_transaction_count,
      smartMoneyFlow: flowData.whale_activity.smart_money_flow,
      retailVsWhaleRatio: flowData.whale_activity.retail_vs_whale_ratio,
      
      // Pool depth indicators
      bidLiquidity5pct: flowData.pool_depth.bid_liquidity_5pct,
      askLiquidity5pct: flowData.pool_depth.ask_liquidity_5pct,
      depthImbalance: flowData.pool_depth.depth_imbalance,
      supportResistanceScore: flowData.pool_depth.support_resistance_score,
      
      // Price impact indicators
      priceImpact1k: flowData.price_impact.price_impact_1k,
      priceImpact10k: flowData.price_impact.price_impact_10k,
      optimalTradeSize: flowData.price_impact.optimal_trade_size,
      
      // Liquidity flow indicators
      lpNetFlow: flowData.liquidity_flow.lp_net_flow,
      poolHealthScore: flowData.liquidity_flow.pool_health_score,
      liquidityConcentration: flowData.liquidity_flow.liquidity_concentration,
      
      // Arbitrage indicators
      crossDexSpread: flowData.arbitrage.cross_dex_spread,
      arbitragePressure: flowData.arbitrage.arbitrage_pressure,
      priceConvergenceTime: flowData.arbitrage.price_convergence_time,
      
      // Mempool indicators
      pendingBuyVolume: flowData.mempool.pending_buy_volume,
      pendingSellVolume: flowData.mempool.pending_sell_volume,
      mevActivityScore: flowData.mempool.mev_activity_score,
      
      // Derived metrics (most important)
      flowMomentum: flowData.derived_metrics.flow_momentum,
      liquidityHealth: flowData.derived_metrics.liquidity_health,
      manipulationRisk: flowData.derived_metrics.manipulation_risk,
      opportunityScore: flowData.derived_metrics.opportunity_score,
      
      // Metadata
      dataQuality: flowData.data_quality,
      analysisTime: flowData.analysis_time_ms,
      enhanced: true
    };
  }

  // Get flow summary for quick analysis
  getFlowSummary(flowData: FlowIndicatorData): {
    direction: 'bullish' | 'bearish' | 'neutral';
    strength: 'weak' | 'moderate' | 'strong';
    risk: 'low' | 'medium' | 'high';
    opportunity: 'poor' | 'fair' | 'good' | 'excellent';
  } {
    const momentum = flowData.derived_metrics.flow_momentum;
    const health = flowData.derived_metrics.liquidity_health;
    const risk = flowData.derived_metrics.manipulation_risk;
    const opportunity = flowData.derived_metrics.opportunity_score;
    
    // Determine direction
    let direction: 'bullish' | 'bearish' | 'neutral';
    if (momentum > 20) direction = 'bullish';
    else if (momentum < -20) direction = 'bearish';
    else direction = 'neutral';
    
    // Determine strength
    let strength: 'weak' | 'moderate' | 'strong';
    const absMotmentum = Math.abs(momentum);
    if (absMotmentum > 60) strength = 'strong';
    else if (absMotmentum > 30) strength = 'moderate';
    else strength = 'weak';
    
    // Determine risk level
    let riskLevel: 'low' | 'medium' | 'high';
    if (risk < 30) riskLevel = 'low';
    else if (risk < 70) riskLevel = 'medium';
    else riskLevel = 'high';
    
    // Determine opportunity
    let opportunityLevel: 'poor' | 'fair' | 'good' | 'excellent';
    if (opportunity < 25) opportunityLevel = 'poor';
    else if (opportunity < 50) opportunityLevel = 'fair';
    else if (opportunity < 75) opportunityLevel = 'good';
    else opportunityLevel = 'excellent';
    
    return {
      direction,
      strength,
      risk: riskLevel,
      opportunity: opportunityLevel
    };
  }
}

// Export singleton instance for use across the application
export const flowIndicatorsBridge = new FlowIndicatorsBridge();