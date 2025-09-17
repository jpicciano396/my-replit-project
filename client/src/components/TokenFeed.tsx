import { Token } from "@shared/schema";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useEffect, useState, useCallback } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Star, DollarSign } from "lucide-react";
import { safeGet, safeProp, safeNumber } from "@/utils/dataHelpers";
import { formatTokenDisplay, formatLiquidity, formatPrice, getTokenDisplayName, getTokenDisplaySymbol } from "@/utils/safeDisplay";

// ✅ ENHANCED safe token display helpers using new safe display utilities
function getSafeTokenName(token: Token): string {
  return getTokenDisplayName(token);
}

function getSafeTokenSymbol(token: Token): string {
  return getTokenDisplaySymbol(token);
}

function getSafeTokenPrice(token: Token): string {
  const safeToken = formatTokenDisplay(token);
  return formatPrice(safeToken.price);
}

function getSafeTokenLiquidity(token: Token): string {
  const safeToken = formatTokenDisplay(token);
  return formatLiquidity(safeToken.liquidity);
}

function getSafeTokenChange(token: Token): { value: number; display: string; color: string } {
  const safeToken = formatTokenDisplay(token);
  const change = safeNumber(token?.priceChange24h, 0);
  const display = safeToken.displayChange;
  const color = change >= 0 ? 'text-green-400' : 'text-red-400';
  return { value: change, display, color };
}

interface TokenFeedProps {
  tokens: Token[];
  isLoading: boolean;
  onTokenSelect?: (token: Token) => void;
  selectedToken?: Token;
}

// Save Button Component
function SaveButton({ token }: { token: Token }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  
  const { data: isSaved = false } = useQuery({
    queryKey: ['/api/saved-coins', token.address, 'status'],
    queryFn: async () => {
      const response = await fetch(`/api/saved-coins/${token.address}/status`);
      const data = await response.json();
      return data.isSaved;
    }
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (isSaved) {
        const response = await apiRequest('DELETE', `/api/saved-coins/${token.address}`);
        return response.json();
      } else {
        const response = await apiRequest('POST', `/api/saved-coins/${token.address}`, { token });
        return response.json();
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/saved-coins'] });
      queryClient.invalidateQueries({ queryKey: ['/api/saved-coins', token.address, 'status'] });
      toast({
        title: isSaved ? "Token unsaved" : "Token saved",
        description: isSaved ? `${getSafeTokenSymbol(token)} removed from saved coins` : `${getSafeTokenSymbol(token)} saved to your list`,
      });
    },
    onError: () => {
      toast({
        title: "Error",
        description: "Failed to save token",
        variant: "destructive",
      });
    }
  });

  return (
    <Button
      size="sm"
      variant={isSaved ? "default" : "outline"}
      className="w-full h-6 text-xs"
      data-testid={`button-save-${token.symbol}`}
      onClick={(e) => {
        e.stopPropagation();
        saveMutation.mutate();
      }}
      disabled={saveMutation.isPending}
    >
      <Star className={`h-3 w-3 ${isSaved ? 'fill-current' : ''}`} />
    </Button>
  );
}

export default function TokenFeed({ tokens, isLoading, onTokenSelect, selectedToken }: TokenFeedProps) {
  const [newTokenIds, setNewTokenIds] = useState<Set<string>>(new Set());
  const [previousTokenCount, setPreviousTokenCount] = useState(0);
  const [filteredTokens, setFilteredTokens] = useState<Token[]>([]);
  
  // Paper trading state
  const [selectedPaperAccount, setSelectedPaperAccount] = useState<string>(() => {
    return localStorage.getItem('selectedPaperAccount') || '';
  });
  const [showTradeDialog, setShowTradeDialog] = useState(false);
  const [tradeToken, setTradeToken] = useState<Token | null>(null);
  const [tradeType, setTradeType] = useState<'buy' | 'sell'>('buy');
  const [tradeAmount, setTradeAmount] = useState("");
  const { toast } = useToast();
  const queryClient = useQueryClient();

  // Listen for localStorage changes to sync paper account selection
  useEffect(() => {
    const handleStorageChange = () => {
      const stored = localStorage.getItem('selectedPaperAccount') || '';
      console.log('🔄 Storage changed - selectedPaperAccount:', stored);
      setSelectedPaperAccount(stored);
    };
    window.addEventListener('storage', handleStorageChange);
    return () => window.removeEventListener('storage', handleStorageChange);
  }, []);

  // Debug log current state
  useEffect(() => {
    console.log('🔍 Current selectedPaperAccount state:', selectedPaperAccount);
    console.log('🔍 localStorage value:', localStorage.getItem('selectedPaperAccount'));
  }, [selectedPaperAccount]);

  // Fetch paper trading accounts
  const { data: paperAccounts = [] } = useQuery({
    queryKey: ['/api/paper-trading/accounts'],
    queryFn: async () => {
      const response = await fetch('/api/paper-trading/accounts');
      return response.json();
    }
  });

  // Trade mutation
  const tradeMutation = useMutation({
    mutationFn: async (data: { 
      accountId: string; 
      tokenAddress: string; 
      type: 'buy' | 'sell'; 
      amount: string; 
    }) => {
      const response = await apiRequest('POST', '/api/paper-trading/trade', data);
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/paper-trading/portfolio', selectedPaperAccount] });
      queryClient.invalidateQueries({ queryKey: ['/api/paper-trading/accounts'] });
      setShowTradeDialog(false);
      setTradeAmount("");
      toast({
        title: "Trade Executed",
        description: `${tradeType.toUpperCase()} order for ${getSafeTokenSymbol(tradeToken as Token)} completed successfully`,
      });
    },
    onError: (error: any) => {
      toast({
        title: "Trade Failed",
        description: error.message || "Failed to execute trade",
        variant: "destructive",
      });
    },
  });

  const handleTrade = () => {
    if (selectedPaperAccount && tradeToken && tradeAmount) {
      tradeMutation.mutate({
        accountId: selectedPaperAccount,
        tokenAddress: tradeToken.address,
        type: tradeType,
        amount: tradeAmount,
      });
    }
  };

  const openTradeDialog = (token: Token, type: 'buy' | 'sell') => {
    setTradeToken(token);
    setTradeType(type);
    setShowTradeDialog(true);
  };

  // Enhanced token validation before display
  const validateTokenData = useCallback((token: Token) => {
    // Fix: Use correct field names from actual token data structure
    // Token data has: liquidity (number), price (number), volume24h (number)
    const liquidityValue = token.liquidity || 0; // Use direct number field
    const priceValue = token.price || 0; // Use direct number field  
    const volumeValue = token.volume24h || 0; // Use direct number field
    
    // Very permissive validation for memecoin sniper
    if (liquidityValue <= 0) {
      return { valid: false, reason: 'No liquidity' };
    }
    
    if (priceValue <= 0) {
      return { valid: false, reason: 'Invalid price' };
    }
    
    // Accept all tokens with any liquidity and price - no volume restriction
    return { valid: true, reason: null };
  }, []);

  // Apply data quality filters and monitoring
  useEffect(() => {
    console.log('🔍 TokenFeed - Raw tokens received:', tokens.length);
    if (tokens.length > 0) {
      console.log('First token details:', tokens[0]);
    }
    
    // Filter by allowed chains first (only Ethereum and BSC)
    const allowedChains = ['ethereum', 'bsc'];
    const chainFilteredTokens = tokens.filter(token => {
      const chain = token.chain?.toLowerCase();
      return allowedChains.includes(chain);
    });
    
    // Only display tokens that pass validation AND chain filtering
    const validTokens = chainFilteredTokens.filter(token => validateTokenData(token).valid);
    const invalidTokens = tokens.filter(token => !validateTokenData(token).valid);
    
    // Data quality monitoring
    const dataQuality = {
      tokensWithPrice: tokens.filter(t => parseFloat(t.currentPrice) > 0).length,
      tokensWithLiquidity: tokens.filter(t => parseFloat(t.liquidityUSD) > 0).length,
      dataCompleteness: tokens.length > 0 ? (validTokens.length / tokens.length) * 100 : 0
    };
    
    console.log('📊 Data Quality Check:', {
      total: tokens.length,
      chainFiltered: chainFilteredTokens.length,
      valid: validTokens.length,
      invalid: invalidTokens.length,
      completeness: `${dataQuality.dataCompleteness.toFixed(1)}%`,
      withPrice: dataQuality.tokensWithPrice,
      withLiquidity: dataQuality.tokensWithLiquidity
    });
    
    console.log(`⛓️ CHAIN FILTER - Showing ${chainFilteredTokens.length}/${tokens.length} tokens from ETH/BSC chains`);
    
    // Alert if data quality drops below 70%
    if (dataQuality.dataCompleteness < 70 && tokens.length > 0) {
      console.warn('⚠️ Data quality issue detected:', dataQuality.dataCompleteness + '%');
      toast({
        title: "⚠️ Data Quality Alert",
        description: `Only ${dataQuality.dataCompleteness.toFixed(1)}% of tokens have complete data`,
        variant: "destructive",
      });
    }
    
    if (invalidTokens.length > 0) {
      console.log('❌ Filtered out tokens:', invalidTokens.map(t => ({
        symbol: t.symbol,
        reason: validateTokenData(t).reason,
        price: t.currentPrice,
        liquidity: t.liquidityUSD,
        volume: t.volume24hUSD
      })));
    }
    
    console.log(`✅ QUALITY FILTERS - Showing ${validTokens.length}/${tokens.length} valid tokens`);
    setFilteredTokens(validTokens);
  }, [tokens, validateTokenData, toast]);

  // Track new tokens for highlight animation
  useEffect(() => {
    if (filteredTokens.length > previousTokenCount) {
      const newTokens = filteredTokens.slice(0, filteredTokens.length - previousTokenCount);
      const newIds = new Set(newTokens.map(t => t.id));
      setNewTokenIds(newIds);
      
      // Remove highlight after animation completes
      setTimeout(() => {
        setNewTokenIds(new Set());
      }, 3000);
    }
    setPreviousTokenCount(filteredTokens.length);
  }, [filteredTokens.length, previousTokenCount]);
  const formatPrice = (price: string) => {
    // Handle zero case
    if (!price || price === "0") return "$0";
    
    const num = parseFloat(price);
    if (num === 0) return "$0";
    
    // For very small numbers, convert to proper decimal format
    if (num < 0.000001) {
      // Convert scientific notation to decimal with full precision
      return `$${num.toFixed(20).replace(/\.?0+$/, '')}`;
    }
    
    // For larger numbers, format normally
    return `$${num.toFixed(8)}`;
  };

  const formatCurrency = (amount: string) => {
    const num = parseFloat(amount);
    if (num >= 1000000) return `$${(num / 1000000).toFixed(1)}M`;
    if (num >= 1000) return `$${(num / 1000).toFixed(1)}K`;
    return `$${num.toFixed(0)}`;
  };

  const getRiskColor = (score: number) => {
    if (score <= 30) return 'text-chart-1';
    if (score <= 60) return 'text-chart-2';
    return 'text-destructive';
  };

  const getRiskLabel = (score: number) => {
    if (score <= 30) return 'Low';
    if (score <= 60) return 'Med';
    return 'High';
  };

  const getPotentialStars = (score: number) => {
    const fullStars = Math.floor(score / 20);
    return Array.from({ length: 5 }, (_, i) => (
      <i
        key={i}
        className={`fas fa-star text-xs ${
          i < fullStars ? 'text-accent' : 'text-muted-foreground'
        }`}
      />
    ));
  };

  const getPotentialLabel = (score: number) => {
    if (score >= 80) return 'Excellent';
    if (score >= 60) return 'High';
    if (score >= 40) return 'Medium';
    if (score >= 20) return 'Low';
    return 'Very Low';
  };

  const getTokenEmoji = (name: string) => {
    if (name.toLowerCase().includes('rocket')) return '🚀';
    if (name.toLowerCase().includes('moon')) return '🌙';
    if (name.toLowerCase().includes('diamond')) return '💎';
    if (name.toLowerCase().includes('safe')) return '⚠️';
    if (name.toLowerCase().includes('dog') || name.toLowerCase().includes('shib')) return '🐕';
    return '🪙';
  };

  if (isLoading) {
    return (
      <Card className="bg-card rounded-lg card-glow overflow-hidden">
        <div className="p-4 border-b border-border">
          <h3 className="text-lg font-semibold">New Token Launches</h3>
        </div>
        <div className="p-4 space-y-4">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="space-y-2">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-4 w-2/3" />
            </div>
          ))}
        </div>
      </Card>
    );
  }

  return (
    <Card className="bg-card rounded-lg card-glow overflow-hidden h-full flex flex-col">
      <div className="p-4 border-b border-border">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center space-x-3">
            <h3 className="text-lg font-semibold">New Token Launches</h3>
            <div className="flex items-center space-x-2 streaming-indicator">
              <div className="w-2 h-2 bg-green-500 rounded-full"></div>
              <span className="text-xs font-medium text-green-500">LIVE</span>
            </div>
          </div>
          <div className="flex items-center space-x-4">
            {(paperAccounts?.length || 0) > 0 && (
              <div className="flex items-center space-x-2">
                <DollarSign className="h-4 w-4 text-muted-foreground" />
                <select
                  value={selectedPaperAccount}
                  onChange={(e) => {
                    const value = e.target.value;
                    console.log('📋 Paper account selection changed:', value);
                    setSelectedPaperAccount(value);
                    localStorage.setItem('selectedPaperAccount', value);
                    // Force trigger custom event to sync across components
                    window.dispatchEvent(new StorageEvent('storage', {
                      key: 'selectedPaperAccount',
                      newValue: value,
                      oldValue: selectedPaperAccount
                    }));
                  }}
                  className="bg-card border border-border rounded px-2 py-1 text-sm min-w-[150px]"
                >
                  <option value="">Real Trading</option>
                  {(paperAccounts || []).map((account: any) => (
                    <option key={account.id} value={account.id}>
                      {account.name} (${parseFloat(account.currentBalance).toFixed(0)})
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="flex items-center space-x-2">
              <span className="text-xs text-muted-foreground">
                {tokens.length} total • {filteredTokens.length} shown
              </span>
              <div className="w-2 h-2 bg-chart-1 rounded-full animate-pulse"></div>
            </div>
          </div>
        </div>
      </div>
      
      <div className="flex-1 overflow-auto">
        {/* Table Header */}
        <div className="grid grid-cols-10 gap-2 p-4 text-xs font-medium text-muted-foreground border-b border-border sticky top-0 bg-card">
          <div className="col-span-3">Token & Contract</div>
          <div className="col-span-2">Liquidity</div>
          <div className="col-span-1">Volatility</div>
          <div className="col-span-2">Risk Score</div>
          <div className="col-span-1">Potential</div>
          <div className="col-span-1">Actions</div>
        </div>
        
        {/* Token Rows */}
        {filteredTokens.length === 0 ? (
          <div className="flex items-center justify-center py-20">
            <div className="text-center text-muted-foreground">
              <i className="fas fa-search text-4xl mb-4"></i>
              <p className="text-lg">Scanning for new tokens...</p>
              <p className="text-sm">New launches will appear here in real-time</p>
            </div>
          </div>
        ) : (
          filteredTokens.map((token, index) => (
            <div 
              key={token.id} 
              className={`grid grid-cols-10 gap-2 p-4 hover-row border-b border-border/50 cursor-pointer transition-colors ${
                newTokenIds.has(token.id) ? 'new-token-highlight' : ''
              } ${selectedToken?.id === token.id ? 'bg-accent/10 border-accent/50' : 'hover:bg-muted/20'}`}
              data-testid={`token-row-${index}`}
              onClick={() => onTokenSelect?.(token)}
            >
              <div className="col-span-3">
                <div className="flex items-center space-x-3">
                  <div className="w-8 h-8 bg-gradient-to-r from-accent to-primary rounded-full flex items-center justify-center flex-shrink-0">
                    <span className="text-xs font-bold text-background">
                      {getTokenEmoji(getSafeTokenName(token))}
                    </span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-medium text-sm" data-testid={`token-name-${index}`}>
                      {getSafeTokenName(token)}
                    </div>
                    {/* Enhanced price display with loading states */}
                    <div className="crypto-mono font-medium text-sm text-primary" data-testid={`token-price-${index}`}>
                      {!token.price || token.price === 0 ? (
                        <span className="text-muted-foreground animate-pulse">Price discovering...</span>
                      ) : (
                        formatPrice(token.price)
                      )}
                    </div>
                    <div className="text-xs text-muted-foreground crypto-mono">
                      {getSafeTokenSymbol(token)}
                    </div>
                    <div 
                      className="text-xs text-primary crypto-mono font-medium break-all cursor-pointer hover:text-accent transition-colors" 
                      data-testid={`token-address-${index}`}
                      onClick={() => navigator.clipboard.writeText(token.address)}
                      title="Click to copy contract address"
                    >
                      {token.address}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {new Date(token.discoveredAt!).toLocaleTimeString()}
                    </div>
                  </div>
                </div>
              </div>
              
              <div className="col-span-2">
                {/* Enhanced liquidity display with loading states */}
                <div className="crypto-mono text-sm" data-testid={`token-liquidity-${index}`}>
                  {!token.liquidity || token.liquidity === 0 ? (
                    <span className="text-muted-foreground animate-pulse">Awaiting liquidity...</span>
                  ) : (
                    formatCurrency(token.liquidity)
                  )}
                </div>
                <div className="text-xs text-muted-foreground">
                  {(token.network || 'ETH').toUpperCase()}/{getSafeTokenSymbol(token)}
                </div>
              </div>
              
              <div className="col-span-1">
                <div className="text-sm font-medium" data-testid={`token-volatility-${index}`}>
                  {/* Enhanced volatility display with better data extraction */}
                  {(() => {
                    if (token.metadata && typeof token.metadata === 'object' && 'volatility_1h' in token.metadata && token.metadata.volatility_1h !== undefined && token.metadata.volatility_1h !== null) {
                      return `${Number(token.metadata.volatility_1h).toFixed(1)}%`;
                    }
                    if (token.metadata && typeof token.metadata === 'object' && 'enhanced' in token.metadata && token.metadata.enhanced && typeof token.metadata.enhanced === 'object' && 'volatility_1h' in token.metadata.enhanced) {
                      return `${Number(token.metadata.enhanced.volatility_1h).toFixed(1)}%`;
                    }
                    if (token.priceChange24h) {
                      return `${Math.abs(parseFloat(token.priceChange24h)).toFixed(1)}%`;
                    }
                    return <span className="text-xs text-muted-foreground">--</span>;
                  })()}
                </div>
                <div className="text-xs text-muted-foreground">
                  {(() => {
                    if (token.metadata && typeof token.metadata === 'object' && 'trend' in token.metadata) {
                      return String(token.metadata.trend);
                    }
                    if (token.metadata && typeof token.metadata === 'object' && 'enhanced' in token.metadata && token.metadata.enhanced && typeof token.metadata.enhanced === 'object' && 'trend' in token.metadata.enhanced) {
                      return String(token.metadata.enhanced.trend);
                    }
                    return 'neutral';
                  })()}
                </div>
              </div>
              
              <div className="col-span-2">
                <div className="flex items-center space-x-2">
                  <div className="w-12 bg-muted rounded-full h-2">
                    <div 
                      className={`h-2 rounded-full ${
                        token.riskScore <= 30 ? 'bg-chart-1' :
                        token.riskScore <= 60 ? 'bg-chart-2' :
                        'bg-destructive'
                      }`}
                      style={{ width: `${Math.min(100, token.riskScore)}%` }}
                    ></div>
                  </div>
                  <span className={`text-xs ${getRiskColor(token.riskScore)}`}>
                    {getRiskLabel(token.riskScore)}
                  </span>
                </div>
              </div>
              
              <div className="col-span-1">
                <div className="flex flex-col items-center">
                  <div className="flex space-x-1 mb-1">
                    {getPotentialStars(token.potentialScore)}
                  </div>
                  <div className={`text-xs font-medium ${
                    token.potentialScore >= 70 ? 'text-accent' :
                    token.potentialScore >= 40 ? 'text-chart-2' :
                    'text-destructive'
                  }`}>
                    {getPotentialLabel(token.potentialScore)}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {token.potentialScore}%
                  </div>
                </div>
              </div>
              
              <div className="col-span-1">
                <div className="flex flex-col space-y-1">
                  <SaveButton token={token} />
                  <Button 
                    size="sm" 
                    className="w-12 h-6 text-xs bg-green-600 hover:bg-green-700 text-white font-bold rounded-sm px-1"
                    data-testid={`button-buy-${index}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      console.log('🚀 Buy clicked - opening DEX for real trading');
                      
                      // Generate DEX URL for buying (token as output currency)
                      const dexUrl = (token.network || 'ethereum') === 'ethereum' 
                        ? `https://app.uniswap.org/#/swap?outputCurrency=${token.address}`
                        : `https://pancakeswap.finance/swap?outputCurrency=${token.address}`;
                      
                      console.log('🔗 Opening DEX URL:', dexUrl);
                      window.open(dexUrl, '_blank');
                    }}
                  >
                    🚀 BUY
                  </Button>
                  <Button 
                    size="sm" 
                    className="w-12 h-6 text-xs bg-red-600 hover:bg-red-700 text-white font-bold rounded-sm px-1"
                    data-testid={`button-sell-${index}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      console.log('💰 Sell clicked - opening DEX for real trading');
                      
                      // Generate DEX URL for selling (token as input currency)
                      const dexUrl = (token.network || 'ethereum') === 'ethereum' 
                        ? `https://app.uniswap.org/#/swap?inputCurrency=${token.address}`
                        : `https://pancakeswap.finance/swap?inputCurrency=${token.address}`;
                      
                      console.log('🔗 Opening DEX URL:', dexUrl);
                      window.open(dexUrl, '_blank');
                    }}
                  >
                    💰 SELL
                  </Button>
                  <Button 
                    size="sm" 
                    variant="destructive"
                    className="w-12 h-6 text-xs bg-orange-600 hover:bg-orange-700 text-white font-bold rounded-sm px-1"
                    data-testid={`button-exit-all-${index}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      console.log('🚨 Exit clicked - opening DEX for real trading');
                      
                      // Generate DEX URL for selling/exiting (token as input currency)
                      const dexUrl = (token.network || 'ethereum') === 'ethereum' 
                        ? `https://app.uniswap.org/#/swap?inputCurrency=${token.address}`
                        : `https://pancakeswap.finance/swap?inputCurrency=${token.address}`;
                      
                      console.log('🔗 Opening DEX URL:', dexUrl);
                      window.open(dexUrl, '_blank');
                    }}
                  >
                    🚨 EXIT
                  </Button>
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Paper Trading Dialog */}
      <Dialog open={showTradeDialog} onOpenChange={setShowTradeDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {tradeType === 'buy' ? 'Buy' : 'Sell'} {tradeToken?.symbol}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label>Current Price</Label>
              <div className="text-lg font-mono text-green-500">
                {tradeToken ? formatPrice(tradeToken.currentPrice) : '$0.00'}
              </div>
            </div>
            <div>
              <Label htmlFor="amount">Amount (USD)</Label>
              <Input
                id="amount"
                type="number"
                placeholder="Enter amount in USD"
                value={tradeAmount}
                onChange={(e) => setTradeAmount(e.target.value)}
              />
            </div>
            <div className="flex justify-end space-x-2">
              <Button variant="outline" onClick={() => setShowTradeDialog(false)}>
                Cancel
              </Button>
              <Button 
                onClick={handleTrade}
                disabled={tradeMutation.isPending || !tradeAmount}
                className={tradeType === 'buy' ? 'bg-green-600 hover:bg-green-700' : 'bg-red-600 hover:bg-red-700'}
              >
                {tradeMutation.isPending ? 'Processing...' : `${tradeType === 'buy' ? 'Buy' : 'Sell'} ${getSafeTokenSymbol(tradeToken as Token)}`}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
