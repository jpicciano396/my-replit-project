import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import Header from "@/components/layout/Header";
import Sidebar from "@/components/layout/Sidebar";
import { useWebSocket } from "@/hooks/useWebSocket";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { Star, Trash2, TrendingUp, TrendingDown, ExternalLink } from "lucide-react";
import { Token } from "@shared/schema";

export default function SavedCoins() {
  const { isConnected } = useWebSocket();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  
  // Mock connection status for saved coins page
  const connectionStatus = {
    ethereum: { connected: true, latency: 12 },
    bsc: { connected: true, latency: 8 }
  };

  const { data: savedCoins = [], isLoading } = useQuery<Token[]>({
    queryKey: ['/api/saved-coins'],
    refetchInterval: 30000, // Refresh every 30 seconds
  });

  const removeCoinMutation = useMutation({
    mutationFn: async (tokenAddress: string) => {
      const response = await apiRequest('DELETE', `/api/saved-coins/${tokenAddress}`);
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/saved-coins'] });
      toast({
        title: "Token Removed",
        description: "Token removed from your saved list",
      });
    },
    onError: () => {
      toast({
        title: "Error",
        description: "Failed to remove token",
        variant: "destructive",
      });
    }
  });

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background flex">
        <Sidebar connectionStatus={connectionStatus} />
        <div className="flex-1 flex flex-col">
          <Header stats={null} isConnected={isConnected} />
          <div className="flex-1 flex items-center justify-center">
            <div className="animate-spin w-8 h-8 border-4 border-primary border-t-transparent rounded-full" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background flex" data-testid="saved-coins-page">
      <Sidebar connectionStatus={connectionStatus} />
      <div className="flex-1 flex flex-col">
        <Header stats={null} isConnected={isConnected} />
        <main className="flex-1 p-6 space-y-6 overflow-auto">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-3xl font-bold gradient-text flex items-center space-x-2" data-testid="page-title">
                <Star className="h-8 w-8 text-yellow-500" />
                <span>Saved Coins</span>
                <Badge variant="secondary" className="ml-2">
                  {savedCoins.length}
                </Badge>
              </h1>
              <p className="text-muted-foreground mt-1">Manage your saved tokens and track their performance</p>
            </div>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center space-x-2">
                <Star className="h-5 w-5 text-yellow-500" />
                <span>Your Saved Tokens</span>
              </CardTitle>
              <CardDescription>
                Track and manage your favorite cryptocurrency tokens
              </CardDescription>
            </CardHeader>
            <CardContent>
              {savedCoins.length === 0 ? (
                <div className="text-center py-12">
                  <Star className="h-12 w-12 mx-auto mb-4 opacity-30 text-yellow-500" />
                  <h3 className="text-lg font-medium mb-2">No saved coins yet</h3>
                  <p className="text-muted-foreground mb-4">
                    Save tokens from the main feed or search results to track them here
                  </p>
                  <Button variant="outline" onClick={() => window.location.href = '/'} data-testid="browse-tokens">
                    Browse Tokens
                  </Button>
                </div>
              ) : (
                <ScrollArea className="h-[600px]">
                  <div className="space-y-4">
                    {savedCoins.map((token: Token) => (
                      <div
                        key={token.address}
                        className="p-6 border rounded-lg bg-card hover:bg-muted/50 transition-colors"
                        data-testid={`saved-token-${token.symbol}`}
                      >
                        {/* Header Section */}
                        <div className="flex items-start justify-between mb-4">
                          <div className="flex items-center space-x-4">
                            <div className="w-12 h-12 bg-gradient-to-r from-accent to-primary rounded-full flex items-center justify-center flex-shrink-0">
                              <span className="text-lg font-bold text-background">
                                {token.symbol.charAt(0)}
                              </span>
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center space-x-3 mb-1">
                                <h3 className="font-bold text-xl">{token.symbol}</h3>
                                <Badge variant="outline" className="text-xs">
                                  {token.network?.toUpperCase()}
                                </Badge>
                                {token.contractVerified && (
                                  <Badge variant="outline" className="text-xs text-green-500 border-green-500">
                                    VERIFIED
                                  </Badge>
                                )}
                              </div>
                              <p className="text-sm text-muted-foreground mb-2">
                                {token.name}
                              </p>
                              <p className="text-xs text-muted-foreground crypto-mono bg-muted/30 px-2 py-1 rounded">
                                {token.address}
                              </p>
                            </div>
                          </div>
                          
                          <div className="flex items-center space-x-2">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => window.open(`https://dexscreener.com/search?q=${token.address}`, '_blank')}
                              data-testid={`view-token-${token.symbol}`}
                            >
                              <ExternalLink className="h-4 w-4" />
                            </Button>
                            <Button
                              size="sm"
                              variant="destructive"
                              onClick={() => removeCoinMutation.mutate(token.address)}
                              disabled={removeCoinMutation.isPending}
                              data-testid={`remove-token-${token.symbol}`}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </div>

                        {/* Price Section */}
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-4">
                          <div className="space-y-1">
                            <p className="text-xs text-muted-foreground">Current Price</p>
                            <p className="font-bold text-lg crypto-mono">
                              ${parseFloat(token.currentPrice).toFixed(8)}
                            </p>
                          </div>
                          <div className="space-y-1">
                            <p className="text-xs text-muted-foreground">24h Change</p>
                            <div className="flex items-center space-x-1">
                              {parseFloat(token.priceChange24h || "0") > 0 ? (
                                <TrendingUp className="h-4 w-4 text-green-500" />
                              ) : (
                                <TrendingDown className="h-4 w-4 text-red-500" />
                              )}
                              <span className={`font-bold ${
                                parseFloat(token.priceChange24h || "0") > 0 ? 'text-green-500' : 'text-red-500'
                              }`}>
                                {parseFloat(token.priceChange24h || "0") > 0 ? "+" : ""}
                                {parseFloat(token.priceChange24h || "0").toFixed(2)}%
                              </span>
                            </div>
                          </div>
                          <div className="space-y-1">
                            <p className="text-xs text-muted-foreground">Market Cap</p>
                            <p className="font-semibold crypto-mono">
                              ${parseFloat(token.marketCapUSD || "0").toLocaleString()}
                            </p>
                          </div>
                          <div className="space-y-1">
                            <p className="text-xs text-muted-foreground">Volume 24h</p>
                            <p className="font-semibold crypto-mono">
                              ${parseFloat(token.volume24hUSD || "0").toLocaleString()}
                            </p>
                          </div>
                        </div>

                        {/* Analytics Section */}
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-4">
                          <div className="space-y-1">
                            <p className="text-xs text-muted-foreground">Risk Score</p>
                            <div className="flex items-center space-x-2">
                              <Badge variant={token.riskScore <= 30 ? "default" : token.riskScore <= 60 ? "secondary" : "destructive"}>
                                {token.riskScore}/100
                              </Badge>
                              <span className="text-xs text-muted-foreground">
                                {token.riskScore <= 30 ? "Low" : token.riskScore <= 60 ? "Medium" : "High"}
                              </span>
                            </div>
                          </div>
                          <div className="space-y-1">
                            <p className="text-xs text-muted-foreground">Potential Score</p>
                            <div className="flex items-center space-x-2">
                              <Badge variant={token.potentialScore >= 70 ? "default" : token.potentialScore >= 40 ? "secondary" : "outline"}>
                                {token.potentialScore}/100
                              </Badge>
                              <span className="text-xs text-muted-foreground">
                                {token.potentialScore >= 70 ? "High" : token.potentialScore >= 40 ? "Medium" : "Low"}
                              </span>
                            </div>
                          </div>
                          <div className="space-y-1">
                            <p className="text-xs text-muted-foreground">Liquidity</p>
                            <p className="font-semibold crypto-mono">
                              ${parseFloat(token.liquidityUSD || "0").toLocaleString()}
                            </p>
                          </div>
                          <div className="space-y-1">
                            <p className="text-xs text-muted-foreground">Holders</p>
                            <p className="font-semibold">
                              {token.holderCount.toLocaleString()}
                            </p>
                          </div>
                        </div>

                        {/* Launch Information */}
                        <div className="pt-3 border-t border-border">
                          <div className="flex items-center justify-between text-xs text-muted-foreground">
                            <span>Launched: {new Date(token.launchedAt).toLocaleString()}</span>
                            <span>DEX: {token.dexAddress.substring(0, 8)}...{token.dexAddress.substring(token.dexAddress.length - 6)}</span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </ScrollArea>
              )}
            </CardContent>
          </Card>
        </main>
      </div>
    </div>
  );
}