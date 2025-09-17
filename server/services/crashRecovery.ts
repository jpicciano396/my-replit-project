// services/crashRecovery.ts - Enhanced Crash Detection & Recovery
export class CrashRecoveryManager {
  private crashCount: number = 0;
  private lastCrash: number = 0;
  private isInSafeMode: boolean = false;
  private readonly MAX_CRASHES_PER_WINDOW = 2;
  private readonly CRASH_WINDOW_MS = 600000; // 10 minutes
  
  constructor() {
    console.log('🛡️ CrashRecoveryManager initialized');
  }

  async handleCrash(error: Error, context: string = 'unknown'): Promise<void> {
    this.crashCount++;
    this.lastCrash = Date.now();
    
    console.error(`🚨 CRASH #${this.crashCount} (${context}):`, error.message);
    
    // Check if it's an eth_getLogs related crash
    if (this.isEthGetLogsCrash(error)) {
      console.error('🔥 ETH_GETLOGS CRASH DETECTED:', error.message);
      await this.handleEthGetLogsCrash(error);
      return;
    }
    
    // Check for rate limiting crashes
    if (this.isRateLimitCrash(error)) {
      console.error('⏰ RATE LIMIT CRASH DETECTED:', error.message);
      await this.handleRateLimitCrash(error);
      return;
    }
    
    // Disable monitoring after repeated crashes
    if (this.shouldEnterSafeMode()) {
      console.log('🛡️ SAFETY MODE: Disabling all monitoring due to repeated crashes');
      await this.enterSafeMode();
    }
  }

  private isEthGetLogsCrash(error: Error): boolean {
    const message = error.message.toLowerCase();
    return message.includes('eth_getlogs') || 
           message.includes('method not found') || 
           message.includes('unavailable on our public api') ||
           message.includes('blastapi');
  }

  private isRateLimitCrash(error: Error): boolean {
    const message = error.message.toLowerCase();
    return message.includes('rate limit') ||
           message.includes('too many requests') ||
           message.includes('429') ||
           message.includes('quota exceeded');
  }

  private shouldEnterSafeMode(): boolean {
    const timeSinceLastCrash = Date.now() - this.lastCrash;
    return this.crashCount >= this.MAX_CRASHES_PER_WINDOW && 
           timeSinceLastCrash < this.CRASH_WINDOW_MS;
  }

  private async handleEthGetLogsCrash(error: Error): Promise<void> {
    console.log('🔧 IMMEDIATE FIX: Disabling blockchain monitoring to prevent eth_getLogs crashes');
    
    // Force disable monitoring
    process.env.ENABLE_TOKEN_MONITORING = 'false';
    process.env.MONITORING_MODE = 'safe_only';
    
    await this.enterSafeMode();
  }

  private async handleRateLimitCrash(error: Error): Promise<void> {
    console.log('⏰ RATE LIMIT FIX: Entering ultra-conservative mode');
    
    // Enable ultra-conservative settings
    process.env.MONITORING_MODE = 'ultra_conservative';
    process.env.MAX_MONITORING_CALLS_PER_HOUR = '5';
    process.env.MIN_DELAY_BETWEEN_CALLS = '720000'; // 12 minutes
    
    console.log('✅ Ultra-conservative rate limiting enabled');
  }

  private async enterSafeMode(): Promise<void> {
    this.isInSafeMode = true;
    
    console.log('🔒 ======================================');
    console.log('🔒 ENTERING SAFE MODE');
    console.log('🔒 ======================================');
    console.log('✅ Dashboard remains functional');
    console.log('✅ Existing data preserved');
    console.log('✅ Price updates continue (cached data)');
    console.log('✅ WebSocket connections maintained');
    console.log('❌ Real-time blockchain monitoring disabled');
    console.log('❌ New token detection paused');
    console.log('💡 Check logs and fix issues before re-enabling');
    console.log('🔒 ======================================');

    // Save safe state to prevent restart crashes
    await this.saveSafeState();
  }

  private async saveSafeState(): Promise<void> {
    try {
      // Write safe mode status to a file for persistence
      const fs = await import('fs/promises');
      const safeState = {
        isInSafeMode: true,
        lastCrash: this.lastCrash,
        crashCount: this.crashCount,
        timestamp: Date.now(),
        disabledFeatures: [
          'blockchain_monitoring',
          'new_token_detection',
          'eth_getLogs_calls'
        ]
      };
      
      await fs.writeFile('/tmp/safe_mode.json', JSON.stringify(safeState, null, 2));
      console.log('💾 Safe mode state saved to /tmp/safe_mode.json');
    } catch (error) {
      console.error('❌ Failed to save safe mode state:', error);
    }
  }

  async loadSafeState(): Promise<boolean> {
    try {
      const fs = await import('fs/promises');
      const data = await fs.readFile('/tmp/safe_mode.json', 'utf8');
      const safeState = JSON.parse(data);
      
      if (safeState.isInSafeMode) {
        this.isInSafeMode = true;
        console.log('🔒 RESUMING FROM SAFE MODE');
        console.log('⚠️  Monitoring remains disabled from previous crash');
        return true;
      }
    } catch (error) {
      // File doesn't exist or is corrupted, continue normally
    }
    return false;
  }

  getSafeMode(): boolean {
    return this.isInSafeMode;
  }

  reset(): void {
    this.crashCount = 0;
    this.lastCrash = 0;
    this.isInSafeMode = false;
    console.log('✅ CrashRecoveryManager reset');
  }

  getStatus(): object {
    return {
      crashCount: this.crashCount,
      lastCrash: this.lastCrash,
      isInSafeMode: this.isInSafeMode,
      timeSinceLastCrash: Date.now() - this.lastCrash
    };
  }
}