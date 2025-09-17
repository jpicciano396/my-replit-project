export class RobustTimeFilter {
  public static isNewLaunch(token: any): boolean {
    const now = Date.now();
    
    // Get creation timestamp with multiple fallbacks
    let createdAt = this.extractTimestamp(token, now);
    
    // Fix corrupted timestamps
    createdAt = this.sanitizeTimestamp(createdAt, now, token);
    
    const ageMs = now - createdAt;
    const ageHours = ageMs / (1000 * 60 * 60);
    const ageMinutes = ageMs / (1000 * 60);

    // VERY RELAXED: Accept tokens up to 7 days old
    if (ageHours > 168) { // 7 days = 168 hours
      console.log(`🕒 TOO OLD: ${token.baseToken?.symbol} (${ageHours.toFixed(1)}h)`);
      return false;
    }

    // Log what we're accepting
    if (ageMinutes < 60) {
      console.log(`🔥 ACCEPTING: ${token.baseToken?.symbol} (${ageMinutes.toFixed(0)}m old)`);
    } else {
      console.log(`✅ ACCEPTING: ${token.baseToken?.symbol} (${ageHours.toFixed(1)}h old)`);  
    }

    return true;
  }

  private static extractTimestamp(token: any, now: number): number {
    // Try multiple timestamp fields
    if (token.pairCreatedAt && token.pairCreatedAt > 0) {
      return token.pairCreatedAt * 1000;
    }
    
    if (token.createdAt && token.createdAt > 0) {
      return token.createdAt;
    }
    
    if (token.timestamp && token.timestamp > 0) {
      return token.timestamp;
    }

    // NO TIMESTAMP: Default to 30 minutes ago (reasonable for fresh tokens)
    console.log(`⚡ NO TIMESTAMP: ${token.baseToken?.symbol} - assuming 30min old`);
    return now - (30 * 60 * 1000);
  }

  private static sanitizeTimestamp(timestamp: number, now: number, token: any): number {
    // Fix future timestamps
    if (timestamp > now) {
      console.log(`🔧 FUTURE TIMESTAMP: ${token.baseToken?.symbol} - fixing to now`);
      return now - (5 * 60 * 1000); // 5 minutes ago
    }

    // Fix extremely old timestamps (before 2020)
    const year2020 = new Date('2020-01-01').getTime();
    if (timestamp < year2020) {
      console.log(`🔧 ANCIENT TIMESTAMP: ${token.baseToken?.symbol} - fixing to 1h ago`);
      return now - (60 * 60 * 1000); // 1 hour ago
    }

    // Fix negative timestamps
    if (timestamp < 0) {
      console.log(`🔧 NEGATIVE TIMESTAMP: ${token.baseToken?.symbol} - fixing to 15min ago`);
      return now - (15 * 60 * 1000); // 15 minutes ago
    }

    return timestamp;
  }

  public static formatAge(ageMs: number): string {
    if (ageMs < 0) return 'LIVE';
    
    const minutes = Math.floor(ageMs / (1000 * 60));
    const hours = Math.floor(minutes / 60);
    const days = Math.floor(hours / 24);
    
    if (days > 0) return `${days}d ${hours % 24}h`;
    if (hours > 0) return `${hours}h ${minutes % 60}m`;
    return `${minutes}m`;
  }
}