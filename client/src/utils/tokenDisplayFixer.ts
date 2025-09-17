// utils/tokenDisplayFixer.ts - Safe Token Display Fix
export const safeTokenDisplay = (token: any) => {
  return {
    symbol: token?.symbol || token?.name || `TOKEN_${token?.address?.substring(2, 8)}` || 'UNKNOWN',
    name: token?.name || token?.symbol || `Token ${token?.address?.substring(2, 10)}...` || 'Unknown Token',
    price: parseFloat(token?.price || token?.currentPrice || '0') || 0,
    priceUSD: token?.priceUSD || token?.currentPrice || '0',
    liquidity: parseFloat(token?.liquidity || token?.liquidityUSD || '0') || 0,
    liquidityUSD: token?.liquidityUSD || '0',
    riskScore: token?.riskScore || 'N/A',
    riskLevel: token?.riskLevel || 'Unknown',
    potential: token?.potential || token?.potentialLevel || 'Low',
    volatility: token?.volatility || 'neutral',
    displayPrice: token?.displayPrice || `$${parseFloat(token?.price || token?.currentPrice || '0').toFixed(6)}`,
    displayLiquidity: token?.displayLiquidity || (parseFloat(token?.liquidityUSD || '0') > 0 
      ? `$${(parseFloat(token?.liquidityUSD || '0') / 1000).toFixed(1)}K` 
      : 'N/A'),
    address: token?.address || token?.dexAddress || '',
    volume24h: token?.volume24h || token?.volumeUSD || '0',
    marketCap: token?.marketCap || token?.marketCapUSD || '0'
  };
};

// Enhanced token display for lists
export const getTokenDisplayName = (token: any): string => {
  if (token?.symbol && !token.symbol.startsWith('TOKEN_')) {
    return token.symbol;
  }
  
  if (token?.name && !token.name.includes('Unknown Token')) {
    return token.name;
  }
  
  // Generate meaningful name from address
  const addr = token?.address || token?.dexAddress || '';
  if (addr) {
    return `TOKEN_${addr.substring(2, 8).toUpperCase()}`;
  }
  
  return 'UNKNOWN';
};

// Safe price formatting
export const formatTokenPrice = (price: any): string => {
  const numPrice = parseFloat(price || '0');
  
  if (numPrice === 0) return '$0.00';
  if (numPrice >= 1) return `$${numPrice.toFixed(2)}`;
  if (numPrice >= 0.01) return `$${numPrice.toFixed(4)}`;
  if (numPrice >= 0.000001) return `$${numPrice.toFixed(6)}`;
  
  // Scientific notation for very small numbers
  return `$${numPrice.toExponential(2)}`;
};

// Safe liquidity formatting
export const formatTokenLiquidity = (liquidity: any): string => {
  const numLiquidity = parseFloat(liquidity || '0');
  
  if (numLiquidity === 0) return 'N/A';
  if (numLiquidity >= 1000000) return `$${(numLiquidity / 1000000).toFixed(1)}M`;
  if (numLiquidity >= 1000) return `$${(numLiquidity / 1000).toFixed(1)}K`;
  
  return `$${numLiquidity.toFixed(2)}`;
};