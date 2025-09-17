import { useState, useEffect } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import Header from "@/components/layout/Header";
import Sidebar from "@/components/layout/Sidebar";
import { useConnection } from "@/contexts/ConnectionContext";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Token } from "@shared/schema";
import { Settings as SettingsIcon, Database, Network, Shield, Bell, Save, Zap, Star, TrendingUp, TrendingDown, Trash2 } from "lucide-react";
import { useLocation } from "wouter";
import ConnectionStatus from '@/components/ConnectionStatus';

export default function Settings() {
  // Use unified connection context instead of individual WebSocket connection
  const { isConnected, services } = useConnection();
  const settingsConnected = services.settings;
  const { toast } = useToast();
  const [location, setLocation] = useLocation();
  
  // Use real connection status from unified context
  const connectionStatus = {
    ethereum: { connected: isConnected, latency: 12 },
    bsc: { connected: isConnected, latency: 8 }
  };

  // Paper trading toggle - navigates to dashboard and activates paper trading
  const handlePaperTradingToggle = () => {
    setLocation('/?paperTrading=true');
  };
  
  // Load settings from localStorage on mount
  useEffect(() => {
    const loadSettings = () => {
      try {
        const savedFilterSettings = localStorage.getItem('filterSettings');
        const savedAutoBuySettings = localStorage.getItem('autoBuySettings');
        const savedScanSettings = localStorage.getItem('scanSettings');
        const savedNetworkSettings = localStorage.getItem('networkSettings');
        const savedDexRouterSettings = localStorage.getItem('dexRouterSettings');
        
        if (savedFilterSettings) {
          setFilterSettings(JSON.parse(savedFilterSettings));
        }
        if (savedAutoBuySettings) {
          setAutoBuySettings(JSON.parse(savedAutoBuySettings));
        }
        if (savedScanSettings) {
          setScanSettings(JSON.parse(savedScanSettings));
        }
        if (savedNetworkSettings) {
          setNetworkSettings(JSON.parse(savedNetworkSettings));
        }
        if (savedDexRouterSettings) {
          setDexRouterSettings(JSON.parse(savedDexRouterSettings));
        }
      } catch (error) {
        console.error('Failed to load settings from localStorage:', error);
      }
    };
    
    loadSettings();
  }, []);
  
  const [scanSettings, setScanSettings] = useState({
    enableEthereum: true,
    enableBSC: true,
    scanInterval: 5000,
    maxTokensPerPage: 50,
    autoRefresh: true,
    enableSounds: false,
  });

  const [filterSettings, setFilterSettings] = useState({
    minLiquidityUSD: 1000, // Lowered to show smaller liquidity tokens
    maxRiskScore: 80, // Increased to show higher risk tokens  
    minPotentialScore: 20, // Lowered to show lower potential tokens
    enableContractVerifiedOnly: false,
    enableLiquidityLockedOnly: false,
    excludeRugPulls: false, // Changed to show all tokens including potential rug pulls
  });

  const [autoBuySettings, setAutoBuySettings] = useState({
    isEnabled: false,
    minPotentialScore: 75,
    maxRiskScore: 40,
    minLiquidityUSD: 10000,
    investmentAmountETH: 0.1,
    investmentAmountBNB: 0.5,
    maxDailyInvestment: 1000,
    emergencyStopOnRugPull: true,
    emergencyStopOnVolatilityDrop: true,
  });

  const [networkSettings, setNetworkSettings] = useState({
    ethereumRPC: "https://mainnet.infura.io/v3/your-project-id",
    bscRPC: "https://bsc-dataseed.binance.org/",
    retryAttempts: 3,
    timeoutMs: 30000,
  });

  const [dexRouterSettings, setDexRouterSettings] = useState({
    uniswapV2Router: "0x7a250d5630B4cF539739dF2C5dAcb4c659F2488D",
    uniswapV3Router: "0xE592427A0AEce92De3Edee1F18E0157C05861564",
    pancakeSwapRouter: "0x10ED43C718714eb63d5aA57B78B54704E256024E",
    customRouterEnabled: false,
    customRouterAddress: "",
  });

  const handleSaveSettings = async () => {
    try {
      // Save filter settings to localStorage for now (would be backend in production)
      localStorage.setItem('filterSettings', JSON.stringify(filterSettings));
      localStorage.setItem('autoBuySettings', JSON.stringify(autoBuySettings));
      localStorage.setItem('scanSettings', JSON.stringify(scanSettings));
      localStorage.setItem('networkSettings', JSON.stringify(networkSettings));
      localStorage.setItem('dexRouterSettings', JSON.stringify(dexRouterSettings));
      
      // Save auto-buy settings to backend
      await apiRequest('POST', '/api/auto-buy/settings', autoBuySettings);
      
      // Save DEX router settings to backend
      await apiRequest('POST', '/api/dex/router-settings', dexRouterSettings);
      
      // Trigger a custom event to notify other components about filter changes
      window.dispatchEvent(new CustomEvent('filterSettingsChanged', { 
        detail: { filterSettings } 
      }));
      
      toast({
        title: "Settings Saved",
        description: "Your preferences have been saved successfully",
      });
    } catch (error) {
      toast({
        title: "Error",
        description: "Failed to save some settings. Please try again.",
        variant: "destructive",
      });
    }
  };

  const handleResetSettings = () => {
    setScanSettings({
      enableEthereum: true,
      enableBSC: true,
      scanInterval: 5000,
      maxTokensPerPage: 50,
      autoRefresh: true,
      enableSounds: false,
    });
    setFilterSettings({
      minLiquidityUSD: 5000,
      maxRiskScore: 50,
      minPotentialScore: 30,
      enableContractVerifiedOnly: false,
      enableLiquidityLockedOnly: false,
      excludeRugPulls: true,
    });
    setAutoBuySettings({
      isEnabled: false,
      minPotentialScore: 75,
      maxRiskScore: 40,
      minLiquidityUSD: 10000,
      investmentAmountETH: 0.1,
      investmentAmountBNB: 0.5,
      maxDailyInvestment: 1000,
      emergencyStopOnRugPull: true,
      emergencyStopOnVolatilityDrop: true,
    });
    setNetworkSettings({
      ethereumRPC: "https://mainnet.infura.io/v3/your-project-id",
      bscRPC: "https://bsc-dataseed.binance.org/",
      retryAttempts: 3,
      timeoutMs: 30000,
    });
    toast({
      title: "Settings Reset",
      description: "All settings have been reset to defaults",
    });
  };


  return (
    <div className="min-h-screen bg-background flex" data-testid="settings-page">
      <Sidebar onPaperTradingToggle={handlePaperTradingToggle} />
      <div className="flex-1 flex flex-col">
        <Header stats={null} isConnected={settingsConnected} />
        <main className="flex-1 p-6 space-y-6 overflow-auto">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-3xl font-bold gradient-text flex items-center space-x-2" data-testid="page-title">
                <SettingsIcon className="h-8 w-8" />
                <span>Settings</span>
              </h1>
              <p className="text-muted-foreground mt-1">Configure scanner preferences and network settings</p>
            </div>
            <div className="flex items-center space-x-4">
              <ConnectionStatus />
              <div className="flex space-x-2">
                <Button variant="outline" onClick={handleResetSettings} data-testid="reset-button">
                  Reset to Defaults
                </Button>
                <Button onClick={handleSaveSettings} data-testid="save-button">
                  <Save className="h-4 w-4 mr-2" />
                  Save Settings
                </Button>
              </div>
            </div>
          </div>

          <Tabs defaultValue="filters" className="space-y-4">
            <TabsList data-testid="settings-tabs">
              <TabsTrigger value="scanner" data-testid="tab-scanner">Scanner</TabsTrigger>
              <TabsTrigger value="filters" data-testid="tab-filters" data-value="filters">Filters</TabsTrigger>
              <TabsTrigger value="dex-routers" data-testid="tab-dex-routers">DEX Routers</TabsTrigger>
              <TabsTrigger value="network" data-testid="tab-network">Network</TabsTrigger>
              <TabsTrigger value="notifications" data-testid="tab-notifications">Notifications</TabsTrigger>
            </TabsList>

            {/* Scanner Settings */}
            <TabsContent value="scanner" className="space-y-6">
              <Card data-testid="scanner-settings">
                <CardHeader>
                  <CardTitle className="flex items-center space-x-2">
                    <Database className="h-5 w-5" />
                    <span>Scanner Configuration</span>
                  </CardTitle>
                  <CardDescription>
                    Configure how the blockchain scanner operates
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-6">
                  {/* Network Selection */}
                  <div className="space-y-4">
                    <h4 className="font-medium">Blockchain Networks</h4>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="flex items-center justify-between p-4 border rounded-lg">
                        <div className="flex items-center space-x-3">
                          <div className="w-8 h-8 bg-blue-500/10 rounded-full flex items-center justify-center">
                            <span className="text-blue-500 font-bold text-sm">ETH</span>
                          </div>
                          <div>
                            <Label htmlFor="ethereum-toggle">Ethereum</Label>
                            <p className="text-sm text-muted-foreground">Monitor Uniswap pairs</p>
                          </div>
                        </div>
                        <Switch
                          id="ethereum-toggle"
                          checked={scanSettings.enableEthereum}
                          onCheckedChange={(checked) => 
                            setScanSettings(prev => ({ ...prev, enableEthereum: checked }))
                          }
                          data-testid="toggle-ethereum"
                        />
                      </div>

                      <div className="flex items-center justify-between p-4 border rounded-lg">
                        <div className="flex items-center space-x-3">
                          <div className="w-8 h-8 bg-yellow-500/10 rounded-full flex items-center justify-center">
                            <span className="text-yellow-500 font-bold text-sm">BSC</span>
                          </div>
                          <div>
                            <Label htmlFor="bsc-toggle">BSC</Label>
                            <p className="text-sm text-muted-foreground">Monitor PancakeSwap pairs</p>
                          </div>
                        </div>
                        <Switch
                          id="bsc-toggle"
                          checked={scanSettings.enableBSC}
                          onCheckedChange={(checked) => 
                            setScanSettings(prev => ({ ...prev, enableBSC: checked }))
                          }
                          data-testid="toggle-bsc"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Performance Settings */}
                  <div className="space-y-4">
                    <h4 className="font-medium">Performance</h4>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label htmlFor="scan-interval">Scan Interval (ms)</Label>
                        <Select
                          value={scanSettings.scanInterval.toString()}
                          onValueChange={(value) => 
                            setScanSettings(prev => ({ ...prev, scanInterval: parseInt(value) }))
                          }
                        >
                          <SelectTrigger data-testid="scan-interval-select">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="1000">1 second</SelectItem>
                            <SelectItem value="3000">3 seconds</SelectItem>
                            <SelectItem value="5000">5 seconds</SelectItem>
                            <SelectItem value="10000">10 seconds</SelectItem>
                            <SelectItem value="30000">30 seconds</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-2">
                        <Label htmlFor="max-tokens">Max Tokens Per Page</Label>
                        <Select
                          value={scanSettings.maxTokensPerPage.toString()}
                          onValueChange={(value) => 
                            setScanSettings(prev => ({ ...prev, maxTokensPerPage: parseInt(value) }))
                          }
                        >
                          <SelectTrigger data-testid="max-tokens-select">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="25">25 tokens</SelectItem>
                            <SelectItem value="50">50 tokens</SelectItem>
                            <SelectItem value="100">100 tokens</SelectItem>
                            <SelectItem value="200">200 tokens</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                  </div>

                  {/* UI Settings */}
                  <div className="space-y-4">
                    <h4 className="font-medium">Interface</h4>
                    <div className="space-y-4">
                      <div className="flex items-center justify-between">
                        <div>
                          <Label htmlFor="auto-refresh">Auto Refresh</Label>
                          <p className="text-sm text-muted-foreground">
                            Automatically update token list in real-time
                          </p>
                        </div>
                        <Switch
                          id="auto-refresh"
                          checked={scanSettings.autoRefresh}
                          onCheckedChange={(checked) => 
                            setScanSettings(prev => ({ ...prev, autoRefresh: checked }))
                          }
                          data-testid="toggle-auto-refresh"
                        />
                      </div>

                      <div className="flex items-center justify-between">
                        <div>
                          <Label htmlFor="enable-sounds">Sound Alerts</Label>
                          <p className="text-sm text-muted-foreground">
                            Play sound when high-potential tokens are detected
                          </p>
                        </div>
                        <Switch
                          id="enable-sounds"
                          checked={scanSettings.enableSounds}
                          onCheckedChange={(checked) => 
                            setScanSettings(prev => ({ ...prev, enableSounds: checked }))
                          }
                          data-testid="toggle-sounds"
                        />
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </TabsContent>

            {/* Filter Settings - Moved to dashboard header */}
            <TabsContent value="filters" className="space-y-6" data-testid="filter-content" data-visible="true">
              <Card>
                <CardHeader>
                  <CardTitle>Token Filters</CardTitle>
                  <CardDescription>
                    Filters have been moved to the main dashboard for easier access.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <p className="text-muted-foreground">
                    Click the "Filters" button in the top header of the dashboard to configure token filtering options.
                  </p>
                </CardContent>
              </Card>
            </TabsContent>


            {/* DEX Router Settings */}
            <TabsContent value="dex-routers" className="space-y-6">
              <Card data-testid="dex-router-settings">
                <CardHeader>
                  <CardTitle className="flex items-center space-x-2">
                    <Zap className="h-5 w-5" />
                    <span>DEX Router Configuration</span>
                  </CardTitle>
                  <CardDescription>
                    Configure Uniswap and PancakeSwap router addresses for HFT trading
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-6">
                  {/* Ethereum DEX Routers */}
                  <div className="space-y-4">
                    <div className="flex items-center space-x-2">
                      <div className="w-6 h-6 bg-blue-500/10 rounded-full flex items-center justify-center">
                        <span className="text-blue-500 font-bold text-xs">ETH</span>
                      </div>
                      <h4 className="font-medium">Ethereum DEX Routers</h4>
                    </div>
                    <div className="grid grid-cols-1 gap-4">
                      <div className="space-y-2">
                        <Label htmlFor="uniswap-v2-router">Uniswap V2 Router</Label>
                        <Input
                          id="uniswap-v2-router"
                          placeholder="0x7a250d5630B4cF539739dF2C5dAcb4c659F2488D"
                          value={dexRouterSettings.uniswapV2Router}
                          onChange={(e) => 
                            setDexRouterSettings(prev => ({ 
                              ...prev, 
                              uniswapV2Router: e.target.value 
                            }))
                          }
                          data-testid="uniswap-v2-router-input"
                        />
                        <p className="text-sm text-muted-foreground">
                          Official Uniswap V2 Router for automated trading
                        </p>
                      </div>

                      <div className="space-y-2">
                        <Label htmlFor="uniswap-v3-router">Uniswap V3 Router</Label>
                        <Input
                          id="uniswap-v3-router"
                          placeholder="0xE592427A0AEce92De3Edee1F18E0157C05861564"
                          value={dexRouterSettings.uniswapV3Router}
                          onChange={(e) => 
                            setDexRouterSettings(prev => ({ 
                              ...prev, 
                              uniswapV3Router: e.target.value 
                            }))
                          }
                          data-testid="uniswap-v3-router-input"
                        />
                        <p className="text-sm text-muted-foreground">
                          Official Uniswap V3 Router for concentrated liquidity
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* BSC DEX Routers */}
                  <div className="space-y-4">
                    <div className="flex items-center space-x-2">
                      <div className="w-6 h-6 bg-yellow-500/10 rounded-full flex items-center justify-center">
                        <span className="text-yellow-500 font-bold text-xs">BSC</span>
                      </div>
                      <h4 className="font-medium">BSC DEX Routers</h4>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="pancakeswap-router">PancakeSwap Router</Label>
                      <Input
                        id="pancakeswap-router"
                        placeholder="0x10ED43C718714eb63d5aA57B78B54704E256024E"
                        value={dexRouterSettings.pancakeSwapRouter}
                        onChange={(e) => 
                          setDexRouterSettings(prev => ({ 
                            ...prev, 
                            pancakeSwapRouter: e.target.value 
                          }))
                        }
                        data-testid="pancakeswap-router-input"
                      />
                      <p className="text-sm text-muted-foreground">
                        Official PancakeSwap Router for BSC trading
                      </p>
                    </div>
                  </div>

                  {/* Custom Router */}
                  <div className="space-y-4">
                    <h4 className="font-medium">Custom Router (Advanced)</h4>
                    <div className="space-y-4">
                      <div className="flex items-center justify-between">
                        <div>
                          <Label htmlFor="custom-router-enabled">Enable Custom Router</Label>
                          <p className="text-sm text-muted-foreground">
                            Use a custom DEX router for specialized trading
                          </p>
                        </div>
                        <Switch
                          id="custom-router-enabled"
                          checked={dexRouterSettings.customRouterEnabled}
                          onCheckedChange={(checked) => 
                            setDexRouterSettings(prev => ({ 
                              ...prev, 
                              customRouterEnabled: checked 
                            }))
                          }
                          data-testid="toggle-custom-router"
                        />
                      </div>

                      {dexRouterSettings.customRouterEnabled && (
                        <div className="space-y-2">
                          <Label htmlFor="custom-router-address">Custom Router Address</Label>
                          <Input
                            id="custom-router-address"
                            placeholder="0x..."
                            value={dexRouterSettings.customRouterAddress}
                            onChange={(e) => 
                              setDexRouterSettings(prev => ({ 
                                ...prev, 
                                customRouterAddress: e.target.value 
                              }))
                            }
                            data-testid="custom-router-address-input"
                          />
                          <p className="text-sm text-orange-500">
                            ⚠️ Warning: Only use verified router contracts to avoid loss of funds
                          </p>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Router Status */}
                  <div className="space-y-4">
                    <h4 className="font-medium">Router Status</h4>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <div className="p-3 border rounded-lg">
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-sm font-medium">Uniswap V2</span>
                          <Badge variant="default" className="text-xs">Active</Badge>
                        </div>
                        <p className="text-xs text-muted-foreground">ETH Network</p>
                      </div>
                      
                      <div className="p-3 border rounded-lg">
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-sm font-medium">PancakeSwap</span>
                          <Badge variant="default" className="text-xs">Active</Badge>
                        </div>
                        <p className="text-xs text-muted-foreground">BSC Network</p>
                      </div>

                      <div className="p-3 border rounded-lg">
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-sm font-medium">Custom</span>
                          <Badge variant={dexRouterSettings.customRouterEnabled ? "default" : "secondary"} className="text-xs">
                            {dexRouterSettings.customRouterEnabled ? "Enabled" : "Disabled"}
                          </Badge>
                        </div>
                        <p className="text-xs text-muted-foreground">Advanced Use</p>
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </TabsContent>

            {/* Network Settings */}
            <TabsContent value="network" className="space-y-6">
              <Card data-testid="network-settings">
                <CardHeader>
                  <CardTitle className="flex items-center space-x-2">
                    <Network className="h-5 w-5" />
                    <span>Network Configuration</span>
                  </CardTitle>
                  <CardDescription>
                    Configure RPC endpoints and connection settings
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-6">
                  {/* RPC Endpoints */}
                  <div className="space-y-4">
                    <h4 className="font-medium">RPC Endpoints</h4>
                    <div className="space-y-4">
                      <div className="space-y-2">
                        <Label htmlFor="ethereum-rpc">Ethereum RPC URL</Label>
                        <Input
                          id="ethereum-rpc"
                          value={networkSettings.ethereumRPC}
                          onChange={(e) => 
                            setNetworkSettings(prev => ({ ...prev, ethereumRPC: e.target.value }))
                          }
                          placeholder="https://mainnet.infura.io/v3/your-project-id"
                          data-testid="ethereum-rpc-input"
                        />
                        <p className="text-sm text-muted-foreground">
                          Use Infura, Alchemy, or any Ethereum RPC provider
                        </p>
                      </div>

                      <div className="space-y-2">
                        <Label htmlFor="bsc-rpc">BSC RPC URL</Label>
                        <Input
                          id="bsc-rpc"
                          value={networkSettings.bscRPC}
                          onChange={(e) => 
                            setNetworkSettings(prev => ({ ...prev, bscRPC: e.target.value }))
                          }
                          placeholder="https://bsc-dataseed.binance.org/"
                          data-testid="bsc-rpc-input"
                        />
                        <p className="text-sm text-muted-foreground">
                          Use Binance or any BSC RPC provider
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Connection Settings */}
                  <div className="space-y-4">
                    <h4 className="font-medium">Connection Settings</h4>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label htmlFor="retry-attempts">Retry Attempts</Label>
                        <Input
                          id="retry-attempts"
                          type="number"
                          min="1"
                          max="10"
                          value={networkSettings.retryAttempts}
                          onChange={(e) => 
                            setNetworkSettings(prev => ({ 
                              ...prev, 
                              retryAttempts: parseInt(e.target.value) || 1 
                            }))
                          }
                          data-testid="retry-attempts-input"
                        />
                      </div>

                      <div className="space-y-2">
                        <Label htmlFor="timeout">Timeout (ms)</Label>
                        <Input
                          id="timeout"
                          type="number"
                          min="1000"
                          max="60000"
                          value={networkSettings.timeoutMs}
                          onChange={(e) => 
                            setNetworkSettings(prev => ({ 
                              ...prev, 
                              timeoutMs: parseInt(e.target.value) || 30000 
                            }))
                          }
                          data-testid="timeout-input"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Connection Status */}
                  <div className="space-y-4">
                    <h4 className="font-medium">Current Status</h4>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="p-4 border rounded-lg">
                        <div className="flex items-center justify-between mb-2">
                          <span className="font-medium">Ethereum</span>
                          <Badge variant={connectionStatus?.ethereum?.connected ? "default" : "destructive"}>
                            {connectionStatus?.ethereum?.connected ? "Connected" : "Disconnected"}
                          </Badge>
                        </div>
                        <p className="text-sm text-muted-foreground">
                          Latency: {connectionStatus?.ethereum?.latency || 0}ms
                        </p>
                      </div>

                      <div className="p-4 border rounded-lg">
                        <div className="flex items-center justify-between mb-2">
                          <span className="font-medium">BSC</span>
                          <Badge variant={connectionStatus?.bsc?.connected ? "default" : "destructive"}>
                            {connectionStatus?.bsc?.connected ? "Connected" : "Disconnected"}
                          </Badge>
                        </div>
                        <p className="text-sm text-muted-foreground">
                          Latency: {connectionStatus?.bsc?.latency || 0}ms
                        </p>
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </TabsContent>

            {/* Notification Settings */}
            <TabsContent value="notifications" className="space-y-6">
              <Card data-testid="notification-settings">
                <CardHeader>
                  <CardTitle className="flex items-center space-x-2">
                    <Bell className="h-5 w-5" />
                    <span>Notification Preferences</span>
                  </CardTitle>
                  <CardDescription>
                    Configure how and when you receive notifications
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-6">
                  <div className="space-y-4">
                    <h4 className="font-medium">Browser Notifications</h4>
                    <div className="space-y-4">
                      <div className="flex items-center justify-between">
                        <div>
                          <Label htmlFor="browser-notifications">Enable Browser Notifications</Label>
                          <p className="text-sm text-muted-foreground">
                            Receive notifications even when the app is in background
                          </p>
                        </div>
                        <Switch
                          id="browser-notifications"
                          data-testid="toggle-browser-notifications"
                        />
                      </div>

                      <div className="flex items-center justify-between">
                        <div>
                          <Label htmlFor="sound-notifications">Sound Notifications</Label>
                          <p className="text-sm text-muted-foreground">
                            Play sound for important alerts
                          </p>
                        </div>
                        <Switch
                          id="sound-notifications"
                          checked={scanSettings.enableSounds}
                          onCheckedChange={(checked) => 
                            setScanSettings(prev => ({ ...prev, enableSounds: checked }))
                          }
                          data-testid="toggle-sound-notifications"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="space-y-4">
                    <h4 className="font-medium">Quick Actions</h4>
                    <div className="space-y-2">
                      <Button variant="outline" className="w-full" data-testid="test-notification">
                        Test Notification
                      </Button>
                      <Button variant="outline" className="w-full" data-testid="clear-notification-data">
                        Clear Notification Data
                      </Button>
                    </div>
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