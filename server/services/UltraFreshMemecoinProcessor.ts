// server/services/UltraFreshMemecoinProcessor.ts
import { NewLaunchTimeFilter } from '../utils/NewLaunchTimeFilter.js';
import { MajorTokenExclusionList } from '../utils/MajorTokenExclusionList.js';
import { DexScreenerETHBSCFetcher } from './DexScreenerETHBSCFetcher.js';
import { FixedTokenBroadcaster } from './FixedTokenBroadcaster.js';

export class UltraFreshMemecoinProcessor {
  private broadcaster: FixedTokenBroadcaster;
  private processedTokens = new Set<string>();
  private isRunning = false;
  private fetcher: DexScreenerETHBSCFetcher;

  constructor(broadcaster: FixedTokenBroadcaster) {
    this.broadcaster = broadcaster;
    this.fetcher = new DexScreenerETHBSCFetcher();
  }

  public async start(): Promise<void> {
    if (this.isRunning) return;
    
    this.isRunning = true;
    console.log('🔥 Starting ULTRA-FRESH memecoin processor (prioritizing <5min tokens)...');
    
    // Process ultra-fresh tokens immediately
    await this.processUltraFreshTokens();
    
    // Scan every 30 seconds for ultra-fresh detection
    setInterval(async () => {
      if (this.isRunning) {
        await this.processUltraFreshTokens();
      }
    }, 30000);
    
    console.log('✅ Ultra-fresh processor active - targeting tokens <5 minutes old!');
  }

  public stop(): void {
    this.isRunning = false;
    console.log('🛑 Ultra-fresh memecoin processor stopped');
  }

  private async processUltraFreshTokens(): Promise<void> {
    try {
      console.log('🔥 Scanning for ULTRA-FRESH launches (<5 minutes old)...');
      
      const freshTokens = await this.fetchFreshLaunches();
      
      if (freshTokens.length === 0) {
        console.log('📭 No fresh tokens found');
        return;
      }

      console.log(`📊 Analyzing ${freshTokens.length} tokens for ultra-fresh launches...`);
      
      let ultraFreshCount = 0;
      let freshCount = 0;
      let processedCount = 0;
      let majorExcluded = 0;

      // Sort by age - prioritize newest first
      const sortedTokens = freshTokens.sort((a, b) => {
        const ageA = Date.now() - (a.pairCreatedAt * 1000);
        const ageB = Date.now() - (b.pairCreatedAt * 1000);
        return ageA - ageB; // Newest first
      });

      for (const token of sortedTokens) {
        const tokenKey = `${token.chainId}_${token.pairAddress}`;
        
        if (this.processedTokens.has(tokenKey)) {
          continue;
        }

        // Exclude major tokens
        if (MajorTokenExclusionList.isMajorToken(
          token.baseToken?.symbol, 
          token.baseToken?.address
        )) {
          majorExcluded++;
          continue;
        }

        // Exclude by market cap
        if (MajorTokenExclusionList.shouldExcludeByMarketCap(token.marketCap)) {
          majorExcluded++;
          continue;
        }

        // Check if it's a valid new launch
        if (!NewLaunchTimeFilter.isNewLaunch(token)) {
          continue;
        }

        // Process the token
        const processedToken = this.enrichTokenWithPriority(token);
        
        if (processedToken) {
          this.processedTokens.add(tokenKey);
          processedCount++;
          
          // Count by priority
          if (processedToken.priority === 'ULTRA') {
            ultraFreshCount++;
          } else if (processedToken.priority === 'HIGH') {
            freshCount++;
          }
          
          // Broadcast with priority indication
          const success = this.broadcastNewToken(processedToken);
          
          if (success) {
            const priorityEmoji = processedToken.priority === 'ULTRA' ? '🔥🔥🔥' : 
                                 processedToken.priority === 'HIGH' ? '🚀🚀' : '🚀';
            
            console.log(`${priorityEmoji} BROADCASTED: ${processedToken.symbol} (${processedToken.ageFormatted} old, ${processedToken.priority} priority)`);
          }
        }
      }

      console.log(`✅ ULTRA-FRESH SCAN COMPLETE:`);
      console.log(`   🔥 ${ultraFreshCount} ULTRA-FRESH tokens (<5min)`);
      console.log(`   🚀 ${freshCount} FRESH tokens (5min-1h)`); 
      console.log(`   📊 ${processedCount} total processed`);
      console.log(`   🚫 ${majorExcluded} major tokens excluded`);
      
    } catch (error) {
      console.error('❌ Error processing ultra-fresh tokens:', error);
    }
  }

  private async fetchFreshLaunches(): Promise<any[]> {
    try {
      // Use the DexScreener fetcher to get potentially fresh tokens
      const tokens = await this.fetcher.fetchETHBSCTokens();
      return tokens || [];
    } catch (error) {
      console.error('❌ Error fetching fresh launches:', error);
      return [];
    }
  }

  private enrichTokenWithPriority(token: any): any | null {
    try {
      const symbol = token.baseToken?.symbol || 'UNKNOWN';
      const chainId = token.chainId;
      const normalizedChain = chainId === 'ethereum' ? 'ethereum' : 'bsc';
      
      // Calculate exact age - handle missing pairCreatedAt
      let launchedAt = Date.now() - (5 * 60 * 1000); // Default to 5 minutes ago
      if (token.pairCreatedAt) {
        launchedAt = token.pairCreatedAt * 1000;
      }
      const age = Date.now() - launchedAt;
      
      // Get priority level based on age
      const priority = NewLaunchTimeFilter.getPriorityLevel(age);
      const ageFormatted = NewLaunchTimeFilter.formatAge(age);
      
      // Calculate risk (ultra-fresh tokens get bonus points for being early)
      let riskScore = this.calculateMemecoinRisk(token);
      if (priority === 'ULTRA') {
        riskScore = Math.max(0, riskScore - 10); // Reduce risk for ultra-fresh (early entry bonus)
      }
      
      const enrichedToken = {
        id: `ultra_fresh_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
        address: token.pairAddress,
        symbol,
        name: token.baseToken?.name || symbol,
        chain: normalizedChain,
        chainId: normalizedChain === 'ethereum' ? '1' : '56',
        dex: token.dexId || 'Unknown',
        price: parseFloat(token.priceUsd) || 0,
        volume24h: token.volume?.h24 || 0,
        liquidity: token.liquidity?.usd || 0,
        priceChange1h: token.priceChange?.h1 || 0,
        priceChange24h: token.priceChange?.h24 || 0,
        marketCap: token.marketCap || 0,
        createdAt: new Date(launchedAt).toISOString(),
        launchedAt,
        age: Math.floor(age / 1000),
        ageFormatted,
        priority, // ULTRA, HIGH, MEDIUM, LOW
        isNewLaunch: true,
        isUltraFresh: priority === 'ULTRA', // Special flag for <5min tokens
        riskScore,
        potentialScore: this.calculatePotentialScore(token, priority),
        recommendation: riskScore < 30 ? 'BUY' : riskScore < 70 ? 'HOLD' : 'AVOID',
        isScam: riskScore > 80,
        hasLiquidity: (token.liquidity?.usd || 0) > 1000,
        isVerified: false, // New tokens typically aren't verified yet
        discoveryMethod: 'ULTRA_FRESH_SCAN',
        baseTokenAddress: token.baseToken?.address,
        pairCreatedAt: token.pairCreatedAt,
        processedAt: Date.now()
      };

      return enrichedToken;
    } catch (error) {
      console.error('Error enriching token with priority:', error);
      return null;
    }
  }

  private calculateMemecoinRisk(token: any): number {
    let risk = 0;
    
    // Liquidity risk
    const liquidity = token.liquidity?.usd || 0;
    if (liquidity < 1000) risk += 40;
    else if (liquidity < 10000) risk += 20;
    else if (liquidity < 50000) risk += 10;
    
    // Volume risk  
    const volume = token.volume?.h24 || 0;
    if (volume < 1000) risk += 30;
    else if (volume < 10000) risk += 15;
    
    // Age risk (newer = riskier but more potential)
    const age = Date.now() - (token.pairCreatedAt * 1000);
    const ageHours = age / (1000 * 60 * 60);
    if (ageHours < 1) risk += 25; // Very new
    else if (ageHours < 6) risk += 15;
    else if (ageHours < 24) risk += 5;
    
    return Math.min(100, risk);
  }

  private calculatePotentialScore(token: any, priority: string): number {
    let potential = 50; // Base score
    
    // Priority bonus
    if (priority === 'ULTRA') potential += 30;
    else if (priority === 'HIGH') potential += 20;
    else if (priority === 'MEDIUM') potential += 10;
    
    // Liquidity bonus
    const liquidity = token.liquidity?.usd || 0;
    if (liquidity > 50000) potential += 20;
    else if (liquidity > 10000) potential += 15;
    else if (liquidity > 1000) potential += 10;
    
    // Volume bonus
    const volume = token.volume?.h24 || 0;
    if (volume > 10000) potential += 15;
    else if (volume > 1000) potential += 10;
    
    return Math.min(100, potential);
  }

  private broadcastNewToken(token: any): boolean {
    if (!this.broadcaster) {
      console.error('❌ No broadcaster available');
      return false;
    }

    try {
      // Use the FixedTokenBroadcaster's broadcastNewToken method
      return this.broadcaster.broadcastNewToken(token);
    } catch (error) {
      console.error('❌ Error broadcasting token:', error);
      return false;
    }
  }
}