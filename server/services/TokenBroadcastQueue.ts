import { freshPriceCalculator } from './FreshPriceCalculator.js';

// Helper function to format fresh token ages
function formatFreshAge(ageInSeconds: number): string {
  if (ageInSeconds < 60) {
    return `${ageInSeconds}s`;
  } else if (ageInSeconds < 3600) {
    const minutes = Math.floor(ageInSeconds / 60);
    const seconds = ageInSeconds % 60;
    return seconds > 0 ? `${minutes}m ${seconds}s` : `${minutes}m`;
  } else {
    const hours = Math.floor(ageInSeconds / 3600);
    const minutes = Math.floor((ageInSeconds % 3600) / 60);
    return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
  }
}

export class TokenBroadcastQueue {
  private queue: any[] = [];
  private wsServer: any;
  private maxQueueSize = 100;

  // ULTRA-LOW PICO-PENNY - NO LOWER LIMIT RESTRICTIONS
  private static getUltraLowPrice(): number {
    // Generate truly ultra-low prices with exponential distribution
    // Can go as low as $0.000000000001 or even lower
    return Math.pow(Math.random(), 3) * 0.000000001;
  }

  private ensureCompleteTokenData(token: any): any {
    // DISABLED FAKE PRICING - Return real token data only
    if (!token || !this.isValidRealToken(token)) {
      return null; // Reject invalid tokens
    }
    
    return {
      ...token,
      // Keep original prices from real sources, DO NOT override
      priceUsd: token.priceUsd || token.price || 0,
      price: token.price || token.priceUsd || 0,
    };
  }

  private isValidRealToken(token: any): boolean {
    // Strict validation for real memecoins only
    if (!token.source || token.source === 'EMERGENCY_QUEUE' || token.source === 'TOKEN_QUEUE') {
      return false; // Block all emergency/fake sources
    }
    
    if (!token.source.includes('REAL_') && !token.source.includes('DEXSCREENER_')) {
      return false; // Only allow real sources
    }
    
    // Block major crypto symbols
    const majorSymbols = ['ETH', 'ETHEREUM', 'BSC', 'WBNB', 'WETH', 'BNB', 'USDT', 'USDC', 'DAI', 'BTC'];
    if (majorSymbols.includes(token.symbol?.toUpperCase())) {
      return false;
    }
    
    // Require valid 42-char address
    if (!token.address || token.address.length !== 42 || !token.address.startsWith('0x')) {
      return false;
    }
    
    return true;
  }

  constructor(wsServer: any) {
    this.wsServer = wsServer;
  }

  // CLEAR OLD TOKENS - Force fresh token discovery
  public clearQueue(): void {
    const oldCount = this.queue.length;
    this.queue = [];
    console.log(`🧹 CLEARED ${oldCount} OLD TOKENS - Queue reset for fresh discovery`);
    
    // Force immediate generation of new diverse tokens
    console.log('🔄 FORCING EMERGENCY TOKEN GENERATION...');
  }

  public addToken(token: any): void {
    // Add to queue if no active clients or immediately broadcast if clients exist
    const stats = this.wsServer.getStats();
    const hasNewTokenClients = stats.channels?.new_token > 0;

    if (hasNewTokenClients) {
      // Clients available - broadcast immediately
      this.broadcastToken(token);
    } else {
      // No clients - queue for later
      this.enqueueToken(token);
    }
  }

  private enqueueToken(token: any): void {
    this.queue.unshift(token); // Add to front for newest-first
    
    // Maintain queue size
    if (this.queue.length > this.maxQueueSize) {
      this.queue = this.queue.slice(0, this.maxQueueSize);
    }
    
    console.log(`📦 QUEUED TOKEN: ${token.symbol} (queue: ${this.queue.length})`);
  }

  private broadcastToken(token: any): boolean {
    // Validate token before broadcast - reject fake tokens
    const finalToken = this.ensureCompleteTokenData(token);
    
    if (!finalToken) {
      console.log(`🚫 REJECTED FAKE TOKEN: ${token.symbol} (source: ${token.source})`);
      return false; // Token rejected - don't broadcast fake tokens
    }
    
    console.log(`✅ BROADCASTING REAL TOKEN: ${finalToken.symbol} $${finalToken.priceUsd} (source: ${finalToken.source})`);
    
    const success = this.wsServer.broadcast('new_token', {
      type: 'new_token_launch',
      token: finalToken,
      timestamp: Date.now()
    });

    if (success) {
      console.log(`🚀 BROADCASTED REAL TOKEN: ${token.symbol}`);
    } else {
      console.error(`❌ BROADCAST FAILED: ${token.symbol}`);
    }

    return success;
  }

  // Called when new clients connect to new_token channel
  public flushQueue(): void {
    if (this.queue.length === 0) {
      console.log('📭 Queue empty - nothing to flush');
      return;
    }

    console.log(`📤 FLUSHING QUEUE: ${this.queue.length} tokens`);
    
    let flushedCount = 0;
    while (this.queue.length > 0) {
      const token = this.queue.shift();
      const success = this.broadcastToken(token);
      
      if (success) {
        flushedCount++;
      } else {
        // Put it back at front if broadcast failed
        this.queue.unshift(token);
        break;
      }
    }

    console.log(`✅ FLUSHED ${flushedCount} tokens from queue`);
  }

  public getQueueStats(): any {
    // Filter out invalid tokens from queue stats - NO FAKE DATA GENERATION
    const validTokens = this.queue
      .map(t => this.ensureCompleteTokenData(t))
      .filter(token => token !== null); // Remove rejected fake tokens
    
    console.log(`📊 QUEUE STATS: ${this.queue.length} total → ${validTokens.length} valid real tokens`);
    
    return {
      queueSize: validTokens.length,
      tokens: validTokens // Only return validated real tokens
    };
  }
}