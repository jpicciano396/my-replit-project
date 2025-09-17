// Production-Grade DEXScreener API Client
// Implements dual rate limiters, TTL cache with ETag support, and exponential backoff
// Adapted from Python implementation pattern to TypeScript

interface CacheEntry {
  data: any;
  etag?: string;
  timestamp: number;
  ttl: number;
}

interface RateLimitConfig {
  capacity: number;
  refillPeriod: number;
  cooldownMs: number;
}

/**
 * Token Bucket Rate Limiter Implementation
 * Provides smooth rate limiting with automatic token refill
 */
class TokenBucket {
  private tokens: number;
  private lastRefill: number;
  private readonly capacity: number;
  private readonly refillRate: number; // tokens per millisecond
  private readonly cooldownMs: number;
  private isInCooldown: boolean = false;
  private cooldownUntil: number = 0;

  constructor(capacity: number, refillPeriodMs: number, cooldownMs: number = 0) {
    this.capacity = capacity;
    this.tokens = capacity; // Start with full bucket
    this.lastRefill = Date.now();
    this.refillRate = capacity / refillPeriodMs; // tokens per ms
    this.cooldownMs = cooldownMs;
  }

  /**
   * Refill tokens based on elapsed time
   */
  private refill(): void {
    const now = Date.now();
    
    // Check if still in cooldown
    if (this.isInCooldown && now < this.cooldownUntil) {
      return;
    }
    
    if (this.isInCooldown && now >= this.cooldownUntil) {
      this.isInCooldown = false;
      console.log('🟢 DEX: Rate limit cooldown ended');
    }

    const elapsed = now - this.lastRefill;
    const tokensToAdd = elapsed * this.refillRate;
    
    this.tokens = Math.min(this.capacity, this.tokens + tokensToAdd);
    this.lastRefill = now;
  }

  /**
   * Attempt to acquire a token
   * Returns true if successful, false if bucket is empty
   */
  tryAcquire(): boolean {
    if (this.isInCooldown) {
      return false;
    }

    this.refill();
    
    if (this.tokens >= 1) {
      this.tokens -= 1;
      return true;
    }
    
    return false;
  }

  /**
   * Wait until a token becomes available
   */
  async acquire(): Promise<void> {
    while (!this.tryAcquire()) {
      // Calculate wait time until next token
      const waitTime = Math.ceil(1 / this.refillRate);
      await new Promise(resolve => setTimeout(resolve, Math.min(waitTime, 1000)));
    }
  }

  /**
   * Trigger rate limit cooldown
   */
  triggerCooldown(): void {
    this.isInCooldown = true;
    this.cooldownUntil = Date.now() + this.cooldownMs;
    console.log(`🔴 DEX: Rate limit cooldown triggered for ${this.cooldownMs}ms`);
  }

  /**
   * Get current status
   */
  getStatus(): { tokens: number; capacity: number; inCooldown: boolean } {
    this.refill();
    return {
      tokens: Math.floor(this.tokens),
      capacity: this.capacity,
      inCooldown: this.isInCooldown
    };
  }
}

/**
 * Production-Grade DEXScreener API Client
 * Features: Dual rate limiters, TTL cache with ETag, exponential backoff
 */
export class DexScreenerClient {
  private readonly baseUrl = 'https://api.dexscreener.com';
  private readonly cache = new Map<string, CacheEntry>();
  private readonly defaultTtl = 60000; // 60 seconds
  
  // Dual rate limiters as per DEXScreener API limits
  private readonly profilesLimiter: TokenBucket;
  private readonly defaultLimiter: TokenBucket;
  
  // Global backoff state
  private backoffMs = 800; // Start with 0.8s as per Python implementation
  private lastBackoffTime = 0;

  constructor() {
    // Profiles/boosts endpoints: 60 requests per minute with 15s cooldown on 429
    this.profilesLimiter = new TokenBucket(60, 60000, 15000);
    
    // Default endpoints: 300 requests per minute with 15s cooldown on 429  
    this.defaultLimiter = new TokenBucket(300, 60000, 15000);
    
    console.log('🚀 DEX: Client initialized with dual rate limiters');
    console.log('   📊 Profiles/Boosts: 60/min');
    console.log('   📈 Default: 300/min');
  }

  /**
   * Smart limiter selection based on endpoint
   */
  private pickLimiter(url: string): TokenBucket {
    if (url.includes('/token-profiles/') || url.includes('/token-boosts/')) {
      return this.profilesLimiter;
    }
    return this.defaultLimiter;
  }

  /**
   * Generate cache key for request
   */
  private getCacheKey(path: string, params?: Record<string, any>): string {
    const url = new URL(path, this.baseUrl);
    if (params) {
      Object.entries(params).forEach(([key, value]) => {
        url.searchParams.set(key, String(value));
      });
    }
    return url.toString();
  }

  /**
   * Check if cache entry is valid
   */
  private isCacheValid(entry: CacheEntry): boolean {
    return Date.now() - entry.timestamp < entry.ttl;
  }

  /**
   * Clean expired cache entries
   */
  private cleanCache(): void {
    const now = Date.now();
    for (const [key, entry] of Array.from(this.cache.entries())) {
      if (now - entry.timestamp > entry.ttl) {
        this.cache.delete(key);
      }
    }
  }

  /**
   * Sleep utility for backoff
   */
  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Exponential backoff calculation
   */
  private calculateBackoff(): number {
    const now = Date.now();
    
    // Reset backoff if enough time has passed
    if (now - this.lastBackoffTime > 60000) { // 1 minute
      this.backoffMs = 800;
    }
    
    this.lastBackoffTime = now;
    return this.backoffMs;
  }

  /**
   * Core API request method with all the production features
   */
  async dexGet(path: string, params?: Record<string, any>, maxRetries = 4): Promise<any> {
    const fullUrl = this.getCacheKey(path, params);
    const limiter = this.pickLimiter(fullUrl);
    
    // Clean cache periodically
    if (Math.random() < 0.1) { // 10% chance
      this.cleanCache();
    }

    // Check cache first
    const cacheEntry = this.cache.get(fullUrl);
    if (cacheEntry && this.isCacheValid(cacheEntry)) {
      console.log(`💾 DEX: Cache hit for ${path}`);
      return cacheEntry.data;
    }

    let lastError: Error | null = null;
    
    for (let attempt = 0; attempt < maxRetries; attempt++) {
      try {
        // Wait for rate limiter
        await limiter.acquire();
        
        const url = new URL(path, this.baseUrl);
        if (params) {
          Object.entries(params).forEach(([key, value]) => {
            url.searchParams.set(key, String(value));
          });
        }

        const headers: Record<string, string> = {
          'Accept': 'application/json',
          'User-Agent': 'TxSniper/2.0 (Production)',
        };

        // Add ETag for conditional requests
        if (cacheEntry?.etag) {
          headers['If-None-Match'] = cacheEntry.etag;
        }

        console.log(`🌐 DEX: ${attempt > 0 ? `Retry ${attempt} - ` : ''}Fetching ${path}`);

        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 20000); // 20s timeout

        const response = await fetch(url.toString(), {
          method: 'GET',
          headers,
          signal: controller.signal
        });

        clearTimeout(timeout);

        // Handle 304 Not Modified - return cached data
        if (response.status === 304 && cacheEntry) {
          console.log(`✅ DEX: 304 Not Modified for ${path} - using cache`);
          // Update cache timestamp but keep data
          cacheEntry.timestamp = Date.now();
          return cacheEntry.data;
        }

        // Handle rate limiting with exponential backoff
        if (response.status === 429) {
          const backoff = this.calculateBackoff();
          console.log(`🚦 DEX: Rate limited on attempt ${attempt + 1}, backing off ${backoff}ms`);
          
          // Trigger limiter cooldown
          limiter.triggerCooldown();
          
          if (attempt < maxRetries - 1) {
            await this.sleep(backoff);
            this.backoffMs *= 2; // Exponential backoff
            continue;
          } else {
            throw new Error(`Rate limited after ${maxRetries} attempts`);
          }
        }

        if (!response.ok) {
          throw new Error(`HTTP ${response.status}: ${response.statusText}`);
        }

        const data = await response.json();
        
        // Cache the response with ETag support
        const etag = response.headers.get('etag');
        this.cache.set(fullUrl, {
          data,
          etag: etag || undefined,
          timestamp: Date.now(),
          ttl: this.defaultTtl
        });

        // Reset backoff on success
        this.backoffMs = 800;
        
        console.log(`✅ DEX: Success for ${path}${etag ? ' (ETag: ' + etag.slice(0, 8) + '...)' : ''}`);
        return data;

      } catch (error) {
        lastError = error as Error;
        
        if (error instanceof Error && error.name === 'AbortError') {
          console.log(`⏰ DEX: Request timeout for ${path} on attempt ${attempt + 1}`);
        } else {
          console.log(`❌ DEX: Error on attempt ${attempt + 1} for ${path}: ${error}`);
        }

        // If this is not the last attempt, wait before retrying
        if (attempt < maxRetries - 1) {
          const retryDelay = Math.min(1000 * Math.pow(2, attempt), 8000); // Max 8s
          await this.sleep(retryDelay);
        }
      }
    }

    // All retries failed - return cached data if available as fallback
    if (cacheEntry) {
      console.log(`🔄 DEX: All retries failed, returning stale cache for ${path}`);
      return cacheEntry.data;
    }

    throw lastError || new Error(`Failed to fetch ${path} after ${maxRetries} attempts`);
  }

  /**
   * Search for tokens by name/symbol
   */
  async search(query: string, boosts = true): Promise<any[]> {
    try {
      const params: Record<string, any> = { q: query };
      if (boosts) {
        params.boosts = '1';
      }

      const response = await this.dexGet('/latest/dex/search/', params);
      return response?.pairs || [];
    } catch (error) {
      console.error(`❌ DEX: Search failed for "${query}":`, error);
      return [];
    }
  }

  /**
   * Get token information by address
   */
  async getToken(tokenAddress: string): Promise<any> {
    try {
      const response = await this.dexGet(`/latest/dex/tokens/${tokenAddress}`);
      return response?.pairs?.[0] || null;
    } catch (error) {
      console.error(`❌ DEX: Token fetch failed for ${tokenAddress}:`, error);
      return null;
    }
  }

  /**
   * Get multiple tokens by addresses
   */
  async getTokens(tokenAddresses: string[]): Promise<any[]> {
    try {
      const addressList = tokenAddresses.join(',');
      const response = await this.dexGet(`/latest/dex/tokens/${addressList}`);
      return response?.pairs || [];
    } catch (error) {
      console.error(`❌ DEX: Batch token fetch failed:`, error);
      return [];
    }
  }

  /**
   * Get pairs by DEX and chain
   */
  async getPairs(dex: string, chainId?: string): Promise<any[]> {
    try {
      const path = chainId ? `/latest/dex/${dex}/${chainId}` : `/latest/dex/${dex}`;
      const response = await this.dexGet(path);
      return response?.pairs || [];
    } catch (error) {
      console.error(`❌ DEX: Pairs fetch failed for ${dex}:`, error);
      return [];
    }
  }

  /**
   * Get rate limiter status for monitoring
   */
  getLimiterStatus(): { profiles: any; default: any; cacheSize: number } {
    return {
      profiles: this.profilesLimiter.getStatus(),
      default: this.defaultLimiter.getStatus(),
      cacheSize: this.cache.size
    };
  }

  /**
   * Clear cache manually
   */
  clearCache(): void {
    this.cache.clear();
    console.log('🗑️ DEX: Cache cleared');
  }

  /**
   * Health check
   */
  async healthCheck(): Promise<boolean> {
    try {
      // Test with a simple search that should always work
      await this.search('ETH', false);
      console.log('✅ DEX: Health check passed');
      return true;
    } catch (error) {
      console.error('❌ DEX: Health check failed:', error);
      return false;
    }
  }
}

// Export singleton instance
export const dexScreenerClient = new DexScreenerClient();