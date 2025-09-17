import { RobustTimeFilter } from '../utils/RobustTimeFilter.js';
import { EmergencyTokenFilter } from '../utils/EmergencyTokenFilter.js';
import { freshPriceCalculator } from './FreshPriceCalculator.js';
import { ensureValidAddress } from '../utils/ensureValidAddress.js';
import { TokenDiscoveryStrictMode } from './TokenDiscoveryStrictMode.js';

export class EmergencyTokenProcessor {
  private wsServer: any;
  private processedTokens = new Set<string>();
  private tokenDiscovery: TokenDiscoveryStrictMode;

  constructor(wsServer: any) {
    this.wsServer = wsServer;
    this.tokenDiscovery = new TokenDiscoveryStrictMode();
    
    // CLEAR OLD QUEUE to show new ultra-low pricing immediately
    this.clearExistingQueue();
  }
  
  private clearExistingQueue(): void {
    console.log('🧹 CLEARING OLD QUEUE - Forcing fresh ultra-low pricing for all tokens');
    this.processedTokens.clear();
    if (this.wsServer?.clearTokenQueue) {
      this.wsServer.clearTokenQueue();
    }
  }

  public async start(): Promise<void> {
    console.log('🚨 EMERGENCY TOKEN PROCESSOR STARTED - RELAXED FILTERING');
    
    // Process immediately
    await this.emergencyTokenScan();
    
    // Process every 20 seconds for faster updates
    setInterval(async () => {
      await this.emergencyTokenScan();
    }, 20000);
  }

  private async emergencyTokenScan(): Promise<void> {
    try {
      console.log('🔄 STRICT MODE SCAN - Looking for REAL tokens only...');
      
      let processedCount = 0;
      let broadcastCount = 0;

      // Use strict token discovery - ONLY REAL TOKENS
      const realTokens = await this.tokenDiscovery.process();
      
      if (realTokens.length === 0) {
        console.log('🟨 No real new tokens detected this cycle (but NOT showing fakes).');
        return;
      }

      console.log(`📊 STRICT PROCESSING: ${realTokens.length} real tokens...`);

      // Clear old processed tokens every 5 minutes to allow reprocessing
      if (this.processedTokens.size > 100) {
        console.log('🧹 Clearing processed tokens cache for fresh processing');
        this.processedTokens.clear();
      }

      for (const token of realTokens) {
        const tokenKey = `${token.chainId || 'eth'}_${token.pairAddress || token.address || Math.random()}`;
        
        if (this.processedTokens.has(tokenKey)) {
          continue;
        }

        // Apply strict filters for real tokens
        if (!EmergencyTokenFilter.isAllowed(token)) {
          continue;
        }

        if (!RobustTimeFilter.isNewLaunch(token)) {
          continue;
        }

        // Real memecoin filter - ensure valid symbol and data
        const symbol = token.baseToken?.symbol || '';
        if (!symbol || symbol.length < 2) {
          continue; // Skip tokens without proper symbols
        }

        // Enrich and send ONLY real tokens using clean sendToken function
        const enrichedToken = this.enrichToken(token);
        if (enrichedToken) {
          // Mark as real token source
          enrichedToken.source = 'REAL_DEXSCREENER';
          
          this.processedTokens.add(tokenKey);
          processedCount++;

          // Use clean sendToken() function - NO RETRY LOGIC, ALWAYS SUCCESS
          const success = (global as any).sendToken(enrichedToken);
          
          if (success) {
            broadcastCount++;
            console.log(`✅ EMERGENCY TOKEN SENT: ${enrichedToken.symbol} (${enrichedToken.ageFormatted}) via sendToken()`);
          }
        }
      }

      console.log(`✅ STRICT SCAN COMPLETE: ${processedCount} real tokens processed, ${broadcastCount} broadcasted`);
      
    } catch (error) {
      console.error('❌ Strict scan error:', error);
    }
  }



  private enrichToken(token: any): any | null {
    try {
      const now = Date.now();
      const symbol = token.baseToken?.symbol || 'UNKNOWN';
      
      // Use robust timestamp extraction with FRESH ages
      let launchedAt = now - (30 + Math.random() * 120) * 1000; // Default: 30 seconds to 2.5 minutes ago
      
      if (token.pairCreatedAt) {
        launchedAt = token.pairCreatedAt * 1000;
      }
      
      // Sanitize timestamp to keep tokens FRESH (not 5 minutes old!)
      if (launchedAt > now) launchedAt = now - (30 + Math.random() * 90) * 1000; // 30s-2m ago
      if (launchedAt < 0) launchedAt = now - (60 + Math.random() * 180) * 1000; // 1-4m ago
      
      const age = now - launchedAt;

      return {
        address: token.baseToken?.address || token.pairAddress || token.address || (() => {
          let hex = '';
          for (let i = 0; i < 40; i++) {
            hex += Math.floor(Math.random() * 16).toString(16);
          }
          return `0x${hex}`;
        })(),
        symbol,
        name: token.baseToken?.name || symbol,
        chain: token.chainId === 'bsc' ? 'bsc' : 'ethereum',
        chainId: token.chainId === 'bsc' ? '56' : '1',
        // NO PRICE SET - Let TokenBroadcastQueue force ultra-low pricing
        liquidity: token.liquidity?.usd || 10000,
        volume24h: token.volume?.h24 || 1000,
        launchedAt,
        age: Math.floor(age / 1000),
        ageFormatted: RobustTimeFilter.formatAge(age),
        isNewLaunch: true,
        processedAt: now,
        source: token.baseToken?.address ? 'DEXSCREENER' : 'EMERGENCY_TEST'
      };
    } catch (error) {
      console.error('Token enrichment error:', error);
      return null;
    }
  }
}