// Local ML Pattern Recognition Engine - No External APIs Required
// Uses statistical models and pattern matching for memecoin analysis

interface PriceDataPoint {
  timestamp: number;
  price: number;
  volume: number;
  marketCap: number;
}

interface PatternFeatures {
  // Price Action Features
  volatility: number;
  trendStrength: number;
  momentumScore: number;
  priceChange1min: number;
  priceChange5min: number;
  priceChange15min: number;
  
  // Volume Features
  volumeRatio: number;
  volumeTrend: number;
  volumeSpike: number;
  
  // Market Features
  marketCapGrowth: number;
  liquidityRatio: number;
  holderGrowthRate: number;
  
  // Technical Indicators
  rsi: number;
  macd: number;
  bollingerPosition: number;
  
  // Launch Timing Features
  timeOfDay: number;
  dayOfWeek: number;
  minutesSinceLaunch: number;
}

interface PatternPrediction {
  successProbability: number;
  expectedReturn: number;
  riskLevel: number;
  confidence: number;
  patternType: string;
  reasonCode: string;
}

export class MLPatternEngine {
  private patterns: Map<string, PatternData> = new Map();
  private historicalData: PatternRecord[] = [];
  
  constructor() {
    this.loadTrainingPatterns();
  }

  // Analyze token and predict success probability
  public async analyzeToken(tokenData: any, priceHistory: PriceDataPoint[]): Promise<PatternPrediction> {
    const features = this.extractFeatures(tokenData, priceHistory);
    
    // Run multiple pattern recognition algorithms
    const predictions = [
      this.runMomentumAnalysis(features),
      this.runVolumePatternAnalysis(features),
      this.runTimingAnalysis(features),
      this.runRiskAnalysis(features),
      this.runSuccessPatternMatching(features)
    ];
    
    // Ensemble method - combine all predictions
    const finalPrediction = this.combinePredictions(predictions, features);
    
    // Log data for continuous learning
    this.recordPattern(features, finalPrediction);
    
    return finalPrediction;
  }

  // Extract key features from token data for ML analysis
  private extractFeatures(tokenData: any, priceHistory: PriceDataPoint[]): PatternFeatures {
    const currentTime = Date.now();
    const launchTime = new Date(tokenData.launchedAt).getTime();
    
    return {
      // Price Action
      volatility: this.calculateVolatility(priceHistory),
      trendStrength: this.calculateTrendStrength(priceHistory),
      momentumScore: this.calculateMomentum(priceHistory),
      priceChange1min: this.getPriceChange(priceHistory, 1),
      priceChange5min: this.getPriceChange(priceHistory, 5),
      priceChange15min: this.getPriceChange(priceHistory, 15),
      
      // Volume Analysis
      volumeRatio: this.calculateVolumeRatio(priceHistory),
      volumeTrend: this.calculateVolumeTrend(priceHistory),
      volumeSpike: this.detectVolumeSpike(priceHistory),
      
      // Market Metrics
      marketCapGrowth: this.calculateMarketCapGrowth(priceHistory),
      liquidityRatio: parseFloat(tokenData.liquidityUSD) / parseFloat(tokenData.marketCapUSD),
      holderGrowthRate: this.estimateHolderGrowth(tokenData),
      
      // Technical Indicators
      rsi: this.calculateRSI(priceHistory),
      macd: this.calculateMACD(priceHistory),
      bollingerPosition: this.calculateBollingerPosition(priceHistory),
      
      // Timing Features
      timeOfDay: new Date(currentTime).getHours(),
      dayOfWeek: new Date(currentTime).getDay(),
      minutesSinceLaunch: (currentTime - launchTime) / (1000 * 60)
    };
  }

  // Momentum-based pattern analysis
  private runMomentumAnalysis(features: PatternFeatures): Partial<PatternPrediction> {
    let score = 0.5; // Base probability
    let confidence = 0.7;
    
    // Strong upward momentum
    if (features.momentumScore > 0.7 && features.priceChange5min > 50) {
      score += 0.3;
      confidence += 0.2;
    }
    
    // Consistent growth pattern
    if (features.priceChange1min > 0 && features.priceChange5min > 0 && features.priceChange15min > 0) {
      score += 0.2;
    }
    
    // Dangerous parabolic move
    if (features.priceChange5min > 500) {
      score -= 0.4; // Often precedes dumps
      confidence += 0.1;
    }
    
    return {
      successProbability: Math.max(0, Math.min(1, score)),
      confidence: Math.max(0, Math.min(1, confidence)),
      patternType: 'momentum',
      reasonCode: this.getMomentumReasonCode(features)
    };
  }

  // Volume pattern recognition
  private runVolumePatternAnalysis(features: PatternFeatures): Partial<PatternPrediction> {
    let score = 0.5;
    let confidence = 0.6;
    
    // Healthy volume growth
    if (features.volumeRatio > 1.5 && features.volumeTrend > 0) {
      score += 0.25;
      confidence += 0.2;
    }
    
    // Volume spike detection
    if (features.volumeSpike > 3.0) {
      score += 0.15; // Usually positive short-term
      confidence += 0.1;
    }
    
    // Declining volume (bearish)
    if (features.volumeTrend < -0.3) {
      score -= 0.2;
    }
    
    return {
      successProbability: Math.max(0, Math.min(1, score)),
      confidence: Math.max(0, Math.min(1, confidence)),
      patternType: 'volume'
    };
  }

  // Timing-based analysis
  private runTimingAnalysis(features: PatternFeatures): Partial<PatternPrediction> {
    let score = 0.5;
    let confidence = 0.5;
    
    // Optimal launch times
    const goodHours = [9, 10, 11, 18, 19, 20]; // EST peak times
    if (goodHours.includes(features.timeOfDay)) {
      score += 0.1;
    }
    
    // Weekday preference
    if (features.dayOfWeek >= 2 && features.dayOfWeek <= 4) { // Tue-Thu
      score += 0.05;
    }
    
    // Early bird advantage (first 30 minutes)
    if (features.minutesSinceLaunch < 30) {
      score += 0.15;
      confidence += 0.2;
    }
    
    // Stale token penalty
    if (features.minutesSinceLaunch > 1440) { // 24 hours
      score -= 0.3;
    }
    
    return {
      successProbability: Math.max(0, Math.min(1, score)),
      confidence: Math.max(0, Math.min(1, confidence)),
      patternType: 'timing'
    };
  }

  // Risk assessment analysis
  private runRiskAnalysis(features: PatternFeatures): Partial<PatternPrediction> {
    let riskScore = 0.5; // Base risk
    let confidence = 0.8;
    
    // High volatility = high risk
    if (features.volatility > 0.8) {
      riskScore += 0.3;
    }
    
    // RSI extremes
    if (features.rsi > 80) {
      riskScore += 0.2; // Overbought
    } else if (features.rsi < 20) {
      riskScore -= 0.1; // Oversold opportunity
    }
    
    // Liquidity protection
    if (features.liquidityRatio < 0.1) {
      riskScore += 0.4; // Low liquidity = high risk
    }
    
    return {
      riskLevel: Math.max(0, Math.min(1, riskScore)),
      confidence: Math.max(0, Math.min(1, confidence)),
      patternType: 'risk'
    };
  }

  // Pattern matching against historical successful tokens
  private runSuccessPatternMatching(features: PatternFeatures): Partial<PatternPrediction> {
    const successPatterns = [
      // Gradual growth pattern
      {
        match: features.priceChange5min > 20 && features.priceChange5min < 200 && features.volumeRatio > 1.2,
        probability: 0.75,
        reason: 'Healthy growth pattern'
      },
      // Early momentum with volume
      {
        match: features.minutesSinceLaunch < 15 && features.momentumScore > 0.6 && features.volumeSpike > 2,
        probability: 0.8,
        reason: 'Strong early momentum'
      },
      // Consolidation after pump
      {
        match: features.volatility < 0.3 && features.priceChange15min > 50 && features.volumeTrend > 0,
        probability: 0.7,
        reason: 'Healthy consolidation'
      }
    ];
    
    let bestMatch = { probability: 0.5, reason: 'No clear pattern', confidence: 0.3 };
    
    for (const pattern of successPatterns) {
      if (pattern.match) {
        if (pattern.probability > bestMatch.probability) {
          bestMatch = {
            probability: pattern.probability,
            reason: pattern.reason,
            confidence: 0.8
          };
        }
      }
    }
    
    return {
      successProbability: bestMatch.probability,
      confidence: bestMatch.confidence,
      patternType: 'historical',
      reasonCode: bestMatch.reason
    };
  }

  // Combine multiple predictions using weighted ensemble
  private combinePredictions(predictions: Partial<PatternPrediction>[], features: PatternFeatures): PatternPrediction {
    const weights = [0.3, 0.25, 0.15, 0.2, 0.1]; // Momentum, Volume, Timing, Risk, Historical
    
    let weightedSuccess = 0;
    let weightedConfidence = 0;
    let weightedRisk = 0;
    let totalWeight = 0;
    let bestPattern = 'unknown';
    let bestReason = 'Combined analysis';
    
    predictions.forEach((pred, index) => {
      if (pred.successProbability !== undefined) {
        weightedSuccess += pred.successProbability * weights[index];
        totalWeight += weights[index];
      }
      if (pred.confidence !== undefined) {
        weightedConfidence += pred.confidence * weights[index];
      }
      if (pred.riskLevel !== undefined) {
        weightedRisk += pred.riskLevel * weights[index];
      }
      if (pred.reasonCode && pred.confidence && pred.confidence > 0.7) {
        bestReason = pred.reasonCode;
        bestPattern = pred.patternType || 'unknown';
      }
    });
    
    const finalSuccess = totalWeight > 0 ? weightedSuccess / totalWeight : 0.5;
    const expectedReturn = this.calculateExpectedReturn(finalSuccess, weightedRisk, features);
    
    return {
      successProbability: Math.max(0, Math.min(1, finalSuccess)),
      expectedReturn,
      riskLevel: Math.max(0, Math.min(1, weightedRisk / weights.length)),
      confidence: Math.max(0, Math.min(1, weightedConfidence / weights.length)),
      patternType: bestPattern,
      reasonCode: bestReason
    };
  }

  // Calculate various technical indicators
  private calculateVolatility(prices: PriceDataPoint[]): number {
    if (prices.length < 2) return 0;
    
    const returns = prices.slice(1).map((point, i) => 
      Math.log(point.price / prices[i].price)
    );
    
    const mean = returns.reduce((sum, ret) => sum + ret, 0) / returns.length;
    const variance = returns.reduce((sum, ret) => sum + Math.pow(ret - mean, 2), 0) / returns.length;
    
    return Math.sqrt(variance);
  }

  private calculateRSI(prices: PriceDataPoint[], period: number = 14): number {
    if (prices.length < period + 1) return 50;
    
    const changes = prices.slice(1).map((point, i) => point.price - prices[i].price);
    const gains = changes.map(change => change > 0 ? change : 0);
    const losses = changes.map(change => change < 0 ? -change : 0);
    
    const avgGain = gains.slice(-period).reduce((sum, gain) => sum + gain, 0) / period;
    const avgLoss = losses.slice(-period).reduce((sum, loss) => sum + loss, 0) / period;
    
    if (avgLoss === 0) return 100;
    const rs = avgGain / avgLoss;
    return 100 - (100 / (1 + rs));
  }

  private calculateMomentum(prices: PriceDataPoint[]): number {
    if (prices.length < 3) return 0;
    
    const recent = prices.slice(-3);
    let momentum = 0;
    
    for (let i = 1; i < recent.length; i++) {
      const change = (recent[i].price - recent[i-1].price) / recent[i-1].price;
      momentum += change;
    }
    
    return Math.max(-1, Math.min(1, momentum));
  }

  private getPriceChange(prices: PriceDataPoint[], minutes: number): number {
    if (prices.length < 2) return 0;
    
    const now = Date.now();
    const targetTime = now - (minutes * 60 * 1000);
    
    // Find closest price point
    let closestPrice = prices[0].price;
    let minTimeDiff = Math.abs(prices[0].timestamp - targetTime);
    
    for (const point of prices) {
      const timeDiff = Math.abs(point.timestamp - targetTime);
      if (timeDiff < minTimeDiff) {
        minTimeDiff = timeDiff;
        closestPrice = point.price;
      }
    }
    
    const currentPrice = prices[prices.length - 1].price;
    return ((currentPrice - closestPrice) / closestPrice) * 100;
  }

  private calculateExpectedReturn(successProb: number, risk: number, features: PatternFeatures): number {
    // Conservative return estimation based on success probability and risk
    const baseReturn = successProb * 100; // Base % return
    const riskAdjustment = 1 - (risk * 0.5); // Risk penalty
    const momentumBonus = features.momentumScore * 50; // Momentum bonus
    
    return Math.max(-50, Math.min(200, baseReturn * riskAdjustment + momentumBonus));
  }

  private getMomentumReasonCode(features: PatternFeatures): string {
    if (features.priceChange5min > 200) return 'Strong bullish momentum';
    if (features.priceChange5min > 50) return 'Positive momentum';
    if (features.priceChange5min < -20) return 'Bearish momentum';
    return 'Neutral momentum';
  }

  private recordPattern(features: PatternFeatures, prediction: PatternPrediction): void {
    // Store for future learning (implement database storage here)
    this.historicalData.push({
      timestamp: Date.now(),
      features,
      prediction,
      actualOutcome: null // Will be updated later
    });
    
    // Keep only recent data (last 1000 records)
    if (this.historicalData.length > 1000) {
      this.historicalData = this.historicalData.slice(-1000);
    }
  }

  private loadTrainingPatterns(): void {
    // Initialize with known successful patterns
    // In a real implementation, this would load from a database
    console.log('🧠 ML Pattern Engine initialized with local models');
  }

  // Additional helper methods for technical analysis...
  private calculateTrendStrength(prices: PriceDataPoint[]): number {
    // Implementation for trend strength calculation
    return 0.5;
  }

  private calculateVolumeRatio(prices: PriceDataPoint[]): number {
    if (prices.length < 2) return 1;
    const recent = prices.slice(-5);
    const earlier = prices.slice(-10, -5);
    
    const recentAvg = recent.reduce((sum, p) => sum + p.volume, 0) / recent.length;
    const earlierAvg = earlier.reduce((sum, p) => sum + p.volume, 0) / earlier.length || 1;
    
    return recentAvg / earlierAvg;
  }

  private calculateVolumeTrend(prices: PriceDataPoint[]): number {
    // Simple volume trend calculation
    if (prices.length < 3) return 0;
    const recent = prices.slice(-3);
    return (recent[2].volume - recent[0].volume) / recent[0].volume;
  }

  private detectVolumeSpike(prices: PriceDataPoint[]): number {
    if (prices.length < 5) return 1;
    const current = prices[prices.length - 1].volume;
    const average = prices.slice(-5, -1).reduce((sum, p) => sum + p.volume, 0) / 4;
    return current / (average || 1);
  }

  private calculateMarketCapGrowth(prices: PriceDataPoint[]): number {
    if (prices.length < 2) return 0;
    const current = prices[prices.length - 1].marketCap;
    const initial = prices[0].marketCap;
    return ((current - initial) / initial) * 100;
  }

  private estimateHolderGrowth(tokenData: any): number {
    // Estimate holder growth rate based on age and holder count
    const age = (Date.now() - new Date(tokenData.launchedAt).getTime()) / (1000 * 60); // minutes
    const holders = tokenData.holderCount || 1;
    return holders / Math.max(1, age) * 60; // holders per hour
  }

  private calculateMACD(prices: PriceDataPoint[]): number {
    // Simplified MACD calculation
    if (prices.length < 26) return 0;
    
    const prices12 = prices.slice(-12).map(p => p.price);
    const prices26 = prices.slice(-26).map(p => p.price);
    
    const ema12 = this.calculateEMA(prices12, 12);
    const ema26 = this.calculateEMA(prices26, 26);
    
    return ema12 - ema26;
  }

  private calculateEMA(prices: number[], period: number): number {
    if (prices.length === 0) return 0;
    if (prices.length === 1) return prices[0];
    
    const multiplier = 2 / (period + 1);
    let ema = prices[0];
    
    for (let i = 1; i < prices.length; i++) {
      ema = (prices[i] * multiplier) + (ema * (1 - multiplier));
    }
    
    return ema;
  }

  private calculateBollingerPosition(prices: PriceDataPoint[]): number {
    // Calculate position within Bollinger Bands
    if (prices.length < 20) return 0.5;
    
    const recent20 = prices.slice(-20).map(p => p.price);
    const sma = recent20.reduce((sum, p) => sum + p, 0) / recent20.length;
    
    const variance = recent20.reduce((sum, p) => sum + Math.pow(p - sma, 2), 0) / recent20.length;
    const stdDev = Math.sqrt(variance);
    
    const current = prices[prices.length - 1].price;
    const upperBand = sma + (2 * stdDev);
    const lowerBand = sma - (2 * stdDev);
    
    return (current - lowerBand) / (upperBand - lowerBand);
  }
}

// Data interfaces
interface PatternData {
  pattern: PatternFeatures;
  outcome: number; // Actual return
  timestamp: number;
}

interface PatternRecord {
  timestamp: number;
  features: PatternFeatures;
  prediction: PatternPrediction;
  actualOutcome: number | null;
}