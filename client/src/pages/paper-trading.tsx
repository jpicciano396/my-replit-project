import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ScrollArea } from "@/components/ui/scroll-area";
import { ArrowUpIcon, ArrowDownIcon, DollarSign, TrendingUp, TrendingDown, Plus, Minus } from "lucide-react";
import { queryClient, apiRequest } from "@/lib/queryClient";
import type { Token } from "@shared/schema";
import Sidebar from "@/components/layout/Sidebar";
import Header from "@/components/layout/Header";
import { useTokenScanner } from "@/hooks/useTokenScanner";
import { useWebSocket } from "@/hooks/useWebSocket";
import React from "react";

interface PaperTradingAccount {
  id: string;
  name: string;
  initialBalance: string;
  currentBalance: string;
  totalValue: string;
  totalPnL: string;
  totalPnLPercent: string;
  totalTrades: number;
  winRate: string;
  isActive: boolean;
  createdAt: string;
}

interface PaperTradingHolding {
  id: string;
  token: Token;
  quantity: string;
  averageBuyPrice: string;
  totalInvested: string;
  currentValue: string;
  unrealizedPnL: string;
  unrealizedPnLPercent: string;
}

interface PortfolioSummary {
  account: PaperTradingAccount;
  holdings: PaperTradingHolding[];
  totalValue: number;
  totalPnL: number;
  totalPnLPercent: number;
  cashBalance: number;
}

export default function PaperTradingPage() {
  const [selectedAccount, setSelectedAccount] = useState<string>("");
  const [newAccountName, setNewAccountName] = useState("");
  const [newAccountBalance, setNewAccountBalance] = useState("10000");
  const [showTradeDialog, setShowTradeDialog] = useState(false);
  const [selectedToken, setSelectedToken] = useState<Token | null>(null);
  const [tradeType, setTradeType] = useState<"buy" | "sell">("buy");
  const [tradeAmount, setTradeAmount] = useState("");
  const [accountCreationAttempted, setAccountCreationAttempted] = useState(false);

  // Get scanner data for header and connection status
  const { stats, connectionStatus } = useTokenScanner();
  const { isConnected } = useWebSocket();

  // Fetch available accounts
  const { data: accounts = [] } = useQuery<PaperTradingAccount[]>({
    queryKey: ['/api/paper-trading/accounts'],
    refetchInterval: 10000,
  });

  // Create account mutation
  const createAccountMutation = useMutation({
    mutationFn: async (data: { name: string; initialBalance: string }) => {
      const response = await apiRequest('POST', '/api/paper-trading/accounts', {
        name: data.name,
        initialBalance: data.initialBalance,
      });
      return response.json();
    },
    onSuccess: (newAccount) => {
      queryClient.invalidateQueries({ queryKey: ['/api/paper-trading/accounts'] });
      // Immediately select the account
      setSelectedAccount(newAccount.id);
      setNewAccountName("");
      setNewAccountBalance("10000");
    },
  });

  // Auto-create account if none exist, then auto-select the first account
  React.useEffect(() => {
    if (accounts && accounts.length === 0 && !createAccountMutation.isPending && !accountCreationAttempted) {
      // Automatically create a default account
      setAccountCreationAttempted(true);
      createAccountMutation.mutate({
        name: "My Trading Account",
        initialBalance: "10000",
      });
    }
  }, [accounts?.length, createAccountMutation.isPending, accountCreationAttempted]);

  // Auto-select first account when available
  React.useEffect(() => {
    if (accounts && accounts.length > 0 && !selectedAccount) {
      setSelectedAccount(accounts[0].id);
    }
  }, [accounts, selectedAccount]);

  // Fetch recent tokens for trading
  const { data: recentTokensResponse } = useQuery<{tokens: Token[], success: boolean, count: number}>({
    queryKey: ['/api/tokens/recent'],
    refetchInterval: 5000,
  });
  
  // Extract tokens array from API response
  const recentTokens: Token[] = recentTokensResponse?.tokens || [];

  // Fetch portfolio summary for selected account
  const { data: portfolio, refetch: refetchPortfolio } = useQuery<PortfolioSummary>({
    queryKey: ['/api/paper-trading/portfolio', selectedAccount],
    enabled: !!selectedAccount,
    refetchInterval: 5000,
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
      queryClient.invalidateQueries({ queryKey: ['/api/paper-trading/portfolio', selectedAccount] });
      queryClient.invalidateQueries({ queryKey: ['/api/paper-trading/accounts'] });
      setShowTradeDialog(false);
      setTradeAmount("");
    },
  });

  // ✅ Clear trades mutation
  const clearTradesMutation = useMutation({
    mutationFn: async (accountId: string) => {
      const response = await apiRequest('DELETE', `/api/paper-trading/trades/${accountId}`);
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/paper-trading/portfolio', selectedAccount] });
      queryClient.invalidateQueries({ queryKey: ['/api/paper-trading/accounts'] });
      alert('All trades cleared successfully!');
    },
    onError: () => {
      alert('Failed to clear trades. Please try again.');
    },
  });

  const handleCreateAccount = () => {
    if (newAccountName && newAccountBalance) {
      createAccountMutation.mutate({
        name: newAccountName,
        initialBalance: newAccountBalance,
      });
    }
  };

  const handleTrade = () => {
    if (selectedAccount && selectedToken && tradeAmount) {
      tradeMutation.mutate({
        accountId: selectedAccount,
        tokenAddress: selectedToken.address,
        type: tradeType,
        amount: tradeAmount,
      });
    }
  };

  const openTradeDialog = (token: Token, type: "buy" | "sell") => {
    setSelectedToken(token);
    setTradeType(type);
    setShowTradeDialog(true);
  };


  // Show loading state when creating the first account
  if (accounts.length === 0 && !accountCreationAttempted) {
    return (
      <div className="flex h-screen overflow-hidden bg-background text-foreground">
        <Sidebar />
        
        <div className="flex-1 flex flex-col overflow-hidden">
          <Header 
            stats={stats}
            isConnected={isConnected}
            data-testid="paper-trading-header"
          />
          
          <main className="flex-1 overflow-hidden p-6">
            <div className="container mx-auto flex items-center justify-center h-full">
              <div className="text-center">
                <h1 className="text-3xl font-bold mb-4">
                  <span className="text-white font-semibold">Live</span> Paper Trading
                </h1>
                <p className="text-muted-foreground mb-8">Setting up your trading account...</p>
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto"></div>
              </div>
            </div>
          </main>
        </div>
      </div>
    );
  }

  // Show account creation form if auto-creation failed
  if (accounts.length === 0) {
    return (
      <div className="flex h-screen overflow-hidden bg-background text-foreground">
        <Sidebar />
        
        <div className="flex-1 flex flex-col overflow-hidden">
          <Header 
            stats={stats}
            isConnected={isConnected}
            data-testid="paper-trading-header"
          />
          
          <main className="flex-1 overflow-hidden p-6">
            <div className="container mx-auto space-y-6">
              <div className="flex items-center justify-between">
                <div>
                  <h1 className="text-3xl font-bold">
                    <span className="text-white font-semibold">Live</span> Paper Trading
                  </h1>
                  <p className="text-muted-foreground">Test your trading strategies with real live market prices</p>
                </div>
              </div>

              <Card className="max-w-md mx-auto">
                <CardHeader className="text-center">
                  <CardTitle>Create Trading Account</CardTitle>
                  <CardDescription>
                    Start paper trading with virtual funds using real live market prices
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="accountName">Account Name</Label>
                    <Input
                      id="accountName"
                      placeholder="My Trading Account"
                      value={newAccountName}
                      onChange={(e) => setNewAccountName(e.target.value)}
                      data-testid="input-account-name"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="initialBalance">Initial Balance (USD)</Label>
                    <Input
                      id="initialBalance"
                      type="number"
                      placeholder="10000"
                      value={newAccountBalance}
                      onChange={(e) => setNewAccountBalance(e.target.value)}
                      data-testid="input-initial-balance"
                    />
                  </div>
                  <Button 
                    onClick={handleCreateAccount}
                    disabled={!newAccountName || !newAccountBalance || createAccountMutation.isPending}
                    className="w-full"
                    data-testid="button-create-account"
                  >
                    {createAccountMutation.isPending ? "Creating..." : "Create Account"}
                  </Button>
                </CardContent>
              </Card>
            </div>
          </main>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen overflow-hidden bg-background text-foreground">
      <Sidebar />
      
      <div className="flex-1 flex flex-col overflow-hidden">
        <Header 
          stats={stats}
          isConnected={isConnected}
          data-testid="paper-trading-header"
        />
        
        <main className="flex-1 overflow-hidden p-6">
          <div className="container mx-auto space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h1 className="text-3xl font-bold">
                  <span className="text-white font-semibold">Live</span> Paper Trading
                </h1>
                <p className="text-muted-foreground">Test your trading strategies with real live market prices</p>
              </div>
        <div className="flex items-center space-x-3">
          <select
            value={selectedAccount}
            onChange={(e) => setSelectedAccount(e.target.value)}
            className="bg-card border border-border rounded-lg px-3 py-2"
            data-testid="select-account"
          >
            <option value="">Select Account</option>
            {accounts.map((account) => (
              <option key={account.id} value={account.id}>
                {account.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {selectedAccount && portfolio && (
        <>
          {/* Portfolio Overview */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Total Value</CardTitle>
                <DollarSign className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold crypto-mono">
                  ${portfolio.totalValue.toLocaleString()}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Cash Balance</CardTitle>
                <DollarSign className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold crypto-mono">
                  ${portfolio.cashBalance.toLocaleString()}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Total P&L</CardTitle>
                {portfolio.totalPnL >= 0 ? (
                  <TrendingUp className="h-4 w-4 text-green-500" />
                ) : (
                  <TrendingDown className="h-4 w-4 text-red-500" />
                )}
              </CardHeader>
              <CardContent>
                <div className={`text-2xl font-bold crypto-mono ${
                  portfolio.totalPnL >= 0 ? 'text-green-500' : 'text-red-500'
                }`}>
                  {portfolio.totalPnL >= 0 ? '+' : ''}${portfolio.totalPnL.toLocaleString()}
                </div>
                <p className={`text-xs ${
                  portfolio.totalPnLPercent >= 0 ? 'text-green-500' : 'text-red-500'
                }`}>
                  {portfolio.totalPnLPercent >= 0 ? '+' : ''}{portfolio.totalPnLPercent.toFixed(2)}%
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Win Rate</CardTitle>
                <TrendingUp className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">
                  {parseFloat(portfolio.account.winRate).toFixed(1)}%
                </div>
                <p className="text-xs text-muted-foreground">
                  {portfolio.account.totalTrades} total trades
                </p>
              </CardContent>
            </Card>
          </div>

          <Tabs defaultValue="portfolio" className="space-y-4">
            <TabsList>
              <TabsTrigger value="portfolio">Portfolio</TabsTrigger>
              <TabsTrigger value="trading-stats">Trading Stats</TabsTrigger>
            </TabsList>

            <TabsContent value="portfolio">
              <Card>
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <div>
                      <CardTitle>Current Holdings</CardTitle>
                      <CardDescription>Your active positions with live pricing</CardDescription>
                    </div>
                    {portfolio.holdings.length > 0 && (
                      <Button
                        variant="destructive"
                        size="sm"
                        onClick={() => {
                          if (confirm('Are you sure you want to clear all trades? This action cannot be undone.')) {
                            clearTradesMutation.mutate(selectedAccount);
                          }
                        }}
                        disabled={clearTradesMutation.isPending}
                        data-testid="button-clear-trades"
                      >
                        {clearTradesMutation.isPending ? 'Clearing...' : 'Clear All Trades'}
                      </Button>
                    )}
                  </div>
                </CardHeader>
                <CardContent>
                  {portfolio.holdings.length === 0 ? (
                    <div className="text-center py-8 text-muted-foreground">
                      No holdings yet. Start trading to build your portfolio.
                    </div>
                  ) : (
                    <ScrollArea className="h-[400px]">
                      <div className="space-y-4">
                        {portfolio.holdings.map((holding) => (
                          <div key={holding.id} className="flex items-center justify-between p-4 border rounded-lg">
                            <div className="flex items-center space-x-4">
                              <div className="w-10 h-10 bg-gradient-to-r from-accent to-primary rounded-full flex items-center justify-center">
                                <span className="text-sm font-bold text-background">
                                  {holding.token.symbol.charAt(0)}
                                </span>
                              </div>
                              <div>
                                <div className="font-semibold">{holding.token.symbol}</div>
                                <div className="text-sm text-muted-foreground">{holding.token.name}</div>
                                <div className="text-xs crypto-mono text-muted-foreground">
                                  {parseFloat(holding.quantity).toFixed(6)} tokens
                                </div>
                              </div>
                            </div>
                            <div className="text-right">
                              <div className="font-semibold crypto-mono">
                                ${parseFloat(holding.currentValue).toLocaleString()}
                              </div>
                              <div className={`text-sm ${
                                parseFloat(holding.unrealizedPnL) >= 0 ? 'text-green-500' : 'text-red-500'
                              }`}>
                                {parseFloat(holding.unrealizedPnL) >= 0 ? '+' : ''}
                                ${parseFloat(holding.unrealizedPnL).toLocaleString()} 
                                ({parseFloat(holding.unrealizedPnLPercent) >= 0 ? '+' : ''}
                                {parseFloat(holding.unrealizedPnLPercent).toFixed(2)}%)
                              </div>
                              <div className="flex space-x-2 mt-2">
                                <Button 
                                  size="sm" 
                                  variant="outline"
                                  onClick={() => openTradeDialog(holding.token, "sell")}
                                  data-testid={`button-sell-${holding.token.symbol}`}
                                >
                                  <Minus className="h-3 w-3 mr-1" />
                                  Sell
                                </Button>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </ScrollArea>
                  )}
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="trading-stats">
              <div className="space-y-6">
                {/* Trading Performance Overview */}
                <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                  <Card>
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                      <CardTitle className="text-sm font-medium">Total P&L</CardTitle>
                      <TrendingUp className="h-4 w-4 text-muted-foreground" />
                    </CardHeader>
                    <CardContent>
                      <div className="text-2xl font-bold text-green-500 crypto-mono">+$0.00</div>
                      <p className="text-xs text-muted-foreground">0.00% overall return</p>
                    </CardContent>
                  </Card>

                  <Card>
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                      <CardTitle className="text-sm font-medium">Win Rate</CardTitle>
                      <TrendingUp className="h-4 w-4 text-muted-foreground" />
                    </CardHeader>
                    <CardContent>
                      <div className="text-2xl font-bold crypto-mono">0.0%</div>
                      <p className="text-xs text-muted-foreground">0 winning trades</p>
                    </CardContent>
                  </Card>

                  <Card>
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                      <CardTitle className="text-sm font-medium">Total Trades</CardTitle>
                      <ArrowUpIcon className="h-4 w-4 text-muted-foreground" />
                    </CardHeader>
                    <CardContent>
                      <div className="text-2xl font-bold crypto-mono">0</div>
                      <p className="text-xs text-muted-foreground">No trades executed yet</p>
                    </CardContent>
                  </Card>

                  <Card>
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                      <CardTitle className="text-sm font-medium">Best Trade</CardTitle>
                      <TrendingUp className="h-4 w-4 text-muted-foreground" />
                    </CardHeader>
                    <CardContent>
                      <div className="text-2xl font-bold crypto-mono">$0.00</div>
                      <p className="text-xs text-muted-foreground">No trades yet</p>
                    </CardContent>
                  </Card>
                </div>

                {/* Trading History */}
                <Card>
                  <CardHeader className="flex flex-row items-center justify-between">
                    <div>
                      <CardTitle>Trade History</CardTitle>
                      <CardDescription>Your complete trading activity</CardDescription>
                    </div>
                  </CardHeader>
                  <CardContent>
                    <ScrollArea className="h-[300px]">
                      <div className="text-center py-8 text-muted-foreground">
                        <TrendingUp className="h-12 w-12 mx-auto mb-4 opacity-50" />
                        <p className="text-lg font-medium mb-2">No trades executed yet</p>
                        <p className="text-sm">Start trading to see your performance history here</p>
                      </div>
                    </ScrollArea>
                  </CardContent>
                </Card>

                {/* Live Market Toggle Section */}
                <Card>
                  <CardHeader>
                    <CardTitle>Live Market - Recent Tokens</CardTitle>
                    <CardDescription>Real-time prices for the latest discovered tokens</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <ScrollArea className="h-[400px]">
                      <div className="space-y-4">
                        {recentTokens.length === 0 ? (
                          <div className="text-center py-8 text-muted-foreground">
                            <TrendingUp className="h-12 w-12 mx-auto mb-4 opacity-50" />
                            <p className="text-lg font-medium mb-2">No tokens detected yet</p>
                            <p className="text-sm">Waiting for new token launches to appear...</p>
                          </div>
                        ) : (
                          recentTokens.map((token: Token) => (
                            <div key={token.id} className="flex items-center justify-between p-4 border rounded-lg">
                              <div className="flex items-center space-x-4">
                                <div className="w-10 h-10 bg-gradient-to-r from-accent to-primary rounded-full flex items-center justify-center">
                                  <span className="text-sm font-bold text-background">
                                    {token.symbol.charAt(0)}
                                  </span>
                                </div>
                                <div>
                                  <div className="font-semibold">{token.symbol}</div>
                                  <div className="text-sm text-muted-foreground">{token.name}</div>
                                  <div className="flex items-center space-x-2">
                                    <Badge variant={token.contractVerified ? "default" : "destructive"}>
                                      {token.contractVerified ? "Verified" : "Unverified"}
                                    </Badge>
                                    <Badge variant="outline">Risk: {token.riskScore}</Badge>
                                    <Badge variant="outline">Potential: {token.potentialScore}</Badge>
                                  </div>
                                </div>
                              </div>
                              <div className="text-right">
                                <div className="font-semibold crypto-mono">
                                  ${parseFloat(token.currentPrice).toFixed(8)}
                                </div>
                                <div className={`text-sm ${
                                  parseFloat(token.priceChange24h || "0") >= 0 ? 'text-green-500' : 'text-red-500'
                                }`}>
                                  {parseFloat(token.priceChange24h || "0") >= 0 ? '+' : ''}
                                  {parseFloat(token.priceChange24h || "0").toFixed(2)}%
                                </div>
                                <div className="flex space-x-2 mt-2">
                                  <Button 
                                    size="sm"
                                    onClick={() => openTradeDialog(token, "buy")}
                                    data-testid={`button-buy-${token.symbol}`}
                                  >
                                    <Plus className="h-3 w-3 mr-1" />
                                    Buy
                                  </Button>
                                </div>
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    </ScrollArea>
                  </CardContent>
                </Card>
              </div>
            </TabsContent>
          </Tabs>
        </>
      )}

      {/* Trade Dialog */}
      <Dialog open={showTradeDialog} onOpenChange={setShowTradeDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {tradeType === "buy" ? "Buy" : "Sell"} {selectedToken?.symbol || 'TOKEN'}
            </DialogTitle>
            <DialogDescription>
              Current price: ${selectedToken ? parseFloat(selectedToken.currentPrice).toFixed(8) : '0'}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="tradeAmount">
                Amount (USD) {tradeType === "buy" ? "to spend" : "worth to sell"}
              </Label>
              <Input
                id="tradeAmount"
                type="number"
                placeholder="100"
                value={tradeAmount}
                onChange={(e) => setTradeAmount(e.target.value)}
                data-testid="input-trade-amount"
              />
            </div>
            {selectedToken && tradeAmount && (
              <div className="text-sm text-muted-foreground">
                ≈ {(parseFloat(tradeAmount) / parseFloat(selectedToken.currentPrice)).toFixed(6)} {selectedToken.symbol || 'TOKEN'}
              </div>
            )}
            <Button 
              onClick={handleTrade}
              disabled={!tradeAmount || tradeMutation.isPending}
              className="w-full"
              data-testid="button-execute-trade"
            >
              {tradeMutation.isPending ? "Executing..." : `${tradeType === "buy" ? "Buy" : "Sell"} ${selectedToken?.symbol || 'TOKEN'}`}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
          </div>
        </main>
      </div>
    </div>
  );
}