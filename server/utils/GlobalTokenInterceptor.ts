// server/utils/GlobalTokenInterceptor.ts
import { UltimateTokenFilter } from './UltimateTokenFilter';

export class GlobalTokenInterceptor {
  private static isActive = false;
  private static originalFetch: typeof fetch;

  public static activate(): void {
    if (this.isActive) return;
    this.isActive = true;

    console.log('🛡️ ACTIVATING GLOBAL TOKEN INTERCEPTOR');

    // Intercept all fetch requests
    this.interceptFetch();
    
    // Intercept process events
    this.interceptProcessEvents();

    console.log('✅ GLOBAL INTERCEPTOR ACTIVE - ALL TOKEN SOURCES MONITORED');
  }

  private static interceptFetch(): void {
    this.originalFetch = global.fetch;
    
    global.fetch = async (url: any, options?: any) => {
      const response = await this.originalFetch(url, options);
      const originalJson = response.json;
      
      response.json = async () => {
        const data = await originalJson.call(response);
        
        if (data && (data.pairs || data.tokens || Array.isArray(data))) {
          console.log(`🕵️ INTERCEPTED FETCH: ${url}`);
          
          if (data.pairs) {
            data.pairs = UltimateTokenFilter.filterTokens(data.pairs, `fetch:${url}`);
          }
          if (data.tokens) {
            data.tokens = UltimateTokenFilter.filterTokens(data.tokens, `fetch:${url}`);
          }
          if (Array.isArray(data)) {
            return UltimateTokenFilter.filterTokens(data, `fetch:${url}`);
          }
        }
        
        return data;
      };
      
      return response;
    };
  }

  private static interceptProcessEvents(): void {
    const originalEmit = process.emit;
    
    process.emit = function(event: any, ...args: any[]) {
      if (event === 'tokenData' || event === 'newToken' || event === 'demoData') {
        console.log(`🕵️ INTERCEPTED PROCESS EVENT: ${event}`);
        
        if (args[0] && Array.isArray(args[0])) {
          args[0] = UltimateTokenFilter.filterTokens(args[0], `process:${event}`);
        } else if (args[0] && typeof args[0] === 'object') {
          if (!UltimateTokenFilter.isAllowedToken(args[0], `process:${event}`)) {
            console.log('🚫 BLOCKED PROCESS EVENT');
            return originalEmit.call(this, event); // Return original call
          }
        }
      }
      
      return originalEmit.apply(this, [event, ...args]);
    };
  }

  public static deactivate(): void {
    if (!this.isActive) return;
    
    if (this.originalFetch) {
      global.fetch = this.originalFetch;
    }
    
    this.isActive = false;
    console.log('🛡️ GLOBAL INTERCEPTOR DEACTIVATED');
  }
}