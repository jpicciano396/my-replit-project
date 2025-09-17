export interface TokenData {
  address: string;
  symbol: string;
  name: string;
  price: number;
  priceUSD: string;
  liquidity: number;
  liquidityUSD: string;
  volume24h: number;
  volumeUSD: string;
  unrealizedPnLPercent: number;  // CRITICAL: This was causing overflow at line 466
  priceChange24h: number;
  marketCap: number;
  [key: string]: any;
}

// Safe limits to prevent database overflow
const MAX_SAFE_PRICE = 1e15;           // $1 quadrillion max
const MAX_SAFE_PERCENT = 99999;        // 99,999% max (prevents line 466 overflow)
const MAX_SAFE_VOLUME = 1e18;          // Max volume/liquidity
const MIN_SAFE_VALUE = -99999;         // Minimum for negative values

export const clampNumber = (value: any, min: number, max: number): number => {
  const num = Number(value);
  
  // Handle all problematic values that cause database errors
  if (value === null || value === undefined || value === '' || 
      isNaN(num) || !isFinite(num) || num === Infinity || num === -Infinity) {
    return min;
  }
  
  return Math.max(min, Math.min(max, num));
};

export const sanitizeTokenData = (tokenData: Partial<TokenData>): TokenData => {
  try {
    const sanitized: TokenData = {
      // Basic required fields
      address: (tokenData.address || '').toLowerCase().trim(),
      symbol: (tokenData.symbol || 'UNKNOWN').substring(0, 20), // Limit length
      name: (tokenData.name || `Token ${tokenData.address?.substring(0, 8)}`).substring(0, 100),
      
      // Price fields - prevent overflow
      price: clampNumber(tokenData.price, 0, MAX_SAFE_PRICE),
      priceUSD: clampNumber(parseFloat(tokenData.priceUSD || '0'), 0, MAX_SAFE_PRICE).toString(),
      
      // Volume/Liquidity - prevent overflow
      liquidity: clampNumber(tokenData.liquidity, 0, MAX_SAFE_VOLUME),
      liquidityUSD: clampNumber(parseFloat(tokenData.liquidityUSD || '0'), 0, MAX_SAFE_VOLUME).toString(),
      volume24h: clampNumber(tokenData.volume24h, 0, MAX_SAFE_VOLUME),
      volumeUSD: clampNumber(parseFloat(tokenData.volumeUSD || '0'), 0, MAX_SAFE_VOLUME).toString(),
      
      // 🔥 CRITICAL FIX: Sanitize unrealizedPnLPercent (line 466 crash source)
      unrealizedPnLPercent: clampNumber(tokenData.unrealizedPnLPercent, MIN_SAFE_VALUE, MAX_SAFE_PERCENT),
      
      // Other percentage fields
      priceChange24h: clampNumber(tokenData.priceChange24h, MIN_SAFE_VALUE, MAX_SAFE_PERCENT),
      marketCap: clampNumber(tokenData.marketCap, 0, MAX_SAFE_VOLUME),
      
      // Safety metadata
      dataSanitized: true,
      sanitizedAt: Date.now()
    };

    // Validate address format
    if (!sanitized.address || !sanitized.address.match(/^0x[a-fA-F0-9]{40}$/)) {
      console.warn(`Invalid token address format: ${sanitized.address}`);
      sanitized.address = (sanitized.address || '').toLowerCase();
    }

    return sanitized;

  } catch (error) {
    console.error('🚨 Critical error sanitizing token data:', error);
    
    // Return ultra-safe fallback to prevent any crashes
    return {
      address: (tokenData.address || '').toLowerCase(),
      symbol: 'ERROR',
      name: 'Data Error',
      price: 0,
      priceUSD: '0',
      liquidity: 0,
      liquidityUSD: '0',
      volume24h: 0,
      volumeUSD: '0',
      unrealizedPnLPercent: 0,  // Safe fallback for line 466
      priceChange24h: 0,
      marketCap: 0,
      dataSanitized: true,
      error: error instanceof Error ? error.message : 'Unknown error'
    };
  }
};

// Database save wrapper with overflow protection
export const safeDatabaseSave = async (tokenData: Partial<TokenData>, saveFunction: (data: any) => Promise<void>): Promise<void> => {
  try {
    // Apply sanitization first
    const sanitized = sanitizeTokenData(tokenData);
    
    // Additional safety check for data size
    const serialized = JSON.stringify(sanitized);
    if (serialized.length > 50000) { // 50KB limit
      console.warn(`🚨 Token data too large (${serialized.length} bytes), using minimal data for: ${sanitized.address}`);
      
      const minimalData = {
        address: sanitized.address,
        symbol: sanitized.symbol,
        price: sanitized.price,
        unrealizedPnLPercent: 0, // Always safe
        dataSanitized: true,
        isMinimal: true
      };
      
      await saveFunction(minimalData);
      return;
    }
    
    await saveFunction(sanitized);
    console.log(`✅ Token data saved safely: ${sanitized.symbol} (${sanitized.address})`);
    
  } catch (error) {
    const err = error as any;
    // Handle specific database overflow errors
    if (err.message?.includes('overflow') || 
        err.message?.includes('too large') || 
        err.code === 'ER_DATA_TOO_LONG' ||
        err.code === '22003') {
      
      console.error(`🚨 Database overflow prevented for token: ${tokenData.address}`, err.message);
      
      // Save ultra-minimal safe data
      const emergencyData = {
        address: tokenData.address,
        symbol: (tokenData.symbol || 'OVERFLOW').substring(0, 10),
        price: 0,
        unrealizedPnLPercent: 0,
        error: 'Overflow prevented',
        isEmergencyData: true
      };
      
      try {
        await saveFunction(emergencyData);
      } catch (emergencyError) {
        console.error('🔥 Even emergency data save failed:', emergencyError);
      }
    } else {
      console.error('💥 Unexpected database error:', err);
      throw error;
    }
  }
};