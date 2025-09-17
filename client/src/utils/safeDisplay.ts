// utils/safeDisplay.ts - Fix Unknown Token Display
export const safeDisplay = (value: any, fallback: string | number): string | number => {
  if (value === undefined || value === null || value === '') {
    return fallback;
  }
  return value;
};

export const formatTokenDisplay = (token: any) => {
  return {
    symbol: safeDisplay(token?.symbol, 'UNKNOWN') as string,
    name: safeDisplay(token?.name, `Token ${token?.address?.substring(2, 8)}`) as string,
    price: parseFloat(safeDisplay(token?.currentPrice || token?.price, 0) as string) || 0,
    priceUSD: safeDisplay(token?.priceUSD || token?.currentPrice || token?.price, '0') as string,
    liquidity: parseFloat(safeDisplay(token?.liquidityUSD || token?.liquidity, 0) as string) || 0,
    liquidityUSD: safeDisplay(token?.liquidityUSD, '0') as string,
    displayPrice: safeDisplay(token?.displayPrice, `$${parseFloat(token?.currentPrice || '0').toFixed(6)}`) as string,
    displayLiquidity: safeDisplay(token?.displayLiquidity, 'N/A') as string,
    displayChange: safeDisplay(token?.displayChange, '0.0%') as string,
    riskScore: safeDisplay(token?.riskScore, 'N/A') as string,
    potential: safeDisplay(token?.potential || token?.potentialLevel, 'Medium') as string,
    volatility: safeDisplay(token?.volatility, 'neutral') as string,
    address: token?.address || '',
    volume24hUSD: safeDisplay(token?.volume24hUSD || token?.volumeUSD, '0') as string,
    marketCapUSD: safeDisplay(token?.marketCapUSD || token?.marketCap, '0') as string,
  };
};

export const formatLiquidity = (liquidity: number): string => {
  if (liquidity === 0 || isNaN(liquidity)) return 'N/A';
  if (liquidity < 1000) return `$${liquidity.toFixed(0)}`;
  if (liquidity < 1000000) return `$${(liquidity / 1000).toFixed(1)}K`;
  return `$${(liquidity / 1000000).toFixed(1)}M`;
};

export const formatPrice = (price: number): string => {
  if (price === 0 || isNaN(price)) return '$0.000000';
  if (price < 0.000001) return `$${price.toExponential(2)}`;
  if (price >= 1) return `$${price.toFixed(4)}`;
  return `$${price.toFixed(6)}`;
};

export const getTokenDisplayName = (token: any): string => {
  const safeToken = formatTokenDisplay(token);
  
  // Prioritize name field first for better token identification
  if (safeToken.name && !safeToken.name.includes('Token ') && !safeToken.name.includes('Unknown')) {
    return safeToken.name;
  }
  
  // Fall back to symbol if name is not meaningful
  if (safeToken.symbol && !safeToken.symbol.startsWith('TOKEN_') && safeToken.symbol !== 'UNKNOWN') {
    return safeToken.symbol;
  }
  
  // Generate meaningful name from address
  const addr = token?.address || '';
  if (addr) {
    return `TOKEN_${addr.substring(2, 8).toUpperCase()}`;
  }
  
  return 'UNKNOWN';
};

export const getTokenDisplaySymbol = (token: any): string => {
  const safeToken = formatTokenDisplay(token);
  
  // Check if we have a meaningful symbol (not generated TOKEN_ prefix)
  if (safeToken.symbol && !safeToken.symbol.startsWith('TOKEN_') && safeToken.symbol !== 'UNKNOWN') {
    return safeToken.symbol;
  }
  
  if (safeToken.name && !safeToken.name.includes('Token ') && !safeToken.name.includes('Unknown')) {
    return safeToken.name.slice(0, 6);
  }
  
  // Generate meaningful symbol from address
  const addr = token?.address || '';
  if (addr) {
    return `TKN_${addr.substring(2, 5).toUpperCase()}`;
  }
  
  return 'UNK';
};