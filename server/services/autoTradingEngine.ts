import { TokenLaunchEvent, TokenMetrics } from './blockchain';
import { TokenAnalyzer, TokenAnalysis } from './tokenAnalyzer';
import { PaperTradingService } from './paperTradingService';
import { paperTradingService } from './paperTradingService';
import { storage } from '../storage';
import { type Token, type WebSocketMessage } from '@shared/schema';

export interface AutoTradingSettings {
  isEnabled: boolean;
  paperAccountId: string;
  entryAmount: number; // USD amount to invest per trade
  maxRiskScore: number; // Maximum risk score to accept (0-100)
  minPotentialScore: number; // Minimum potential score required (0-100)
  minLiquidityUSD: number; // Minimum liquidity required
  stopLossPercent: number; // Stop loss percentage
  takeProfitPercent: number; // Take profit percentage
  maxPositions: number; // Maximum number of open positions
  allowedRecommendations: string[]; // Which recommendation levels to trade on
}

interface OpenPosition {
  tokenAddress: string;
  symbol: string;
  entryPrice: number;
  quantity: number;
  investedAmount: number;
  entryTime: number;
  stopLossPrice: number;
  takeProfitPrice: number;
}

// Type for the WebSocket broadcaster function
type BroadcastFunction = (message: WebSocketMessage) => void;

export class AutoTradingEngine {
  private tokenAnalyzer: TokenAnalyzer;
  private paperTradingService: PaperTradingService;
  private openPositions: Map<string, OpenPosition> = new Map();
  private isRunning: boolean = false;
  private broadcast?: BroadcastFunction;
  
  // Default settings - will be synced with selected paper account
  private settings: AutoTradingSettings = {
    isEnabled: false, // ❌ Disabled by default until paper account is selected
    paperAccountId: '', // Will be set by user selection
    entryAmount: 25, // $25 per trade default
    maxRiskScore: 80, // Conservative risk for real trading
    minPotentialScore: 30, // Higher potential requirement for real trades
    minLiquidityUSD: 1000, // Higher liquidity requirement
    stopLossPercent: 20, // 20% stop loss
    takeProfitPercent: 200, // 200% take profit (2x)
    maxPositions: 5, // Max 5 open positions
    allowedRecommendations: ['consider'], // Only trade on CONSIDER recommendation
  };

  constructor(paperTradingService: PaperTradingService, broadcast?: BroadcastFunction) {
    this.tokenAnalyzer = new TokenAnalyzer(storage);
    this.paperTradingService = paperTradingService;
    this.broadcast = broadcast;
  }

  // 🧠 ML LEARNING: Monitor positions and learn from outcomes
  private async monitorPositionsForMLLearning(): Promise<void> {
    try {
      await paperTradingService.monitorPositionsForLearning();
      console.log('🧠 ML LEARNING: Position monitoring completed');
    } catch (error) {
      console.error('❌ Error in ML learning monitoring:', error);
    }
  }

  // Update auto trading settings
  updateSettings(newSettings: Partial<AutoTradingSettings>) {
    this.settings = { ...this.settings, ...newSettings };
    console.log('🤖 Auto Trading settings updated:', this.settings);
  }

  // Get current settings
  getSettings(): AutoTradingSettings {
    return { ...this.settings };
  }

  // Get number of open positions from paper trading account
  async getOpenPositionsCount(): Promise<number> {
    if (!this.settings.paperAccountId) return 0;
    
    const portfolio = await this.paperTradingService.getPortfolioSummary(this.settings.paperAccountId);
    return portfolio?.holdings.length || 0;
  }

  // Get all open positions from paper trading account
  async getOpenPositions(): Promise<any[]> {
    if (!this.settings.paperAccountId) return [];
    
    const portfolio = await this.paperTradingService.getPortfolioSummary(this.settings.paperAccountId);
    return portfolio?.holdings || [];
  }

  // Start auto trading engine
  start() {
    if (this.isRunning) return;
    
    this.isRunning = true;
    console.log('🚀 Auto Trading Engine STARTED');
    console.log('⚙️ Settings:', {
      enabled: this.settings.isEnabled,
      accountId: this.settings.paperAccountId,
      entryAmount: `$${this.settings.entryAmount}`,
      maxRisk: `${this.settings.maxRiskScore}%`,
      minPotential: `${this.settings.minPotentialScore}%`,
      minLiquidity: `$${this.settings.minLiquidityUSD.toLocaleString()}`
    });

    // 🧠 ML LEARNING: Start monitoring positions for learning every 2 minutes
    setInterval(() => {
      if (this.settings.isEnabled) {
        this.monitorPositionsForMLLearning();
      }
    }, 120000); // 120 seconds = 2 minutes

    console.log('🧠 ML LEARNING: Position monitoring started (every 2 minutes)');
  }

  // Stop auto trading engine
  stop() {
    this.isRunning = false;
    console.log('⏹️ Auto Trading Engine STOPPED');
  }

  // Main function called when a new token is detected
  async evaluateTokenForAutoTrading(
    launchEvent: TokenLaunchEvent,
    metrics: TokenMetrics,
    token: Token
  ): Promise<void> {
    if (!this.settings.isEnabled || !this.settings.paperAccountId) {
      console.log(`🚫 AUTO TRADING BLOCKED: enabled=${this.settings.isEnabled}, accountId='${this.settings.paperAccountId}'`);
      return; // Auto trading disabled or no paper account selected
    }

    if (!this.isRunning) {
      console.log('🚫 AUTO TRADING BLOCKED: Engine not running - call start() first');
      return; // Engine not running
    }

    try {
      console.log(`\n🤖 AUTO TRADING: Evaluating ${token.symbol} (${launchEvent.tokenAddress})`);
      
          // Check current portfolio for existing position and position count
      const portfolio = await this.paperTradingService.getPortfolioSummary(this.settings.paperAccountId);
      if (!portfolio) {
        console.log('❌ AUTO TRADING: Cannot get portfolio for paper account');
        return;
      }

      // Check if we already have a position in this token
      const existingHolding = portfolio.holdings.find(h => h.token.address === launchEvent.tokenAddress);
      if (existingHolding) {
        console.log(`⚠️ AUTO TRADING: Already have position in ${token.symbol}`);
        return;
      }

      // Check if we're at max positions
      if (portfolio.holdings.length >= this.settings.maxPositions) {
        console.log(`⚠️ AUTO TRADING: Max positions reached (${portfolio.holdings.length}/${this.settings.maxPositions})`);
        return;
      }

      // Analyze token using ML and traditional analysis
      const analysis = await this.tokenAnalyzer.analyzeNewToken(launchEvent, metrics);
      
      // Apply auto trading filters
      const shouldTrade = this.shouldExecuteTrade(analysis, metrics, token);
      
      if (shouldTrade) {
        await this.executeBuyOrder(launchEvent.tokenAddress, token, analysis);
      } else {
        console.log(`❌ AUTO TRADING: ${token.symbol} did not meet criteria`);
        this.logFilterResults(analysis, metrics, token);
      }

    } catch (error) {
      console.error('❌ Auto Trading evaluation error:', error);
    }
  }

  // Check if token meets auto trading criteria
  private shouldExecuteTrade(
    analysis: TokenAnalysis,
    metrics: TokenMetrics,
    token: Token
  ): boolean {
    const liquidityUSD = parseFloat(metrics.liquidityUSD);
    
    console.log(`📊 AUTO TRADING FILTERS for ${token.symbol}:`);
    console.log(`   Risk Score: ${analysis.security.riskScore}% (max: ${this.settings.maxRiskScore}%)`);
    console.log(`   Potential Score: ${analysis.potential.potentialScore}% (min: ${this.settings.minPotentialScore}%)`);
    console.log(`   Liquidity: $${liquidityUSD.toLocaleString()} (min: $${this.settings.minLiquidityUSD.toLocaleString()})`);
    
    // Risk filter - must be low risk
    if (analysis.security.riskScore > this.settings.maxRiskScore) {
      console.log(`❌ Risk too high: ${analysis.security.riskScore}% > ${this.settings.maxRiskScore}%`);
      return false;
    }

    // Potential filter - must be high potential
    if (analysis.potential.potentialScore < this.settings.minPotentialScore) {
      console.log(`❌ Potential too low: ${analysis.potential.potentialScore}% < ${this.settings.minPotentialScore}%`);
      return false;
    }

    // Liquidity filter - must have sufficient liquidity
    if (liquidityUSD < this.settings.minLiquidityUSD) {
      console.log(`❌ Liquidity too low: $${liquidityUSD.toLocaleString()} < $${this.settings.minLiquidityUSD.toLocaleString()}`);
      return false;
    }

    // ML Analysis enhancement - Use dynamic confidence threshold (min 40%)
    if (analysis.mlAnalysis && analysis.mlAnalysis.confidence > 0.4) {
      console.log(`🤖 ML confidence check: ${(analysis.mlAnalysis.confidence * 100).toFixed(1)}% > 40%`);
      if (analysis.mlAnalysis.successProbability < 0.5) {
        console.log(`❌ ML prediction too low: ${(analysis.mlAnalysis.successProbability * 100).toFixed(1)}% < 50%`);
        return false;
      }
    }

    // Recommendation filter (now configurable!)
    if (!this.settings.allowedRecommendations.includes(analysis.recommendation)) {
      console.log(`❌ Recommendation not favorable: ${analysis.recommendation}`);
      return false;
    }

    console.log(`✅ AUTO TRADING: ${token.symbol} PASSED ALL FILTERS!`);
    return true;
  }

  // Execute buy order in paper trading account
  private async executeBuyOrder(
    tokenAddress: string,
    token: Token,
    analysis: TokenAnalysis
  ): Promise<void> {
    try {
      const currentPrice = parseFloat(token.currentPrice);
      
      console.log(`🚀 AUTO TRADING: Executing BUY order for ${token.symbol}`);
      console.log(`   Price: $${currentPrice}`);
      console.log(`   Investment: $${this.settings.entryAmount}`);
      console.log(`   Account: ${this.settings.paperAccountId}`);

      // Calculate stop loss and take profit prices
      const stopLossPrice = currentPrice * (1 - this.settings.stopLossPercent / 100);
      const takeProfitPrice = currentPrice * (1 + this.settings.takeProfitPercent / 100);
      
      // Execute buy order using paper trading service
      const result = await this.paperTradingService.buyToken(
        this.settings.paperAccountId,
        tokenAddress,
        this.settings.entryAmount
      );

      if (result.success) {
        // Calculate quantity bought
        const quantity = this.settings.entryAmount / currentPrice;
        
        // Position is now tracked in paper trading service, no need for local tracking
        console.log(`✅ AUTO TRADING: Position created in paper account ${this.settings.paperAccountId}`);
        
        console.log(`✅ AUTO TRADING: BUY ORDER EXECUTED for ${token.symbol}`);
        console.log(`   Quantity: ${quantity.toFixed(6)}`);
        console.log(`   Stop Loss: $${stopLossPrice.toFixed(8)}`);
        console.log(`   Take Profit: $${takeProfitPrice.toFixed(8)}`);
        
        // Log ML insights if available
        if (analysis.mlAnalysis) {
          console.log(`🧠 ML Insights: ${(analysis.mlAnalysis.successProbability * 100).toFixed(1)}% success probability`);
          console.log(`💡 Expected Return: ${analysis.mlAnalysis.expectedReturn.toFixed(1)}%`);
        }
        
        // 🔥 BROADCAST AI TRADE EXECUTED EVENT via WebSocket
        if (this.broadcast) {
          const tradeEvent = {
            token: token.symbol,
            address: tokenAddress,
            amount: this.settings.entryAmount,
            pattern: analysis.mlAnalysis?.patternType || 'traditional',
            successProbability: analysis.mlAnalysis?.successProbability || 0.5,
            confidence: analysis.mlAnalysis?.confidence || 0.5,
            expectedReturn: analysis.mlAnalysis?.expectedReturn || 25,
            timestamp: new Date().toISOString(),
            action: 'BUY' as const,
            price: currentPrice,
            quantity: quantity,
            stopLoss: stopLossPrice,
            takeProfit: takeProfitPrice,
            riskScore: analysis.security.riskScore,
            potentialScore: analysis.potential.potentialScore,
            recommendation: analysis.recommendation
          };
          
          this.broadcast({
            type: 'ai_trade_executed',
            data: tradeEvent
          });
          
          console.log(`🌐 WebSocket: AI trade broadcasted for ${token.symbol}`);
        }
        
      } else {
        console.error(`❌ AUTO TRADING: Buy order failed for ${token.symbol}: ${result.message}`);
      }

    } catch (error) {
      console.error('❌ Auto Trading buy order error:', error);
    }
  }

  // Monitor existing positions and execute sell orders when targets are hit
  async monitorPositions(): Promise<void> {
    if (!this.settings.isEnabled || this.openPositions.size === 0) {
      return;
    }

    for (const [tokenAddress, position] of Array.from(this.openPositions.entries())) {
      try {
        // Get current token price
        const token = await storage.getTokenByAddress(tokenAddress);
        if (!token) continue;

        const currentPrice = parseFloat(token.currentPrice);
        const profitLossPercent = ((currentPrice - position.entryPrice) / position.entryPrice) * 100;
        
        // Check stop loss
        if (currentPrice <= position.stopLossPrice) {
          console.log(`🛑 AUTO TRADING: STOP LOSS triggered for ${position.symbol}`);
          console.log(`   Entry: $${position.entryPrice.toFixed(8)} → Current: $${currentPrice.toFixed(8)}`);
          console.log(`   Loss: ${profitLossPercent.toFixed(2)}%`);
          
          await this.executeSellOrder(tokenAddress, position, 'STOP_LOSS');
        }
        
        // Check take profit
        else if (currentPrice >= position.takeProfitPrice) {
          console.log(`🎯 AUTO TRADING: TAKE PROFIT triggered for ${position.symbol}`);
          console.log(`   Entry: $${position.entryPrice.toFixed(8)} → Current: $${currentPrice.toFixed(8)}`);
          console.log(`   Profit: ${profitLossPercent.toFixed(2)}%`);
          
          await this.executeSellOrder(tokenAddress, position, 'TAKE_PROFIT');
        }

      } catch (error) {
        console.error(`❌ Position monitoring error for ${position.symbol}:`, error);
      }
    }
  }

  // Execute sell order
  private async executeSellOrder(
    tokenAddress: string,
    position: OpenPosition,
    reason: 'STOP_LOSS' | 'TAKE_PROFIT'
  ): Promise<void> {
    try {
      // Execute sell order using paper trading service
      const result = await this.paperTradingService.sellToken(
        this.settings.paperAccountId,
        tokenAddress,
        position.quantity
      );

      if (result.success) {
        // Calculate final profit/loss
        const token = await storage.getTokenByAddress(tokenAddress);
        const currentPrice = token ? parseFloat(token.currentPrice) : position.entryPrice;
        const finalValue = position.quantity * currentPrice;
        const profitLoss = finalValue - position.investedAmount;
        const profitLossPercent = (profitLoss / position.investedAmount) * 100;
        
        // Remove from open positions
        this.openPositions.delete(tokenAddress);
        
        console.log(`✅ AUTO TRADING: ${reason} ORDER EXECUTED for ${position.symbol}`);
        console.log(`   Quantity Sold: ${position.quantity.toFixed(6)}`);
        console.log(`   Position Duration: ${Math.round((Date.now() - position.entryTime) / 60000)} minutes`);
        console.log(`   Final P&L: ${profitLoss > 0 ? '+' : ''}$${profitLoss.toFixed(2)} (${profitLossPercent.toFixed(1)}%)`);
        
        // 🔥 BROADCAST AI TRADE EXECUTED EVENT via WebSocket
        if (this.broadcast) {
          const tradeEvent = {
            token: position.symbol,
            address: tokenAddress,
            amount: finalValue,
            pattern: 'exit_signal',
            successProbability: profitLoss > 0 ? 0.8 : 0.2,
            confidence: 0.9,
            expectedReturn: profitLossPercent,
            timestamp: new Date().toISOString(),
            action: 'SELL' as const,
            price: currentPrice,
            quantity: position.quantity,
            entryPrice: position.entryPrice,
            profitLoss: profitLoss,
            profitLossPercent: profitLossPercent,
            exitReason: reason,
            positionDuration: Math.round((Date.now() - position.entryTime) / 60000)
          };
          
          this.broadcast({
            type: 'ai_trade_executed',
            data: tradeEvent
          });
          
          console.log(`🌐 WebSocket: AI ${reason} trade broadcasted for ${position.symbol}`);
        }
        
      } else {
        console.error(`❌ AUTO TRADING: ${reason} order failed for ${position.symbol}: ${result.message}`);
      }

    } catch (error) {
      console.error(`❌ Auto Trading ${reason} order error:`, error);
    }
  }

  // Log detailed filter results for debugging
  private logFilterResults(analysis: TokenAnalysis, metrics: TokenMetrics, token: Token): void {
    console.log(`📝 Filter Results for ${token.symbol}:`);
    console.log(`   ❌ Risk: ${analysis.security.riskScore}% (need ≤ ${this.settings.maxRiskScore}%)`);
    console.log(`   ❌ Potential: ${analysis.potential.potentialScore}% (need ≥ ${this.settings.minPotentialScore}%)`);
    console.log(`   ❌ Liquidity: $${parseFloat(metrics.liquidityUSD).toLocaleString()} (need ≥ $${this.settings.minLiquidityUSD.toLocaleString()})`);
    console.log(`   ❌ Recommendation: ${analysis.recommendation} (need: ${this.settings.allowedRecommendations.join('/')})`);
    
    if (analysis.mlAnalysis) {
      console.log(`   🧠 ML Success: ${(analysis.mlAnalysis.successProbability * 100).toFixed(1)}%`);
      console.log(`   🧠 ML Confidence: ${(analysis.mlAnalysis.confidence * 100).toFixed(1)}%`);
    }
  }
}

// Export singleton instance
export const autoTradingEngine = new AutoTradingEngine(paperTradingService);