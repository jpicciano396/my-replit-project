export class FlexibleTimeFilter {
  public static isNewLaunch(token: any): boolean {
    const now = Date.now();
    
    // Get creation timestamp - handle missing data gracefully
    let createdAt = 0;
    
    if (token.pairCreatedAt) {
      createdAt = token.pairCreatedAt * 1000;
    } else if (token.createdAt) {
      createdAt = token.createdAt;
    } else if (token.timestamp) {
      createdAt = token.timestamp;
    } else {
      // NO TIMESTAMP: Allow as potentially fresh, but limit age to 10 minutes
      console.log(`⚡ NO TIMESTAMP - Allowing as potentially fresh: ${token.baseToken?.symbol}`);
      createdAt = now - (10 * 60 * 1000); // Assume 10 minutes old
    }

    const ageMs = now - createdAt;
    const ageHours = ageMs / (1000 * 60 * 60);
    const ageMinutes = ageMs / (1000 * 60);

    // 🚫 REJECT CORRUPTED TIMESTAMPS (negative ages)
    if (ageMs < 0 || ageHours < 0) {
      console.log(`🚫 CORRUPTED TIMESTAMP: ${token.baseToken?.symbol} (${ageMinutes.toFixed(1)}m) - rejecting`);
      return false;
    }

    // Accept tokens up to 2 hours old (stricter filtering)
    if (ageHours > 2) {
      console.log(`🕒 TOO OLD: ${token.baseToken?.symbol} (${ageHours.toFixed(1)}h)`);
      return false;
    }

    // Prioritize ultra-fresh tokens
    if (ageMinutes < 5) {
      console.log(`🔥 ULTRA-FRESH: ${token.baseToken?.symbol} (${ageMinutes.toFixed(1)}m) - PRIORITY!`);
      return true;
    }

    if (ageMinutes < 60) {
      console.log(`🚀 FRESH: ${token.baseToken?.symbol} (${ageMinutes.toFixed(0)}m)`);
      return true;
    }

    console.log(`✅ VALID: ${token.baseToken?.symbol} (${ageHours.toFixed(1)}h)`);
    return true;
  }

  public static formatAge(ageMs: number): string {
    if (ageMs < 0) return 'LIVE'; // Handle negative ages
    
    const seconds = Math.floor(ageMs / 1000);
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);
    
    if (hours > 0) return `${hours}h ${minutes % 60}m`;
    if (minutes > 0) return `${minutes}m`;
    return `${seconds}s`;
  }
}