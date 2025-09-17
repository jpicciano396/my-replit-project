// services/newTokenAgeFilter.ts - SHOW ONLY GENUINELY NEW TOKENS
export class NewTokenAgeFilter {
  
  filterGenuinelyNewTokens(tokens: any[], maxAgeHours: number = 48): {
    newTokens: any[];
    oldTokens: any[];
    stats: any;
  } {
    const now = Date.now();
    const maxAgeMs = maxAgeHours * 60 * 60 * 1000;
    
    const newTokens: any[] = [];
    const oldTokens: any[] = [];
    const stats = {
      totalProcessed: tokens.length,
      genuinelyNew: 0,
      oldButUpdated: 0,
      noLaunchTime: 0,
      ageBreakdown: {
        '< 1 hour': 0,
        '1-6 hours': 0,
        '6-24 hours': 0,
        '1-7 days': 0,
        '> 7 days': 0,
        'unknown': 0
      }
    };

    for (const token of tokens) {
      const tokenWithAge = this.calculateTokenAge(token, now);
      
      // Only consider genuinely new if:
      // 1. Has real launch timestamp
      // 2. Launched within maxAgeHours
      // 3. Has real market data (not placeholder)
      if (tokenWithAge.hasRealLaunchTime && 
          tokenWithAge.ageHours >= 0 && 
          tokenWithAge.ageHours <= maxAgeHours &&
          this.hasRealMarketData(tokenWithAge)) {
        
        newTokens.push(tokenWithAge);
        stats.genuinelyNew++;
      } else {
        oldTokens.push(tokenWithAge);
        stats.oldButUpdated++;
      }

      // Update age breakdown stats
      this.updateAgeBreakdown(stats.ageBreakdown, tokenWithAge);
    }

    // Sort new tokens by launch time (newest first)
    newTokens.sort((a, b) => (b.launchTimestamp || 0) - (a.launchTimestamp || 0));
    
    console.log(`🎯 Token filtering complete:`, {
      totalTokens: tokens.length,
      genuinelyNew: newTokens.length,
      filteredOld: oldTokens.length,
      newTokensPercent: Math.round((newTokens.length / tokens.length) * 100) + '%'
    });

    return { newTokens, oldTokens, stats };
  }

  private calculateTokenAge(token: any, now: number): any {
    // Extract real launch timestamp from DEXScreener data
    let launchTimestamp = null;
    let hasRealLaunchTime = false;

    if (token.pairCreatedAt) {
      launchTimestamp = typeof token.pairCreatedAt === 'number' 
        ? token.pairCreatedAt 
        : new Date(token.pairCreatedAt).getTime();
      hasRealLaunchTime = true;
    } else if (token.launchTimestamp) {
      launchTimestamp = token.launchTimestamp;
      hasRealLaunchTime = true;
    }

    let ageHours = -1;
    let ageDescription = 'Unknown launch date';
    let isGenuinelyNew = false;

    if (launchTimestamp) {
      const ageMs = now - launchTimestamp;
      ageHours = ageMs / (1000 * 60 * 60);

      if (ageHours < 0) {
        ageDescription = 'Future launch time (error)';
      } else if (ageHours < 1) {
        const minutes = Math.round(ageMs / (1000 * 60));
        ageDescription = `${minutes} minute${minutes !== 1 ? 's' : ''} ago`;
        isGenuinelyNew = true;
      } else if (ageHours < 24) {
        ageDescription = `${Math.round(ageHours)} hour${Math.round(ageHours) !== 1 ? 's' : ''} ago`;
        isGenuinelyNew = ageHours < 48; // Consider new if < 48 hours
      } else {
        const days = Math.round(ageHours / 24);
        if (days < 30) {
          ageDescription = `${days} day${days !== 1 ? 's' : ''} ago`;
        } else if (days < 365) {
          const months = Math.round(days / 30);
          ageDescription = `${months} month${months !== 1 ? 's' : ''} ago`;
        } else {
          const years = Math.round(days / 365);
          ageDescription = `${years} year${years !== 1 ? 's' : ''} ago`;
        }
        isGenuinelyNew = false;
      }
    }

    return {
      ...token,
      launchTimestamp,
      hasRealLaunchTime,
      ageHours,
      ageDescription,
      isGenuinelyNew
    };
  }

  private hasRealMarketData(token: any): boolean {
    return token.hasRealPrice && 
           parseFloat(token.liquidityUSD || '0') > 0 &&
           token.liquidityUSD !== '1' &&
           token.liquidityUSD !== '2';
  }

  private updateAgeBreakdown(breakdown: any, token: any): void {
    if (!token.hasRealLaunchTime) {
      breakdown.unknown++;
    } else if (token.ageHours < 1) {
      breakdown['< 1 hour']++;
    } else if (token.ageHours < 6) {
      breakdown['1-6 hours']++;
    } else if (token.ageHours < 24) {
      breakdown['6-24 hours']++;
    } else if (token.ageHours < 168) { // 7 days
      breakdown['1-7 days']++;
    } else {
      breakdown['> 7 days']++;
    }
  }

  generateAgeReport(tokens: any[]): void {
    const { newTokens, oldTokens, stats } = this.filterGenuinelyNewTokens(tokens);
    
    console.log('\n📊 NEW TOKEN AGE REPORT:');
    console.log('========================');
    console.log(`Total Tokens Processed: ${stats.totalProcessed}`);
    console.log(`Genuinely New (< 48h): ${stats.genuinelyNew} (${Math.round((stats.genuinelyNew/stats.totalProcessed)*100)}%)`);
    console.log(`Old Tokens Getting Updates: ${stats.oldButUpdated} (${Math.round((stats.oldButUpdated/stats.totalProcessed)*100)}%)`);
    console.log('\nAge Breakdown:');
    
    Object.entries(stats.ageBreakdown).forEach(([range, count]) => {
      const percentage = Math.round(((count as number) / stats.totalProcessed) * 100);
      console.log(`  ${range}: ${count} (${percentage}%)`);
    });

    if (newTokens.length > 0) {
      console.log('\n🎯 Latest New Tokens:');
      newTokens.slice(0, 5).forEach(token => {
        console.log(`  ${token.symbol} - Launched ${token.ageDescription} - $${token.priceUSD} - ${token.dexId}`);
      });
    } else {
      console.log('\n⚠️ No genuinely new tokens found in the last 48 hours');
    }
  }
}

export const newTokenAgeFilter = new NewTokenAgeFilter();