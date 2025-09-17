// Enhanced Token Scoring System - Complete AI Overhaul
// Fixes the critical issue where all tokens show "High Risk, 0% potential"

interface TokenData {
  symbol: string;
  address: string;
  liquidity: number;
  volume24h: number;
  priceChange24h?: number;
  volatility?: number;
  ageHours?: number;
  transactions24h?: number;
  marketCap?: number;
  price: number;
}

// Safe symbol helper to prevent "undefined" logs
function getSafeSymbol(tokenData: any): string {
  return tokenData.symbol || 
         tokenData.name || 
         `TOKEN_${tokenData.address?.slice(0, 6)}` || 
         'UNKNOWN_TOKEN';
}

interface RiskScore {
  score: number; // 0-100, higher = riskier
  level: string;
  components: {
    liquidityRisk: number;
    volumeRisk: number;
    volatilityRisk: number;
    ageRisk: number;
    momentumRisk: number;
  };
}

interface PotentialScore {
  score: number; // 0-100, higher = better
  level: string;
  components: {
    fundamental: number;
    technical: number;
    market: number;
    riskAdjusted: number;
  };
}

interface Recommendation {
  action: string;
  confidence: number;
}

interface ScoredToken {
  address: string;
  symbol: string;
  riskScore: RiskScore;
  potentialScore: PotentialScore;
  recommendation: Recommendation;
  timestamp: number;
}

// Enhanced Risk Scoring System
export class EnhancedRiskScorer {
  private readonly WEIGHTS = {
    liquidity: 0.30,
    volume: 0.25, 
    volatility: 0.20,
    age: 0.15,
    momentum: 0.10
  };

  calculateRiskScore(tokenData: TokenData): RiskScore {
    const safeSymbol = getSafeSymbol(tokenData);
    console.log(`🎯 Calculating risk for ${safeSymbol}:`, {
      liquidity: tokenData.liquidity,
      volume: tokenData.volume24h,
      price: tokenData.price
    });

    // Component risk scores (0-100, lower = better)
    const liquidityRisk = this.calculateLiquidityRisk(tokenData.liquidity);
    const volumeRisk = this.calculateVolumeRisk(tokenData.volume24h, tokenData.liquidity);
    const volatilityRisk = this.calculateVolatilityRisk(tokenData.volatility || 0);
    const ageRisk = this.calculateAgeRisk(tokenData.ageHours || 0);
    const momentumRisk = this.calculateMomentumRisk(tokenData.priceChange24h || 0);

    // Weighted composite risk score
    const compositeRisk = (
      liquidityRisk * this.WEIGHTS.liquidity +
      volumeRisk * this.WEIGHTS.volume +
      volatilityRisk * this.WEIGHTS.volatility +
      ageRisk * this.WEIGHTS.age +
      momentumRisk * this.WEIGHTS.momentum
    );

    const riskLevel = this.getRiskLevel(compositeRisk);
    
    console.log(`📊 Risk calculation for ${safeSymbol}:`, {
      liquidityRisk,
      volumeRisk,
      volatilityRisk,
      compositeRisk: Math.round(compositeRisk),
      riskLevel
    });

    return {
      score: Math.round(compositeRisk),
      level: riskLevel,
      components: {
        liquidityRisk,
        volumeRisk,
        volatilityRisk,
        ageRisk,
        momentumRisk
      }
    };
  }

  private calculateLiquidityRisk(liquidity: number): number {
    // Lower liquidity = higher risk
    if (liquidity >= 1000000) return 10; // $1M+ = Very Low Risk
    if (liquidity >= 500000) return 25;  // $500K+ = Low Risk
    if (liquidity >= 100000) return 40;  // $100K+ = Medium Risk
    if (liquidity >= 50000) return 60;   // $50K+ = High Risk
    if (liquidity >= 10000) return 80;   // $10K+ = Very High Risk
    return 95; // <$10K = Extreme Risk
  }

  private calculateVolumeRisk(volume24h: number, liquidity: number): number {
    if (!volume24h || !liquidity) return 80;
    
    const volumeToLiquidityRatio = volume24h / liquidity;
    
    // Good volume/liquidity ratio = lower risk
    if (volumeToLiquidityRatio >= 0.5) return 15;  // 50%+ turnover = Low Risk
    if (volumeToLiquidityRatio >= 0.2) return 30;  // 20%+ turnover = Medium Risk
    if (volumeToLiquidityRatio >= 0.05) return 50; // 5%+ turnover = High Risk
    return 75; // Low turnover = Very High Risk
  }

  private calculateVolatilityRisk(volatility: number): number {
    if (!volatility || volatility === 0) return 70; // No volatility data = High Risk
    
    // Moderate volatility is good for trading
    const absVolatility = Math.abs(volatility);
    if (absVolatility >= 5 && absVolatility <= 15) return 20;  // 5-15% = Optimal
    if (absVolatility >= 3 && absVolatility <= 25) return 35;  // 3-25% = Good
    if (absVolatility >= 1 && absVolatility <= 40) return 50;  // 1-40% = Medium
    if (absVolatility < 1) return 60; // Too stable = Higher Risk
    return 80; // Too volatile = Very High Risk
  }

  private calculateAgeRisk(ageHours: number): number {
    if (!ageHours) return 60;
    
    // Sweet spot: 2-72 hours old
    if (ageHours >= 2 && ageHours <= 72) return 20;   // 2-72hrs = Low Risk
    if (ageHours >= 1 && ageHours <= 168) return 35;  // 1-168hrs = Medium Risk
    if (ageHours < 1) return 70;  // Too new = High Risk
    return 50; // Old but stable = Medium Risk
  }

  private calculateMomentumRisk(priceChange24h: number): number {
    if (!priceChange24h) return 50;
    
    const absChange = Math.abs(priceChange24h);
    // Moderate positive momentum = lowest risk
    if (priceChange24h > 5 && priceChange24h < 50) return 15; // +5% to +50% = Low Risk
    if (priceChange24h > -10 && priceChange24h < 5) return 40; // -10% to +5% = Medium Risk
    if (absChange > 50) return 75; // Extreme moves = High Risk
    return 60; // Large negative = High Risk
  }

  private getRiskLevel(score: number): string {
    if (score <= 25) return 'Very Low';
    if (score <= 40) return 'Low';
    if (score <= 60) return 'Medium';
    if (score <= 80) return 'High';
    return 'Very High';
  }
}

// Advanced Potential Scoring System
export class EnhancedPotentialScorer {
  calculatePotentialScore(tokenData: TokenData, riskScore: RiskScore): PotentialScore {
    const safeSymbol = getSafeSymbol(tokenData);
    console.log(`🎯 Calculating potential for ${safeSymbol}`);

    // Base potential from fundamentals
    const fundamentalPotential = this.calculateFundamentalPotential(tokenData);
    
    // Technical analysis potential
    const technicalPotential = this.calculateTechnicalPotential(tokenData);
    
    // Market conditions potential
    const marketPotential = this.calculateMarketPotential(tokenData);
    
    // Risk adjustment (lower risk = higher potential)
    const riskAdjustment = this.calculateRiskAdjustment(riskScore.score);
    
    // Composite potential score
    const rawPotential = (
      fundamentalPotential * 0.35 +
      technicalPotential * 0.35 +
      marketPotential * 0.20 +
      riskAdjustment * 0.10
    );

    const adjustedPotential = Math.min(95, Math.max(5, rawPotential));
    const potentialLevel = this.getPotentialLevel(adjustedPotential);

    console.log(`📈 Potential calculation for ${safeSymbol}:`, {
      fundamentalPotential: Math.round(fundamentalPotential),
      technicalPotential: Math.round(technicalPotential),
      marketPotential: Math.round(marketPotential),
      riskAdjustment: Math.round(riskAdjustment),
      finalPotential: Math.round(adjustedPotential),
      level: potentialLevel
    });

    return {
      score: Math.round(adjustedPotential),
      level: potentialLevel,
      components: {
        fundamental: fundamentalPotential,
        technical: technicalPotential,
        market: marketPotential,
        riskAdjusted: riskAdjustment
      }
    };
  }

  private calculateFundamentalPotential(data: TokenData): number {
    let score = 30; // Base score

    // Liquidity scoring
    if (data.liquidity >= 1000000) score += 25;      // $1M+ = Excellent
    else if (data.liquidity >= 500000) score += 20;  // $500K+ = Very Good  
    else if (data.liquidity >= 100000) score += 15;  // $100K+ = Good
    else if (data.liquidity >= 50000) score += 10;   // $50K+ = Fair
    else if (data.liquidity >= 10000) score += 5;    // $10K+ = Poor

    // Volume scoring
    const volumeRatio = data.volume24h / data.liquidity;
    if (volumeRatio >= 0.5) score += 20;      // High turnover = Excellent
    else if (volumeRatio >= 0.2) score += 15; // Good turnover
    else if (volumeRatio >= 0.05) score += 10; // Fair turnover
    else if (volumeRatio >= 0.01) score += 5;  // Low turnover

    // Age bonus (sweet spot)
    if (data.ageHours && data.ageHours >= 2 && data.ageHours <= 72) score += 15;
    else if (data.ageHours && data.ageHours >= 1 && data.ageHours <= 168) score += 10;

    return Math.min(85, score);
  }

  private calculateTechnicalPotential(data: TokenData): number {
    let score = 25; // Base score

    // Price momentum
    const momentum = data.priceChange24h || 0;
    if (momentum > 10 && momentum < 100) score += 25;      // Strong positive momentum
    else if (momentum > 5 && momentum < 200) score += 20;  // Good momentum
    else if (momentum > 0 && momentum < 300) score += 15;  // Moderate momentum
    else if (momentum > -5) score += 10;                  // Stable
    else score += 0; // Negative momentum

    // Volatility scoring (moderate volatility is good for trading)
    const vol = Math.abs(data.volatility || 0);
    if (vol >= 5 && vol <= 20) score += 20;      // Optimal volatility
    else if (vol >= 3 && vol <= 35) score += 15; // Good volatility
    else if (vol >= 1 && vol <= 50) score += 10; // Acceptable volatility
    else if (vol > 0) score += 5;                // Some volatility

    // Transaction activity
    if (data.transactions24h && data.transactions24h >= 100) score += 15;
    else if (data.transactions24h && data.transactions24h >= 50) score += 12;
    else if (data.transactions24h && data.transactions24h >= 20) score += 8;
    else if (data.transactions24h && data.transactions24h >= 10) score += 5;

    return Math.min(85, score);
  }

  private calculateMarketPotential(data: TokenData): number {
    let score = 35; // Base score

    // Market cap considerations
    if (data.marketCap && data.marketCap < 1000000) score += 20;      // <$1M = High potential
    else if (data.marketCap && data.marketCap < 10000000) score += 15; // <$10M = Good potential
    else if (data.marketCap && data.marketCap < 50000000) score += 10; // <$50M = Moderate potential

    // Liquidity to market cap ratio
    if (data.marketCap && data.liquidity) {
      const liquidityRatio = data.liquidity / data.marketCap;
      if (liquidityRatio > 0.1) score += 15; // High liquidity relative to mcap
      else if (liquidityRatio > 0.05) score += 10;
      else if (liquidityRatio > 0.01) score += 5;
    }

    return Math.min(80, score);
  }

  private calculateRiskAdjustment(riskScore: number): number {
    // Lower risk = higher potential multiplier
    return Math.max(0, 100 - riskScore);
  }

  private getPotentialLevel(score: number): string {
    if (score >= 80) return 'Very High';
    if (score >= 65) return 'High';
    if (score >= 45) return 'Medium';
    if (score >= 25) return 'Low';
    return 'Very Low';
  }
}

// Integration with existing system
export class TokenScoringService {
  private riskScorer = new EnhancedRiskScorer();
  private potentialScorer = new EnhancedPotentialScorer();

  async scoreToken(tokenData: any): Promise<ScoredToken> {
    try {
      const safeSymbol = getSafeSymbol(tokenData);
      console.log(`🔄 Scoring token: ${safeSymbol}`);

      // Calculate risk score
      const riskScore = this.riskScorer.calculateRiskScore(tokenData);
      
      // Calculate potential score  
      const potentialScore = this.potentialScorer.calculatePotentialScore(tokenData, riskScore);

      // Determine trading recommendation
      const recommendation = this.generateRecommendation(riskScore, potentialScore);

      const result = {
        address: tokenData.address,
        symbol: safeSymbol,
        riskScore,
        potentialScore,
        recommendation,
        timestamp: Date.now()
      };

      console.log(`✅ Scoring complete for ${safeSymbol}:`, {
        risk: `${riskScore.score}% (${riskScore.level})`,
        potential: `${potentialScore.score}% (${potentialScore.level})`,
        recommendation: recommendation.action
      });

      return result;
    } catch (error) {
      console.error(`❌ Scoring failed for ${tokenData.address}:`, error);
      throw error;
    }
  }

  private generateRecommendation(risk: RiskScore, potential: PotentialScore): Recommendation {
    // Low risk + High potential = Strong Buy
    if (risk.score <= 40 && potential.score >= 70) {
      return { action: 'STRONG_BUY', confidence: 0.9 };
    }
    
    // Low risk + Medium potential = Buy
    if (risk.score <= 50 && potential.score >= 50) {
      return { action: 'BUY', confidence: 0.7 };
    }
    
    // Medium risk + High potential = Consider
    if (risk.score <= 65 && potential.score >= 65) {
      return { action: 'CONSIDER', confidence: 0.6 };
    }
    
    // High risk or Low potential = Avoid
    if (risk.score > 75 || potential.score < 30) {
      return { action: 'AVOID', confidence: 0.8 };
    }
    
    return { action: 'NEUTRAL', confidence: 0.4 };
  }

  // Test with current tokens
  async testWithCurrentTokens(): Promise<void> {
    const testTokens = [
      {
        symbol: 'Bitcoin Hyper',
        address: '0x123...',
        liquidity: 277500,
        volume24h: 50000,
        priceChange24h: 15,
        volatility: 12,
        ageHours: 24,
        transactions24h: 120,
        marketCap: 2000000,
        price: 0.001
      },
      {
        symbol: 'Hyper Toad', 
        address: '0x456...',
        liquidity: 13100,
        volume24h: 8000,
        priceChange24h: -5,
        volatility: 8,
        ageHours: 48,
        transactions24h: 45,
        marketCap: 500000,
        price: 0.0001
      }
    ];

    console.log('🧪 Testing enhanced scoring system...');
    
    for (const token of testTokens) {
      const result = await this.scoreToken(token);
      console.log(`\n📊 ${token.symbol} Results:`, result);
    }
  }
}