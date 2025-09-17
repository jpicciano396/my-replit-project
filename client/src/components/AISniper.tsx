import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { Progress } from '@/components/ui/progress';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Brain, Zap, Target, TrendingUp, TrendingDown, Activity, Settings, Save, RefreshCw, AlertTriangle, CheckCircle, XCircle, BarChart3 } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { apiRequest } from '@/lib/queryClient';

interface AIAnalysis {
  token: {
    address: string;
    symbol: string;
    name: string;
    currentPrice: string;
    priceChange24h: string;
    marketCapUSD: string;
    liquidityUSD: string;
    riskScore: number;
    potentialScore: number;
  };
  prediction: {
    successProbability: number;
    expectedReturn: number;
    riskLevel: number;
    confidence: number;
    patternType: string;
    reasonCode: string;
  };
  recommendation: string;
}

interface AIRecommendation {
  token: {
    address: string;
    symbol: string;
    name: string;
    currentPrice: string;
    marketCapUSD: string;
    liquidityUSD: string;
  };
  recommendation: {
    action: string;
    successProbability: number;
    confidence: number;
    riskLevel: number;
    expectedReturn: number;
    patternType: string;
    reasonCode: string;
  };
  priority: number;
  timestamp: string;
}

interface AISettings {
  riskTolerance: string;
  maxInvestmentPerTrade: number;
  minConfidenceLevel: number;
  maxRiskLevel: number;
  preferredStrategies: string[];
  autoTrading: {
    enabled: boolean;
    maxDailyTrades: number;
    stopLossPercent: number;
    takeProfitPercent: number;
  };
  notifications: {
    highConfidenceTrades: boolean;
    patternAlerts: boolean;
    performanceUpdates: boolean;
  };
}

interface AIPerformance {
  totalPredictions: number;
  correctPredictions: number;
  accuracy: number;
  averageReturn: number;
  averageHoldTime: string;
  bestPerformingPattern: string;
  worstPerformingPattern: string;
  totalProfit: number;
  profitableRatio: number;
  riskAdjustedReturn: number;
  sharpeRatio: number;
  maxDrawdown: number;
  winRate: number;
  avgWin: number;
  avgLoss: number;
  patternPerformance: {
    [key: string]: {
      accuracy: number;
      avgReturn: number;
      count: number;
    };
  };
  recentPerformance: Array<{
    date: string;
    totalReturn: number;
    tradesExecuted: number;
    accuracy: number;
    profitableTrades: number;
    avgHoldTime: string;
  }>;
  lastUpdated: string;
}

export default function AISniper() {
  const [activeTab, setActiveTab] = useState('overview');
  const [aiSettings, setAISettings] = useState<AISettings>({
    riskTolerance: 'moderate',
    maxInvestmentPerTrade: 100,
    minConfidenceLevel: 70,
    maxRiskLevel: 50,
    preferredStrategies: ['momentum', 'volume'],
    autoTrading: {
      enabled: false,
      maxDailyTrades: 5,
      stopLossPercent: 15,
      takeProfitPercent: 25
    },
    notifications: {
      highConfidenceTrades: true,
      patternAlerts: true,
      performanceUpdates: false
    }
  });

  const { toast } = useToast();
  const queryClient = useQueryClient();

  // Get AI token analyses
  const { data: aiAnalyses, isLoading: analysesLoading, refetch: refetchAnalyses } = useQuery<AIAnalysis[]>({
    queryKey: ['/api/ai/analyze-tokens'],
    refetchInterval: 30000, // Update every 30 seconds
  });

  // Get AI recommendations
  const { data: aiRecommendations, isLoading: recommendationsLoading, refetch: refetchRecommendations } = useQuery<AIRecommendation[]>({
    queryKey: ['/api/ai/recommendations'],
    refetchInterval: 60000, // Update every minute
  });

  // Get AI performance metrics
  const { data: aiPerformance, isLoading: performanceLoading } = useQuery<AIPerformance>({
    queryKey: ['/api/ai/performance'],
    refetchInterval: 300000, // Update every 5 minutes
  });

  // Get AI settings
  const { data: loadedSettings } = useQuery<AISettings>({
    queryKey: ['/api/ai/settings'],
  });

  // Save settings mutation
  const saveSettingsMutation = useMutation({
    mutationFn: async (settings: AISettings) => {
      const response = await apiRequest('POST', '/api/ai/settings', settings);
      return await response.json();
    },
    onSuccess: () => {
      toast({
        title: "Settings Saved",
        description: "AI Sniper settings have been saved successfully.",
      });
      queryClient.invalidateQueries({ queryKey: ['/api/ai/settings'] });
    },
    onError: () => {
      toast({
        title: "Save Failed",
        description: "Failed to save AI Sniper settings.",
        variant: "destructive",
      });
    },
  });

  // Load settings when component mounts or settings are loaded
  useEffect(() => {
    if (loadedSettings) {
      setAISettings(loadedSettings);
    }
  }, [loadedSettings]);

  // Load settings from localStorage on mount
  useEffect(() => {
    const savedSettings = localStorage.getItem('aiSniperSettings');
    if (savedSettings) {
      try {
        setAISettings(JSON.parse(savedSettings));
      } catch (error) {
        console.error('Failed to load AI settings:', error);
      }
    }
  }, []);

  // Save to localStorage whenever settings change
  useEffect(() => {
    localStorage.setItem('aiSniperSettings', JSON.stringify(aiSettings));
  }, [aiSettings]);

  const handleSaveSettings = () => {
    saveSettingsMutation.mutate(aiSettings);
  };

  const handleRefresh = () => {
    refetchAnalyses();
    refetchRecommendations();
    toast({
      title: "Refreshing AI Data",
      description: "Updating AI analyses and recommendations...",
    });
  };

  const getRecommendationColor = (action: string) => {
    switch (action) {
      case 'consider': return 'bg-green-500 text-white';
      case 'hold': return 'bg-blue-500 text-white';
      case 'caution': return 'bg-yellow-500 text-white';
      case 'avoid': return 'bg-red-500 text-white';
      default: return 'bg-gray-400 text-white';
    }
  };

  const getConfidenceIcon = (confidence: number) => {
    if (confidence >= 80) return <CheckCircle className="h-4 w-4 text-green-500" />;
    if (confidence >= 60) return <AlertTriangle className="h-4 w-4 text-yellow-500" />;
    return <XCircle className="h-4 w-4 text-red-500" />;
  };

  return (
    <div className="h-full p-6 max-w-7xl mx-auto overflow-y-auto">
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          <Brain className="h-8 w-8 text-blue-500" />
          <div>
            <h2 className="text-2xl font-bold">AI Sniper</h2>
            <p className="text-sm text-muted-foreground">Advanced ML Pattern Recognition & Trading</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <Button
            variant="outline"
            size="sm"
            onClick={handleRefresh}
            disabled={analysesLoading || recommendationsLoading}
            data-testid="button-refresh"
          >
            <RefreshCw className={`h-4 w-4 mr-2 ${(analysesLoading || recommendationsLoading) ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
        <TabsList className="grid w-full grid-cols-4">
          <TabsTrigger value="overview" data-testid="tab-overview">Overview</TabsTrigger>
          <TabsTrigger value="analysis" data-testid="tab-analysis">Live Analysis</TabsTrigger>
          <TabsTrigger value="recommendations" data-testid="tab-recommendations">Recommendations</TabsTrigger>
          <TabsTrigger value="settings" data-testid="tab-settings">Settings</TabsTrigger>
        </TabsList>

        {/* Overview Tab */}
        <TabsContent value="overview" className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* AI Performance Card */}
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2">
                  <BarChart3 className="h-5 w-5" />
                  AI Performance
                </CardTitle>
                <CardDescription>Real-time ML pattern recognition results</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {performanceLoading ? (
                  <div className="space-y-2">
                    <div className="h-4 bg-muted rounded animate-pulse"></div>
                    <div className="h-4 bg-muted rounded animate-pulse"></div>
                    <div className="h-4 bg-muted rounded animate-pulse"></div>
                  </div>
                ) : aiPerformance ? (
                  <>
                    <div className="text-center">
                      <div className={`text-2xl font-bold ${aiPerformance.averageReturn > 0 ? 'text-green-500' : 'text-red-500'}`}>
                        +{aiPerformance.averageReturn}%
                      </div>
                      <p className="text-sm text-muted-foreground">Average Return</p>
                    </div>
                    <Separator />
                    <div className="space-y-2">
                      <div className="flex justify-between" data-testid="ai-accuracy">
                        <span className="text-sm">Accuracy:</span>
                        <span className="text-sm font-medium">{aiPerformance.accuracy}%</span>
                      </div>
                      <div className="flex justify-between" data-testid="ai-win-rate">
                        <span className="text-sm">Win Rate:</span>
                        <span className="text-sm font-medium">{aiPerformance.winRate}%</span>
                      </div>
                      <div className="flex justify-between" data-testid="ai-avg-hold-time">
                        <span className="text-sm">Avg Hold Time:</span>
                        <span className="text-sm font-medium">{aiPerformance.averageHoldTime}</span>
                      </div>
                      <div className="flex justify-between" data-testid="ai-sharpe-ratio">
                        <span className="text-sm">Sharpe Ratio:</span>
                        <span className="text-sm font-medium">{aiPerformance.sharpeRatio}</span>
                      </div>
                    </div>
                  </>
                ) : (
                  <p className="text-sm text-muted-foreground text-center">No performance data available</p>
                )}
              </CardContent>
            </Card>

            {/* Pattern Performance */}
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2">
                  <Target className="h-5 w-5" />
                  Pattern Analysis
                </CardTitle>
                <CardDescription>ML pattern recognition breakdown</CardDescription>
              </CardHeader>
              <CardContent>
                {performanceLoading ? (
                  <div className="space-y-2">
                    <div className="h-4 bg-muted rounded animate-pulse"></div>
                    <div className="h-4 bg-muted rounded animate-pulse"></div>
                    <div className="h-4 bg-muted rounded animate-pulse"></div>
                  </div>
                ) : aiPerformance?.patternPerformance ? (
                  <div className="space-y-3">
                    {Object.entries(aiPerformance.patternPerformance).map(([pattern, data]) => (
                      <div key={pattern} className="space-y-1">
                        <div className="flex justify-between text-sm">
                          <span className="capitalize">{pattern}</span>
                          <span className="font-medium">{data.accuracy}%</span>
                        </div>
                        <Progress value={data.accuracy} className="h-2" />
                        <div className="flex justify-between text-xs text-muted-foreground">
                          <span>{data.count} trades</span>
                          <span>+{data.avgReturn}% avg</span>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground text-center">No pattern data available</p>
                )}
              </CardContent>
            </Card>

            {/* Current Strategy */}
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2">
                  <Settings className="h-5 w-5" />
                  Active Strategy
                </CardTitle>
                <CardDescription>Current AI configuration</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-3">
                  <div className="flex justify-between">
                    <span className="text-sm">Risk Level:</span>
                    <Badge variant="outline" className="capitalize">{aiSettings.riskTolerance}</Badge>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-sm">Max Investment:</span>
                    <span className="text-sm font-medium">${aiSettings.maxInvestmentPerTrade}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-sm">Min Confidence:</span>
                    <span className="text-sm font-medium">{aiSettings.minConfidenceLevel}%</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-sm">Auto Trading:</span>
                    <Badge variant={aiSettings.autoTrading.enabled ? "default" : "secondary"}>
                      {aiSettings.autoTrading.enabled ? "Enabled" : "Disabled"}
                    </Badge>
                  </div>
                </div>
                <div className="pt-2">
                  <p className="text-xs text-muted-foreground mb-2">Preferred Strategies:</p>
                  <div className="flex flex-wrap gap-1">
                    {aiSettings.preferredStrategies.map((strategy) => (
                      <Badge key={strategy} variant="outline" className="text-xs capitalize">
                        {strategy}
                      </Badge>
                    ))}
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Recent Performance Chart */}
          {aiPerformance?.recentPerformance && (
            <Card>
              <CardHeader>
                <CardTitle>Recent Performance</CardTitle>
                <CardDescription>Daily AI trading performance over the last week</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-7 gap-2">
                  {aiPerformance.recentPerformance.map((day, index) => (
                    <div key={index} className="text-center p-2 bg-muted rounded-lg">
                      <div className="text-xs text-muted-foreground mb-1">
                        {new Date(day.date).toLocaleDateString('en-US', { weekday: 'short' })}
                      </div>
                      <div className={`text-lg font-bold ${day.totalReturn > 0 ? 'text-green-500' : 'text-red-500'}`}>
                        {day.totalReturn > 0 ? '+' : ''}{day.totalReturn}%
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {day.tradesExecuted} trades
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {day.accuracy}% acc
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        {/* Live Analysis Tab */}
        <TabsContent value="analysis" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Activity className="h-5 w-5" />
                Live ML Token Analysis
              </CardTitle>
              <CardDescription>Real-time pattern recognition and confidence analysis</CardDescription>
            </CardHeader>
            <CardContent>
              {analysesLoading ? (
                <div className="space-y-4">
                  {[...Array(5)].map((_, i) => (
                    <div key={i} className="flex items-center space-x-4 p-4 border rounded-lg">
                      <div className="w-12 h-12 bg-muted rounded animate-pulse"></div>
                      <div className="flex-1 space-y-2">
                        <div className="h-4 bg-muted rounded animate-pulse"></div>
                        <div className="h-3 bg-muted rounded animate-pulse w-2/3"></div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : aiAnalyses && aiAnalyses.length > 0 ? (
                <div className="space-y-4" data-testid="ai-analyses-list">
                  {aiAnalyses.map((analysis, index) => (
                    <div key={analysis.token.address} className="border rounded-lg p-4 hover:bg-muted/50 transition-colors">
                      <div className="flex items-start justify-between">
                        <div className="flex items-center gap-4">
                          <div className="flex flex-col items-center">
                            <div className={`w-3 h-3 rounded-full ${getRecommendationColor(analysis.recommendation).split(' ')[0]}`}></div>
                            <Badge className={getRecommendationColor(analysis.recommendation)} data-testid={`recommendation-${analysis.token.symbol}`}>
                              {analysis.recommendation.replace('_', ' ').toUpperCase()}
                            </Badge>
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <h3 className="font-semibold" data-testid={`token-symbol-${analysis.token.symbol}`}>{analysis.token.symbol}</h3>
                              <span className="text-sm text-muted-foreground">{analysis.token.name}</span>
                            </div>
                            <div className="flex items-center gap-4 mt-1 text-sm text-muted-foreground">
                              <span>Price: ${parseFloat(analysis.token.currentPrice).toFixed(6)}</span>
                              <span className={parseFloat(analysis.token.priceChange24h) >= 0 ? 'text-green-500' : 'text-red-500'}>
                                {analysis.token.priceChange24h}%
                              </span>
                              <span>MC: ${parseFloat(analysis.token.marketCapUSD).toLocaleString()}</span>
                            </div>
                          </div>
                        </div>
                        
                        <div className="flex items-center gap-6 text-right">
                          <div>
                            <div className="flex items-center gap-1 mb-1">
                              {getConfidenceIcon(analysis.prediction.confidence)}
                              <span className="text-sm font-medium" data-testid={`confidence-${analysis.token.symbol}`}>
                                {analysis.prediction.confidence}% Confidence
                              </span>
                            </div>
                            <div className="text-xs text-muted-foreground">
                              Success: {analysis.prediction.successProbability}%
                            </div>
                          </div>
                          
                          <div>
                            <div className="text-sm font-medium text-green-500" data-testid={`expected-return-${analysis.token.symbol}`}>
                              +{analysis.prediction.expectedReturn}%
                            </div>
                            <div className="text-xs text-muted-foreground">
                              Expected Return
                            </div>
                          </div>
                          
                          <div>
                            <Badge variant="outline" className="capitalize" data-testid={`pattern-${analysis.token.symbol}`}>
                              {analysis.prediction.patternType}
                            </Badge>
                            <div className="text-xs text-muted-foreground mt-1">
                              Risk: {analysis.prediction.riskLevel}%
                            </div>
                          </div>
                        </div>
                      </div>
                      
                      {analysis.prediction.reasonCode && (
                        <div className="mt-3 pt-3 border-t">
                          <p className="text-sm text-muted-foreground italic">
                            AI Reasoning: {analysis.prediction.reasonCode}
                          </p>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-center py-8">
                  <Brain className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
                  <p className="text-muted-foreground">No tokens available for analysis</p>
                  <p className="text-sm text-muted-foreground mt-1">Wait for new token launches to see AI analysis</p>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Recommendations Tab */}
        <TabsContent value="recommendations" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Zap className="h-5 w-5" />
                AI Trade Recommendations
              </CardTitle>
              <CardDescription>High-confidence ML-powered trade suggestions</CardDescription>
            </CardHeader>
            <CardContent>
              {recommendationsLoading ? (
                <div className="space-y-4">
                  {[...Array(3)].map((_, i) => (
                    <div key={i} className="border rounded-lg p-4">
                      <div className="h-4 bg-muted rounded animate-pulse mb-2"></div>
                      <div className="h-3 bg-muted rounded animate-pulse w-2/3"></div>
                    </div>
                  ))}
                </div>
              ) : aiRecommendations && aiRecommendations.length > 0 ? (
                <div className="space-y-4" data-testid="ai-recommendations-list">
                  {aiRecommendations.map((rec, index) => (
                    <div key={rec.token.address} className="border rounded-lg p-4 hover:bg-muted/50 transition-colors">
                      <div className="flex items-start justify-between">
                        <div>
                          <div className="flex items-center gap-3 mb-2">
                            <Badge className={getRecommendationColor(rec.recommendation.action)} data-testid={`rec-action-${rec.token.symbol}`}>
                              {rec.recommendation.action.replace('_', ' ').toUpperCase()}
                            </Badge>
                            <h3 className="font-semibold" data-testid={`rec-token-${rec.token.symbol}`}>{rec.token.symbol}</h3>
                            <span className="text-sm text-muted-foreground">Priority: {rec.priority}</span>
                          </div>
                          <div className="grid grid-cols-3 gap-4 text-sm">
                            <div>
                              <span className="text-muted-foreground">Success Probability:</span>
                              <div className="font-medium text-green-500">{rec.recommendation.successProbability}%</div>
                            </div>
                            <div>
                              <span className="text-muted-foreground">AI Confidence:</span>
                              <div className="font-medium">{rec.recommendation.confidence}%</div>
                            </div>
                            <div>
                              <span className="text-muted-foreground">Expected Return:</span>
                              <div className="font-medium text-green-500">+{rec.recommendation.expectedReturn}%</div>
                            </div>
                          </div>
                        </div>
                        
                        <div className="text-right">
                          <div className="text-sm text-muted-foreground">Risk Level</div>
                          <div className="font-medium">{rec.recommendation.riskLevel}%</div>
                          <Progress value={100 - rec.recommendation.riskLevel} className="w-20 h-2 mt-1" />
                        </div>
                      </div>
                      
                      <div className="mt-3 pt-3 border-t flex justify-between items-center text-sm">
                        <div>
                          <span className="text-muted-foreground">Pattern: </span>
                          <Badge variant="outline" className="capitalize">{rec.recommendation.patternType}</Badge>
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {new Date(rec.timestamp).toLocaleTimeString()}
                        </div>
                      </div>
                      
                      {rec.recommendation.reasonCode && (
                        <div className="mt-2 p-2 bg-muted rounded text-sm">
                          <span className="font-medium">AI Analysis: </span>
                          {rec.recommendation.reasonCode}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-center py-8">
                  <Target className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
                  <p className="text-muted-foreground">No high-confidence recommendations available</p>
                  <p className="text-sm text-muted-foreground mt-1">Lower your confidence threshold in settings to see more recommendations</p>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Settings Tab */}
        <TabsContent value="settings" className="space-y-6 max-h-[calc(100vh-200px)] overflow-y-auto">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Risk & Investment Settings */}
            <Card>
              <CardHeader>
                <CardTitle>Risk & Investment</CardTitle>
                <CardDescription>Configure your AI trading risk parameters</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <Label>Risk Tolerance</Label>
                  <Select 
                    value={aiSettings.riskTolerance} 
                    onValueChange={(value) => setAISettings({...aiSettings, riskTolerance: value})}
                  >
                    <SelectTrigger data-testid="select-risk-tolerance">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="conservative">Conservative</SelectItem>
                      <SelectItem value="moderate">Moderate</SelectItem>
                      <SelectItem value="aggressive">Aggressive</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                
                <div className="space-y-2">
                  <Label>Max Investment per Trade ($)</Label>
                  <Input
                    type="number"
                    value={aiSettings.maxInvestmentPerTrade}
                    onChange={(e) => setAISettings({...aiSettings, maxInvestmentPerTrade: parseInt(e.target.value) || 0})}
                    data-testid="input-max-investment"
                  />
                </div>
                
                <div className="space-y-2">
                  <Label>Minimum Confidence Level (%)</Label>
                  <div className="flex items-center space-x-2">
                    <Input
                      type="number"
                      min="0"
                      max="100"
                      value={aiSettings.minConfidenceLevel}
                      onChange={(e) => setAISettings({...aiSettings, minConfidenceLevel: parseInt(e.target.value) || 0})}
                      className="w-20"
                      data-testid="input-min-confidence"
                    />
                    <Progress value={aiSettings.minConfidenceLevel} className="flex-1" />
                  </div>
                </div>
                
                <div className="space-y-2">
                  <Label>Maximum Risk Level (%)</Label>
                  <div className="flex items-center space-x-2">
                    <Input
                      type="number"
                      min="0"
                      max="100"
                      value={aiSettings.maxRiskLevel}
                      onChange={(e) => setAISettings({...aiSettings, maxRiskLevel: parseInt(e.target.value) || 0})}
                      className="w-20"
                      data-testid="input-max-risk"
                    />
                    <Progress value={100 - aiSettings.maxRiskLevel} className="flex-1" />
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Strategy Settings */}
            <Card>
              <CardHeader>
                <CardTitle>AI Strategy</CardTitle>
                <CardDescription>Select preferred ML pattern recognition strategies</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <Label>Preferred Strategies</Label>
                  <div className="space-y-2">
                    {['momentum', 'volume', 'timing', 'risk', 'historical'].map((strategy) => (
                      <div key={strategy} className="flex items-center space-x-2">
                        <input
                          type="checkbox"
                          id={strategy}
                          checked={aiSettings.preferredStrategies.includes(strategy)}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setAISettings({
                                ...aiSettings,
                                preferredStrategies: [...aiSettings.preferredStrategies, strategy]
                              });
                            } else {
                              setAISettings({
                                ...aiSettings,
                                preferredStrategies: aiSettings.preferredStrategies.filter(s => s !== strategy)
                              });
                            }
                          }}
                          className="rounded"
                          data-testid={`checkbox-strategy-${strategy}`}
                        />
                        <Label htmlFor={strategy} className="capitalize text-sm">{strategy} Pattern Recognition</Label>
                      </div>
                    ))}
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Auto Trading Settings */}
            <Card>
              <CardHeader>
                <CardTitle>Auto Trading</CardTitle>
                <CardDescription>Configure automated AI trading parameters</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <Label>Max Daily Trades</Label>
                  <Input
                    type="number"
                    min="1"
                    max="1000"
                    value={aiSettings.autoTrading.maxDailyTrades}
                    onChange={(e) => setAISettings({
                      ...aiSettings,
                      autoTrading: {...aiSettings.autoTrading, maxDailyTrades: parseInt(e.target.value) || 1}
                    })}
                    data-testid="input-max-daily-trades"
                  />
                </div>
                
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Stop Loss (%)</Label>
                    <Input
                      type="number"
                      value={aiSettings.autoTrading.stopLossPercent}
                      onChange={(e) => setAISettings({
                        ...aiSettings,
                        autoTrading: {...aiSettings.autoTrading, stopLossPercent: parseInt(e.target.value) || 0}
                      })}
                      data-testid="input-stop-loss"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Take Profit (%)</Label>
                    <Input
                      type="number"
                      value={aiSettings.autoTrading.takeProfitPercent}
                      onChange={(e) => setAISettings({
                        ...aiSettings,
                        autoTrading: {...aiSettings.autoTrading, takeProfitPercent: parseInt(e.target.value) || 0}
                      })}
                      data-testid="input-take-profit"
                    />
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Notifications */}
            <Card>
              <CardHeader>
                <CardTitle>Notifications</CardTitle>
                <CardDescription>Configure AI alert preferences</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <Label>High Confidence Trades</Label>
                    <p className="text-sm text-muted-foreground">Notify on 80%+ confidence trades</p>
                  </div>
                  <Switch
                    checked={aiSettings.notifications.highConfidenceTrades}
                    onCheckedChange={(checked) => setAISettings({
                      ...aiSettings,
                      notifications: {...aiSettings.notifications, highConfidenceTrades: checked}
                    })}
                    data-testid="switch-high-confidence-notifications"
                  />
                </div>
                
                <div className="flex items-center justify-between">
                  <div>
                    <Label>Pattern Alerts</Label>
                    <p className="text-sm text-muted-foreground">Notify on new pattern detections</p>
                  </div>
                  <Switch
                    checked={aiSettings.notifications.patternAlerts}
                    onCheckedChange={(checked) => setAISettings({
                      ...aiSettings,
                      notifications: {...aiSettings.notifications, patternAlerts: checked}
                    })}
                    data-testid="switch-pattern-notifications"
                  />
                </div>
                
                <div className="flex items-center justify-between">
                  <div>
                    <Label>Performance Updates</Label>
                    <p className="text-sm text-muted-foreground">Daily performance summaries</p>
                  </div>
                  <Switch
                    checked={aiSettings.notifications.performanceUpdates}
                    onCheckedChange={(checked) => setAISettings({
                      ...aiSettings,
                      notifications: {...aiSettings.notifications, performanceUpdates: checked}
                    })}
                    data-testid="switch-performance-notifications"
                  />
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Save Settings */}
          <div className="flex justify-end">
            <Button 
              onClick={handleSaveSettings}
              disabled={saveSettingsMutation.isPending}
              data-testid="button-save-settings"
            >
              <Save className="h-4 w-4 mr-2" />
              {saveSettingsMutation.isPending ? 'Saving...' : 'Save Settings'}
            </Button>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}