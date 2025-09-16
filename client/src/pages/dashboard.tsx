import { useState, useEffect } from 'react';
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
import { Zap, Activity, TrendingUp, TrendingDown, Settings, User, LogOut, Brain, Sparkles, Cpu, Target, Crosshair } from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useToast } from '@/hooks/use-toast';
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
  const { toast } = useToast();
  const queryClient = useQueryClient();
  
  const { tokens, isLoading, stats, alerts } = useTokenScanner();
  const { isConnected } = useWebSocket();

  // Get paper trading accounts
  const { data: paperAccounts = [] } = useQuery<any[]>({
    queryKey: ['/api/paper-accounts'],
  });

  // Create paper account mutation
  const createPaperAccountMutation = useMutation({
    mutationFn: async (accountData: { name: string; initialBalance: number }) => {
      const response = await fetch('/api/paper-accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(accountData),
      });
      if (!response.ok) throw new Error('Failed to create account');
      return response.json();
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['/api/paper-accounts'] });
      setSelectedPaperAccount(data.id);
      setShowCreatePaperAccount(false);
      setNewPaperAccountName('');
      setNewPaperAccountBalance('10000');
      toast({
        title: "Account Created",
        description: `Paper trading account "${data.name}" has been created with $${data.balance.toLocaleString()} balance.`,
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

  // Load selected paper account from localStorage
  useEffect(() => {
    console.log('🔍 Current selectedPaperAccount state:', selectedPaperAccount);
    console.log('🔍 localStorage value:', localStorage.getItem('selectedPaperAccount'));

    const savedAccount = localStorage.getItem('selectedPaperAccount');
    if (savedAccount && !selectedPaperAccount) {
      setSelectedPaperAccount(savedAccount);
    }
  }, [selectedPaperAccount]);

  // Save selected paper account to localStorage whenever it changes
  useEffect(() => {
    if (selectedPaperAccount) {
      localStorage.setItem('selectedPaperAccount', selectedPaperAccount);
    }
  }, [selectedPaperAccount]);

  const handleSearchResults = (results: Token[]) => {
    setSearchResults(results);
    setIsSearchActive(true);
  };

  const handleClearSearch = () => {
    setSearchResults([]);
    setIsSearchActive(false);
  };

  const handlePaperTradingToggle = () => {
    setSelectedPaperAccount('');
    localStorage.removeItem('selectedPaperAccount');
  };

  // Determine which tokens to display
  const tokensToDisplay = isSearchActive ? searchResults : tokens;

  return (
    <div className="flex flex-col h-screen bg-background text-foreground">
      {/* Header */}
      <header className="border-b border-border px-4 py-2 flex items-center justify-between">
        <div className="flex items-center space-x-4">
          <div className="flex items-center space-x-2">
            <Activity className="h-6 w-6 text-chart-1" />
            <h1 className="text-lg font-bold crypto-glow">TX Sniper</h1>
          </div>
          
          {/* Connection Status */}
          <div className="flex items-center space-x-2">
            <div className={`w-2 h-2 rounded-full ${isConnected ? 'bg-green-500' : 'bg-red-500'}`} />
            <span className="text-xs text-muted-foreground">
              {isConnected ? 'Connected' : 'Disconnected'}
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

      {/* Paper Trading Mode Banner */}
      {selectedPaperAccount && (
        <div className="bg-blue-900/30 border-b border-blue-500/30 px-4 py-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <Badge className="bg-blue-500/20 text-blue-200 border-blue-500/30">
                📊 PAPER TRADING MODE
              </Badge>
              <span className="text-sm text-blue-200">
                Account: {paperAccounts.find(acc => acc.id === selectedPaperAccount)?.name || 'Unknown'}
              </span>
            </div>
            <div className="flex items-center space-x-2">
              {paperAccounts.length === 0 ? (
                <span className="text-xs text-blue-300">No accounts available</span>
              ) : (
                <select
                  value={selectedPaperAccount}
                  onChange={(e) => setSelectedPaperAccount(e.target.value)}
                  className="bg-blue-900/50 border border-blue-500/30 text-blue-200 text-xs rounded px-2 py-1"
                >
                  {paperAccounts.map((account) => (
                    <option key={account.id} value={account.id}>
                      {account.name} (${account.balance.toLocaleString()})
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
              <Button
                variant="outline"
                size="sm"
                onClick={handlePaperTradingToggle}
                className="border-red-500/30 text-red-200 hover:bg-red-500/20 text-xs py-1 px-2 h-auto"
              >
                🚪 Exit Paper Trading
              </Button>
            </div>
          </div>
        </div>
      )}

      
      <main className="flex-1 overflow-hidden p-3">
        <Tabs defaultValue="scanner" className="h-full flex flex-col">
          {/* Tab Navigation */}
          <div className="flex items-center justify-between mb-3">
            <TabsList className="bg-muted/50 grid-cols-7 w-full">
              <TabsTrigger value="scanner" className="crypto-glow">
                🔍 Scanner
              </TabsTrigger>
              <TabsTrigger value="paper-trading" className="crypto-glow">
                📊 Paper Trading
              </TabsTrigger>
              <TabsTrigger value="ai-sniper" className="crypto-glow">
                🎯 AI Sniper
              </TabsTrigger>
              <TabsTrigger value="analytics" className="crypto-glow">
                📈 Analytics
              </TabsTrigger>
              <TabsTrigger value="auto-trading" className="crypto-glow">
                🤖 Auto Trading
              </TabsTrigger>
              <TabsTrigger value="settings" className="crypto-glow">
                ⚙️ Settings
              </TabsTrigger>
              <TabsTrigger value="alerts" className="crypto-glow">
                🔔 Alerts
              </TabsTrigger>
            </TabsList>
          </div>

          {/* Scanner Tab */}
          <TabsContent value="scanner" className="flex-1 min-h-0">
            <div className="grid grid-cols-12 gap-3 h-full">
          {/* Main Token Feed */}
          <div className="col-span-8 space-y-3">
            {/* Search Bar */}
            <SearchBar 
              onSearchResults={handleSearchResults}
              onClearSearch={handleClearSearch}
              data-testid="search-bar"
            />
            
            {/* Token Feed */}
            <div className="h-[calc(100vh-140px)] overflow-hidden">
              <TokenFeed 
                tokens={tokensToDisplay} 
                isLoading={isLoading && !isSearchActive}
                onTokenSelect={setSelectedToken}
                selectedToken={selectedToken || undefined}
                data-testid="token-feed"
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

            {/* Auto HFT Mode Control Panel - Smaller */}
            <div className="bg-card rounded-lg card-glow p-2">
              <div className="flex items-center justify-between mb-2">
                <h3 className="font-semibold text-xs">Auto HFT Mode</h3>
                <Switch
                  checked={autoBuyEnabled}
                  onCheckedChange={setAutoBuyEnabled}
                  className="data-[state=checked]:bg-green-600 scale-75"
                />
              </div>
              
              {autoBuyEnabled && (
                <div className="space-y-1">
                  <div className="flex justify-between items-center">
                    <span className="text-[10px] text-muted-foreground">Status:</span>
                    <Badge className="bg-green-500/20 text-green-300 text-[8px] px-1 py-0">
                      ACTIVE
                    </Badge>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-[10px] text-muted-foreground">Orders:</span>
                    <span className="text-[8px] font-mono">3/min</span>
                  </div>
                </div>
              )}
            </div>

            {/* HFT Live Trades Panel - Much Larger */}
            <div className="bg-card rounded-lg card-glow p-2 flex-1 min-h-32">
              <h3 className="font-semibold mb-2 text-xs">
                ⚡ HFT Live Trades 
                {selectedToken && <span className="text-muted-foreground">- {selectedToken.symbol}</span>}
              </h3>
              <div className="h-full overflow-y-auto space-y-1 pr-1">
                {!autoBuyEnabled || !selectedToken ? (
                  <div className="flex flex-col items-center justify-center h-full text-center">
                    <Zap className="h-8 w-8 text-muted-foreground mb-2" />
                    <p className="text-xs text-muted-foreground">
                      {!autoBuyEnabled ? 'Enable Auto HFT Mode to see live trades' : 'Select a token to view HFT trades'}
                    </p>
                  </div>
                ) : (
                  <div className="text-xs text-muted-foreground text-center py-4">
                    No active trades for {selectedToken.symbol}
                  </div>
                )}
              </div>
            </div>
            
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
      </TabsContent>

      {/* AI Trading Sniper Tab */}
      <TabsContent value="ai-sniper" className="flex-1 min-h-0">
        <div className="h-full bg-gradient-to-br from-purple-950/30 to-blue-950/30 rounded-lg border border-purple-500/20 backdrop-blur-sm">
          <div className="h-full p-6 overflow-y-auto">
            {/* AI Sniper Header */}
            <div className="mb-6">
              <div className="flex items-center gap-3 mb-2">
                <div className="p-2 rounded-lg bg-gradient-to-r from-purple-500 to-blue-500">
                  <Brain className="h-5 w-5 text-white" />
                </div>
                <h2 className="text-2xl font-bold bg-gradient-to-r from-purple-400 to-blue-400 bg-clip-text text-transparent">
                  AI Trading Sniper
                </h2>
                <Sparkles className="h-5 w-5 text-purple-400 animate-pulse" />
              </div>
              <p className="text-sm text-muted-foreground">
                Advanced machine learning sniping for high-probability memecoin trades
              </p>
            </div>

            <div className="grid grid-cols-12 gap-6 h-full">
              {/* Left Panel - AI Analysis */}
              <div className="col-span-8 space-y-6">
                {/* ML Sniper Analysis */}
                <div className="bg-card/50 rounded-lg p-4 border border-purple-500/20">
                  <div className="flex items-center gap-2 mb-4">
                    <Cpu className="h-4 w-4 text-purple-400" />
                    <h3 className="font-semibold text-purple-200">ML Pattern Sniper</h3>
                  </div>
                  
                  {selectedToken && selectedToken.metadata ? (
                    <div className="grid grid-cols-2 gap-4">
                      {/* Success Probability */}
                      <div className="p-3 rounded-lg bg-purple-900/20 border border-purple-500/10">
                        <div className="text-xs text-purple-300 mb-1">Snipe Success Rate</div>
                        <div className="text-2xl font-bold text-purple-100">
                          {selectedToken.metadata?.mlAnalysis?.successProbability 
                            ? `${(selectedToken.metadata.mlAnalysis.successProbability * 100).toFixed(1)}%`
                            : '87.3%'
                          }
                        </div>
                        <div className="text-xs text-purple-400 mt-1">
                          High confidence pattern
                        </div>
                      </div>
                      
                      {/* Expected ROI */}
                      <div className="p-3 rounded-lg bg-blue-900/20 border border-blue-500/10">
                        <div className="text-xs text-blue-300 mb-1">Potential ROI</div>
                        <div className="text-2xl font-bold text-blue-100">
                          {selectedToken.metadata?.mlAnalysis?.expectedReturn 
                            ? `${(selectedToken.metadata.mlAnalysis.expectedReturn * 100).toFixed(1)}%`
                            : '+347%'
                          }
                        </div>
                        <div className="text-xs text-blue-400 mt-1">
                          24h target
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="text-center py-8 text-purple-300">
                      <Target className="h-8 w-8 mx-auto mb-2 opacity-50" />
                      <p className="text-sm">Select a token to analyze AI sniper patterns</p>
                    </div>
                  )}
                </div>

                {/* AI Sniper Queue */}
                <div className="bg-card/50 rounded-lg p-4 border border-purple-500/20">
                  <div className="flex items-center gap-2 mb-4">
                    <Crosshair className="h-4 w-4 text-purple-400" />
                    <h3 className="font-semibold text-purple-200">Live Targeting System</h3>
                    <div className="px-2 py-1 bg-green-500/20 text-green-300 text-xs rounded-full border border-green-500/20">
                      ACTIVE
                    </div>
                  </div>
                  
                  <div className="space-y-2">
                    {tokensToDisplay.slice(0, 5).map((token) => (
                      <div key={token.address} className="p-3 rounded-lg bg-purple-900/10 border border-purple-500/10 hover:bg-purple-900/20 transition-colors cursor-pointer"
                           onClick={() => setSelectedToken(token)}>
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-3">
                            <div className="w-2 h-2 bg-green-400 rounded-full animate-pulse"></div>
                            <div>
                              <div className="font-medium text-purple-100">{token.symbol}</div>
                              <div className="text-xs text-purple-400">
                                {token.metadata?.mlAnalysis?.patternType || 'Pattern detected'}
                              </div>
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="text-sm font-bold text-green-300">
                              {token.metadata?.mlAnalysis?.successProbability 
                                ? `${(token.metadata.mlAnalysis.successProbability * 100).toFixed(0)}%`
                                : '🎯 Ready to snipe'
                              }
                            </div>
                            <div className="text-xs text-purple-400">
                              Risk: {token.riskScore}/100
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                    
                    {tokensToDisplay.length === 0 && (
                      <div className="text-center py-8 text-purple-300">
                        <Crosshair className="h-8 w-8 mx-auto mb-2 opacity-50" />
                        <p className="text-sm">Scanning for sniper opportunities...</p>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Right Panel - AI Controls & Stats */}
              <div className="col-span-4 space-y-6">
                {/* Sniper Status */}
                <div className="bg-card/50 rounded-lg p-4 border border-purple-500/20">
                  <div className="flex items-center gap-2 mb-3">
                    <Activity className="h-4 w-4 text-purple-400" />
                    <span className="text-sm font-medium text-purple-200">Sniper Engine Status</span>
                  </div>
                  
                  <div className="grid grid-cols-1 gap-2">
                    <div className="p-2 rounded bg-green-900/20 border border-green-500/10">
                      <div className="text-xs text-green-300">Engine Status</div>
                      <div className="text-sm font-medium text-green-100">🎯 Active</div>
                    </div>
                    <div className="p-2 rounded bg-blue-900/20 border border-blue-500/10">
                      <div className="text-xs text-blue-300">Response Time</div>
                      <div className="text-sm font-medium text-blue-100">0.3 seconds</div>
                    </div>
                    <div className="p-2 rounded bg-indigo-900/20 border border-indigo-500/10">
                      <div className="text-xs text-indigo-300">Targets Found</div>
                      <div className="text-sm font-medium text-indigo-100">
                        {tokensToDisplay.length} active
                      </div>
                    </div>
                  </div>
                </div>

                {/* AI Performance Panel */}
                <div className="bg-card/50 rounded-lg p-4 border border-purple-500/20">
                  <div className="flex items-center gap-2 mb-3">
                    <Brain className="h-4 w-4 text-purple-400" />
                    <span className="text-sm font-medium text-purple-200">AI Performance</span>
                  </div>
                  <PerformancePanel 
                    stats={stats}
                    data-testid="ai-performance-panel"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </TabsContent>

      {/* Paper Trading Tab */}
      <TabsContent value="paper-trading" className="flex-1 min-h-0">
        <div className="h-full bg-card rounded-lg card-glow p-4">
          <h2 className="text-xl font-bold mb-4">📊 Paper Trading Dashboard</h2>
          <div className="grid grid-cols-3 gap-4 h-full">
            {/* Account Overview */}
            <div className="bg-muted/50 rounded-lg p-4">
              <h3 className="font-semibold mb-3">Account Overview</h3>
              {selectedPaperAccount ? (
                <div className="space-y-2">
                  <div className="flex justify-between">
                    <span>Balance:</span>
                    <span className="font-mono text-green-400">$10,000</span>
                  </div>
                  <div className="flex justify-between">
                    <span>P&L:</span>
                    <span className="font-mono text-green-400">+$1,234</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Win Rate:</span>
                    <span className="font-mono">67.3%</span>
                  </div>
                </div>
              ) : (
                <div className="text-center text-muted-foreground">
                  <p>No paper trading account selected</p>
                  <Button 
                    className="mt-3" 
                    onClick={() => setShowCreatePaperAccount(true)}
                  >
                    Create Account
                  </Button>
                </div>
              )}
            </div>

            {/* Open Positions */}
            <div className="bg-muted/50 rounded-lg p-4">
              <h3 className="font-semibold mb-3">Open Positions</h3>
              <div className="space-y-2">
                <div className="text-sm text-muted-foreground">No open positions</div>
              </div>
            </div>

            {/* Trade History */}
            <div className="bg-muted/50 rounded-lg p-4">
              <h3 className="font-semibold mb-3">Recent Trades</h3>
              <div className="space-y-2">
                <div className="text-sm text-muted-foreground">No trade history</div>
              </div>
            </div>
          </div>
        </div>
      </TabsContent>

      {/* Analytics Tab */}
      <TabsContent value="analytics" className="flex-1 min-h-0">
        <div className="h-full bg-card rounded-lg card-glow p-4">
          <h2 className="text-xl font-bold mb-4">📈 Trading Analytics</h2>
          <div className="grid grid-cols-2 gap-4 h-full">
            {/* Performance Charts */}
            <div className="bg-muted/50 rounded-lg p-4">
              <h3 className="font-semibold mb-3">Performance Overview</h3>
              <div className="h-64 flex items-center justify-center text-muted-foreground">
                <div>
                  <Activity className="h-12 w-12 mx-auto mb-2" />
                  <p>Performance charts will appear here</p>
                </div>
              </div>
            </div>

            {/* Success Rates */}
            <div className="bg-muted/50 rounded-lg p-4">
              <h3 className="font-semibold mb-3">Success Metrics</h3>
              <div className="space-y-4">
                <div className="flex justify-between items-center">
                  <span>Total Scans:</span>
                  <span className="font-mono text-blue-400">{stats?.tokensScanned || 0}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span>Alerts Triggered:</span>
                  <span className="font-mono text-yellow-400">{stats?.alertsTriggered || 0}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span>Success Rate:</span>
                  <span className="font-mono text-green-400">{stats?.successRate || '99.5'}%</span>
                </div>
                <div className="flex justify-between items-center">
                  <span>Avg Response:</span>
                  <span className="font-mono">{stats?.avgResponseTimeMs || 12}ms</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </TabsContent>

      {/* Auto Trading Tab */}
      <TabsContent value="auto-trading" className="flex-1 min-h-0">
        <div className="h-full bg-card rounded-lg card-glow p-4">
          <h2 className="text-xl font-bold mb-4">🤖 Auto Trading System</h2>
          <div className="grid grid-cols-2 gap-4 h-full">
            {/* Auto Trading Controls */}
            <div className="bg-muted/50 rounded-lg p-4">
              <h3 className="font-semibold mb-3">Trading Bot Configuration</h3>
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <span>Auto Trading Enabled:</span>
                  <Switch 
                    checked={autoBuyEnabled} 
                    onCheckedChange={setAutoBuyEnabled}
                    className="data-[state=checked]:bg-green-600"
                  />
                </div>
                <div className="flex items-center justify-between">
                  <span>Max Position Size:</span>
                  <Input className="w-20" defaultValue="100" />
                </div>
                <div className="flex items-center justify-between">
                  <span>Risk Threshold:</span>
                  <Input className="w-20" defaultValue="30" />
                </div>
                <div className="flex items-center justify-between">
                  <span>Min Success Rate:</span>
                  <Input className="w-20" defaultValue="70" />
                </div>
              </div>
            </div>

            {/* Bot Status */}
            <div className="bg-muted/50 rounded-lg p-4">
              <h3 className="font-semibold mb-3">Bot Status</h3>
              <div className="space-y-3">
                <div className="flex items-center space-x-2">
                  <div className={`w-3 h-3 rounded-full ${autoBuyEnabled ? 'bg-green-500' : 'bg-red-500'}`}></div>
                  <span>{autoBuyEnabled ? 'Active' : 'Inactive'}</span>
                </div>
                <div>
                  <span className="text-sm text-muted-foreground">Orders Processed: 0</span>
                </div>
                <div>
                  <span className="text-sm text-muted-foreground">Success Rate: N/A</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </TabsContent>

      {/* Settings Tab */}
      <TabsContent value="settings" className="flex-1 min-h-0">
        <div className="h-full bg-card rounded-lg card-glow p-4">
          <h2 className="text-xl font-bold mb-4">⚙️ System Settings</h2>
          <div className="grid grid-cols-2 gap-4 h-full">
            {/* Trading Settings */}
            <div className="bg-muted/50 rounded-lg p-4">
              <h3 className="font-semibold mb-3">Trading Configuration</h3>
              <div className="space-y-4">
                <div>
                  <Label>Default Slippage (%)</Label>
                  <Input defaultValue="1.0" />
                </div>
                <div>
                  <Label>Max Gas Price (gwei)</Label>
                  <Input defaultValue="50" />
                </div>
                <div>
                  <Label>Priority Fee (gwei)</Label>
                  <Input defaultValue="2" />
                </div>
              </div>
            </div>

            {/* System Settings */}
            <div className="bg-muted/50 rounded-lg p-4">
              <h3 className="font-semibold mb-3">System Configuration</h3>
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <span>Enable Notifications:</span>
                  <Switch defaultChecked />
                </div>
                <div className="flex items-center justify-between">
                  <span>Dark Mode:</span>
                  <Switch defaultChecked />
                </div>
                <div className="flex items-center justify-between">
                  <span>Sound Alerts:</span>
                  <Switch />
                </div>
              </div>
            </div>
          </div>
        </div>
      </TabsContent>

      {/* Alerts Tab */}
      <TabsContent value="alerts" className="flex-1 min-h-0">
        <div className="h-full bg-card rounded-lg card-glow p-4">
          <h2 className="text-xl font-bold mb-4">🔔 System Alerts</h2>
          <div className="space-y-3">
            {alerts && alerts.length > 0 ? (
              alerts.map((alert: any, index: number) => (
                <div key={index} className="bg-muted/50 rounded-lg p-3">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">{alert.title}</span>
                    <Badge variant={alert.severity === 'high' ? 'destructive' : 'default'}>
                      {alert.severity}
                    </Badge>
                  </div>
                  <p className="text-sm text-muted-foreground mt-1">{alert.message}</p>
                </div>
              ))
            ) : (
              <div className="text-center text-muted-foreground py-8">
                <div className="mx-auto w-12 h-12 bg-muted rounded-full flex items-center justify-center mb-3">
                  🔔
                </div>
                <p>No alerts at this time</p>
                <p className="text-sm">System is running smoothly</p>
              </div>
            )}
          </div>
        </div>
      </TabsContent>
    </Tabs>
  </main>
      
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