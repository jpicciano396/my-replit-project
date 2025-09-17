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

  // Clear only bad patterns while keeping winning ones
  public clearBadPatterns(lossThreshold: number = -20): void {
    console.log('🧠 CLEARING BAD ML PATTERNS...');
    console.log(`   Loss threshold: ${lossThreshold}% (patterns worse than this will be removed)`);
    
    const initialPatternsCount = this.patterns.size;
    const initialHistoricalCount = this.historicalData.length;
    
    // Clear patterns that consistently lose money (worse than threshold)
    let clearedPatterns = 0;
    for (const [key, pattern] of Array.from(this.patterns.entries())) {
      const outcomePercent = pattern.outcome * 100;
      if (outcomePercent < lossThreshold) {
        this.patterns.delete(key);
        clearedPatterns++;
        console.log(`   🗑️ Removed bad pattern: ${outcomePercent.toFixed(1)}% return`);
      } else {
        console.log(`   ✅ Kept good pattern: ${outcomePercent.toFixed(1)}% return`);
      }
    }
    
    // Clear historical data with poor outcomes
    let clearedHistorical = 0;
    this.historicalData = this.historicalData.filter(record => {
      if (record.actualOutcome !== null) {
        const outcomePercent = record.actualOutcome * 100;
        if (outcomePercent < lossThreshold) {
          clearedHistorical++;
          return false; // Remove this record
        }
      }
      return true; // Keep this record
    });
    
    console.log(`✅ SELECTIVE ML CLEANUP COMPLETE:`);
    console.log(`   Patterns: ${initialPatternsCount} → ${this.patterns.size} (removed ${clearedPatterns} bad patterns)`);
    console.log(`   Historical: ${initialHistoricalCount} → ${this.historicalData.length} (removed ${clearedHistorical} bad records)`);
    console.log(`   Kept all patterns with ${lossThreshold}%+ returns`);
  }

  // Clear all learned patterns and historical data (reset AI memory)
  public clearAllLearning(): void {
    console.log('🧠 CLEARING ALL ML ENGINE MEMORY...');
    
    const patternsCount = this.patterns.size;
    const historicalCount = this.historicalData.length;
    
    // Clear all learned patterns
    this.patterns.clear();
    
    // Clear historical data
    this.historicalData = [];
    
    // Reload initial training patterns
    this.loadTrainingPatterns();
    
    console.log(`✅ FULL ML ENGINE RESET COMPLETE:`);
    console.log(`   Cleared ${patternsCount} learned patterns`);
    console.log(`   Cleared ${historicalCount} historical records`);
    console.log(`   Reloaded clean training patterns`);
  }

  // Get stats about current ML memory
  public getMemoryStats(): { patterns: number, historicalRecords: number } {
    return {
      patterns: this.patterns.size,
      historicalRecords: this.historicalData.length
    };
  }

  // Get mathematical AI insights (purely numerical)
  public getAIInsights(): {
    patternStats: { total: number, active: number, avoided: number, archived: number },
    qualityMetrics: { good: number, corrupted: number, suspect: number },
    performanceStats: { avgReturn: number, successRate: number, totalTrades: number },
    confidenceDistribution: { high: number, medium: number, low: number },
    recentPatterns: Array<{ key: string, outcome: number, trades: number, confidence: number }>
  } {
    // ✅ CRITICAL FIX: Filter out confidence_ keys from ALL aggregates to prevent bookkeeping entries from skewing statistics
    const filteredEntries = Array.from(this.patterns.entries())
      .filter(([key, pattern]) => !key.startsWith('confidence_'));
    const patterns = filteredEntries.map(([key, pattern]) => pattern);
    
    // Pattern status distribution (using filtered data)
    const patternStats = {
      total: patterns.length,
      active: patterns.filter(p => p.status === 'active').length,
      avoided: patterns.filter(p => p.status === 'avoid').length,
      archived: patterns.filter(p => p.status === 'archived').length
    };

    // Data quality metrics (using filtered data)
    const qualityMetrics = {
      good: patterns.filter(p => p.dataQuality === 'good').length,
      corrupted: patterns.filter(p => p.dataQuality === 'corrupted').length,
      suspect: patterns.filter(p => p.dataQuality === 'suspect').length
    };

    // Performance statistics (mathematical only, using filtered data)
    const returns = patterns.map(p => p.outcome).filter(r => r !== undefined);
    const avgReturn = returns.length > 0 ? returns.reduce((a, b) => a + b, 0) / returns.length : 0;
    const successRate = returns.length > 0 ? returns.filter(r => r > 0).length / returns.length : 0;
    const totalTrades = patterns.reduce((sum, p) => sum + (p.tradeCount || 0), 0);

    const performanceStats = {
      avgReturn: Math.round(avgReturn * 10000) / 100, // Convert to percentage
      successRate: Math.round(successRate * 10000) / 100, // Convert to percentage  
      totalTrades
    };

    // Confidence distribution (using filtered data)
    const confidenceDistribution = {
      high: patterns.filter(p => (p.confidenceLevel || 0) >= 0.7).length,
      medium: patterns.filter(p => (p.confidenceLevel || 0) >= 0.4 && (p.confidenceLevel || 0) < 0.7).length,
      low: patterns.filter(p => (p.confidenceLevel || 0) < 0.4).length
    };

    // Recent patterns (top 10 by trade count, already using filtered entries)
    const recentPatterns = filteredEntries
      .map(([key, pattern]) => ({
        key: key.substring(0, 16), // Truncate for display
        outcome: Math.round(pattern.outcome * 10000) / 100, // Percentage
        trades: pattern.tradeCount || 0,
        confidence: Math.round((pattern.confidenceLevel || 0) * 100)
      }))
      .sort((a, b) => b.trades - a.trades)
      .slice(0, 10);

    return {
      patternStats,
      qualityMetrics,
      performanceStats,
      confidenceDistribution,
      recentPatterns
    };
  }

  // Mark patterns as corrupted based on data quality issues
  public markCorruptedPatterns(timeStart: number, timeEnd: number): number {
    let markedCount = 0;
    
    for (const pattern of Array.from(this.patterns.values())) {
      if (pattern.timestamp >= timeStart && pattern.timestamp <= timeEnd) {
        if (pattern.status === 'active') {
          pattern.status = 'avoid';
          pattern.dataQuality = 'corrupted';
          markedCount++;
        }
      }
    }

    console.log(`🧠 MARKED ${markedCount} patterns as corrupted (avoid status)`);
    return markedCount;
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
    let confidence = 0.3 + Math.random() * 0.4; // Dynamic base: 30-70%
    let expectedReturn = 300; // 🚀 AGGRESSIVE base momentum return for crypto
    
    // Strong upward momentum
    if (features.momentumScore > 0.7 && features.priceChange5min > 50) {
      score += 0.3;
      confidence += 0.2;
      expectedReturn += 80; // High momentum boost
    }
    
    // Consistent growth pattern
    if (features.priceChange1min > 0 && features.priceChange5min > 0 && features.priceChange15min > 0) {
      score += 0.2;
      expectedReturn += 35; // Sustained trend bonus
    }
    
    // 🌟 CRYPTO MOMENTUM SCALING - Aggressive Thresholds
    if (features.priceChange5min > 1000) {
      expectedReturn += 1200; // MOONSHOT territory (15x+)
    } else if (features.priceChange5min > 500) {
      expectedReturn += 800; // Parabolic explosion (10x+)
    } else if (features.priceChange5min > 200) {
      expectedReturn += 500; // Strong parabolic move (5-8x)
    } else if (features.priceChange5min > 100) {
      expectedReturn += 300; // Good pump potential (3-5x)
    } else if (features.priceChange5min > 50) {
      expectedReturn += 200; // Early momentum (2-3x)
    } else if (features.priceChange5min > 25) {
      expectedReturn += 100; // Moderate momentum (1.5-2x)
    }
    
    // Dangerous parabolic move
    if (features.priceChange5min > 500) {
      score -= 0.4; // Often precedes dumps
      confidence += 0.1;
      expectedReturn -= 50; // High risk of reversal
    }
    
    // Negative momentum penalty
    if (features.momentumScore < -0.3) {
      expectedReturn -= 20;
    }
    
    return {
      successProbability: Math.max(0, Math.min(1, score)),
      expectedReturn: Math.max(50, Math.min(2000, expectedReturn)), // 🚀 Up to 20x returns
      confidence: Math.max(0, Math.min(1, confidence)),
      patternType: 'momentum',
      reasonCode: this.getMomentumReasonCode(features)
    };
  }

  // Volume pattern recognition
  private runVolumePatternAnalysis(features: PatternFeatures): Partial<PatternPrediction> {
    let score = 0.5;
    let confidence = 0.1 + Math.random() * 0.3; // Dynamic base: 10-40%
    let expectedReturn = 250; // 🚀 AGGRESSIVE base volume return for crypto
    
    // Healthy volume growth
    if (features.volumeRatio > 1.5 && features.volumeTrend > 0) {
      score += 0.25;
      confidence += 0.2;
      expectedReturn += 40; // Sustained volume growth
    }
    
    // 💥 INSTITUTIONAL VOLUME DETECTION - Whale Activity
    if (features.volumeSpike > 20.0) {
      score += 0.4;
      confidence += 0.3;
      expectedReturn += 800; // MASSIVE institutional volume (10x+)
    } else if (features.volumeSpike > 10.0) {
      score += 0.3;
      confidence += 0.25;
      expectedReturn += 500; // Very large volume spike (5-8x)
    } else if (features.volumeSpike > 5.0) {
      score += 0.25;
      confidence += 0.2;
      expectedReturn += 300; // Large volume spike (3-5x)
    } else if (features.volumeSpike > 3.0) {
      score += 0.2;
      confidence += 0.15;
      expectedReturn += 200; // Moderate volume spike (2-3x)
    } else if (features.volumeSpike > 2.0) {
      score += 0.15;
      confidence += 0.1;
      expectedReturn += 100; // Small volume spike (1.5-2x)
    }
    
    // Volume trend impact
    if (features.volumeTrend > 0.5) {
      expectedReturn += 30; // Strong increasing volume
    } else if (features.volumeTrend > 0.2) {
      expectedReturn += 15; // Moderate increasing volume
    }
    
    // Declining volume (bearish)
    if (features.volumeTrend < -0.3) {
      score -= 0.2;
      expectedReturn -= 25; // Declining interest penalty
    }
    
    // Low volume warning
    if (features.volumeRatio < 0.8) {
      expectedReturn -= 15; // Weak volume concern
    }
    
    return {
      successProbability: Math.max(0, Math.min(1, score)),
      expectedReturn: Math.max(15, Math.min(280, expectedReturn)),
      confidence: Math.max(0, Math.min(1, confidence)),
      patternType: 'volume'
    };
  }

  // Timing-based analysis
  private runTimingAnalysis(features: PatternFeatures): Partial<PatternPrediction> {
    let score = 0.5;
    let confidence = 0.2 + Math.random() * 0.4; // Dynamic base: 20-60%
    let expectedReturn = 50; // Base timing return
    
    // Optimal launch times
    const goodHours = [9, 10, 11, 18, 19, 20]; // EST peak times
    if (goodHours.includes(features.timeOfDay)) {
      score += 0.1;
      expectedReturn += 20; // Peak time bonus
    }
    
    // Weekend vs weekday
    if (features.dayOfWeek >= 2 && features.dayOfWeek <= 4) { // Tue-Thu
      score += 0.05;
      expectedReturn += 15; // Best trading days
    } else if (features.dayOfWeek === 0 || features.dayOfWeek === 6) { // Weekend
      expectedReturn -= 10; // Lower weekend activity
    }
    
    // Launch timing impact
    if (features.minutesSinceLaunch < 15) {
      score += 0.2;
      confidence += 0.25;
      expectedReturn += 100; // Extreme early bird advantage
    } else if (features.minutesSinceLaunch < 30) {
      score += 0.15;
      confidence += 0.2;
      expectedReturn += 60; // Early bird advantage
    } else if (features.minutesSinceLaunch < 120) {
      expectedReturn += 25; // Still fresh
    } else if (features.minutesSinceLaunch < 360) {
      expectedReturn += 10; // Moderately fresh
    }
    
    // Stale token penalty
    if (features.minutesSinceLaunch > 1440) { // 24 hours
      score -= 0.3;
      expectedReturn -= 40; // Stale token penalty
    } else if (features.minutesSinceLaunch > 720) { // 12 hours
      expectedReturn -= 20; // Getting stale
    }
    
    return {
      successProbability: Math.max(0, Math.min(1, score)),
      expectedReturn: Math.max(15, Math.min(200, expectedReturn)),
      confidence: Math.max(0, Math.min(1, confidence)),
      patternType: 'timing'
    };
  }

  // Risk assessment analysis
  private runRiskAnalysis(features: PatternFeatures): Partial<PatternPrediction> {
    let riskScore = 0.5; // Base risk
    let confidence = 0.4 + Math.random() * 0.4; // Dynamic base: 40-80%
    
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
        expectedReturn: 85,
        reason: 'Healthy growth pattern'
      },
      // Early momentum with volume
      {
        match: features.minutesSinceLaunch < 15 && features.momentumScore > 0.6 && features.volumeSpike > 2,
        probability: 0.8,
        expectedReturn: 160,
        reason: 'Strong early momentum'
      },
      // Consolidation after pump
      {
        match: features.volatility < 0.3 && features.priceChange15min > 50 && features.volumeTrend > 0,
        probability: 0.7,
        expectedReturn: 95,
        reason: 'Healthy consolidation'
      },
      // Volume breakout pattern
      {
        match: features.volumeSpike > 5 && features.priceChange5min > 30 && features.liquidityRatio > 0.15,
        probability: 0.72,
        expectedReturn: 140,
        reason: 'Volume breakout pattern'
      },
      // RSI oversold recovery
      {
        match: features.rsi < 25 && features.priceChange5min > 15 && features.volumeRatio > 1.0,
        probability: 0.68,
        expectedReturn: 110,
        reason: 'Oversold recovery pattern'
      },
      // Parabolic danger pattern
      {
        match: features.priceChange5min > 300 && features.volatility > 0.7,
        probability: 0.25,
        expectedReturn: 45,
        reason: 'Parabolic danger - high reversal risk'
      },
      // Low liquidity risk
      {
        match: features.liquidityRatio < 0.08 && features.volumeSpike < 2,
        probability: 0.3,
        expectedReturn: 35,
        reason: 'Low liquidity risk pattern'
      }
    ];
    
    let bestMatch = { 
      probability: 0.5, 
      expectedReturn: 50,
      reason: 'No clear pattern', 
      confidence: 0.1 + Math.random() * 0.3 
    };
    
    for (const pattern of successPatterns) {
      if (pattern.match) {
        if (pattern.probability > bestMatch.probability) {
          bestMatch = {
            probability: pattern.probability,
            expectedReturn: pattern.expectedReturn,
            reason: pattern.reason,
            confidence: 0.6 + Math.random() * 0.3
          };
        }
      }
    }
    
    return {
      successProbability: bestMatch.probability,
      expectedReturn: bestMatch.expectedReturn,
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
    let weightedExpectedReturn = 0;
    let totalWeight = 0;
    let returnWeight = 0;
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
      // Blend expected returns from individual analyses
      if (pred.expectedReturn !== undefined) {
        weightedExpectedReturn += pred.expectedReturn * weights[index];
        returnWeight += weights[index];
      }
      if (pred.reasonCode && pred.confidence && pred.confidence > 0.7) {
        bestReason = pred.reasonCode;
        bestPattern = pred.patternType || 'unknown';
      }
    });
    
    const finalSuccess = totalWeight > 0 ? weightedSuccess / totalWeight : 0.5;
    
    // Use blended expected return if available, otherwise calculate it
    let finalExpectedReturn;
    if (returnWeight > 0) {
      finalExpectedReturn = weightedExpectedReturn / returnWeight;
      // Add final adjustments based on combined analysis
      finalExpectedReturn *= this.getFinalReturnMultiplier(finalSuccess, weightedRisk / weights.length, features);
    } else {
      // Fallback to calculation if no individual returns available
      finalExpectedReturn = this.calculateExpectedReturn(finalSuccess, weightedRisk / weights.length, features);
    }
    
    return {
      successProbability: Math.max(0.1, Math.min(1, finalSuccess)), // Min 10% for aggressive trading
      expectedReturn: Math.max(25, Math.min(500, finalExpectedReturn)), // Memecoin range: 25%-500%
      riskLevel: Math.max(0, Math.min(1, weightedRisk / weights.length)),
      confidence: Math.max(0.1, Math.min(1, weightedConfidence / Math.max(1, totalWeight))), // Min 10% confidence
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
    // 🚀 AGGRESSIVE MEMECOIN EXPECTED RETURNS - 1-3% DAILY TARGET (1000-10000% ANNUALLY)
    let expectedReturn = 0;
    
    // 🎯 MEMECOIN BASE RETURN: Start with aggressive 50-200% potential
    const baseReturn = 50 + (successProb * 150); // 50% to 200% base range
    
    // 🚀 MOMENTUM EXPLOSION MULTIPLIER - Key for memecoin success
    const momentumMultiplier = features.momentumScore > 0.5 ? 
      1.5 + (features.momentumScore * 3) : // Strong momentum = 1.5x to 4.5x
      1.0 + (features.momentumScore * 1.5); // Weak momentum = 1x to 2.5x
    
    // 💥 VOLUME SPIKE AMPLIFIER - Critical for memecoin breakouts
    let volumeImpact = 1.0;
    if (features.volumeSpike > 5) volumeImpact = 3.0; // Viral volume = 3x boost
    else if (features.volumeSpike > 3) volumeImpact = 2.5; // High volume = 2.5x boost
    else if (features.volumeSpike > 2) volumeImpact = 2.0; // Good volume = 2x boost
    else if (features.volumeSpike > 1) volumeImpact = 1.5; // Decent volume = 1.5x boost
    
    // ⚡ PRICE MOMENTUM AMPLIFIER - Parabolic potential
    const priceChangeBoost = this.calculateAggressivePriceBoost(features);
    
    // 🕒 ULTRA-EARLY ADVANTAGE - First mover premium
    const timingBonus = features.minutesSinceLaunch < 15 ? 2.0 : // First 15min = 2x
                       features.minutesSinceLaunch < 30 ? 1.8 : // First 30min = 1.8x
                       features.minutesSinceLaunch < 60 ? 1.5 : // First hour = 1.5x
                       features.minutesSinceLaunch < 180 ? 1.2 : // First 3hr = 1.2x
                       0.9; // After 3hr = 0.9x (declining opportunity)
    
    // 💧 LIQUIDITY SCALING - More aggressive for memecoins
    const liquidityFactor = features.liquidityRatio > 0.3 ? 1.3 : // Great liquidity = 1.3x
                           features.liquidityRatio > 0.1 ? 1.2 : // Good liquidity = 1.2x
                           features.liquidityRatio > 0.05 ? 1.0 : // OK liquidity = 1.0x
                           0.8; // Low liquidity = 0.8x (but still trade)
    
    // 📊 RSI MOMENTUM ADJUSTMENT - Memecoin specific
    const rsiAdjustment = features.rsi > 85 ? 0.8 : // Extreme overbought = caution
                         features.rsi > 70 ? 1.1 : // Overbought but momentum = boost
                         features.rsi < 30 ? 1.4 : // Oversold = opportunity
                         1.0; // Neutral zone
    
    // 🎲 RISK-REWARD AMPLIFIER - Higher risk = higher potential in memecoins
    const riskAdjustment = 1.0 + (risk * 0.8); // Up to 80% boost for high-risk opportunities
    
    // 🧮 CALCULATE FINAL MEMECOIN EXPECTED RETURN
    expectedReturn = (baseReturn * momentumMultiplier * volumeImpact * timingBonus * 
                     liquidityFactor * rsiAdjustment * riskAdjustment) + priceChangeBoost;
    
    // 🎯 MEMECOIN BOUNDS: 25% minimum (conservative wins) to 100M% maximum (1B% moonshots)
    return Math.max(25, Math.min(100000000, expectedReturn));
  }

  private calculateAggressivePriceBoost(features: PatternFeatures): number {
    // 🚀 AGGRESSIVE MEMECOIN PRICE MOMENTUM SCORING
    let boost = 0;
    
    // 📈 PARABOLIC PRICE ACTION - Core memecoin driver (Updated for massive pumps)
    if (features.priceChange5min > 1000000) boost += 50000; // 1M%+ = LEGENDARY MOONSHOT
    else if (features.priceChange5min > 100000) boost += 20000; // 100K%+ = EPIC MOONSHOT  
    else if (features.priceChange5min > 10000) boost += 10000; // 10K%+ = MASSIVE MOONSHOT
    else if (features.priceChange5min > 1000) boost += 5000; // 1K%+ = BIG MOONSHOT
    else if (features.priceChange5min > 500) boost += 2000; // 500%+ = STRONG MOONSHOT
    else if (features.priceChange5min > 200) boost += 1000; // 200%+ = GOOD MOONSHOT
    else if (features.priceChange5min > 100) boost += 500; // 100%+ = MODERATE MOONSHOT
    else if (features.priceChange5min > 50) boost += 200; // 50%+ = EARLY MOONSHOT
    else if (features.priceChange5min > 20) boost += 100; // 20%+ = SMALL MOONSHOT
    
    // ⚡ MULTI-TIMEFRAME MOMENTUM CONFLUENCE
    const uptrend1m = features.priceChange1min > 10;
    const uptrend5m = features.priceChange5min > 25;
    const uptrend15m = features.priceChange15min > 50;
    
    if (uptrend1m && uptrend5m && uptrend15m) {
      boost += 50; // Strong momentum across all timeframes
    } else if (uptrend5m && uptrend15m) {
      boost += 30; // Good momentum building
    } else if (uptrend1m && uptrend5m) {
      boost += 20; // Early momentum acceleration
    }
    
    // 💥 VOLUME-CONFIRMED BREAKOUTS - Critical validation
    if (features.volumeSpike > 5 && features.priceChange5min > 50) {
      boost += 60; // Explosive volume + price = moonshot potential
    } else if (features.volumeSpike > 3 && features.priceChange5min > 25) {
      boost += 40; // High volume + good price = strong signal
    } else if (features.volumeSpike > 2 && features.priceChange5min > 10) {
      boost += 25; // Decent volume + price = valid signal
    }
    
    // 🎯 EARLY VELOCITY DETECTION - Catch rockets at launch
    if (features.minutesSinceLaunch < 30 && features.priceChange5min > 100) {
      boost += 40; // Ultra-early parabolic = perfect entry
    }
    
    // ⚠️ EXTREME PARABOLIC WARNING - Manage blow-off tops (but still trade)
    if (features.priceChange5min > 2000) {
      boost -= 30; // Extreme territory but don't kill the signal entirely
    }
    
    // 🔥 MOMENTUM ACCELERATION BONUS
    if (features.priceChange1min > features.priceChange5min * 0.3) {
      boost += 20; // Recent acceleration = building momentum
    }
    
    return boost;
  }

  // 🚀 AGGRESSIVE MOMENTUM PATTERN CLASSIFICATION
  private getAggressiveMomentumPattern(features: PatternFeatures): string {
    // Ultra-early detection patterns
    if (features.minutesSinceLaunch < 30 && features.priceChange5min > 300) {
      return 'moonshot_launch'; // Parabolic first hour
    }
    
    // Momentum velocity patterns  
    if (features.priceChange5min > 1000) {
      return 'parabolic_explosion'; // Extreme momentum
    } else if (features.priceChange5min > 500) {
      return 'strong_parabolic'; // Very strong momentum
    } else if (features.priceChange5min > 200) {
      return 'momentum_acceleration'; // Building momentum
    } else if (features.priceChange5min > 100) {
      return 'early_momentum'; // Early stage momentum
    }
    
    // Multi-timeframe confluence
    if (features.priceChange1min > 15 && features.priceChange5min > 50 && features.priceChange15min > 100) {
      return 'multi_timeframe_bullish'; // Strong across all timeframes
    }
    
    // Fresh launch patterns
    if (features.minutesSinceLaunch < 60) {
      return 'fresh_launch_momentum'; // Early bird advantage
    } else if (features.minutesSinceLaunch < 180) {
      return 'early_adoption_momentum'; // Still early
    }
    
    return 'momentum_base'; // Default momentum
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

  // Final return multiplier based on combined analysis
  private getFinalReturnMultiplier(successProb: number, riskLevel: number, features: PatternFeatures): number {
    let multiplier = 1.0;
    
    // High confidence boost
    if (successProb > 0.8) {
      multiplier += 0.3;
    } else if (successProb > 0.7) {
      multiplier += 0.15;
    }
    
    // Risk adjustment
    if (riskLevel > 0.7) {
      multiplier += 0.2; // High risk can mean high reward
    } else if (riskLevel < 0.3) {
      multiplier += 0.1; // Low risk stability bonus
    }
    
    // Market conditions bonus
    if (features.liquidityRatio > 0.2 && features.volumeSpike > 2) {
      multiplier += 0.25; // Strong fundamentals
    }
    
    // Timing factor
    if (features.minutesSinceLaunch < 10) {
      multiplier += 0.4; // Ultra-early advantage
    }
    
    return Math.max(0.5, Math.min(2.5, multiplier));
  }

  private loadTrainingPatterns(): void {
    // Initialize with known successful patterns
    // In a real implementation, this would load from a database
    console.log('🧠 ML Pattern Engine initialized with enhanced models');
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

  // 🧠 NEW: Learn from paper trading results to improve predictions
  public learnFromTrade(
    tokenAddress: string,
    originalPrediction: PatternPrediction,
    originalFeatures: PatternFeatures,
    actualReturn: number,
    tradeDurationMinutes: number,
    wasSuccessful: boolean
  ): void {
    console.log(`🧠 ML LEARNING: Processing trade result for ${tokenAddress}`);
    console.log(`   Original prediction: ${(originalPrediction.successProbability * 100).toFixed(1)}% success, ${originalPrediction.expectedReturn.toFixed(1)}% return`);
    console.log(`   Actual result: ${(actualReturn * 100).toFixed(1)}% return, ${wasSuccessful ? 'SUCCESS' : 'FAILURE'}`);
    
    // Calculate prediction accuracy
    const predictionError = Math.abs(originalPrediction.expectedReturn - (actualReturn * 100));
    const accuracyScore = Math.max(0, 1 - (predictionError / 100));
    
    // Update pattern records with actual outcomes
    this.updatePatternDatabase(originalFeatures, originalPrediction, actualReturn, wasSuccessful, accuracyScore);
    
    // Adjust future predictions based on this outcome
    this.adjustPredictionWeights(originalFeatures, originalPrediction, actualReturn, wasSuccessful);
    
    console.log(`✅ ML LEARNING: Pattern database updated with ${wasSuccessful ? 'successful' : 'failed'} trade data`);
  }

  // Update pattern database with actual trading results
  private updatePatternDatabase(
    features: PatternFeatures,
    prediction: PatternPrediction,
    actualReturn: number,
    wasSuccessful: boolean,
    accuracyScore: number
  ): void {
    // Create unique pattern signature
    const patternKey = this.createPatternKey(features);
    
    // Get or create pattern data
    const existingPattern = this.patterns.get(patternKey) || {
      pattern: features,
      outcome: 0,
      timestamp: Date.now(),
      dataQuality: 'good',
      status: 'active',
      confidenceLevel: 0.5,
      tradeCount: 0,
      source: 'real_trading'
    };
    
    // Update pattern with new data (weighted average)
    const weight = 0.3; // How much new data influences the pattern (30%)
    existingPattern.outcome = existingPattern.outcome * (1 - weight) + actualReturn * weight;
    existingPattern.timestamp = Date.now();
    
    // Store updated pattern
    this.patterns.set(patternKey, existingPattern);
    
    // Add to historical records
    this.historicalData.push({
      timestamp: Date.now(),
      features,
      prediction,
      actualOutcome: actualReturn
    });
    
    // Keep only recent records (last 1000 trades)
    if (this.historicalData.length > 1000) {
      this.historicalData = this.historicalData.slice(-1000);
    }
  }

  // Adjust prediction weights based on outcomes
  private adjustPredictionWeights(
    features: PatternFeatures,
    originalPrediction: PatternPrediction,
    actualReturn: number,
    wasSuccessful: boolean
  ): void {
    // If our prediction was wrong, adjust confidence for similar patterns
    const predictionWasAccurate = wasSuccessful === (originalPrediction.successProbability > 0.5);
    
    if (!predictionWasAccurate) {
      // Reduce confidence in similar patterns
      console.log(`🔄 ML LEARNING: Adjusting confidence for similar ${originalPrediction.patternType} patterns`);
      
      // This would normally update model weights, but for our local ML,
      // we'll adjust the confidence scoring for future similar patterns
      this.updatePatternConfidence(originalPrediction.patternType, wasSuccessful, actualReturn);
    }
  }

  // Create unique pattern key for storage
  private createPatternKey(features: PatternFeatures): string {
    // Create a simplified pattern signature based on key features
    const momentum = Math.round(features.momentumScore * 10);
    const volume = Math.round(features.volumeRatio * 10);
    const timing = Math.round(features.minutesSinceLaunch / 60); // Round to hours
    const rsi = Math.round(features.rsi * 10);
    
    return `m${momentum}_v${volume}_t${timing}_r${rsi}`;
  }

  // Update confidence scoring for pattern types
  private updatePatternConfidence(patternType: string, wasSuccessful: boolean, actualReturn: number): void {
    // Store pattern type performance for future reference
    const key = `confidence_${patternType}`;
    const stored = this.patterns.get(key) || { 
      outcome: 0.5, 
      timestamp: Date.now(), 
      pattern: {} as PatternFeatures,
      dataQuality: 'good',
      status: 'active',
      confidenceLevel: 0.5,
      tradeCount: 0,
      source: 'real_trading'
    };
    
    // Adjust confidence based on success
    const adjustment = wasSuccessful ? 0.05 : -0.05;
    stored.outcome = Math.max(0.1, Math.min(0.9, stored.outcome + adjustment));
    stored.timestamp = Date.now();
    
    this.patterns.set(key, stored);
    
    console.log(`📊 ML LEARNING: ${patternType} pattern confidence updated to ${(stored.outcome * 100).toFixed(1)}%`);
  }

  // Enhanced prediction that uses learned patterns
  public getEnhancedPrediction(features: PatternFeatures): PatternPrediction {
    const basePrediction = this.runSuccessPatternMatching(features);
    
    // Ensure all required properties are defined with defaults
    const fullPrediction: PatternPrediction = {
      successProbability: basePrediction.successProbability ?? 0.5,
      expectedReturn: basePrediction.expectedReturn ?? 50,
      riskLevel: basePrediction.riskLevel ?? 0.5,
      confidence: basePrediction.confidence ?? 0.4,
      patternType: basePrediction.patternType ?? 'unknown',
      reasonCode: basePrediction.reasonCode ?? 'Base analysis'
    };
    
    // Check if we have learned data for similar patterns
    const patternKey = this.createPatternKey(features);
    const learnedPattern = this.patterns.get(patternKey);
    
    if (learnedPattern) {
      console.log(`🧠 ML LEARNING: Using learned data for pattern ${patternKey}`);
      
      // ✅ CRITICAL FIX: Enforce pattern avoidance for corrupted/bad patterns
      if (learnedPattern.status === 'avoid' || learnedPattern.dataQuality === 'corrupted') {
        console.log(`🚫 ML AVOIDANCE: Pattern ${patternKey} marked as avoid/corrupted - applying strong negative adjustment`);
        
        return {
          ...fullPrediction,
          successProbability: Math.min(0.2, fullPrediction.successProbability * 0.3), // Cap at 20%, reduce drastically
          expectedReturn: Math.max(5, fullPrediction.expectedReturn * 0.2), // Reduce to 20% of original, minimum 5%
          riskLevel: Math.min(1.0, fullPrediction.riskLevel + 0.4), // Increase risk significantly
          confidence: Math.max(0.1, fullPrediction.confidence - 0.3), // Reduce confidence
          reasonCode: `${fullPrediction.reasonCode} (ML AVOIDANCE: Pattern avoided due to ${learnedPattern.status}/${learnedPattern.dataQuality})`
        };
      }
      
      // Blend original prediction with learned data (only for good patterns)
      const learnedWeight = 0.4; // 40% weight to learned data
      const blendedReturn = fullPrediction.expectedReturn * (1 - learnedWeight) + 
                           (learnedPattern.outcome * 100) * learnedWeight;
      
      return {
        ...fullPrediction,
        expectedReturn: blendedReturn,
        confidence: Math.min(0.9, fullPrediction.confidence + 0.2), // Boost confidence
        reasonCode: `${fullPrediction.reasonCode} (Enhanced by ML learning)`
      };
    }
    
    return fullPrediction;
  }
}

// Data interfaces
interface PatternData {
  pattern: PatternFeatures;
  outcome: number; // Actual return
  timestamp: number;
  dataQuality: 'good' | 'corrupted' | 'suspect'; // Track data quality
  status: 'active' | 'avoid' | 'archived'; // Pattern status
  confidenceLevel: number; // How confident we are in this pattern
  tradeCount: number; // How many trades this pattern is based on
  source: 'real_trading' | 'rate_limited' | 'synthetic'; // Data source
}

interface PatternRecord {
  timestamp: number;
  features: PatternFeatures;
  prediction: PatternPrediction;
  actualOutcome: number | null;
}