import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import Sidebar from "@/components/layout/Sidebar";
import { useTokenScanner } from "@/hooks/useTokenScanner";
import { Button } from "@/components/ui/button";
import { ExternalLink, TrendingUp, TrendingDown, BarChart3 } from "lucide-react";
import { useLocation } from "wouter";
import ConnectionStatus from "@/components/ConnectionStatus";

export default function Analytics() {
  const { connectionStatus, stats } = useTokenScanner();
  const [timeframe, setTimeframe] = useState("24h");
  const [network, setNetwork] = useState("all");
  const [location, setLocation] = useLocation();

  // Paper trading toggle - navigates to dashboard and activates paper trading
  const handlePaperTradingToggle = () => {
    setLocation('/?paperTrading=true');
  };

  // Fetch analytics data - now returns array directly
  const { data: tokens = [], isLoading, isError } = useQuery({
    queryKey: ["/api/tokens/recent"],
    select: (data) => Array.isArray(data) ? data : (data?.tokens || [])
  });

  // Calculate analytics from token data
  const analytics = tokens && Array.isArray(tokens) && tokens.length > 0 ? {
    totalTokens: tokens.length,
    averageRiskScore: Math.round(tokens.reduce((sum: number, token: any) => sum + (token.riskScore || 0), 0) / tokens.length),
    averagePotential: Math.round(tokens.reduce((sum: number, token: any) => sum + (token.potentialScore || 0), 0) / tokens.length),
    networkDistribution: {
      ethereum: tokens.filter((t: any) => t.network === 'ethereum').length,
      bsc: tokens.filter((t: any) => t.network === 'bsc').length,
    },
    topPerformers: tokens
      .filter((t: any) => (t.potentialScore || 0) >= 60)
      .sort((a: any, b: any) => (b.potentialScore || 0) - (a.potentialScore || 0))
      .slice(0, 5),
    riskiest: tokens
      .filter((t: any) => (t.riskScore || 0) >= 50)
      .sort((a: any, b: any) => (b.riskScore || 0) - (a.riskScore || 0))
      .slice(0, 5)
  } : null;

  return (
    <div className="min-h-screen bg-background flex" data-testid="analytics-page">
      <Sidebar onPaperTradingToggle={handlePaperTradingToggle} />
      <div className="flex-1 flex flex-col">
        {/* Connection Status Bar */}
        <div className="h-10 bg-card border-b border-border flex items-center justify-between px-6">
          <h2 className="text-lg font-semibold">Analytics Dashboard</h2>
          <ConnectionStatus />
        </div>
        <main className="flex-1 p-6 space-y-6 overflow-auto">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-3xl font-bold gradient-text" data-testid="page-title">Analytics Dashboard</h1>
              <p className="text-muted-foreground mt-1">Performance metrics and token insights</p>
            </div>
            <div className="flex space-x-4">
              <Select value={timeframe} onValueChange={setTimeframe}>
                <SelectTrigger className="w-32" data-testid="timeframe-select">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="1h">1 Hour</SelectItem>
                  <SelectItem value="24h">24 Hours</SelectItem>
                  <SelectItem value="7d">7 Days</SelectItem>
                  <SelectItem value="30d">30 Days</SelectItem>
                </SelectContent>
              </Select>
              <Select value={network} onValueChange={setNetwork}>
                <SelectTrigger className="w-32" data-testid="network-select">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Networks</SelectItem>
                  <SelectItem value="ethereum">Ethereum</SelectItem>
                  <SelectItem value="bsc">BSC</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Key Metrics */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            <Card data-testid="metric-tokens-scanned">
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Tokens Scanned</CardTitle>
                <BarChart3 className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                {isLoading ? (
                  <div className="space-y-2">
                    <div className="h-8 bg-muted animate-pulse rounded" />
                    <div className="h-4 bg-muted animate-pulse rounded w-16" />
                  </div>
                ) : (
                  <>
                    <div className="text-2xl font-bold">{stats?.tokensScanned || 0}</div>
                    <p className="text-xs text-muted-foreground">
                      {stats?.scansPerMinute || 0} per minute
                    </p>
                  </>
                )}
              </CardContent>
            </Card>

            <Card data-testid="metric-alerts">
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Alerts Triggered</CardTitle>
                <TrendingUp className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{stats?.alertsTriggered || 0}</div>
                <p className="text-xs text-muted-foreground">
                  {stats?.profitableDetected || 0} profitable detected
                </p>
              </CardContent>
            </Card>

            <Card data-testid="metric-avg-risk">
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Avg Risk Score</CardTitle>
                <TrendingDown className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{analytics?.averageRiskScore || 0}%</div>
                <p className="text-xs text-muted-foreground">
                  Lower is safer
                </p>
              </CardContent>
            </Card>

            <Card data-testid="metric-avg-potential">
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Avg Potential</CardTitle>
                <TrendingUp className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{analytics?.averagePotential || 0}%</div>
                <p className="text-xs text-muted-foreground">
                  Higher is better
                </p>
              </CardContent>
            </Card>
          </div>

          <Tabs defaultValue="performance" className="space-y-4">
            <TabsList data-testid="analytics-tabs">
              <TabsTrigger value="performance">Performance</TabsTrigger>
              <TabsTrigger value="networks">Networks</TabsTrigger>
              <TabsTrigger value="risks">Risk Analysis</TabsTrigger>
            </TabsList>

            <TabsContent value="performance" className="space-y-4">
              <Card data-testid="top-performers">
                <CardHeader>
                  <CardTitle>Top Performers</CardTitle>
                  <CardDescription>Tokens with highest potential scores</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="space-y-4">
                    {analytics?.topPerformers?.length ? analytics.topPerformers.map((token: any, index: number) => (
                      <div key={token.address} className="flex items-center justify-between p-4 border rounded-lg">
                        <div className="flex items-center space-x-4">
                          <div className="w-8 h-8 bg-primary/10 rounded-full flex items-center justify-center">
                            <span className="text-sm font-bold">#{index + 1}</span>
                          </div>
                          <div>
                            <div className="font-medium">{token.name || 'Unknown'} ({token.symbol || 'N/A'})</div>
                            <div className="text-sm text-muted-foreground">{(token.network || 'unknown').toUpperCase()}</div>
                          </div>
                        </div>
                        <div className="flex items-center space-x-4">
                          <div className="text-right">
                            <div className="font-medium text-accent">{token.potentialScore || 0}%</div>
                            <div className="text-sm text-muted-foreground">Potential</div>
                          </div>
                          <Button size="sm" variant="outline" asChild>
                            <a
                              href={(token.network || 'ethereum') === 'ethereum' 
                                ? `https://app.uniswap.org/#/swap?inputCurrency=ETH&outputCurrency=${token.address}`
                                : `https://pancakeswap.finance/swap?outputCurrency=${token.address}`
                              }
                              target="_blank"
                              rel="noopener noreferrer"
                              data-testid={`buy-${(token.symbol || 'unknown').toLowerCase()}`}
                            >
                              <ExternalLink className="h-4 w-4" />
                            </a>
                          </Button>
                        </div>
                      </div>
                    )) : (
                      <div className="text-center py-8 text-muted-foreground">
                        No performance data available yet
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="networks" className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <Card data-testid="network-distribution">
                  <CardHeader>
                    <CardTitle>Network Distribution</CardTitle>
                    <CardDescription>Token launches by blockchain</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div className="space-y-4">
                      <div className="flex justify-between items-center">
                        <span>Ethereum</span>
                        <span className="font-medium">{analytics?.networkDistribution?.ethereum || 0}</span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span>BSC</span>
                        <span className="font-medium">{analytics?.networkDistribution?.bsc || 0}</span>
                      </div>
                    </div>
                  </CardContent>
                </Card>

                <Card data-testid="scanner-performance">
                  <CardHeader>
                    <CardTitle>Scanner Performance</CardTitle>
                    <CardDescription>Real-time monitoring stats</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div className="space-y-4">
                      <div className="flex justify-between items-center">
                        <span>Success Rate</span>
                        <span className="font-medium text-accent">{stats?.successRate || '0'}%</span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span>Avg Response Time</span>
                        <span className="font-medium">{stats?.avgResponseTimeMs || 0}ms</span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span>Scans Per Minute</span>
                        <span className="font-medium">{stats?.scansPerMinute || 0}</span>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </div>
            </TabsContent>

            <TabsContent value="risks" className="space-y-4">
              <Card data-testid="risky-tokens">
                <CardHeader>
                  <CardTitle>High Risk Tokens</CardTitle>
                  <CardDescription>Tokens flagged with elevated risk scores</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="space-y-4">
                    {analytics?.riskiest?.length ? analytics.riskiest.map((token: any, index: number) => (
                      <div key={token.address} className="flex items-center justify-between p-4 border rounded-lg border-destructive/20">
                        <div className="flex items-center space-x-4">
                          <div className="w-8 h-8 bg-destructive/10 rounded-full flex items-center justify-center">
                            <span className="text-sm font-bold text-destructive">!</span>
                          </div>
                          <div>
                            <div className="font-medium">{token.name || 'Unknown'} ({token.symbol || 'N/A'})</div>
                            <div className="text-sm text-muted-foreground">{(token.network || 'unknown').toUpperCase()}</div>
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="font-medium text-destructive">{token.riskScore || 0}%</div>
                          <div className="text-sm text-muted-foreground">Risk Score</div>
                        </div>
                      </div>
                    )) : (
                      <div className="text-center py-8 text-muted-foreground">
                        No high-risk tokens detected in current dataset
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
        </main>
      </div>
    </div>
  );
}