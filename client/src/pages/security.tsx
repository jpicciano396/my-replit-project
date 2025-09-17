import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import Sidebar from "@/components/layout/Sidebar";
import ConnectionStatus from "@/components/ConnectionStatus";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { Search, Shield, AlertTriangle, CheckCircle, XCircle, ExternalLink } from "lucide-react";
import { useLocation } from "wouter";

interface SecurityAnalysis {
  address: string;
  name: string;
  symbol: string;
  network: string;
  contractVerified: boolean;
  hasRugPullIndicators: boolean;
  liquidityLocked: boolean;
  ownershipRenounced: boolean;
  hasHoneypotTraits: boolean;
  riskScore: number;
  potentialScore: number;
  analysis: {
    security: {
      contractVerified: boolean;
      hasRugPullIndicators: boolean;
      liquidityLocked: boolean;
      ownershipRenounced: boolean;
      hasHoneypotTraits: boolean;
      riskScore: number;
    };
    potential: {
      liquidityScore: number;
      volumeScore: number;
      holderDistribution: number;
      priceAction: number;
      socialSentiment: number;
      potentialScore: number;
    };
    recommendation: string;
  };
}

export default function Security() {
  const { toast } = useToast();
  const [location, setLocation] = useLocation();
  const [tokenAddress, setTokenAddress] = useState("");
  const [analysisResult, setAnalysisResult] = useState<SecurityAnalysis | null>(null);

  // Paper trading toggle - navigates to dashboard and activates paper trading
  const handlePaperTradingToggle = () => {
    setLocation('/?paperTrading=true');
  };

  const analyzeTokenMutation = useMutation({
    mutationFn: async (address: string) => {
      const response = await apiRequest("POST", "/api/analyze-token", { address });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Analysis failed');
      return data;
    },
    onSuccess: (data) => {
      setAnalysisResult(data);
      toast({
        title: "Analysis Complete",
        description: `Security analysis for ${data.symbol} completed`,
      });
    },
    onError: (error: any) => {
      toast({
        title: "Analysis Failed",
        description: error.message || "Unable to analyze token",
        variant: "destructive",
      });
    },
  });

  const handleAnalyze = () => {
    if (!tokenAddress.trim()) {
      toast({
        title: "Invalid Input",
        description: "Please enter a valid token contract address",
        variant: "destructive",
      });
      return;
    }

    if (!/^0x[a-fA-F0-9]{40}$/.test(tokenAddress.trim())) {
      toast({
        title: "Invalid Address",
        description: "Please enter a valid Ethereum/BSC contract address",
        variant: "destructive",
      });
      return;
    }

    analyzeTokenMutation.mutate(tokenAddress.trim());
  };

  const getRiskBadgeColor = (riskScore: number) => {
    if (riskScore >= 70) return "destructive";
    if (riskScore >= 40) return "secondary";
    return "default";
  };

  const getPotentialBadgeColor = (potentialScore: number) => {
    if (potentialScore >= 70) return "default";
    if (potentialScore >= 40) return "secondary";
    return "destructive";
  };

  const getRecommendationColor = (recommendation: string) => {
    switch (recommendation) {
      case "strong_buy": return "text-accent";
      case "consider": return "text-chart-2";
      case "avoid": return "text-destructive";
      default: return "text-muted-foreground";
    }
  };

  return (
    <div className="min-h-screen bg-background flex" data-testid="security-page">
      <Sidebar onPaperTradingToggle={handlePaperTradingToggle} />
      <div className="flex-1 flex flex-col">
        {/* Connection Status Bar */}
        <div className="h-10 bg-card border-b border-border flex items-center justify-between px-6">
          <h2 className="text-lg font-semibold">Security Analysis</h2>
          <ConnectionStatus />
        </div>
        <main className="flex-1 p-6 space-y-6 overflow-auto">
          <div>
            <h1 className="text-3xl font-bold gradient-text" data-testid="page-title">Security Analysis</h1>
            <p className="text-muted-foreground mt-1">Analyze any token for security risks and potential</p>
          </div>

          {/* Analysis Input */}
          <Card data-testid="analysis-input">
            <CardHeader>
              <CardTitle className="flex items-center space-x-2">
                <Shield className="h-5 w-5" />
                <span>Token Analysis</span>
              </CardTitle>
              <CardDescription>
                Enter a token contract address to perform comprehensive security analysis
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="token-address">Contract Address</Label>
                <div className="flex space-x-2">
                  <Input
                    id="token-address"
                    placeholder="0x..."
                    value={tokenAddress}
                    onChange={(e) => setTokenAddress(e.target.value)}
                    className="font-mono"
                    data-testid="token-address-input"
                  />
                  <Button 
                    onClick={handleAnalyze} 
                    disabled={analyzeTokenMutation.isPending}
                    data-testid="analyze-button"
                  >
                    {analyzeTokenMutation.isPending ? (
                      <div className="animate-spin w-4 h-4 border-2 border-white border-t-transparent rounded-full" />
                    ) : (
                      <Search className="h-4 w-4" />
                    )}
                    {analyzeTokenMutation.isPending ? "Analyzing..." : "Analyze"}
                  </Button>
                </div>
              </div>
              <p className="text-sm text-muted-foreground">
                Supports Ethereum and BSC token contracts. Analysis includes rug pull detection, liquidity analysis, and risk scoring.
              </p>
            </CardContent>
          </Card>

          {/* Analysis Results */}
          {analysisResult && (
            <div className="space-y-6">
              {/* Token Info */}
              <Card data-testid="token-info">
                <CardHeader>
                  <CardTitle className="flex items-center justify-between">
                    <div className="flex items-center space-x-2">
                      <span>{analysisResult.name} ({analysisResult.symbol})</span>
                      <Badge variant="outline" className="uppercase">
                        {analysisResult.network}
                      </Badge>
                    </div>
                    <Button size="sm" variant="outline" asChild>
                      <a
                        href={analysisResult.network === 'ethereum' 
                          ? `https://etherscan.io/address/${analysisResult.address}`
                          : `https://bscscan.com/address/${analysisResult.address}`
                        }
                        target="_blank"
                        rel="noopener noreferrer"
                        data-testid="view-contract"
                      >
                        View Contract <ExternalLink className="h-4 w-4 ml-1" />
                      </a>
                    </Button>
                  </CardTitle>
                  <CardDescription className="font-mono">
                    {analysisResult.address}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="text-center">
                      <div className="text-2xl font-bold text-destructive mb-1">
                        {analysisResult.riskScore}%
                      </div>
                      <Badge variant={getRiskBadgeColor(analysisResult.riskScore)} data-testid="risk-badge">
                        Risk Score
                      </Badge>
                    </div>
                    <div className="text-center">
                      <div className="text-2xl font-bold text-accent mb-1">
                        {analysisResult.potentialScore}%
                      </div>
                      <Badge variant={getPotentialBadgeColor(analysisResult.potentialScore)} data-testid="potential-badge">
                        Potential
                      </Badge>
                    </div>
                    <div className="text-center">
                      <div className={`text-lg font-bold mb-1 capitalize ${getRecommendationColor(analysisResult.analysis.recommendation)}`}>
                        {analysisResult.analysis.recommendation.replace('_', ' ')}
                      </div>
                      <Badge variant="outline" data-testid="recommendation-badge">
                        Recommendation
                      </Badge>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* Security Analysis */}
              <Card data-testid="security-analysis">
                <CardHeader>
                  <CardTitle className="flex items-center space-x-2">
                    <Shield className="h-5 w-5" />
                    <span>Security Analysis</span>
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-sm">Contract Verified</span>
                        {analysisResult.analysis.security.contractVerified ? (
                          <CheckCircle className="h-4 w-4 text-accent" />
                        ) : (
                          <XCircle className="h-4 w-4 text-destructive" />
                        )}
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-sm">Liquidity Locked</span>
                        {analysisResult.analysis.security.liquidityLocked ? (
                          <CheckCircle className="h-4 w-4 text-accent" />
                        ) : (
                          <XCircle className="h-4 w-4 text-destructive" />
                        )}
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-sm">Ownership Renounced</span>
                        {analysisResult.analysis.security.ownershipRenounced ? (
                          <CheckCircle className="h-4 w-4 text-accent" />
                        ) : (
                          <XCircle className="h-4 w-4 text-destructive" />
                        )}
                      </div>
                    </div>
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-sm">Rug Pull Indicators</span>
                        {analysisResult.analysis.security.hasRugPullIndicators ? (
                          <div className="flex items-center space-x-1">
                            <AlertTriangle className="h-4 w-4 text-destructive" />
                            <span className="text-sm text-destructive">Detected</span>
                          </div>
                        ) : (
                          <CheckCircle className="h-4 w-4 text-accent" />
                        )}
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-sm">Honeypot Traits</span>
                        {analysisResult.analysis.security.hasHoneypotTraits ? (
                          <div className="flex items-center space-x-1">
                            <AlertTriangle className="h-4 w-4 text-destructive" />
                            <span className="text-sm text-destructive">Detected</span>
                          </div>
                        ) : (
                          <CheckCircle className="h-4 w-4 text-accent" />
                        )}
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* Potential Analysis */}
              <Card data-testid="potential-analysis">
                <CardHeader>
                  <CardTitle>Potential Breakdown</CardTitle>
                  <CardDescription>Detailed scoring factors</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="space-y-4">
                    <div className="flex justify-between items-center">
                      <span className="text-sm">Liquidity Score</span>
                      <span className="font-medium">{analysisResult.analysis.potential.liquidityScore}%</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-sm">Volume Score</span>
                      <span className="font-medium">{analysisResult.analysis.potential.volumeScore}%</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-sm">Holder Distribution</span>
                      <span className="font-medium">{analysisResult.analysis.potential.holderDistribution}%</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-sm">Price Action</span>
                      <span className="font-medium">{analysisResult.analysis.potential.priceAction}%</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-sm">Social Sentiment</span>
                      <span className="font-medium">{analysisResult.analysis.potential.socialSentiment}%</span>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* Quick Actions */}
              <Card data-testid="quick-actions">
                <CardHeader>
                  <CardTitle>Quick Actions</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="flex space-x-2">
                    <Button asChild>
                      <a
                        href={analysisResult.network === 'ethereum' 
                          ? `https://app.uniswap.org/#/swap?inputCurrency=ETH&outputCurrency=${analysisResult.address}`
                          : `https://pancakeswap.finance/swap?outputCurrency=${analysisResult.address}`
                        }
                        target="_blank"
                        rel="noopener noreferrer"
                        data-testid="trade-token"
                      >
                        🚀 Trade on {analysisResult.network === 'ethereum' ? 'Uniswap' : 'PancakeSwap'}
                      </a>
                    </Button>
                    <Button variant="outline" asChild>
                      <a
                        href={analysisResult.network === 'ethereum' 
                          ? `https://dextools.io/app/ether/pair-explorer/${analysisResult.address}`
                          : `https://dextools.io/app/bsc/pair-explorer/${analysisResult.address}`
                        }
                        target="_blank"
                        rel="noopener noreferrer"
                        data-testid="view-dextools"
                      >
                        View on DexTools
                      </a>
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}