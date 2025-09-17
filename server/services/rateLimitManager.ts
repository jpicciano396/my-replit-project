import { Logger } from '../utils/logger';
import { RateLimitStats } from '../types/apiTypes';

export class RateLimitManager {
  private logger = new Logger('RateLimitManager');
  private requestCounts: Map<string, { count: number; windowStart: number }> = new Map();
  private lastRequests: Map<string, number> = new Map();
  private windowDuration = 300000; // 5 minutes in milliseconds

  // Legacy method for backward compatibility
  async throttleRequest(service: string = 'general', rateLimit?: number): Promise<void> {
    const limits: Record<string, number> = {
      dexscreener: 45,
      general: 30,
      blockchain: 10,
      rpc_logs: 5,
      event_processing: 20,
      metadata: 15,
      block_check: 10
    };

    const limit = rateLimit || limits[service] || limits.general;
    await this.throttleRequestWithLimit(service, limit);
  }

  async throttleRequestWithLimit(sourceName: string, rateLimit: number = 45): Promise<void> {
    const now = Date.now();
    const sourceData = this.requestCounts.get(sourceName) || { count: 0, windowStart: now };

    // Reset window if needed
    if (now - sourceData.windowStart >= this.windowDuration) {
      sourceData.count = 0;
      sourceData.windowStart = now;
    }

    // Check if we've hit the rate limit for the 5-minute window
    if (sourceData.count >= rateLimit) {
      const waitTime = this.windowDuration - (now - sourceData.windowStart);
      this.logger.warn(`⏳ Rate limit hit for ${sourceName}, waiting ${waitTime}ms`);
      await this.sleep(waitTime);
      
      // Reset after waiting
      sourceData.count = 0;
      sourceData.windowStart = Date.now();
    }

    // Increment count and update timestamps
    sourceData.count++;
    this.requestCounts.set(sourceName, sourceData);
    this.lastRequests.set(sourceName, now);

    // IMMEDIATE SNIPING MODE: Process tokens as they launch
    // Only minimal delay to avoid hitting rate limits too fast
    const lastRequest = this.lastRequests.get(sourceName) || 0;
    const timeSinceLastRequest = now - lastRequest;
    const minDelay = 2000; // 2 seconds minimum between requests
    
    if (timeSinceLastRequest < minDelay) {
      const waitTime = minDelay - timeSinceLastRequest;
      this.logger.debug(`⚡ Quick throttle: ${waitTime}ms for ${sourceName} (${sourceData.count}/${rateLimit})`);
      await this.sleep(waitTime);
    }
  }

  getStats(service?: string): any {
    if (service) {
      // Legacy single service stats
      const sourceData = this.requestCounts.get(service) || { count: 0, windowStart: Date.now() };
      return {
        service,
        recentRequests: sourceData.count,
        limit: 45,
        remaining: Math.max(0, 45 - sourceData.count)
      };
    }

    // New multi-source stats
    const stats: RateLimitStats = {};
    
    Array.from(this.requestCounts.entries()).forEach(([sourceName, data]) => {
      stats[sourceName] = {
        requestCount: data.count,
        lastRequest: this.lastRequests.get(sourceName) || 0,
        isThrottled: data.count >= 45 // Default rate limit
      };
    });

    return stats;
  }

  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  reset(sourceName?: string): void {
    if (sourceName) {
      this.requestCounts.delete(sourceName);
      this.lastRequests.delete(sourceName);
      this.logger.info(`🔄 Reset rate limit data for ${sourceName}`);
    } else {
      this.requestCounts.clear();
      this.lastRequests.clear();
      this.logger.info('🔄 Reset all rate limit data');
    }
  }
}