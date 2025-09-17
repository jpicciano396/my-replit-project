/**
 * Rate Limiter for API calls
 * Ensures we don't exceed API rate limits
 */

export class RateLimiter {
  private queue: Array<() => Promise<any>> = [];
  private processing = false;
  private lastRequestTime = 0;
  private requestCount = 0;
  private windowStart = Date.now();

  constructor(
    private maxRequestsPerSecond: number,
    private maxRequestsPerMinute: number,
    private delayBetweenRequests: number = 100 // ms
  ) {}

  async execute<T>(fn: () => Promise<T>): Promise<T> {
    return new Promise((resolve, reject) => {
      this.queue.push(async () => {
        try {
          const result = await fn();
          resolve(result);
        } catch (error) {
          reject(error);
        }
      });

      if (!this.processing) {
        this.processQueue();
      }
    });
  }

  private async processQueue() {
    if (this.processing || this.queue.length === 0) return;
    
    this.processing = true;

    while (this.queue.length > 0) {
      // Check rate limits
      await this.enforceRateLimits();

      const task = this.queue.shift();
      if (task) {
        this.lastRequestTime = Date.now();
        this.requestCount++;
        await task();
      }
    }

    this.processing = false;
  }

  private async enforceRateLimits() {
    const now = Date.now();
    
    // Reset window if needed
    if (now - this.windowStart > 60000) {
      this.windowStart = now;
      this.requestCount = 0;
    }

    // Check per-minute limit
    if (this.requestCount >= this.maxRequestsPerMinute) {
      const waitTime = 60000 - (now - this.windowStart);
      console.log(`Rate limit reached, waiting ${waitTime}ms...`);
      await new Promise(resolve => setTimeout(resolve, waitTime));
      this.windowStart = Date.now();
      this.requestCount = 0;
    }

    // Check per-second limit and minimum delay
    const timeSinceLastRequest = now - this.lastRequestTime;
    const minDelay = Math.max(1000 / this.maxRequestsPerSecond, this.delayBetweenRequests);
    
    if (timeSinceLastRequest < minDelay) {
      await new Promise(resolve => setTimeout(resolve, minDelay - timeSinceLastRequest));
    }
  }
}

// Rate limiters for different APIs
export const dexScreenerLimiter = new RateLimiter(
  1,   // 1 request per second
  30,  // 30 requests per minute
  1000 // 1 second between requests
);

export const coinGeckoLimiter = new RateLimiter(
  10,  // 10 requests per second (free tier)
  50,  // 50 requests per minute
  100  // 100ms between requests
);

export const priceUpdateLimiter = new RateLimiter(
  2,   // 2 requests per second
  60,  // 60 requests per minute
  500  // 500ms between requests
);