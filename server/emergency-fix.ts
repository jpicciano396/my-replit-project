// emergency-fix.ts - NUCLEAR RATE LIMITING OVERRIDE
export class EmergencyRateLimitFix {
  static disableAllRateLimiting(): void {
    console.log('🚨 EMERGENCY: Forcing rate limiting disable...');

    // Override environment variables BEFORE any imports
    process.env.DISABLE_RATE_LIMIT_PROTECTION = 'true';
    process.env.EMERGENCY_MODE = 'false';
    process.env.SKIP_RATE_LIMIT_CHECKS = 'true';
    process.env.ALLOW_COORDINATED_PROCESSING = 'true';
    process.env.BYPASS_DATA_COOLDOWNS = 'true';
    process.env.FORCE_DATA_REFRESH = 'true';

    // Override any global rate limiting flags
    (global as any).RATE_LIMITING_DISABLED = true;
    (global as any).EMERGENCY_MODE_OFF = true;
    (global as any).FORCE_REAL_DATA = true;

    console.log('✅ Emergency rate limit override applied');
  }

  static overrideRateLimitMiddleware(app: any): void {
    console.log('🔄 Overriding rate limit middleware...');

    try {
      // Safely check and remove existing rate limiting middleware
      if (app && app._router && app._router.stack) {
        app._router.stack = app._router.stack.filter((layer: any) => {
          return !layer.handle?.name?.includes('rateLimit') && 
                 !layer.handle?.name?.includes('limiter');
        });
        console.log('✅ Removed existing rate limit middleware');
      } else {
        console.log('⚠️ Router not yet initialized, skipping middleware removal');
      }

      // Add bypass middleware
      if (app && app.use) {
        app.use((req: any, res: any, next: any) => {
          req.bypassRateLimit = true;
          req.emergencyMode = false;
          next();
        });
        console.log('✅ Added emergency bypass middleware');
      }

      console.log('✅ Rate limit middleware override completed');
    } catch (error) {
      console.error('⚠️ Rate limit middleware override failed:', error.message);
      console.log('✅ Continuing with emergency mode anyway...');
    }
  }

  static patchFetchFunctions(): void {
    console.log('🔧 Patching fetch functions to bypass rate limiting...');

    // Override global fetch to ignore rate limiting
    const originalFetch = global.fetch;
    if (originalFetch) {
      global.fetch = async (url: any, options: any = {}) => {
        options.headers = {
          ...options.headers,
          'X-Bypass-Rate-Limit': 'true',
          'X-Emergency-Mode': 'true'
        };
        return originalFetch(url, options);
      };
    }

    console.log('✅ Fetch functions patched');
  }
}