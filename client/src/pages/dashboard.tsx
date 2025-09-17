import { useState, useEffect, useMemo, useCallback } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import SearchBar from '../components/SearchBar';
import FilterPanel from '../components/FilterPanel';
import TokenFeed from '../components/TokenFeed';
import PerformancePanel from '../components/PerformancePanel';
import SocialMediaPanel from '../components/SocialMediaPanel';
import { useWebSocket } from '../hooks/useWebSocket';
import { useTokenScanner } from '../hooks/useTokenScanner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Zap, Activity, TrendingUp, TrendingDown, Settings, User, LogOut, Brain, Sparkles, Cpu, Target, Crosshair, Trash2 } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { Slider } from '@/components/ui/slider';
import AISniper from '../components/AISniper';
import AIManagementPanel from '../components/AIManagementPanel';
import Sidebar from '../components/layout/Sidebar';
import type { Token } from '../../../shared/schema';

export default function Dashboard() {
  const [selectedToken, setSelectedToken] = useState<Token | null>(null);
  const [isSearchActive, setIsSearchActive] = useState(false);
  const [searchResults, setSearchResults] = useState<Token[]>([]);
  const [selectedPaperAccount, setSelectedPaperAccount] = useState<string>('');
  const [showCreatePaperAccount, setShowCreatePaperAccount] = useState(false);
  const [newPaperAccountName, setNewPaperAccountName] = useState('');
  const [newPaperAccountBalance, setNewPaperAccountBalance] = useState('10000');
  const [autoBuyEnabled, setAutoBuyEnabled] = useState(false);
  
  // Auto Trading Controls State
  const [entryLimit, setEntryLimit] = useState([25]);
  const [exitProfitTarget, setExitProfitTarget] = useState([500]);
  const [exitTarget1, setExitTarget1] = useState([100000]);
  const [exitTarget2, setExitTarget2] = useState([1000000]);
  const [exitTarget3, setExitTarget3] = useState([100000000]);
  const [trailingStopLoss, setTrailingStopLoss] = useState([20]);
  const [explosiveGainMode, setExplosiveGainMode] = useState(false);
  const [ultraHftStopLoss, setUltraHftStopLoss] = useState(true);
  
  // Recommendation Filter Settings
  const [allowConsider, setAllowConsider] = useState(true);
  const [allowMonitor, setAllowMonitor] = useState(true);
  
  const { toast } = useToast();
  const queryClient = useQueryClient();
  
  const { tokens, isLoading, stats, alerts } = useTokenScanner();
  // Remove direct WebSocket usage - connection status comes from useTokenScanner
  // const { isConnected } = useWebSocket();

  // Get paper trading accounts
  const { data: paperAccounts = [] } = useQuery<any[]>({
    queryKey: ['/api/paper-trading/accounts'],
  });

  // Get live AI trades for HFT display
  const { data: aiTrades, error: aiTradesError } = useQuery<any[]>({
    queryKey: ['/api/ai/trades'],
    refetchInterval: 3000, // Refresh every 3 seconds
  });

  // Ensure aiTrades is always an array
  const safeAiTrades = Array.isArray(aiTrades) ? aiTrades : [];

  // Create paper account mutation
  const createPaperAccountMutation = useMutation({
    mutationFn: async (accountData: { name: string; initialBalance: number }) => {
      const response = await fetch('/api/paper-trading/accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(accountData),
      });
      if (!response.ok) throw new Error('Failed to create account');
      return response.json();
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['/api/paper-trading/accounts'] });
      setSelectedPaperAccount(data.id);
      setShowCreatePaperAccount(false);
      setNewPaperAccountName('');
      setNewPaperAccountBalance('10000');
      toast({
        title: "Account Created",
        description: `Paper trading account "${data.name}" has been created with $${data.currentBalance.toLocaleString()} balance.`,
      });
    },
    onError: (error: any) => {
      toast({
        title: "Account Creation Failed",
        description: error.message || "Failed to create paper trading account",
        variant: "destructive",
      });
    },
  });

  const handleCreatePaperAccount = () => {
    if (newPaperAccountName && newPaperAccountBalance) {
      createPaperAccountMutation.mutate({
        name: newPaperAccountName,
        initialBalance: parseFloat(newPaperAccountBalance),
      });
    }
  };

  // Load selected paper account from localStorage or auto-select first account
  useEffect(() => {
    const savedAccount = localStorage.getItem('selectedPaperAccount');
    if (savedAccount && !selectedPaperAccount) {
      setSelectedPaperAccount(savedAccount);
    } else if (!selectedPaperAccount && paperAccounts.length > 0) {
      // Auto-select the first available account if none is selected
      setSelectedPaperAccount(paperAccounts[0].id);
    }
  }, [selectedPaperAccount, paperAccounts]);

  // Save selected paper account to localStorage whenever it changes
  useEffect(() => {
    if (selectedPaperAccount) {
      localStorage.setItem('selectedPaperAccount', selectedPaperAccount);
    }
  }, [selectedPaperAccount]);

  // Load auto trading settings on mount
  useEffect(() => {
    loadAutoTradingSettings();
  }, []);

  // Save settings whenever they change
  useEffect(() => {
    saveAutoTradingSettings();
  }, [entryLimit, exitProfitTarget, exitTarget1, exitTarget2, exitTarget3, trailingStopLoss, explosiveGainMode, ultraHftStopLoss, autoBuyEnabled, allowConsider, allowMonitor]);

  const handleSearchResults = useCallback((results: Token[]) => {
    setSearchResults(results);
    setIsSearchActive(true);
  }, []);

  const handleClearSearch = useCallback(() => {
    setSearchResults([]);
    setIsSearchActive(false);
  }, []);

  const handlePaperTradingToggle = () => {
    setSelectedPaperAccount('');
    localStorage.removeItem('selectedPaperAccount');
  };

  // Pause paper trading account
  const pausePaperAccountMutation = useMutation({
    mutationFn: async (accountId: string) => {
      const response = await fetch(`/api/paper-trading/accounts/${accountId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive: false }),
      });
      if (!response.ok) throw new Error('Failed to pause account');
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/paper-trading/accounts'] });
      toast({
        title: "Account Paused",
        description: "Paper trading account has been paused. Trading activity stopped.",
      });
    },
    onError: (error: any) => {
      toast({
        title: "Pause Failed",
        description: error.message || "Failed to pause paper trading account",
        variant: "destructive",
      });
    },
  });

  // Close paper trading account
  const closePaperAccountMutation = useMutation({
    mutationFn: async (accountId: string) => {
      const response = await fetch(`/api/paper-trading/accounts/${accountId}`, {
        method: 'DELETE',
      });
      if (!response.ok) throw new Error('Failed to close account');
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/paper-trading/accounts'] });
      setSelectedPaperAccount('');
      localStorage.removeItem('selectedPaperAccount');
      toast({
        title: "Account Closed",
        description: "Paper trading account has been permanently closed.",
      });
    },
    onError: (error: any) => {
      toast({
        title: "Close Failed",
        description: error.message || "Failed to close paper trading account",
        variant: "destructive",
      });
    },
  });

  const handlePauseAccount = () => {
    if (selectedPaperAccount) {
      pausePaperAccountMutation.mutate(selectedPaperAccount);
    }
  };

  const handleCloseAccount = () => {
    if (selectedPaperAccount) {
      closePaperAccountMutation.mutate(selectedPaperAccount);
    }
  };

  // Helper functions for auto trading controls
  const formatPercentage = (value: number | number[]) => {
    const val = Array.isArray(value) ? value[0] : value;
    if (val >= 1000) {
      return `${(val / 1000).toFixed(val >= 10000 ? 0 : 1)}K%`;
    }
    return `${val}%`;
  };
  
  const getRiskLevel = (value: number | number[]) => {
    const val = Array.isArray(value) ? value[0] : value;
    if (val <= 10) return 'ULTRA CONSERVATIVE';
    if (val <= 25) return 'CONSERVATIVE';
    if (val <= 50) return 'MODERATE';
    return 'AGGRESSIVE';
  };

  // Settings persistence
  const saveAutoTradingSettings = () => {
    const settings = {
      entryLimit,
      exitProfitTarget,
      exitTarget1,
      exitTarget2,
      exitTarget3,
      trailingStopLoss,
      explosiveGainMode,
      ultraHftStopLoss,
      autoBuyEnabled,
      allowConsider,
      allowMonitor
    };
    localStorage.setItem('autoTradingSettings', JSON.stringify(settings));
  };

  const loadAutoTradingSettings = () => {
    const saved = localStorage.getItem('autoTradingSettings');
    if (saved) {
      try {
        const settings = JSON.parse(saved);
        
        // Validate that all slider settings are arrays
        const hasInvalidSliderData = 
          (settings.entryLimit && !Array.isArray(settings.entryLimit)) ||
          (settings.exitProfitTarget && !Array.isArray(settings.exitProfitTarget)) ||
          (settings.exitTarget1 && !Array.isArray(settings.exitTarget1)) ||
          (settings.exitTarget2 && !Array.isArray(settings.exitTarget2)) ||
          (settings.exitTarget3 && !Array.isArray(settings.exitTarget3)) ||
          (settings.trailingStopLoss && !Array.isArray(settings.trailingStopLoss));

        if (hasInvalidSliderData) {
          console.warn('Invalid slider data detected, clearing localStorage and using defaults');
          localStorage.removeItem('autoTradingSettings');
          return; // Use default values
        }

        // Ensure all slider values are arrays for Radix UI Slider compatibility
        setEntryLimit(Array.isArray(settings.entryLimit) ? settings.entryLimit : [25]);
        setExitProfitTarget(Array.isArray(settings.exitProfitTarget) ? settings.exitProfitTarget : [500]);
        setExitTarget1(Array.isArray(settings.exitTarget1) ? settings.exitTarget1 : [100000]);
        setExitTarget2(Array.isArray(settings.exitTarget2) ? settings.exitTarget2 : [1000000]);
        setExitTarget3(Array.isArray(settings.exitTarget3) ? settings.exitTarget3 : [100000000]);
        setTrailingStopLoss(Array.isArray(settings.trailingStopLoss) ? settings.trailingStopLoss : [20]);
        setExplosiveGainMode(settings.explosiveGainMode || false);
        setUltraHftStopLoss(settings.ultraHftStopLoss || true);
        if (settings.autoBuyEnabled !== undefined) {
          setAutoBuyEnabled(settings.autoBuyEnabled);
        }
        // Load recommendation filter settings
        if (settings.allowConsider !== undefined) {
          setAllowConsider(settings.allowConsider);
        }
        if (settings.allowMonitor !== undefined) {
          setAllowMonitor(settings.allowMonitor);
        }
      } catch (error) {
        console.error('Failed to load auto trading settings:', error);
        localStorage.removeItem('autoTradingSettings'); // Clear corrupted data
      }
    }
  };

  // Toggle handlers with feedback
  const handleExplosiveGainModeToggle = (enabled: boolean) => {
    setExplosiveGainMode(enabled);
    saveAutoTradingSettings();
    toast({
      title: enabled ? "🚀 Explosive Gain Mode Activated" : "💼 Explosive Gain Mode Deactivated",
      description: enabled 
        ? "Rapid exit strategies enabled for explosive movements like +6436%, +5346% gains"
        : "Returning to standard exit strategy",
      variant: enabled ? "default" : "destructive"
    });
  };

  const handleUltraHftStopLossToggle = (enabled: boolean) => {
    setUltraHftStopLoss(enabled);
    saveAutoTradingSettings();
    toast({
      title: enabled ? "⚡ Ultra HFT Stop Loss Activated" : "🛑 Ultra HFT Stop Loss Deactivated",
      description: enabled 
        ? `Lightning-fast ${trailingStopLoss[0]}% stop loss with microsecond precision`
        : "Standard stop loss timing",
      variant: enabled ? "default" : "destructive"
    });
  };

  const handleAutoBuyEnabledToggle = (enabled: boolean) => {
    setAutoBuyEnabled(enabled);
    saveAutoTradingSettings();
    toast({
      title: enabled ? "🎯 Auto HFT Trading Activated" : "⏸️ Auto HFT Trading Paused",
      description: enabled 
        ? `Auto trading with ${entryLimit[0]}% entry limit, ${formatPercentage(exitProfitTarget)} profit target`
        : "Manual trading mode activated",
      variant: enabled ? "default" : "destructive"
    });
  };
  
  // Determine which tokens to display - memoized to prevent unnecessary re-renders
  const tokensToDisplay = useMemo(() => {
    return isSearchActive ? searchResults : tokens;
  }, [isSearchActive, searchResults, tokens]);

  return (
    <div className="flex h-screen bg-background text-foreground">
      <Sidebar />
      <div className="flex-1 flex flex-col overflow-hidden">
      {/* Header */}
      <header className="border-b border-border px-4 py-2 flex items-center justify-between">
        <div className="flex items-center space-x-4">
          <div className="flex items-center space-x-2">
            <img 
              src="/tx-sniper-final-logo.png" 
              alt="TX Sniper Logo" 
              className="h-8 w-auto object-contain"
            />
          </div>
          
          {/* Connection Status */}
          <div className="flex items-center space-x-2">
            <div className="w-2 h-2 rounded-full bg-green-500" />
            <span className="text-xs text-muted-foreground">
              Connected
            </span>
          </div>
        </div>

        <div className="flex items-center space-x-3">
          {/* Auto HFT Mode Toggle */}
          <div className="flex items-center space-x-2 px-3 py-1 rounded-lg bg-muted/50">
            <span className="text-xs text-muted-foreground">Auto HFT</span>
            <Switch
              checked={autoBuyEnabled}
              onCheckedChange={setAutoBuyEnabled}
              className="data-[state=checked]:bg-green-600"
            />
            {autoBuyEnabled && (
              <Badge variant="secondary" className="text-xs bg-green-500/20 text-green-300">
                LIVE
              </Badge>
            )}
          </div>

          <Button variant="outline" size="sm">
            <Settings className="h-4 w-4" />
          </Button>
          <Button variant="outline" size="sm">
            <User className="h-4 w-4" />
          </Button>
        </div>
      </header>

      {/* Paper Trading Mode Banner - Always Visible */}
      {true && (
        <div className="bg-blue-900/30 border-b border-blue-500/30 px-4 py-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <Badge className="bg-blue-500/20 text-blue-200 border-blue-500/30">
                📊 PAPER TRADING MODE
              </Badge>
              <span className="text-sm text-blue-200">
                {selectedPaperAccount 
                  ? `Account: ${(paperAccounts || []).find(acc => acc.id === selectedPaperAccount)?.name || 'Unknown'} - ${(paperAccounts || []).find(acc => acc.id === selectedPaperAccount)?.isActive ? 'Active' : 'Paused'}`
                  : 'Select or create an account to start paper trading'
                }
              </span>
            </div>
            <div className="flex items-center space-x-2">
              {(paperAccounts?.length || 0) === 0 ? (
                <span className="text-xs text-blue-300">No accounts available</span>
              ) : (
                <select
                  value={selectedPaperAccount || ''}
                  onChange={(e) => setSelectedPaperAccount(e.target.value)}
                  className="bg-blue-900/50 border border-blue-500/30 text-blue-200 text-xs rounded px-2 py-1"
                >
                  <option value="">Select Account...</option>
                  {(paperAccounts || []).map((account) => (
                    <option key={account.id} value={account.id}>
                      {account.name} (${parseFloat(account.currentBalance).toLocaleString()}) {account.isActive ? '🟢' : '⏸️'}
                    </option>
                  ))}
                </select>
              )}
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowCreatePaperAccount(true)}
                className="border-blue-500/30 text-blue-200 hover:bg-blue-500/20 text-xs py-1 px-2 h-auto"
              >
                New Account
              </Button>
              {selectedPaperAccount && (
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handlePauseAccount}
                    disabled={pausePaperAccountMutation.isPending}
                    className="border-yellow-500/30 text-yellow-200 hover:bg-yellow-500/20 text-xs py-1 px-2 h-auto"
                  >
                    ⏸️ Pause
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleCloseAccount}
                    disabled={closePaperAccountMutation.isPending}
                    className="border-red-500/30 text-red-200 hover:bg-red-500/20 text-xs py-1 px-2 h-auto"
                  >
                    ❌ Close
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handlePaperTradingToggle}
                    className="border-gray-500/30 text-gray-200 hover:bg-gray-500/20 text-xs py-1 px-2 h-auto"
                  >
                    🚪 Exit
                  </Button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      
      <main className="flex-1 overflow-hidden">
        {/* Live Scanner Content */}
        <div className="h-full p-3">
          <div className="grid grid-cols-12 gap-3 h-full">
            {/* Main Token Feed */}
            <div className="col-span-8 space-y-3">
              {/* Search Bar */}
              <SearchBar 
                onSearchResults={handleSearchResults}
                onClearSearch={handleClearSearch}
                data-testid="search-bar"
                key="search-bar"
              />
              
              {/* Token Feed */}
              <div className="h-[calc(100vh-180px)] overflow-hidden">
                <TokenFeed 
                  tokens={tokensToDisplay} 
                  isLoading={isLoading && !isSearchActive}
                  onTokenSelect={setSelectedToken}
                  selectedToken={selectedToken || undefined}
                  data-testid="token-feed"
                  key={isSearchActive ? 'search-results' : 'live-tokens'}
                />
              </div>
            </div>
            
            {/* Right Sidebar - Expanded */}
            <div className="col-span-4 space-y-2">
            
            {/* Quick Stats Panel - Much Smaller */}
            <div className="bg-card rounded-lg card-glow p-2">
              <h3 className="font-semibold mb-2 text-xs">
                {isSearchActive ? "Search Results" : "Live Stats"}
              </h3>
              <div className="grid grid-cols-4 gap-1 text-center">
                <div className="bg-muted/50 rounded p-1">
                  <div className="text-sm font-bold crypto-mono text-chart-1">
                    {tokensToDisplay.filter(t => t.network === 'ethereum').length}
                  </div>
                  <div className="text-[8px] text-muted-foreground">ETH</div>
                </div>
                <div className="bg-muted/50 rounded p-1">
                  <div className="text-sm font-bold crypto-mono text-accent">
                    {tokensToDisplay.filter(t => t.network === 'bsc').length}
                  </div>
                  <div className="text-[8px] text-muted-foreground">BSC</div>
                </div>
                <div className="bg-muted/50 rounded p-1">
                  <div className="text-sm font-bold crypto-mono text-green-500">
                    {tokensToDisplay.filter(t => t.potentialScore >= 70).length}
                  </div>
                  <div className="text-[8px] text-muted-foreground">High+</div>
                </div>
                <div className="bg-muted/50 rounded p-1">
                  <div className="text-sm font-bold crypto-mono text-red-500">
                    {tokensToDisplay.filter(t => t.riskScore >= 70).length}
                  </div>
                  <div className="text-[8px] text-muted-foreground">Risk</div>
                </div>
              </div>
            </div>


            {/* HFT Live Trades Panel - Much Larger */}
            <div className="bg-card rounded-lg card-glow p-3 flex-1 min-h-48">
              <div className="flex justify-between items-center mb-3">
                <h3 className="font-semibold text-sm">
                  ⚡ HFT Live Trades 
                  <span className="text-muted-foreground ml-2">({safeAiTrades.length} trades)</span>
                </h3>
                {safeAiTrades.length > 0 && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={async () => {
                      try {
                        const response = await fetch('/api/ai/trades', { method: 'DELETE' });
                        if (response.ok) {
                          // Invalidate the trades query to refresh the list
                          queryClient.invalidateQueries({ queryKey: ['/api/ai/trades'] });
                          // Show success message
                          const result = await response.json();
                          // Toast success
                          console.log(`✅ Cleared ${result.clearedCount} AI trades`);
                        }
                      } catch (error) {
                        console.error('Failed to clear trades:', error);
                      }
                    }}
                    className="text-xs px-2 py-1 h-6"
                    data-testid="button-clear-trades"
                  >
                    <Trash2 className="h-3 w-3 mr-1" />
                    Clear
                  </Button>
                )}
              </div>
              <div className="h-full overflow-y-auto space-y-1 pr-1 max-h-80">
                {safeAiTrades.length === 0 ? (
                  <div className="flex flex-col items-center justify-center h-full text-center">
                    <Zap className="h-8 w-8 text-muted-foreground mb-2" />
                    <p className="text-xs text-muted-foreground">
                      No live trades yet. AI trading will appear here.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-1">
                    {safeAiTrades.slice(0, 20).map((trade, index) => (
                      <div 
                        key={`${trade.address}-${trade.timestamp}-${index}`}
                        className="bg-muted/30 rounded p-2 text-xs border-l-2 border-l-blue-500"
                      >
                        <div className="flex justify-between items-start mb-1">
                          <div className="flex items-center gap-1">
                            <Badge variant={trade.action === 'BUY' ? 'default' : 'destructive'} className="text-[8px] px-1 py-0">
                              {trade.action}
                            </Badge>
                            <span className="font-mono font-semibold text-foreground">
                              {trade.token}
                            </span>
                          </div>
                          <div className="text-[8px] text-muted-foreground">
                            {new Date(trade.timestamp).toLocaleTimeString()}
                          </div>
                        </div>
                        
                        <div className="grid grid-cols-2 gap-2 text-[10px]">
                          <div>
                            <span className="text-muted-foreground text-[9px]">Amount:</span>
                            <span className="ml-1 font-mono font-semibold text-white">${trade.amount}</span>
                          </div>
                          <div>
                            <span className="text-muted-foreground text-[9px]">Price:</span>
                            <span className="ml-1 font-mono font-semibold text-blue-300">${trade.price?.toFixed(6)}</span>
                          </div>
                          <div>
                            <span className="text-muted-foreground text-[9px]">Qty:</span>
                            <span className="ml-1 font-mono font-semibold text-cyan-300">{trade.quantity?.toFixed(2)}</span>
                          </div>
                          <div>
                            <span className="text-muted-foreground text-[9px]">P&L:</span>
                            <span className={`ml-1 font-mono font-bold text-sm ${trade.profitLossPercent >= 0 ? 'text-green-400' : 'text-red-400'}`}>
                              {trade.profitLossPercent?.toFixed(1)}%
                            </span>
                          </div>
                        </div>
                        
                        {trade.pattern && (
                          <div className="mt-1 text-[8px] text-muted-foreground">
                            Pattern: {trade.pattern} | Confidence: {(trade.confidence * 100).toFixed(0)}%
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
            
            {/* AI Management Panel */}
            <AIManagementPanel />
            
            {/* Social Media Panel - Moderately Expanded */}
            <div className="min-h-48 max-h-80 overflow-y-auto border border-blue-500/20 rounded-lg">
              <SocialMediaPanel
                selectedToken={selectedToken || undefined}
                tokens={tokens}
                data-testid="social-media-panel"
              />
            </div>
            
            <PerformancePanel 
              stats={stats}
              data-testid="performance-panel"
            />
          </div>
        </div>
      </div>
      </main>
      </div>
      
      {/* Paper Trading Account Creation Dialog */}
      <Dialog open={showCreatePaperAccount} onOpenChange={setShowCreatePaperAccount}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create Paper Trading Account</DialogTitle>
            <DialogDescription>
              Set up a new paper trading account to practice trading without real money.
            </DialogDescription>
          </DialogHeader>
          
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="account-name">Account Name</Label>
              <Input
                id="account-name"
                placeholder="Enter account name"
                value={newPaperAccountName}
                onChange={(e) => setNewPaperAccountName(e.target.value)}
              />
            </div>
            
            <div className="space-y-2">
              <Label htmlFor="account-balance">Starting Balance ($)</Label>
              <Input
                id="account-balance"
                type="number"
                placeholder="10000"
                value={newPaperAccountBalance}
                onChange={(e) => setNewPaperAccountBalance(e.target.value)}
              />
            </div>
            
            <div className="flex justify-end space-x-3">
              <Button
                variant="outline"
                onClick={() => setShowCreatePaperAccount(false)}
              >
                Cancel
              </Button>
              <Button
                onClick={handleCreatePaperAccount}
                disabled={!newPaperAccountName || !newPaperAccountBalance || createPaperAccountMutation.isPending}
              >
                {createPaperAccountMutation.isPending ? "Creating..." : "Create Account"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}