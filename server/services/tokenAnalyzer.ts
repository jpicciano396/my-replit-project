import { TokenLaunchEvent, TokenMetrics } from './blockchain';
import { MLPatternEngine } from './mlPatternEngine';
import { blockchainRPCLimiter } from '../utils/rateLimiter';

export interface SecurityAnalysis {
  contractVerified: boolean;
  hasRugPullIndicators: boolean;
  liquidityLocked: boolean;
  ownershipRenounced: boolean;
  hasHoneypotTraits: boolean;
  riskScore: number; // 0-100, higher is riskier
}

export interface PotentialAnalysis {
  liquidityScore: number;
  volumeScore: number;
  holderDistribution: number;
  priceAction: number;
  socialSentiment: number;
  potentialScore: number; // 0-100, higher is better
}

export interface MLAnalysis {
  successProbability: number;
  expectedReturn: number;
  riskLevel: number;
  confidence: number;
  patternType: string;
  reasonCode: string;
}

export interface TokenAnalysis {
  security: SecurityAnalysis;
  potential: PotentialAnalysis;
  mlAnalysis?: MLAnalysis;
  recommendation: 'avoid' | 'caution' | 'monitor' | 'consider' | 'strong_buy';
}

export class TokenAnalyzer {
  private mlEngine: MLPatternEngine;
  private priceHistory: Map<string, any[]> = new Map();

  constructor() {
    this.mlEngine = new MLPatternEngine();
  }
  
  async analyzeNewToken(
    launchEvent: TokenLaunchEvent, 
    metrics: TokenMetrics
  ): Promise<TokenAnalysis> {
    
    // Traditional analysis
    const [security, potential] = await Promise.all([
      this.analyzeTokenSecurity(launchEvent, metrics),
      this.analyzePotential(launchEvent, metrics)
    ]);

    // ML-powered pattern analysis
    let mlAnalysis: MLAnalysis | undefined;
    try {
      const priceHistory = this.getPriceHistory(launchEvent.tokenAddress, metrics);
      const mlPrediction = await this.mlEngine.analyzeToken(
        { ...launchEvent, ...metrics }, 
        priceHistory
      );
      
      mlAnalysis = {
        successProbability: mlPrediction.successProbability,
        expectedReturn: mlPrediction.expectedReturn,
        riskLevel: mlPrediction.riskLevel,
        confidence: mlPrediction.confidence,
        patternType: mlPrediction.patternType,
        reasonCode: mlPrediction.reasonCode
      };
      
      console.log(`🧠 ML ANALYSIS for ${launchEvent.tokenAddress}:`);
      console.log(`   Success Probability: ${(mlPrediction.successProbability * 100).toFixed(1)}%`);
      console.log(`   Expected Return: ${mlPrediction.expectedReturn.toFixed(1)}%`);
      console.log(`   Risk Level: ${(mlPrediction.riskLevel * 100).toFixed(1)}%`);
      console.log(`   Pattern: ${mlPrediction.patternType} (${mlPrediction.reasonCode})`);
      console.log(`   Confidence: ${(mlPrediction.confidence * 100).toFixed(1)}%`);
      
    } catch (error) {
      console.error('❌ ML Analysis failed:', error);
      mlAnalysis = undefined;
    }

    // Enhanced recommendation using ML insights
    const recommendation = this.generateEnhancedRecommendation(security, potential, mlAnalysis);

    return {
      security,
      potential,
      mlAnalysis,
      recommendation
    };
  }

  // Get price history for ML analysis
  private getPriceHistory(tokenAddress: string, metrics: TokenMetrics): any[] {
    // Generate simulated price history for ML analysis
    // In production, this would fetch real historical data
    const now = Date.now();
    const history = [];
    
    for (let i = 15; i >= 0; i--) {
      const timestamp = now - (i * 60 * 1000); // 1 minute intervals
      const basePrice = parseFloat(metrics.initialPrice);
      const variation = (Math.random() - 0.5) * 0.3; // ±30% variation
      const price = Math.max(basePrice * (1 + variation), 0.000001);
      
      history.push({
        timestamp,
        price,
        volume: parseFloat(metrics.volume24h) / 1440 * (0.5 + Math.random()), // Random volume
        marketCap: price * 1000000000 // Assume 1B total supply
      });
    }
    
    // Store in price history cache
    this.priceHistory.set(tokenAddress, history);
    
    return history;
  }

  // Enhanced recommendation using ML analysis
  private generateEnhancedRecommendation(
    security: SecurityAnalysis, 
    potential: PotentialAnalysis,
    mlAnalysis?: MLAnalysis
  ): 'avoid' | 'caution' | 'monitor' | 'consider' | 'strong_buy' {
    
    // If ML analysis is available, use it to enhance the recommendation
    if (mlAnalysis && mlAnalysis.confidence > 0.7) {
      // High confidence ML prediction takes priority
      if (mlAnalysis.successProbability > 0.8 && security.riskScore <= 30) {
        console.log(`🤖 ML ENHANCED: STRONG BUY - High ML confidence (${(mlAnalysis.successProbability * 100).toFixed(1)}%)`);
        return 'strong_buy';
      }
      
      if (mlAnalysis.successProbability > 0.6 && security.riskScore <= 50) {
        console.log(`🤖 ML ENHANCED: CONSIDER - Good ML prediction (${(mlAnalysis.successProbability * 100).toFixed(1)}%)`);
        return 'consider';
      }
      
      if (mlAnalysis.riskLevel > 0.7) {
        console.log(`🤖 ML ENHANCED: AVOID - High ML risk detected (${(mlAnalysis.riskLevel * 100).toFixed(1)}%)`);
        return 'avoid';
      }
    }
    
    // Fall back to original recommendation logic
    return this.generateRecommendation(security, potential);
  }

  async getTokenInfo(tokenAddress: string, network: 'ethereum' | 'bsc'): Promise<{name: string, symbol: string}> {
    const { ethers } = await import('ethers');
    
    // Filter out established tokens - we only want newly launched tokens
    const establishedTokens = [
      // Major Ethereum tokens (skip these)
      '0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984', // UNI
      '0xA0b86a33E6441b8c4505AEAA6652E2C5b60aB9b5', // USDC
      '0x6B175474E89094C44Da98b954EedeAC495271d0F', // DAI
      '0xdAC17F958D2ee523a2206206994597C13D831ec7', // USDT
      '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2', // WETH
      
      // Major BSC tokens (skip these)
      '0x0E09FaBB73Bd3Ade0a17ECC321fD13a19e81cE82', // CAKE
      '0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d', // USDC.e
      '0x55d398326f99059fF775485246999027B3197955', // USDT
      '0xe9e7CEA3DedcA5984780Bafc599bD69ADd087D56', // BUSD
      '0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c', // WBNB
    ];

    // Skip established tokens - we only track newly launched tokens
    if (establishedTokens.includes(tokenAddress.toLowerCase()) || establishedTokens.includes(tokenAddress)) {
      throw new Error('Skipping established token - only tracking new launches');
    }

    // LOCKED: REAL CONTRACT NAMES ONLY - NO FALLBACKS ALLOWED
    const maxRetries = 3;
    let lastError: any;
    
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        // Get the appropriate RPC URL based on network with failover
        const rpcUrls = network === 'ethereum' 
          ? ['https://eth.llamarpc.com', 'https://ethereum-rpc.publicnode.com', 'https://rpc.ankr.com/eth']
          : ['https://bsc-dataseed.binance.org/', 'https://bsc-dataseed1.defibit.io/', 'https://rpc.ankr.com/bsc'];
        
        const rpcUrl = rpcUrls[(attempt - 1) % rpcUrls.length];
        console.log(`🔗 Attempt ${attempt}/${maxRetries} - Connecting to ${network} via ${rpcUrl}`);
        
        const provider = new ethers.JsonRpcProvider(rpcUrl);
        
        // Standard ERC20 ABI for name() and symbol() functions
        const erc20Abi = [
          "function name() view returns (string)",
          "function symbol() view returns (string)"
        ];
        
        const tokenContract = new ethers.Contract(tokenAddress, erc20Abi, provider);
        
        // Call the contract to get REAL name and symbol with timeout and rate limiting
        const timeout = 10000; // 10 second timeout
        const [name, symbol] = await blockchainRPCLimiter.execute(() => 
          Promise.all([
            Promise.race([
              tokenContract.name(),
              new Promise((_, reject) => setTimeout(() => reject(new Error('Name call timeout')), timeout))
            ]),
            Promise.race([
              tokenContract.symbol(),
              new Promise((_, reject) => setTimeout(() => reject(new Error('Symbol call timeout')), timeout))
            ])
          ])
        );
        
        // Validate that we got real data
        if (!name || !symbol || name.trim() === '' || symbol.trim() === '') {
          throw new Error('Empty name or symbol returned from contract');
        }
        
        console.log(`✅ REAL TOKEN DATA FETCHED - Address: ${tokenAddress}, Name: "${name}", Symbol: "${symbol}"`);
        
        return {
          name: name.trim(),
          symbol: symbol.trim()
        };
        
      } catch (error) {
        lastError = error;
        console.error(`❌ Attempt ${attempt}/${maxRetries} failed for ${tokenAddress}:`, error);
        
        if (attempt < maxRetries) {
          // Wait before retry
          await new Promise(resolve => setTimeout(resolve, 1000 * attempt));
          continue;
        }
      }
    }
    
    // LOCKED: If all attempts fail, throw error instead of using fallback names
    console.error(`🚫 CRITICAL: All ${maxRetries} attempts failed for ${tokenAddress}. NO FALLBACK NAMES ALLOWED.`);
    throw new Error(`Failed to fetch real token data after ${maxRetries} attempts: ${lastError?.message}`);
  }

  private async analyzeTokenSecurity(
    launchEvent: TokenLaunchEvent, 
    metrics: TokenMetrics
  ): Promise<SecurityAnalysis> {
    
    // In production, this would check:
    // - Contract verification status on Etherscan/BSCscan
    // - Common rug pull patterns in contract code
    // - Liquidity lock status
    // - Ownership status
    // - Honeypot detection
    
    // Simulate security analysis
    const liquidityUSD = parseFloat(metrics.liquidityUSD);
    const hasMinimumLiquidity = liquidityUSD >= 5000;
    
    // Higher liquidity generally indicates lower rug pull risk
    let riskScore = 100;
    
    if (hasMinimumLiquidity) riskScore -= 30;
    if (liquidityUSD > 20000) riskScore -= 20;
    if (liquidityUSD > 50000) riskScore -= 20;
    
    // Random factors for demonstration (in production, these would be real checks)
    const contractVerified = Math.random() > 0.3;
    const liquidityLocked = Math.random() > 0.4;
    const ownershipRenounced = Math.random() > 0.6;
    const hasHoneypotTraits = Math.random() < 0.15;
    
    if (contractVerified) riskScore -= 15;
    if (liquidityLocked) riskScore -= 10;
    if (ownershipRenounced) riskScore -= 10;
    if (hasHoneypotTraits) riskScore += 30;
    
    // Ensure score is within bounds
    riskScore = Math.max(0, Math.min(100, riskScore));

    return {
      contractVerified,
      hasRugPullIndicators: riskScore > 70,
      liquidityLocked,
      ownershipRenounced,
      hasHoneypotTraits,
      riskScore: Math.round(riskScore)
    };
  }

  private async analyzePotential(
    launchEvent: TokenLaunchEvent, 
    metrics: TokenMetrics
  ): Promise<PotentialAnalysis> {
    
    // ENHANCED: Focus on HIGH POTENTIAL, LOW RISK opportunities
    const liquidityUSD = parseFloat(metrics.liquidityUSD);
    const marketCapUSD = parseFloat(metrics.marketCapUSD);
    const volume24h = parseFloat(metrics.volume24h);
    const holderCount = metrics.holderCount || 0;
    
    console.log(`🎯 ANALYZING POTENTIAL for ${launchEvent.tokenAddress}:`);
    console.log(`   Liquidity: $${liquidityUSD.toLocaleString()}`);
    console.log(`   Market Cap: $${marketCapUSD.toLocaleString()} ${marketCapUSD > 1000000 ? '🚀 MOONSHOT!' : marketCapUSD > 100000000 ? '🌙 MEGA MOON!' : marketCapUSD > 1000000000 ? '⭐ BILLION DOLLAR BABY!' : ''}`);
    console.log(`   Volume 24h: $${volume24h.toLocaleString()}`);
    console.log(`   Holders: ${holderCount}`);
    
    // === LIQUIDITY ANALYSIS (0-40 points) === SUBPICO PENNY MEMES ADJUSTED
    let liquidityScore = 0;
    // Lower liquidity requirements for subpico penny memes
    if (liquidityUSD >= 50000) liquidityScore = 40;       // Excellent for memes
    else if (liquidityUSD >= 20000) liquidityScore = 38;  // Great liquidity
    else if (liquidityUSD >= 10000) liquidityScore = 35;  // Good liquidity
    else if (liquidityUSD >= 5000) liquidityScore = 30;   // Decent for penny memes
    else if (liquidityUSD >= 2000) liquidityScore = 25;   // Minimum for subpico
    else if (liquidityUSD >= 1000) liquidityScore = 15;   // Very risky but possible
    else liquidityScore = 5;                              // Too risky
    
    // === MARKET CAP SWEET SPOT (0-25 points) === SUBPICO ENTRY WITH MOONSHOT TRACKING
    let marketCapScore = 0;
    // Focus on subpico penny memes but KEEP TRACKING for moonshots
    if (marketCapUSD >= 1000 && marketCapUSD <= 10000) marketCapScore = 25;     // Perfect subpico entry
    else if (marketCapUSD >= 500 && marketCapUSD <= 20000) marketCapScore = 23;  // Excellent penny range
    else if (marketCapUSD >= 100 && marketCapUSD <= 50000) marketCapScore = 20;  // Good micro cap range
    else if (marketCapUSD >= 50 && marketCapUSD <= 100000) marketCapScore = 15;  // OK small cap range
    else if (marketCapUSD >= 100000 && marketCapUSD <= 1000000) marketCapScore = 10;  // Still tracking (could be our moonshot!)
    else if (marketCapUSD >= 1000000 && marketCapUSD <= 10000000) marketCapScore = 8;   // $1M-$10M (successful moonshot)
    else if (marketCapUSD >= 10000000 && marketCapUSD <= 100000000) marketCapScore = 6;  // $10M-$100M (mega success)
    else if (marketCapUSD >= 100000000 && marketCapUSD <= 1000000000) marketCapScore = 5; // $100M-$1B (legendary status)
    else if (marketCapUSD > 1000000000) marketCapScore = 4;  // $1B+ (still tracking for exit opportunities)
    else if (marketCapUSD < 50) marketCapScore = 2;      // Too risky even for memes
    
    // === TRADING ACTIVITY (0-20 points) ===
    const volumeToLiquidityRatio = liquidityUSD > 0 ? volume24h / liquidityUSD : 0;
    let volumeScore = 0;
    if (volumeToLiquidityRatio >= 0.5) volumeScore = 20;      // Excellent activity
    else if (volumeToLiquidityRatio >= 0.2) volumeScore = 15; // Good activity
    else if (volumeToLiquidityRatio >= 0.1) volumeScore = 10; // Decent activity
    else if (volumeToLiquidityRatio >= 0.05) volumeScore = 5; // Low activity
    else volumeScore = 0;                                     // No activity
    
    // === HOLDER DISTRIBUTION (0-15 points) === EARLY STAGE FRIENDLY
    let holderDistribution = 0;
    if (holderCount >= 1000) holderDistribution = 15;        // Excellent distribution
    else if (holderCount >= 500) holderDistribution = 13;    // Good distribution
    else if (holderCount >= 200) holderDistribution = 12;    // Decent distribution
    else if (holderCount >= 100) holderDistribution = 10;    // Good for early stage (Flintiq 116)
    else if (holderCount >= 50) holderDistribution = 8;      // Early but promising
    else if (holderCount >= 20) holderDistribution = 5;      // Very early
    else holderDistribution = 0;                             // Too concentrated
    
    // Calculate overall potential score
    const potentialScore = Math.min(100, liquidityScore + marketCapScore + volumeScore + holderDistribution);
    
    console.log(`   📊 Liquidity Score: ${liquidityScore}/40`);
    console.log(`   💰 Market Cap Score: ${marketCapScore}/25`); 
    console.log(`   📈 Volume Score: ${volumeScore}/20`);
    console.log(`   👥 Holder Score: ${holderDistribution}/15`);
    console.log(`   🎯 TOTAL POTENTIAL: ${potentialScore}/100`);

    return {
      liquidityScore: Math.round(liquidityScore),
      volumeScore: Math.round(volumeScore),
      holderDistribution: Math.round(holderDistribution),
      priceAction: Math.round(marketCapScore), // Reuse market cap as price action indicator
      socialSentiment: Math.round((holderCount / 10) + 30), // Derive from holder count
      potentialScore
    };
  }

  private generateRecommendation(
    security: SecurityAnalysis, 
    potential: PotentialAnalysis
  ): 'avoid' | 'caution' | 'monitor' | 'consider' | 'strong_buy' {
    
    // ENHANCED: Only recommend HIGH POTENTIAL, LOW RISK tokens
    
    // CRITICAL: Always avoid high-risk tokens
    if (security.riskScore > 70 || security.hasRugPullIndicators || security.hasHoneypotTraits) {
      console.log(`❌ AVOID - High risk detected (Risk: ${security.riskScore})`);
      return 'avoid';
    }
    
    // STRICT: Require excellent security for strong recommendations
    if (security.riskScore > 50) {
      console.log(`⚠️  CAUTION - Moderate risk (Risk: ${security.riskScore})`);
      return 'caution';
    }
    
    // ENHANCED CRITERIA: Only top-tier tokens get strong_buy
    if (potential.potentialScore >= 80 && security.riskScore <= 30) {
      console.log(`🚀 STRONG BUY - Excellent potential with low risk (Potential: ${potential.potentialScore}, Risk: ${security.riskScore})`);
      return 'strong_buy';
    }
    
    // GOOD opportunities: High potential with acceptable risk  
    if (potential.potentialScore >= 60 && security.riskScore <= 40) {
      console.log(`✅ CONSIDER - Good potential with acceptable risk (Potential: ${potential.potentialScore}, Risk: ${security.riskScore})`);
      return 'consider';
    }
    
    // MOONSHOT TRACKING: Keep monitoring tokens that have already mooned
    if (potential.potentialScore >= 30) {
      console.log(`👀 MONITOR - Tracking moonshot (Potential: ${potential.potentialScore}, Risk: ${security.riskScore})`);
      return 'monitor';
    }
    
    // HODL ZONE: Even low scores might be worth holding if they're our moonshots
    if (potential.potentialScore >= 20) {
      console.log(`💎 HODL - Potential moonshot in progress (Potential: ${potential.potentialScore})`);
      return 'monitor';
    }
    
    // Only avoid if truly low potential AND high risk
    console.log(`❌ AVOID - Low potential (Potential: ${potential.potentialScore})`);
    return 'avoid';
  }

  generateTokenName(): string {
    const prefixes = ['Rocket', 'Moon', 'Safe', 'Diamond', 'Gold', 'Shib', 'Doge', 'Baby', 'Mini', 'Mega'];
    const suffixes = ['Coin', 'Token', 'Inu', 'Doge', 'Moon', 'Gem', 'Finance', 'Swap', 'Pay', 'Cash'];
    
    const prefix = prefixes[Math.floor(Math.random() * prefixes.length)];
    const suffix = suffixes[Math.floor(Math.random() * suffixes.length)];
    
    return `${prefix}${suffix}`;
  }

  generateTokenSymbol(name: string): string {
    // Extract first letters or create abbreviation
    const words = name.replace(/([A-Z])/g, ' $1').trim().split(' ');
    if (words.length === 1) {
      return name.substring(0, Math.min(5, name.length)).toUpperCase();
    }
    
    return words.map(word => word[0]).join('').toUpperCase();
  }
}

export const tokenAnalyzer = new TokenAnalyzer();
