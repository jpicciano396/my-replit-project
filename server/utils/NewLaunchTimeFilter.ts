// server/utils/NewLaunchTimeFilter.ts
export class NewLaunchTimeFilter {
  private static readonly MAX_AGE_HOURS = 48; // Only tokens younger than 48 hours
  private static readonly MIN_AGE_MINUTES = 0; // Accept tokens as fresh as 0 minutes - THESE ARE GOLD!

  public static isNewLaunch(token: any): boolean {
    const now = Date.now();
    
    // Get token creation time
    let createdAt = 0;
    
    if (token.pairCreatedAt) {
      createdAt = token.pairCreatedAt * 1000; // Convert to milliseconds
    } else if (token.createdAt) {
      createdAt = token.createdAt;
    } else {
      // 🔥 ACCEPT TOKENS WITHOUT CREATION TIME - treat as ultra-fresh potential launches
      console.log(`🔥 NO CREATION TIME: ${token.baseToken?.symbol || token.symbol} - treating as ULTRA-FRESH launch!`);
      return true; // Accept as potential new launch
    }

    const ageMs = now - createdAt;
    const ageHours = ageMs / (1000 * 60 * 60);
    const ageMinutes = ageMs / (1000 * 60);

    // Too old - reject tokens older than 48 hours
    if (ageHours > this.MAX_AGE_HOURS) {
      console.log(`🕒 TOO OLD: ${token.baseToken?.symbol} (${ageHours.toFixed(1)}h old) - rejecting`);
      return false;
    }

    // 🔥 ULTRA FRESH TOKENS (< 5 minutes) - HIGHEST PRIORITY
    if (ageMinutes < 5) {
      console.log(`🔥 ULTRA FRESH: ${token.baseToken?.symbol} (${ageMinutes.toFixed(1)}m old) - PRIORITY TARGET!`);
      return true;
    }

    // 🚀 FRESH TOKENS (5 minutes - 1 hour) - HIGH PRIORITY  
    if (ageHours < 1) {
      console.log(`🚀 FRESH: ${token.baseToken?.symbol} (${ageMinutes.toFixed(0)}m old) - HIGH PRIORITY`);
      return true;
    }

    // ✅ NEW TOKENS (1-48 hours) - VALID
    console.log(`✅ VALID: ${token.baseToken?.symbol} (${ageHours.toFixed(1)}h old)`);
    return true;
  }

  public static getPriorityLevel(ageMs: number): 'ULTRA' | 'HIGH' | 'MEDIUM' | 'LOW' {
    const ageMinutes = ageMs / (1000 * 60);
    const ageHours = ageMs / (1000 * 60 * 60);

    if (ageMinutes < 5) return 'ULTRA';      // 0-5 minutes = ULTRA priority
    if (ageHours < 1) return 'HIGH';        // 5 minutes - 1 hour = HIGH priority  
    if (ageHours < 6) return 'MEDIUM';      // 1-6 hours = MEDIUM priority
    return 'LOW';                           // 6-48 hours = LOW priority
  }

  public static formatAge(ageMs: number): string {
    const seconds = Math.floor(ageMs / 1000);
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);
    const days = Math.floor(hours / 24);
    
    if (days > 0) return `${days}d ${hours % 24}h`;
    if (hours > 0) return `${hours}h ${minutes % 60}m`;
    if (minutes > 0) return `${minutes}m`;
    return `${seconds}s`; // Show seconds for ultra-fresh tokens
  }
}