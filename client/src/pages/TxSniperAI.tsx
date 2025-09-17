import { useState, useEffect } from 'react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Slider } from '@/components/ui/slider';
import { Brain, Zap, Target, TrendingUp, Activity, Settings, ArrowUp, ArrowDown, DollarSign, Save, RotateCcw } from 'lucide-react';
import Sidebar from '../components/layout/Sidebar';
import ConnectionStatus from '@/components/ConnectionStatus';
import { useTokenScanner } from '../hooks/useTokenScanner';
import { useConnection } from '../contexts/ConnectionContext';
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';

interface ExecutedTrade {
  token: string;
  address: string;
  amount: number;
  pattern: string;
  successProbability: number;
  confidence: number;
  expectedReturn: number;
  timestamp: string;
  action: 'BUY' | 'SELL';
  price?: number;
  quantity?: number;
  stopLoss?: number;
  takeProfit?: number;
  riskScore?: number;
  potentialScore?: number;
  recommendation?: string;
  // For SELL trades
  entryPrice?: number;
  profitLoss?: number;
  profitLossPercent?: number;
  exitReason?: string;
  positionDuration?: number;
}

interface TxSniperSettings {
  aiEnabled: boolean;
  confidenceThreshold: number;
  learningMode: boolean;
}

export default function TxSniperAI() {
  const { tokens, isLoading, stats, alerts } = useTokenScanner();
  // Use unified connection context instead of individual WebSocket connection
  const { isConnected, services } = useConnection();
  const txSniperConnected = services.txsniper;
  const { toast } = useToast();
  const queryClient = useQueryClient();
  
  const [aiEnabled, setAiEnabled] = useState(true);
  const [confidenceThreshold, setConfidenceThreshold] = useState([75]);
  const [learningMode, setLearningMode] = useState(true);
  const [executedTrades, setExecutedTrades] = useState<ExecutedTrade[]>([]);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);

  // Fetch executed trades from API as fallback
  const { data: apiTrades } = useQuery({
    queryKey: ['/api/ai/trades'],
    refetchInterval: 5000, // Refresh every 5 seconds
    select: (data: any) => data || []
  });

  // Load settings from API
  const { data: loadedSettings } = useQuery({
    queryKey: ['/api/ai/settings'],
    refetchOnMount: true,
    select: (data: any) => {
      console.log('🔧 TX Sniper API Response:', data);
      return {
        aiEnabled: data.autoTrading?.enabled ?? true,
        confidenceThreshold: data.minConfidenceLevel ?? 75,
        learningMode: data.txSniperLearningMode ?? true
      };
    }
  });

  // Save settings mutation
  const saveSettingsMutation = useMutation({
    mutationFn: async (settings: TxSniperSettings) => {
      const response = await apiRequest('POST', '/api/ai/settings', {
        autoTrading: { enabled: settings.aiEnabled },
        minConfidenceLevel: settings.confidenceThreshold,
        txSniperLearningMode: settings.learningMode
      });
      return response.json();
    },
    onSuccess: () => {
      setHasUnsavedChanges(false);
      toast({
        title: "Settings Saved",
        description: "Your TX Sniper AI settings have been saved successfully.",
      });
      queryClient.invalidateQueries({ queryKey: ['/api/ai/settings'] });
    },
    onError: (error) => {
      toast({
        title: "Save Failed",
        description: "Failed to save settings. Please try again.",
        variant: "destructive",
      });
    }
  });

  // Load settings when API data is available
  useEffect(() => {
    if (loadedSettings) {
      console.log('🔧 Loading TX Sniper settings:', loadedSettings);
      setAiEnabled(loadedSettings.aiEnabled);
      setConfidenceThreshold([loadedSettings.confidenceThreshold]);
      setLearningMode(loadedSettings.learningMode);
      setHasUnsavedChanges(false);
    }
  }, [loadedSettings]);

  // Track changes to settings
  useEffect(() => {
    if (loadedSettings) {
      const currentSettings = {
        aiEnabled,
        confidenceThreshold: confidenceThreshold[0],
        learningMode
      };
      
      const hasChanges = JSON.stringify(currentSettings) !== JSON.stringify(loadedSettings);
      setHasUnsavedChanges(hasChanges);
    }
  }, [aiEnabled, confidenceThreshold, learningMode, loadedSettings]);

  // Handle AI trade executed WebSocket events  
  useEffect(() => {
    // TODO: Re-implement with new WebSocket data structure
    /* if (lastMessage?.type === 'ai_trade_executed') {
      const tradeData = lastMessage.data;
      console.log('🔥 AI Trade Executed:', tradeData);
      
      const newTrade: ExecutedTrade = {
        token: tradeData.token,
        address: tradeData.address,
        amount: tradeData.amount,
        pattern: tradeData.pattern,
        successProbability: tradeData.successProbability,
        confidence: tradeData.confidence,
        expectedReturn: tradeData.expectedReturn,
        timestamp: tradeData.timestamp,
        action: tradeData.action,
        price: tradeData.price,
        quantity: tradeData.quantity,
        stopLoss: tradeData.stopLoss,
        takeProfit: tradeData.takeProfit,
        riskScore: tradeData.riskScore,
        potentialScore: tradeData.potentialScore,
        recommendation: tradeData.recommendation,
        entryPrice: tradeData.entryPrice,
        profitLoss: tradeData.profitLoss,
        profitLossPercent: tradeData.profitLossPercent,
        exitReason: tradeData.exitReason,
        positionDuration: tradeData.positionDuration
      };
      
      setExecutedTrades(prev => {
        // Avoid duplicates and keep only recent 50 trades
        const filtered = prev.filter(trade => 
          !(trade.address === newTrade.address && 
            trade.timestamp === newTrade.timestamp &&
            trade.action === newTrade.action)
        );
        return [newTrade, ...filtered].slice(0, 50);
      });
      
      // Show toast notification
      toast({
        title: `AI ${tradeData.action} Trade Executed`,
        description: `${tradeData.action} ${tradeData.token} at $${tradeData.price?.toFixed(6) || 'Unknown'} (${(tradeData.confidence * 100).toFixed(1)}% confidence)`,
        duration: 5000,
      });
    } */
  }, [toast]);

  // Merge WebSocket trades with API trades, prioritizing WebSocket data
  const allTrades = [...executedTrades, ...(apiTrades || [])]
    .reduce((unique, trade) => {
      const existingIndex = unique.findIndex((t: any) => 
        t.address === trade.address && 
        t.timestamp === trade.timestamp &&
        t.action === trade.action
      );
      if (existingIndex === -1) {
        unique.push(trade);
      }
      return unique;
    }, [] as ExecutedTrade[])
    .sort((a: any, b: any) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
    .slice(0, 50);

  // Save settings function
  const handleSaveSettings = () => {
    const settings: TxSniperSettings = {
      aiEnabled,
      confidenceThreshold: confidenceThreshold[0],
      learningMode
    };
    saveSettingsMutation.mutate(settings);
  };

  // Reset to saved settings
  const handleResetSettings = () => {
    if (loadedSettings) {
      setAiEnabled(loadedSettings.aiEnabled);
      setConfidenceThreshold([loadedSettings.confidenceThreshold]);
      setLearningMode(loadedSettings.learningMode);
      setHasUnsavedChanges(false);
    }
  };

  return (
    <div className="flex h-screen bg-background text-foreground">
      <Sidebar />
      
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Header */}
        <header className="border-b border-border px-6 py-4 bg-gradient-to-r from-purple-500/10 to-blue-500/10">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-4">
              <div className="flex items-center space-x-3">
                <div className="p-2 bg-gradient-to-br from-purple-500 to-blue-500 rounded-lg">
                  <Brain className="h-6 w-6 text-white" />
                </div>
                <div>
                  <h1 className="text-2xl font-bold bg-gradient-to-r from-purple-400 to-blue-400 bg-clip-text text-transparent">
                    TX Sniper AI
                  </h1>
                  <p className="text-sm text-muted-foreground">
                    Advanced AI-powered trading intelligence
                  </p>
                </div>
              </div>
              
              <div className="flex items-center space-x-4">
                <ConnectionStatus />
              </div>
            </div>

            <div className="flex items-center space-x-4">
              <div className="flex items-center space-x-2">
                <span className="text-sm text-muted-foreground">AI Mode</span>
                <Switch
                  checked={aiEnabled}
                  onCheckedChange={setAiEnabled}
                  className="data-[state=checked]:bg-purple-600"
                />
                {aiEnabled && (
                  <Badge variant="secondary" className="bg-purple-500/20 text-purple-300">
                    ACTIVE
                  </Badge>
                )}
              </div>
            </div>
          </div>
        </header>

        {/* Main Content */}
        <div className="flex-1 overflow-auto p-6">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 h-full">
            {/* AI Configuration Panel */}
            <div className="lg:col-span-1 space-y-6">
              <Card className="p-6 bg-gradient-to-br from-purple-500/10 to-blue-500/10 border-purple-500/20">
                <div className="flex items-center space-x-3 mb-4">
                  <Settings className="h-5 w-5 text-purple-400" />
                  <h3 className="text-lg font-semibold text-purple-400">AI Configuration</h3>
                </div>

                <div className="space-y-6">
                  <div>
                    <div className="flex items-center justify-between mb-3">
                      <label className="text-sm font-medium">Confidence Threshold</label>
                      <span className="text-xs text-muted-foreground">{confidenceThreshold[0]}%</span>
                    </div>
                    <Slider
                      value={confidenceThreshold}
                      onValueChange={setConfidenceThreshold}
                      max={100}
                      min={10}
                      step={5}
                      className="w-full"
                    />
                    <p className="text-xs text-muted-foreground mt-1">
                      Minimum AI confidence required for recommendations
                    </p>
                  </div>

                  <div className="flex items-center justify-between">
                    <div>
                      <label className="text-sm font-medium">Learning Mode</label>
                      <p className="text-xs text-muted-foreground">
                        AI learns from trade outcomes
                      </p>
                    </div>
                    <Switch
                      checked={learningMode}
                      onCheckedChange={setLearningMode}
                    />
                  </div>

                  <div className="pt-4 border-t border-border space-y-4">
                    <div className="grid grid-cols-2 gap-4 text-center">
                      <div className="p-3 bg-green-500/10 rounded-lg border border-green-500/20">
                        <div className="text-2xl font-bold text-green-400">
                          {stats?.profitableDetected || 0}
                        </div>
                        <div className="text-xs text-green-300">AI Predictions</div>
                      </div>
                      <div className="p-3 bg-blue-500/10 rounded-lg border border-blue-500/20">
                        <div className="text-2xl font-bold text-blue-400">
                          {stats?.successRate || '0%'}
                        </div>
                        <div className="text-xs text-blue-300">Success Rate</div>
                      </div>
                    </div>

                  </div>
                </div>
              </Card>

              <Card className="p-6">
                <div className="flex items-center space-x-3 mb-4">
                  <Activity className="h-5 w-5 text-blue-400" />
                  <h3 className="text-lg font-semibold">AI Performance</h3>
                </div>

                <div className="space-y-4">
                  <div className="flex justify-between items-center">
                    <span className="text-sm text-muted-foreground">Scans/Min</span>
                    <span className="font-medium">{stats?.scansPerMinute || 0}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-sm text-muted-foreground">Avg Response</span>
                    <span className="font-medium">{stats?.avgResponseTimeMs || 0}ms</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-sm text-muted-foreground">Tokens Analyzed</span>
                    <span className="font-medium">{stats?.tokensScanned || 0}</span>
                  </div>
                </div>
              </Card>
            </div>

            {/* Live AI Trading Activity */}
            <div className="lg:col-span-2">
              <Card className="h-full">
                <div className="p-6 border-b border-border">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center space-x-3">
                      <Target className="h-5 w-5 text-blue-400" />
                      <h3 className="text-lg font-semibold">Live ML Token Analysis</h3>
                    </div>
                    <div className="flex items-center space-x-2">
                      <Button variant="outline" size="sm">
                        <TrendingUp className="h-4 w-4 mr-2" />
                        Refresh
                      </Button>
                    </div>
                  </div>
                  <p className="text-sm text-muted-foreground mt-1">
                    Real-time pattern recognition and confidence analysis
                  </p>
                </div>

                <div className="p-6 space-y-4 overflow-auto" style={{ maxHeight: 'calc(100vh - 400px)' }}>
                  {executedTrades.length === 0 ? (
                    <div className="text-center py-12">
                      <Brain className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
                      <p className="text-muted-foreground">AI is analyzing tokens for trading opportunities...</p>
                      <p className="text-xs text-muted-foreground mt-2">Executed trades will appear here</p>
                    </div>
                  ) : (
                    executedTrades.map((trade, index) => (
                      <Card key={index} className="p-4 bg-gradient-to-r from-green-500/10 to-blue-500/10 border-green-500/20">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center space-x-3">
                            <div className="p-2 bg-green-500/20 rounded-lg">
                              <DollarSign className="h-4 w-4 text-green-400" />
                            </div>
                            <div>
                              <div className="flex items-center space-x-2">
                                <span className="font-semibold text-lg">{trade.token}</span>
                                <Badge className="bg-green-500/20 text-green-300 border-green-500/30">
                                  {trade.action}
                                </Badge>
                              </div>
                              <div className="text-sm text-muted-foreground">
                                ${trade.amount} • {Math.round(trade.confidence * 100)}% Confidence
                              </div>
                            </div>
                          </div>

                          <div className="text-right space-y-1">
                            <div className="flex items-center space-x-2">
                              <TrendingUp className="h-4 w-4 text-green-400" />
                              <span className="text-sm font-medium text-green-400">
                                +{trade.expectedReturn.toFixed(1)}% Expected Return
                              </span>
                            </div>
                            <div className="text-xs text-muted-foreground">
                              {Math.round(trade.successProbability * 100)}% Success Rate
                            </div>
                          </div>
                        </div>

                        <div className="mt-3 pt-3 border-t border-border/50">
                          <div className="text-xs text-muted-foreground">
                            <span className="font-medium">AI Reasoning:</span> {trade.pattern} pattern • 
                            Success Prob: {Math.round(trade.successProbability * 100)}%
                          </div>
                          <div className="text-xs text-muted-foreground mt-1">
                            {new Date(trade.timestamp).toLocaleTimeString()}
                          </div>
                        </div>
                      </Card>
                    ))
                  )}

                  {/* Show recent tokens being analyzed */}
                  {tokens.slice(0, 5).map((token) => (
                    <Card key={token.address} className="p-4 bg-gradient-to-r from-purple-500/5 to-blue-500/5 border-purple-500/10">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center space-x-3">
                          <div className="p-2 bg-purple-500/20 rounded-lg">
                            <Brain className="h-4 w-4 text-purple-400" />
                          </div>
                          <div>
                            <div className="flex items-center space-x-2">
                              <span className="font-semibold">{token.symbol}</span>
                              <Badge variant="outline" className="text-xs">
                                Analyzing
                              </Badge>
                            </div>
                            <div className="text-sm text-muted-foreground">
                              ${token.currentPrice} • {token.potentialScore}% Potential
                            </div>
                          </div>
                        </div>

                        <div className="text-right space-y-1">
                          <div className="flex items-center space-x-2">
                            <Activity className="h-4 w-4 text-blue-400" />
                            <span className="text-sm font-medium">
                              Risk: {token.riskScore}%
                            </span>
                          </div>
                          <div className="text-xs text-muted-foreground">
                            MC: ${token.marketCapUSD}
                          </div>
                        </div>
                      </div>
                    </Card>
                  ))}
                </div>
              </Card>
            </div>
          </div>
        </div>
        
        {/* Fixed Save/Cancel Controls at Bottom */}
        <div className="fixed bottom-0 left-0 right-0 bg-background/95 backdrop-blur-sm border-t border-border p-4 z-50">
          <div className="max-w-7xl mx-auto flex items-center justify-between">
            <div className="flex items-center space-x-4">
              {hasUnsavedChanges && (
                <div className="text-sm text-amber-400 flex items-center space-x-2">
                  <div className="w-2 h-2 bg-amber-400 rounded-full animate-pulse"></div>
                  <span>You have unsaved changes</span>
                </div>
              )}
            </div>
            
            <div className="flex gap-3">
              <Button
                onClick={handleResetSettings}
                disabled={!hasUnsavedChanges}
                variant="outline"
                className="min-w-[100px]"
                data-testid="button-reset-settings"
              >
                <RotateCcw className="h-4 w-4 mr-2" />
                Cancel
              </Button>
              <Button
                onClick={handleSaveSettings}
                disabled={!hasUnsavedChanges || saveSettingsMutation.isPending}
                className="min-w-[120px] bg-purple-600 hover:bg-purple-700"
                data-testid="button-save-settings"
              >
                <Save className="h-4 w-4 mr-2" />
                {saveSettingsMutation.isPending ? 'Saving...' : 'Save Settings'}
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}