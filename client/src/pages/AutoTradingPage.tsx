import React, { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { TrendingUp, TrendingDown, DollarSign, Activity, RefreshCw } from 'lucide-react';
import Sidebar from '../components/layout/Sidebar';
import ConnectionStatus from '@/components/ConnectionStatus';

interface Trade {
  id: string;
  tokenSymbol: string;
  tokenAddress: string;
  action: 'buy' | 'sell';
  quantity: number;
  price: number;
  total: number;
  pnl?: number;
  timestamp: string;
  status: 'completed' | 'pending' | 'failed';
  reason?: string;
}

interface AutoTradeData {
  pnl: number;
  openPositions: number;
  status: string;
  lastSignal?: { token: string; action: string; confidence: number };
}

export default function AutoTradingPage() {
  const [selectedAccount, setSelectedAccount] = useState<string>('');

  // Get paper trading accounts  
  const { data: paperAccounts = [] } = useQuery<any[]>({
    queryKey: ['/api/paper-trading/accounts'],
  });

  // Auto trading status data (keeping original polling for status)
  const { data: autoData } = useQuery<AutoTradeData>({
    queryKey: ['/api/autotrade'],
    refetchInterval: 3000,
  });

  // Get trades for selected account
  const { data: trades = [], isLoading: tradesLoading } = useQuery<Trade[]>({
    queryKey: ['/api/paper-trading/accounts', selectedAccount, 'trades'],
    enabled: !!selectedAccount,
    refetchInterval: 3000,
  });

  // Set default account if available
  React.useEffect(() => {
    if ((paperAccounts?.length || 0) > 0 && !selectedAccount) {
      setSelectedAccount(paperAccounts[0].id);
    }
  }, [paperAccounts, selectedAccount]);

  // Calculate trade P&L and totals
  const tradeCalculations = useMemo(() => {
    const calculatedTrades = trades.map(trade => {
      // Calculate P&L based on current prices (simplified)
      const pnl = trade.action === 'buy' 
        ? (trade.price * trade.quantity) - trade.total // Placeholder calculation
        : trade.total - (trade.price * trade.quantity);
      
      return { ...trade, pnl };
    });

    const totalPnL = calculatedTrades.reduce((sum, trade) => sum + (trade.pnl || 0), 0);
    const winningTrades = calculatedTrades.filter(t => (t.pnl || 0) > 0).length;
    const losingTrades = calculatedTrades.filter(t => (t.pnl || 0) < 0).length;
    
    return {
      trades: calculatedTrades,
      totalPnL,
      winningTrades,
      losingTrades,
      winRate: trades.length > 0 ? (winningTrades / trades.length) * 100 : 0
    };
  }, [trades]);

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
    }).format(amount);
  };

  const formatTimestamp = (timestamp: string) => {
    return new Date(timestamp).toLocaleString();
  };

  return (
    <div className="flex h-screen bg-background">
      <Sidebar />
      <div className="flex-1 flex flex-col overflow-hidden">
        <div className="p-6 space-y-6">
          {/* Header */}
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-3xl font-bold">Auto Trading</h1>
              <p className="text-muted-foreground">Trade history and performance analytics</p>
            </div>
            <div className="flex items-center gap-4">
              <ConnectionStatus />
              <Select value={selectedAccount} onValueChange={setSelectedAccount}>
                <SelectTrigger className="w-48" data-testid="select-account">
                  <SelectValue placeholder="Select account" />
                </SelectTrigger>
                <SelectContent>
                  {(paperAccounts || []).map((account) => (
                    <SelectItem key={account.id} value={account.id}>
                      {account.name} (${parseFloat(account.currentBalance).toFixed(0)})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Performance Summary */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <Card>
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-muted-foreground">Total P&L</p>
                    <p className={`text-2xl font-bold ${tradeCalculations.totalPnL >= 0 ? 'text-green-500' : 'text-red-500'}`}>
                      {formatCurrency(tradeCalculations.totalPnL)}
                    </p>
                  </div>
                  <DollarSign className={`h-8 w-8 ${tradeCalculations.totalPnL >= 0 ? 'text-green-500' : 'text-red-500'}`} />
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-muted-foreground">Win Rate</p>
                    <p className="text-2xl font-bold">{tradeCalculations.winRate.toFixed(1)}%</p>
                  </div>
                  <Activity className="h-8 w-8 text-blue-500" />
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-muted-foreground">Winning Trades</p>
                    <p className="text-2xl font-bold text-green-500">{tradeCalculations.winningTrades}</p>
                  </div>
                  <TrendingUp className="h-8 w-8 text-green-500" />
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-muted-foreground">Losing Trades</p>
                    <p className="text-2xl font-bold text-red-500">{tradeCalculations.losingTrades}</p>
                  </div>
                  <TrendingDown className="h-8 w-8 text-red-500" />
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Trades List */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center justify-between">
                <span>Trade History</span>
                <Badge variant="secondary">{trades.length} trades</Badge>
              </CardTitle>
            </CardHeader>
            <CardContent>
              {tradesLoading ? (
                <div className="flex items-center justify-center py-8">
                  <RefreshCw className="h-6 w-6 animate-spin mr-2" />
                  <p>Loading trades...</p>
                </div>
              ) : trades.length === 0 ? (
                <div className="text-center py-8">
                  <p className="text-muted-foreground">No trades yet</p>
                </div>
              ) : (
                <div className="space-y-3 max-h-96 overflow-y-auto">
                  {tradeCalculations.trades.map((trade, index) => (
                    <div 
                      key={trade.id} 
                      className="flex items-center justify-between p-4 border rounded-lg hover:bg-muted/50 transition-colors"
                      data-testid={`trade-${trade.id}`}
                    >
                      <div className="flex items-center gap-4">
                        <div className="text-sm text-muted-foreground">
                          #{(trades.length - index).toString().padStart(3, '0')}
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-medium">{trade.tokenSymbol}</span>
                            <Badge variant={trade.action === 'buy' ? 'default' : 'secondary'}>
                              {trade.action.toUpperCase()}
                            </Badge>
                            <Badge 
                              variant={trade.status === 'completed' ? 'default' : 
                                     trade.status === 'pending' ? 'secondary' : 'destructive'}
                            >
                              {trade.status}
                            </Badge>
                          </div>
                          <div className="text-sm text-muted-foreground mt-1">
                            {formatTimestamp(trade.timestamp)}
                          </div>
                        </div>
                      </div>

                      <div className="text-right">
                        <div className="flex items-center gap-4">
                          <div>
                            <div className="text-sm text-muted-foreground">Quantity</div>
                            <div className="font-medium">{trade.quantity.toLocaleString()}</div>
                          </div>
                          <div>
                            <div className="text-sm text-muted-foreground">Price</div>
                            <div className="font-medium">${trade.price.toFixed(6)}</div>
                          </div>
                          <div>
                            <div className="text-sm text-muted-foreground">Total</div>
                            <div className="font-medium">{formatCurrency(trade.total)}</div>
                          </div>
                          <div className="min-w-[100px]">
                            <div className="text-sm text-muted-foreground">P&L</div>
                            <div className={`font-bold ${(trade.pnl || 0) >= 0 ? 'text-green-500' : 'text-red-500'}`}>
                              {formatCurrency(trade.pnl || 0)}
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Total P&L Summary at Bottom */}
          {trades.length > 0 && (
            <Card className="border-2 border-primary/20">
              <CardContent className="p-6">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-lg font-semibold">Total Portfolio Performance</h3>
                    <p className="text-muted-foreground">
                      {tradeCalculations.winningTrades} wins, {tradeCalculations.losingTrades} losses
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm text-muted-foreground">Total P&L</p>
                    <p className={`text-3xl font-bold ${tradeCalculations.totalPnL >= 0 ? 'text-green-500' : 'text-red-500'}`}>
                      {formatCurrency(tradeCalculations.totalPnL)}
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}