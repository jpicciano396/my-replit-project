// services/emergencyDataOverride.ts - FORCE REAL DATA FLOW
export class EmergencyDataOverride {
  private static instance: EmergencyDataOverride;
  private realDataSources: string[] = ['dexscreener_direct', 'ethers_direct'];
  
  static getInstance(): EmergencyDataOverride {
    if (!this.instance) {
      this.instance = new EmergencyDataOverride();
    }
    return this.instance;
  }

  async forceRealTokenData(address: string, chain: string): Promise<any> {
    console.log(`🚨 EMERGENCY: Forcing real data for ${address} on ${chain}`);

    // Bypass all rate limiting and cooldowns
    const realData = await this.getRealDataDirect(address, chain);
    
    if (realData && realData.liquidityUsd > 0) {
      console.log(`✅ REAL DATA RETRIEVED: ${realData.symbol} - $${realData.liquidityUsd} liquidity`);
      return realData;
    }

    console.warn(`⚠️ No real data found for ${address}`);
    return null;
  }

  private async getRealDataDirect(address: string, chain: string): Promise<any> {
    try {
      // Direct DEXScreener API call with no rate limiting
      const chainParam = chain === 'ethereum' ? 'ethereum' : 'bsc';
      const url = `https://api.dexscreener.com/latest/dex/tokens/${address}`;
      
      console.log(`🔍 Direct API call: ${url}`);
      
      const response = await fetch(url, {
        headers: {
          'User-Agent': 'TX-Sniper-Emergency/1.0',
          'X-Emergency-Bypass': 'true'
        }
      });

      if (response.ok) {
        const data = await response.json();
        
        if (data.pairs && data.pairs.length > 0) {
          const pair = data.pairs[0];
          
          const tokenData = {
            address: address.toLowerCase(),
            symbol: pair.baseToken?.symbol || 'UNKNOWN',
            name: pair.baseToken?.name || 'Unknown Token',
            priceUsd: parseFloat(pair.priceUsd || '0'),
            liquidityUsd: parseFloat(pair.liquidity?.usd || '0'),
            volume24h: parseFloat(pair.volume?.h24 || '0'),
            marketCap: parseFloat(pair.fdv || '0'),
            chain: chainParam,
            dex: pair.dexId || 'unknown',
            dataSource: 'emergency_direct_api',
            hasRealData: true,
            fetchedAt: Date.now()
          };

          console.log(`✅ Direct data: ${tokenData.symbol} - $${tokenData.liquidityUsd} liquidity`);
          return tokenData;
        }
      }

      return null;
    } catch (error) {
      console.error(`❌ Direct API call failed: ${error.message}`);
      return null;
    }
  }

  // Override token processing to use real data
  async processTokenWithRealData(tokenAddress: string, chain: string): Promise<void> {
    const realData = await this.forceRealTokenData(tokenAddress, chain);
    
    if (realData) {
      console.log(`📡 Broadcasting REAL data: ${realData.symbol}`);
      
      // Emit to your system with real data
      // Replace with your actual event emitter
      // eventEmitter.emit('tokenWithRealData', realData);
    }
  }
}

export const emergencyDataOverride = EmergencyDataOverride.getInstance();