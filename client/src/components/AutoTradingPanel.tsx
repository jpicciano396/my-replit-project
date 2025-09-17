import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Slider } from '@/components/ui/slider';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { AlertTriangle, Target, TrendingUp, Zap, Shield, Rocket, Save, RotateCcw, X } from 'lucide-react';
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";

export function AutoTradingPanel() {
  const { toast } = useToast();
  
  // Auto trading configuration panel - toggle is on main dashboard only
  const [autoTradingEnabled, setAutoTradingEnabled] = useState(false); // Status display only
  const [isLoading, setIsLoading] = useState(false);
  
  // Settings state
  const [originalSettings, setOriginalSettings] = useState({});
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [profitTarget, setProfitTarget] = useState([100000000]);
  const [momentumTrigger, setMomentumTrigger] = useState(100);
  const [explosiveGainMode, setExplosiveGainMode] = useState(false);
  const [speedMode, setSpeedMode] = useState('ultra');
  const [limitOrderMode, setLimitOrderMode] = useState(false);
  const [limitEntryPercent, setLimitEntryPercent] = useState(25);
  const [quickExitPercent, setQuickExitPercent] = useState(10000000);
  const [exitTarget1, setExitTarget1] = useState(100000);
  const [exitTarget2, setExitTarget2] = useState(1000000);
  const [exitTarget3, setExitTarget3] = useState(100000000);
  const [trailingStopPercent, setTrailingStopPercent] = useState(20);
  const [stopLoss, setStopLoss] = useState([20]);
  const [investmentETH, setInvestmentETH] = useState('0.1');
  const [investmentBNB, setInvestmentBNB] = useState('0.5');
  const [maxDailyUSD, setMaxDailyUSD] = useState('1000');
  const [minPotential, setMinPotential] = useState([75]);
  const [maxRisk, setMaxRisk] = useState([40]);
  const [selectedNetwork, setSelectedNetwork] = useState<'mainnet' | 'layer2'>('mainnet');
  const [isMultiExitMode, setIsMultiExitMode] = useState(true);
  const [enableRiskFilter, setEnableRiskFilter] = useState(false);
  const [allowedRecommendations, setAllowedRecommendations] = useState<string[]>(['consider', 'strong_buy']);

  // Load initial settings and status on component mount
  useEffect(() => {
    loadSettings();
  }, []);


  const loadSettings = async () => {
    setIsLoading(true);
    try {
      const response = await apiRequest('GET', '/api/auto-buy/settings');
      const data = await response.json();
      
      // Support both {settings: {...}} and flat root response formats
      const settings = data?.settings ?? data ?? {};
      
      // Update all state values from API response
      if (settings.takeProfitPercent) setProfitTarget([settings.takeProfitPercent]);
      if (settings.stopLossPercent) setStopLoss([settings.stopLossPercent]);
      if (settings.investmentAmountETH) setInvestmentETH(settings.investmentAmountETH);
      if (settings.investmentAmountBNB) setInvestmentBNB(settings.investmentAmountBNB);
      if (settings.maxDailyInvestment) setMaxDailyUSD(settings.maxDailyInvestment.toString());
      if (settings.minPotentialScore) setMinPotential([settings.minPotentialScore]);
      if (settings.maxRiskScore) setMaxRisk([settings.maxRiskScore]);
      if (settings.allowedRecommendations) setAllowedRecommendations(settings.allowedRecommendations);
      // Multi-target exit system settings
      if (data.exitTarget1 !== undefined) setExitTarget1(data.exitTarget1);
      if (data.exitTarget2 !== undefined) setExitTarget2(data.exitTarget2);
      if (data.exitTarget3 !== undefined) setExitTarget3(data.exitTarget3);
      if (data.isMultiExitMode !== undefined) setIsMultiExitMode(data.isMultiExitMode);
      // Network speed selection
      if (data.selectedNetwork !== undefined) setSelectedNetwork(data.selectedNetwork);
      // Advanced trading settings
      if (data.momentumTrigger !== undefined) setMomentumTrigger(data.momentumTrigger);
      if (data.explosiveGainMode !== undefined) setExplosiveGainMode(data.explosiveGainMode);
      if (data.speedMode !== undefined) setSpeedMode(data.speedMode);
      if (data.limitOrderMode !== undefined) setLimitOrderMode(data.limitOrderMode);
      if (data.limitEntryPercent !== undefined) setLimitEntryPercent(data.limitEntryPercent);
      if (data.quickExitPercent !== undefined) setQuickExitPercent(data.quickExitPercent);
      if (data.trailingStopPercent !== undefined) setTrailingStopPercent(data.trailingStopPercent);
      if (data.enableRiskFilter !== undefined) setEnableRiskFilter(data.enableRiskFilter);
      
      // Set auto trading status
      setAutoTradingEnabled(data.isEnabled || false);
      
      // Create current settings for tracking changes
      const currentSettings = {
        profitTarget: data.takeProfitPercent || 500,
        stopLoss: data.stopLossPercent || 20,
        investmentETH: data.investmentAmountETH || '0.1',
        investmentBNB: data.investmentAmountBNB || '0.5',
        maxDailyUSD: (data.maxDailyInvestment || 1000).toString(),
        minPotential: data.minPotentialScore || 10,
        maxRisk: data.maxRiskScore || 80,
        allowedRecommendations: data.allowedRecommendations || ['consider'],
        isEnabled: data.isEnabled || false,
        // Multi-target exit system settings
        exitTarget1: data.exitTarget1 || 500,
        exitTarget2: data.exitTarget2 || 1500,
        exitTarget3: data.exitTarget3 || 5000,
        isMultiExitMode: data.isMultiExitMode !== undefined ? data.isMultiExitMode : true,
        // Network speed selection
        selectedNetwork: data.selectedNetwork || 'mainnet',
        // Advanced trading settings
        momentumTrigger: data.momentumTrigger || 100,
        explosiveGainMode: data.explosiveGainMode || false,
        speedMode: data.speedMode || 'ultra',
        limitOrderMode: data.limitOrderMode || false,
        limitEntryPercent: data.limitEntryPercent || 25,
        quickExitPercent: data.quickExitPercent || 1000,
        trailingStopPercent: data.trailingStopPercent || 20,
        enableRiskFilter: data.enableRiskFilter || false
      };
      
      setOriginalSettings(currentSettings);
      setHasUnsavedChanges(false);
    } catch (error) {
      console.error('Failed to load settings:', error);
      // Set defaults on error
      setProfitTarget([500]);
      setStopLoss([20]);
      setInvestmentETH('0.1');
      setInvestmentBNB('0.5');
      setMaxDailyUSD('1000');
      setMinPotential([10]);
      setMaxRisk([80]);
      setAllowedRecommendations(['consider']);
    } finally {
      setIsLoading(false);
    }
  };


  const saveSettings = async () => {
    try {
      setIsLoading(true);
      const settings = {
        isEnabled: autoTradingEnabled,
        profitTarget: profitTarget[0],
        stopLoss: stopLoss[0],
        investmentAmountETH: parseFloat(investmentETH),
        investmentAmountBNB: parseFloat(investmentBNB),
        maxDailyInvestment: parseInt(maxDailyUSD),
        minPotentialScore: minPotential[0],
        maxRiskScore: maxRisk[0],
        allowedRecommendations,
        // Multi-target exit system settings
        exitTarget1,
        exitTarget2,
        exitTarget3,
        isMultiExitMode,
        // Network speed selection
        selectedNetwork,
        // Advanced trading settings
        momentumTrigger,
        explosiveGainMode,
        speedMode,
        limitOrderMode,
        limitEntryPercent,
        quickExitPercent,
        trailingStopPercent,
        enableRiskFilter
      };

      await apiRequest('POST', '/api/auto-buy/settings', settings);
      
      // Reload settings from server to get the latest state
      await loadSettings();
      
      toast({
        title: "Settings Saved",
        description: "Your auto trading settings have been saved successfully.",
      });
    } catch (error) {
      console.error('Failed to save settings:', error);
      toast({
        title: "Error",
        description: "Failed to save settings. Please try again.",
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
    }
  };

  const clearSettings = () => {
    // Reset to original values
    const original = originalSettings as any;
    setProfitTarget([original.profitTarget || 500]);
    setMomentumTrigger(original.momentumTrigger || 100);
    setExplosiveGainMode(original.explosiveGainMode || false);
    setSpeedMode(original.speedMode || 'ultra');
    setLimitOrderMode(original.limitOrderMode || false);
    setLimitEntryPercent(original.limitEntryPercent || 25);
    setQuickExitPercent(original.quickExitPercent || 1000);
    setExitTarget1(original.exitTarget1 || 500);
    setExitTarget2(original.exitTarget2 || 1500);
    setExitTarget3(original.exitTarget3 || 5000);
    setTrailingStopPercent(original.trailingStopPercent || 20);
    setStopLoss([original.stopLoss || 20]);
    setInvestmentETH(original.investmentETH || '0.1');
    setInvestmentBNB(original.investmentBNB || '0.5');
    setMaxDailyUSD(original.maxDailyUSD || '1000');
    setMinPotential([original.minPotential || 75]);
    setMaxRisk([original.maxRisk || 40]);
    setSelectedNetwork(original.selectedNetwork || 'mainnet');
    setIsMultiExitMode(original.isMultiExitMode || true);
    setEnableRiskFilter(original.enableRiskFilter || false);
    setHasUnsavedChanges(false);
    
    toast({
      title: "Settings Cleared",
      description: "All changes have been reverted to last saved state.",
    });
  };

  const resetToDefaults = () => {
    // Reset to default values
    setProfitTarget([500]);
    setMomentumTrigger(100);
    setExplosiveGainMode(false);
    setSpeedMode('ultra');
    setLimitOrderMode(false);
    setLimitEntryPercent(25);
    setQuickExitPercent(1000);
    setExitTarget1(500);
    setExitTarget2(1500);
    setExitTarget3(5000);
    setTrailingStopPercent(20);
    setStopLoss([20]);
    setInvestmentETH('0.1');
    setInvestmentBNB('0.5');
    setMaxDailyUSD('1000');
    setMinPotential([75]);
    setMaxRisk([40]);
    setSelectedNetwork('mainnet');
    setIsMultiExitMode(true);
    setEnableRiskFilter(false);
    setHasUnsavedChanges(true);
    
    toast({
      title: "Reset to Defaults",
      description: "All settings have been reset to default values. Click Save to confirm.",
    });
  };

  // Mark as having unsaved changes when any setting changes
  useEffect(() => {
    setHasUnsavedChanges(true);
  }, [profitTarget, momentumTrigger, explosiveGainMode, speedMode, limitOrderMode, 
      limitEntryPercent, quickExitPercent, exitTarget1, exitTarget2, exitTarget3, 
      trailingStopPercent, stopLoss, investmentETH, investmentBNB, maxDailyUSD, 
      minPotential, maxRisk, selectedNetwork, isMultiExitMode, enableRiskFilter]);

  const handleProfitTargetChange = (value: string) => {
    const numValue = Math.min(Math.max(parseFloat(value) || 0, 0), 1000000000);
    setProfitTarget([numValue]);
  };

  return (
    <div className="space-y-6">

      {/* Header */}
      <Card className="bg-gradient-to-r from-blue-900/20 to-purple-900/20 border-blue-500/20">
        <CardHeader className="text-center">
          <CardTitle className="flex items-center justify-center gap-2 text-xl">
            <Target className="h-5 w-5 text-blue-400" />
            Auto Trading Configuration
          </CardTitle>
          <CardDescription>
            Configure your automated trading parameters and risk management settings. Toggle Auto HFT Mode from the main dashboard.
          </CardDescription>
        </CardHeader>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Trading Settings */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Target className="h-5 w-5 text-blue-400" />
              HFT Trading Configuration
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-6">
            {/* Trading Status - Display only */}
            <div className={`p-4 rounded-lg border ${autoTradingEnabled 
              ? 'bg-green-900/10 border-green-500/20' 
              : 'bg-gray-900/10 border-gray-500/20'}`}>
              <div className="flex items-center gap-2">
                <div className={`h-2 w-2 rounded-full ${autoTradingEnabled 
                  ? 'bg-green-400 animate-pulse' 
                  : 'bg-gray-400'}`}></div>
                <span className={`text-sm font-medium ${autoTradingEnabled 
                  ? 'text-green-400' 
                  : 'text-gray-400'}`}>
                  {autoTradingEnabled ? 'AUTO HFT ACTIVE' : 'AUTO HFT DISABLED'}
                </span>
              </div>
              <div className="text-xs text-muted-foreground mt-1">
                {autoTradingEnabled 
                  ? 'Auto HFT is running - controlled from main dashboard' 
                  : 'Configure settings here, toggle Auto HFT from main dashboard'}
              </div>
            </div>

            {/* Network Selection */}
            <div className="space-y-3">
              <Label className="text-sm font-medium">🌐 Network Speed Selection</Label>
              <div className="grid grid-cols-1 gap-2">
                <Button
                  variant={selectedNetwork === 'mainnet' ? 'default' : 'outline'}
                  onClick={() => setSelectedNetwork('mainnet')}
                  className="h-auto p-4 text-left"
                  data-testid="button-mainnet"
                >
                  <div>
                    <div className="font-medium">Mainnet HFT</div>
                    <div className="text-xs text-muted-foreground">3-15 sec HFT execution</div>
                    <Badge variant="secondary" className="mt-1">ETH + BSC</Badge>
                  </div>
                </Button>
                <Button
                  variant={selectedNetwork === 'layer2' ? 'default' : 'outline'}
                  onClick={() => setSelectedNetwork('layer2')}
                  className={`h-auto p-4 text-left ${selectedNetwork === 'layer2' 
                    ? 'bg-yellow-400 hover:bg-yellow-500 text-black border-yellow-300 shadow-lg shadow-yellow-400/50' 
                    : ''}`}
                  data-testid="button-layer2"
                >
                  <div>
                    <div className="font-medium flex items-center gap-1">
                      <Zap className="h-3 w-3" />
                      Ultra HFT Layer 2
                    </div>
                    <div className="text-xs text-muted-foreground">0.25-2 sec Ultra HFT</div>
                    <Badge variant="secondary" className="mt-1">ARB + POLY</Badge>
                  </div>
                </Button>
              </div>
            </div>

            {/* Advanced Profit Target */}
            <div className="space-y-3">
              <Label className="text-sm font-medium">
                🚀 Auto HFT Profit Target: {profitTarget[0]}%
              </Label>
              <div className="space-y-2">
                {/* Lower percentage targets */}
                <div className="grid grid-cols-5 gap-2">
                  <Button 
                    variant={profitTarget[0] === 100 ? "default" : "outline"} 
                    size="sm" 
                    onClick={() => setProfitTarget([100])}
                    data-testid="quick-profit-100"
                  >
                    100%
                  </Button>
                  <Button 
                    variant={profitTarget[0] === 500 ? "default" : "outline"} 
                    size="sm" 
                    onClick={() => setProfitTarget([500])}
                    data-testid="quick-profit-500"
                  >
                    500%
                  </Button>
                  <Button 
                    variant={profitTarget[0] === 1000 ? "default" : "outline"} 
                    size="sm" 
                    onClick={() => setProfitTarget([1000])}
                    data-testid="quick-profit-1000"
                  >
                    1000%
                  </Button>
                  <Button 
                    variant={profitTarget[0] === 2000 ? "default" : "outline"} 
                    size="sm" 
                    onClick={() => setProfitTarget([2000])}
                    data-testid="quick-profit-2000"
                  >
                    2000%
                  </Button>
                  <Button 
                    variant={profitTarget[0] === 10000 ? "default" : "outline"} 
                    size="sm" 
                    onClick={() => setProfitTarget([10000])}
                    data-testid="quick-profit-10000"
                  >
                    10K%
                  </Button>
                </div>
                {/* Massive pump targets */}
                <div className="grid grid-cols-4 gap-2">
                  <Button 
                    variant={profitTarget[0] === 100000 ? "default" : "outline"} 
                    size="sm" 
                    onClick={() => setProfitTarget([100000])}
                    data-testid="quick-profit-100k"
                  >
                    100K%
                  </Button>
                  <Button 
                    variant={profitTarget[0] === 1000000 ? "default" : "outline"} 
                    size="sm" 
                    onClick={() => setProfitTarget([1000000])}
                    data-testid="quick-profit-1m"
                  >
                    1M%
                  </Button>
                  <Button 
                    variant={profitTarget[0] === 100000000 ? "default" : "outline"} 
                    size="sm" 
                    onClick={() => setProfitTarget([100000000])}
                    data-testid="quick-profit-100m"
                  >
                    100M%
                  </Button>
                  <Button 
                    variant={profitTarget[0] === 1000000000 ? "default" : "outline"} 
                    size="sm" 
                    onClick={() => setProfitTarget([1000000000])}
                    data-testid="quick-profit-1b"
                  >
                    1B%
                  </Button>
                </div>
              </div>
              <div className="flex gap-2">
                <Slider
                  value={profitTarget}
                  onValueChange={setProfitTarget}
                  max={1000000000}
                  min={50}
                  step={100000}
                  className="flex-1"
                  data-testid="slider-profit-target"
                />
                <Input
                  type="number"
                  value={profitTarget[0]}
                  onChange={(e) => handleProfitTargetChange(e.target.value)}
                  className="w-32"
                  min="50"
                  max="1000000000"
                  data-testid="input-profit-target"
                />
              </div>
              <div className="text-xs text-green-400">
                ⚡ Ultra HFT exits at explosive gains: {profitTarget[0] >= 1000000000 ? '💫 COSMIC MOONSHOT (1B%+)' : profitTarget[0] >= 100000000 ? '🚀 LEGENDARY MOONSHOT (100M%+)' : profitTarget[0] >= 1000000 ? '🔥 EPIC MOONSHOT (1M%+)' : profitTarget[0] >= 100000 ? '⚡ MASSIVE MOONSHOT (100K%+)' : '📈 MODERATE GAINS'}
              </div>
            </div>

            {/* Exit Strategy Toggle */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <Label className="text-sm font-medium">
                  🎯 Exit Strategy Mode
                </Label>
                <Switch
                  checked={isMultiExitMode}
                  onCheckedChange={setIsMultiExitMode}
                  data-testid="switch-multi-exit-mode"
                />
              </div>
              <div className="text-xs text-muted-foreground">
                {isMultiExitMode 
                  ? '🎯 Multi-Target: Take profits at multiple levels (33% each)' 
                  : '🎯 Single Exit: All-in-one profit target exit'}
              </div>
            </div>

            {/* Multi-Target Exit System */}
            {isMultiExitMode && (
              <div className="space-y-4 p-4 bg-green-900/10 rounded-lg border border-green-500/20">
                <div className="text-center text-sm text-green-400 font-medium">🎯 MULTI-TARGET EXIT SYSTEM</div>
                
                {/* Exit Target 1 */}
                <div className="space-y-2">
                  <Label className="text-xs text-green-400">🥉 Exit Target 1: {exitTarget1}% (33% position)</Label>
                  <div className="flex gap-1 mb-2 items-center">
                    <Button size="sm" variant={exitTarget1 === 200 ? "default" : "outline"} 
                      onClick={() => setExitTarget1(200)}>200%</Button>
                    <Button size="sm" variant={exitTarget1 === 500 ? "default" : "outline"} 
                      onClick={() => setExitTarget1(500)}>500%</Button>
                    <Button size="sm" variant={exitTarget1 === 1000 ? "default" : "outline"} 
                      onClick={() => setExitTarget1(1000)}>1K%</Button>
                    <Input
                      type="number"
                      value={exitTarget1}
                      onChange={(e) => setExitTarget1(Math.min(Math.max(parseInt(e.target.value) || 100, 100), 5000))}
                      className="w-20 text-center ml-2"
                      min="100"
                      max="5000"
                      step="50"
                    />
                  </div>
                  <Slider
                    value={[exitTarget1]}
                    onValueChange={(value) => setExitTarget1(value[0])}
                    max={5000}
                    min={100}
                    step={50}
                    data-testid="slider-exit-target-1"
                  />
                </div>
                
                {/* Exit Target 2 */}
                <div className="space-y-2">
                  <Label className="text-xs text-green-400">🥈 Exit Target 2: {exitTarget2}% (33% position)</Label>
                  <div className="flex gap-1 mb-2">
                    <Button size="sm" variant={exitTarget2 === 1000 ? "default" : "outline"} 
                      onClick={() => setExitTarget2(1000)}>1K%</Button>
                    <Button size="sm" variant={exitTarget2 === 2500 ? "default" : "outline"} 
                      onClick={() => setExitTarget2(2500)}>2.5K%</Button>
                    <Button size="sm" variant={exitTarget2 === 5000 ? "default" : "outline"} 
                      onClick={() => setExitTarget2(5000)}>5K%</Button>
                  </div>
                  <Slider
                    value={[exitTarget2]}
                    onValueChange={(value) => setExitTarget2(value[0])}
                    max={10000}
                    min={500}
                    step={100}
                    data-testid="slider-exit-target-2"
                  />
                </div>
                
                {/* Exit Target 3 */}
                <div className="space-y-2">
                  <Label className="text-xs text-green-400">🥇 Exit Target 3: {exitTarget3}% (34% position)</Label>
                  <div className="flex gap-1 mb-2">
                    <Button size="sm" variant={exitTarget3 === 5000 ? "default" : "outline"} 
                      onClick={() => setExitTarget3(5000)}>5K%</Button>
                    <Button size="sm" variant={exitTarget3 === 10000 ? "default" : "outline"} 
                      onClick={() => setExitTarget3(10000)}>10K%</Button>
                    <Button size="sm" variant={exitTarget3 === 25000 ? "default" : "outline"} 
                      onClick={() => setExitTarget3(25000)}>25K%</Button>
                  </div>
                  <Slider
                    value={[exitTarget3]}
                    onValueChange={(value) => setExitTarget3(value[0])}
                    max={50000}
                    min={1000}
                    step={500}
                    data-testid="slider-exit-target-3"
                  />
                </div>

                <div className="text-xs text-blue-400 text-center border-t border-green-500/20 pt-2">
                  📈 Strategy: Enter at momentum → Exit at {exitTarget1}%/{exitTarget2}%/{exitTarget3}% = <span className="text-green-400 font-bold">Multi-level profit locking</span>
                </div>
              </div>
            )}

            {/* Position Direction Toggle */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <Label className="text-sm font-medium">
                  📊 Position Direction
                </Label>
                <div className="flex items-center gap-2">
                  <span className={`text-xs ${!limitOrderMode ? 'text-green-400 font-medium' : 'text-muted-foreground'}`}>
                    📈 LONG
                  </span>
                  <Switch
                    checked={limitOrderMode}
                    onCheckedChange={setLimitOrderMode}
                    data-testid="switch-position-direction"
                  />
                  <span className={`text-xs ${limitOrderMode ? 'text-red-400 font-medium' : 'text-muted-foreground'}`}>
                    📉 SHORT
                  </span>
                </div>
              </div>
              <div className="text-xs text-muted-foreground">
                {limitOrderMode 
                  ? '🔻 SHORT: Profit when prices fall (negative targets)' 
                  : '🚀 LONG: Profit when prices rise (positive targets)'}
              </div>
            </div>

            {/* Negative Targets for Shorting */}
            {limitOrderMode && (
              <div className="space-y-4 p-4 bg-red-900/10 rounded-lg border border-red-500/20">
                <div className="text-center text-sm text-red-400 font-medium">📉 SHORT POSITION TARGETS</div>
                
                <div className="space-y-3">
                  <Label className="text-sm font-medium">
                    🎯 Short Profit Target: -{Math.abs(limitEntryPercent)}%
                  </Label>
                  <div className="grid grid-cols-4 gap-2 mb-2">
                    <Button 
                      variant={limitEntryPercent === -10 ? "default" : "outline"} 
                      size="sm" 
                      onClick={() => setLimitEntryPercent(-10)}
                      className="bg-red-900/20 border-red-500/30 text-red-400 hover:bg-red-500/20"
                    >
                      -10%
                    </Button>
                    <Button 
                      variant={limitEntryPercent === -25 ? "default" : "outline"} 
                      size="sm" 
                      onClick={() => setLimitEntryPercent(-25)}
                      className="bg-red-900/20 border-red-500/30 text-red-400 hover:bg-red-500/20"
                    >
                      -25%
                    </Button>
                    <Button 
                      variant={limitEntryPercent === -50 ? "default" : "outline"} 
                      size="sm" 
                      onClick={() => setLimitEntryPercent(-50)}
                      className="bg-red-900/20 border-red-500/30 text-red-400 hover:bg-red-500/20"
                    >
                      -50%
                    </Button>
                    <Button 
                      variant={limitEntryPercent === -75 ? "default" : "outline"} 
                      size="sm" 
                      onClick={() => setLimitEntryPercent(-75)}
                      className="bg-red-900/20 border-red-500/30 text-red-400 hover:bg-red-500/20"
                    >
                      -75%
                    </Button>
                  </div>
                  <div className="flex gap-2">
                    <Slider
                      value={[Math.abs(limitEntryPercent)]}
                      onValueChange={(value) => setLimitEntryPercent(-value[0])}
                      max={95}
                      min={5}
                      step={5}
                      className="flex-1"
                    />
                    <Input
                      type="number"
                      value={Math.abs(limitEntryPercent)}
                      onChange={(e) => setLimitEntryPercent(-Math.max(5, Math.min(95, parseInt(e.target.value) || 5)))}
                      className="w-24 text-center"
                      min="5"
                      max="95"
                    />
                  </div>
                  <div className="text-xs text-red-400">
                    🔻 Profit when token drops {Math.abs(limitEntryPercent)}% from entry price
                  </div>
                </div>
              </div>
            )}

            {/* Enhanced Stop Loss */}
            <div className="space-y-3">
              <Label className="text-sm font-medium">
                🛡️ Ultra HFT Stop Loss: {stopLoss[0]}%
              </Label>
              <div className="grid grid-cols-4 gap-1 mb-2">
                <Button 
                  variant={stopLoss[0] === 10 ? "default" : "outline"} 
                  size="sm" 
                  onClick={() => setStopLoss([10])}
                  className="text-xs"
                >
                  10%
                </Button>
                <Button 
                  variant={stopLoss[0] === 25 ? "default" : "outline"} 
                  size="sm" 
                  onClick={() => setStopLoss([25])}
                  className="text-xs"
                >
                  25%
                </Button>
                <Button 
                  variant={stopLoss[0] === 50 ? "default" : "outline"} 
                  size="sm" 
                  onClick={() => setStopLoss([50])}
                  className="text-xs"
                >
                  50%
                </Button>
                <Button 
                  variant={stopLoss[0] === 90 ? "default" : "outline"} 
                  size="sm" 
                  onClick={() => setStopLoss([90])}
                  className="text-xs bg-red-900/20 border-red-500/30 text-red-400 hover:bg-red-500/20"
                >
                  90%
                </Button>
              </div>
              <Slider
                value={stopLoss}
                onValueChange={setStopLoss}
                max={95}
                min={5}
                step={5}
                data-testid="slider-stop-loss"
              />
              <div className="text-xs text-red-400">
                ⚡ Lightning-fast loss protection - handles extreme {stopLoss[0] >= 75 ? '🚨 CRASH PROTECTION' : 'volatility'}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Risk & Investment Settings */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Shield className="h-5 w-5 text-yellow-400" />
              Risk & Investment Settings
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-6">
            {/* Investment Amounts */}
            <div className="space-y-4">
              <h4 className="font-medium">💰 Investment Amounts</h4>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="investment-eth">ETH per Trade</Label>
                  <Input
                    id="investment-eth"
                    type="number"
                    step="0.01"
                    value={investmentETH}
                    onChange={(e) => setInvestmentETH(e.target.value)}
                    data-testid="input-investment-eth"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="investment-bnb">BNB per Trade</Label>
                  <Input
                    id="investment-bnb"
                    type="number"
                    step="0.01"
                    value={investmentBNB}
                    onChange={(e) => setInvestmentBNB(e.target.value)}
                    data-testid="input-investment-bnb"
                  />
                </div>
              </div>
            </div>

            {/* Token Filters */}
            <div className="space-y-4">
              <h4 className="font-medium">🎯 Token Filters</h4>
              <div className="space-y-3">
                <Label className="text-sm font-medium">
                  🚀 Min Potential Score: {minPotential[0]}%
                </Label>
                <Slider
                  value={minPotential}
                  onValueChange={setMinPotential}
                  max={100}
                  min={0}
                  step={5}
                  data-testid="slider-min-potential"
                />
              </div>

              {/* Optional Risk Filter */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <Label className="text-sm font-medium">
                    🛡️ Enable Risk Filter
                  </Label>
                  <Switch
                    checked={enableRiskFilter}
                    onCheckedChange={setEnableRiskFilter}
                    data-testid="switch-enable-risk-filter"
                  />
                </div>
                {enableRiskFilter && (
                  <div className="space-y-2">
                    <Label className="text-sm font-medium">
                      🚨 Max Risk Score: {maxRisk[0]}%
                    </Label>
                    <Slider
                      value={maxRisk}
                      onValueChange={setMaxRisk}
                      max={60}
                      min={10}
                      step={5}
                      data-testid="slider-max-risk"
                    />
                    <div className="text-xs text-muted-foreground">
                      Filter out tokens with risk scores above {maxRisk[0]}%
                    </div>
                  </div>
                )}
              </div>

              {/* Recommendation Level Filter */}
              <div className="space-y-3">
                <Label className="text-sm font-medium">🎯 Auto Trade On Recommendations</Label>
                <div className="space-y-2">
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant={allowedRecommendations.includes('monitor') ? 'default' : 'outline'}
                      size="sm"
                      onClick={() => {
                        const newRecommendations = allowedRecommendations.includes('monitor')
                          ? allowedRecommendations.filter(r => r !== 'monitor')
                          : [...allowedRecommendations, 'monitor'];
                        setAllowedRecommendations(newRecommendations);
                      }}
                      className="text-xs"
                      data-testid="button-recommendation-monitor"
                    >
                      📊 MONITOR
                    </Button>
                    <Button
                      variant={allowedRecommendations.includes('consider') ? 'default' : 'outline'}
                      size="sm"
                      onClick={() => {
                        const newRecommendations = allowedRecommendations.includes('consider')
                          ? allowedRecommendations.filter(r => r !== 'consider')
                          : [...allowedRecommendations, 'consider'];
                        setAllowedRecommendations(newRecommendations);
                      }}
                      className="text-xs"
                      data-testid="button-recommendation-consider"
                    >
                      ⚖️ CONSIDER
                    </Button>
                    <Button
                      variant={allowedRecommendations.includes('strong_buy') ? 'default' : 'outline'}
                      size="sm"
                      onClick={() => {
                        const newRecommendations = allowedRecommendations.includes('strong_buy')
                          ? allowedRecommendations.filter(r => r !== 'strong_buy')
                          : [...allowedRecommendations, 'strong_buy'];
                        setAllowedRecommendations(newRecommendations);
                      }}
                      className="text-xs"
                      data-testid="button-recommendation-strong-buy"
                    >
                      🚀 STRONG BUY
                    </Button>
                  </div>
                  <div className="text-xs text-muted-foreground">
                    Selected: {allowedRecommendations.length === 0 ? 'None - auto trading disabled' : allowedRecommendations.map(r => r.toUpperCase()).join(', ')}
                  </div>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Status Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="bg-green-900/10 border-green-500/20">
          <CardContent className="pt-6">
            <div className="flex items-center gap-2">
              <div className="h-2 w-2 bg-green-400 rounded-full animate-pulse"></div>
              <span className="text-sm text-green-400">Monitoring Active</span>
            </div>
            <div className="text-2xl font-bold text-green-400 mt-2">
              500ms
            </div>
            <div className="text-xs text-muted-foreground">Update Interval</div>
          </CardContent>
        </Card>

        <Card className="bg-blue-900/10 border-blue-500/20">
          <CardContent className="pt-6">
            <div className="flex items-center gap-2">
              <Target className="h-4 w-4 text-blue-400" />
              <span className="text-sm text-blue-400">Ready to Execute</span>
            </div>
            <div className="text-2xl font-bold text-blue-400 mt-2">
              {profitTarget[0]}%
            </div>
            <div className="text-xs text-muted-foreground">Profit Target</div>
          </CardContent>
        </Card>

        <Card className="bg-yellow-900/10 border-yellow-500/20">
          <CardContent className="pt-6">
            <div className="flex items-center gap-2">
              <Shield className="h-4 w-4 text-yellow-400" />
              <span className="text-sm text-yellow-400">Risk Protected</span>
            </div>
            <div className="text-2xl font-bold text-yellow-400 mt-2">
              {stopLoss[0]}%
            </div>
            <div className="text-xs text-muted-foreground">Stop Loss</div>
          </CardContent>
        </Card>
      </div>

      {/* Warning Notice */}
      <Card className="bg-orange-900/10 border-orange-500/20">
        <CardContent className="pt-6">
          <div className="flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-orange-400 flex-shrink-0 mt-0.5" />
            <div>
              <p className="text-sm text-orange-400 font-medium">
                High-Frequency Trading Notice
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                This system executes trades automatically based on your settings. Ensure you understand the risks and have tested with small amounts first. Past performance does not guarantee future results.
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* HFT Control Buttons */}
      <div className="flex justify-center gap-4">
        <Button
          size="lg"
          variant="outline"
          className={`w-full max-w-xs border-red-500/50 text-red-400 hover:bg-red-500/10 ${
            !autoTradingEnabled ? 'opacity-50 cursor-not-allowed' : ''
          }`}
          disabled={!autoTradingEnabled}
          data-testid="button-emergency-stop-hft"
        >
          🚨 Emergency Stop HFT
        </Button>
        <Button
          size="lg"
          className={`w-full max-w-xs ${autoTradingEnabled 
            ? 'bg-gradient-to-r from-orange-600 to-red-600 hover:from-orange-700 hover:to-red-700 text-white' 
            : 'bg-gray-600 cursor-not-allowed text-gray-300'}`}
          disabled={!autoTradingEnabled}
          data-testid="button-pause-hft-trading"
        >
          {autoTradingEnabled ? (
            <>
              ⏸️ Pause HFT Trading
            </>
          ) : (
            <>
              ⚠️ Enable Auto HFT from Dashboard
            </>
          )}
        </Button>
      </div>

      {/* Save/Clear/Cancel Controls */}
      <Card className="bg-gradient-to-r from-slate-900/50 to-slate-800/30 border-slate-500/20">
        <CardContent className="pt-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              {hasUnsavedChanges && (
                <Badge variant="secondary" className="bg-yellow-600 text-white">
                  Unsaved Changes
                </Badge>
              )}
              <span className="text-sm text-muted-foreground">
                {hasUnsavedChanges ? 'You have unsaved changes' : 'All changes saved'}
              </span>
            </div>
            <div className="flex items-center gap-3">
              <Button
                variant="outline"
                size="sm"
                onClick={resetToDefaults}
                className="flex items-center gap-2"
                data-testid="button-reset-defaults"
              >
                <RotateCcw className="h-4 w-4" />
                Reset to Defaults
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={clearSettings}
                disabled={!hasUnsavedChanges}
                className="flex items-center gap-2"
                data-testid="button-clear-changes"
              >
                <X className="h-4 w-4" />
                Clear Changes
              </Button>
              <Button
                onClick={saveSettings}
                disabled={!hasUnsavedChanges}
                className="flex items-center gap-2 bg-green-600 hover:bg-green-700"
                data-testid="button-save-settings"
              >
                <Save className="h-4 w-4" />
                Save Settings
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

export default AutoTradingPanel;