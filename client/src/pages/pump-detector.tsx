import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Slider } from '@/components/ui/slider';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Separator } from '@/components/ui/separator';
import { 
  TrendingUp, 
  Zap, 
  Settings, 
  AlertTriangle, 
  Clock, 
  DollarSign, 
  Activity,
  Network,
  Bell,
  Target,
  RefreshCw,
  CheckCircle,
  XCircle,
  Info
} from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { useWebSocket } from '../hooks/useWebSocket';
import Sidebar from '../components/layout/Sidebar';

interface PumpDetectorConfig {
  instantAlertThreshold: number;
  delayedConfirmationTime: number;
  enableInstantAlerts: boolean;
  enableDelayedConfirmation: boolean;
  enabledNetworks: string[];
  alertFrequency: string;
  minLiquidityUsd: number;
  maxLiquidityUsd: number;
  volumeThreshold: number;
  priceChangeThreshold: number;
  holderCountThreshold: number;
  enableSoundAlerts: boolean;
  enableDesktopNotifications: boolean;
  alertPriority: string;
}

interface PumpAlert {
  id: string;
  token: string;
  network: string;
  liquidity: number;
  volume: number;
  priceChange: number;
  timestamp: string;
  stage: 'instant' | 'confirmed';
  severity: 'low' | 'medium' | 'high' | 'critical';
}

export default function PumpDetector() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  // Remove direct WebSocket usage - using HTTP polling instead
  // const { isConnected } = useWebSocket();
  const isConnected = true; // Using HTTP polling, always consider connected
  const [activeTab, setActiveTab] = useState('overview');

  // Configuration state
  const [config, setConfig] = useState<PumpDetectorConfig>({
    instantAlertThreshold: 50000,
    delayedConfirmationTime: 120,
    enableInstantAlerts: true,
    enableDelayedConfirmation: true,
    enabledNetworks: ['ethereum', 'bsc'],
    alertFrequency: 'realtime',
    minLiquidityUsd: 10000,
    maxLiquidityUsd: 10000000,
    volumeThreshold: 5000,
    priceChangeThreshold: 50,
    holderCountThreshold: 100,
    enableSoundAlerts: true,
    enableDesktopNotifications: true,
    alertPriority: 'high'
  });

  // Get pump detector status
  const { data: detectorStatus, isLoading: statusLoading } = useQuery<{active: boolean}>({
    queryKey: ['/api/pump-detector/status'],
    refetchInterval: 5000,
  });

  // Get pump alerts
  const { data: pumpAlerts = [], isLoading: alertsLoading } = useQuery<PumpAlert[]>({
    queryKey: ['/api/pump-detector/alerts'],
    refetchInterval: 3000,
  });

  // Get configuration
  const { data: savedConfig, isLoading: configLoading } = useQuery<PumpDetectorConfig>({
    queryKey: ['/api/pump-detector/config'],
  });

  // Update config when savedConfig changes
  useEffect(() => {
    if (savedConfig) {
      setConfig(savedConfig);
    }
  }, [savedConfig]);

  // Save configuration mutation
  const saveConfigMutation = useMutation({
    mutationFn: async (newConfig: PumpDetectorConfig) => {
      const response = await fetch('/api/pump-detector/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newConfig),
      });
      if (!response.ok) throw new Error('Failed to save configuration');
      return response.json();
    },
    onSuccess: () => {
      toast({
        title: "Configuration Saved",
        description: "Pump detector settings have been updated successfully.",
      });
      queryClient.invalidateQueries({ queryKey: ['/api/pump-detector/config'] });
    },
    onError: () => {
      toast({
        title: "Save Failed",
        description: "Failed to save pump detector configuration.",
        variant: "destructive",
      });
    }
  });

  // Toggle detector mutation
  const toggleDetectorMutation = useMutation({
    mutationFn: async (enabled: boolean) => {
      const response = await fetch('/api/pump-detector/toggle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled }),
      });
      if (!response.ok) throw new Error('Failed to toggle pump detector');
      return response.json();
    },
    onSuccess: (data, enabled) => {
      toast({
        title: enabled ? "Pump Detector Enabled" : "Pump Detector Disabled",
        description: enabled 
          ? "Pump detector is now actively monitoring for token launches."
          : "Pump detector has been stopped.",
      });
      queryClient.invalidateQueries({ queryKey: ['/api/pump-detector/status'] });
    },
    onError: () => {
      toast({
        title: "Toggle Failed",
        description: "Failed to toggle pump detector status.",
        variant: "destructive",
      });
    }
  });

  // Test alert mutation
  const testAlertMutation = useMutation({
    mutationFn: async () => {
      const response = await fetch('/api/pump-detector/test-alert', {
        method: 'POST',
      });
      if (!response.ok) throw new Error('Failed to send test alert');
      return response.json();
    },
    onSuccess: () => {
      toast({
        title: "Test Alert Sent",
        description: "A test pump detection alert has been triggered.",
      });
    }
  });

  const handleSaveConfig = () => {
    saveConfigMutation.mutate(config);
  };

  const handleToggleDetector = (enabled: boolean) => {
    toggleDetectorMutation.mutate(enabled);
  };

  const handleTestAlert = () => {
    testAlertMutation.mutate();
  };

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(amount);
  };

  const formatTimeAgo = (timestamp: string) => {
    const now = new Date();
    const time = new Date(timestamp);
    const diffMs = now.getTime() - time.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    
    if (diffMins < 1) return 'Just now';
    if (diffMins < 60) return `${diffMins}m ago`;
    const diffHours = Math.floor(diffMins / 60);
    if (diffHours < 24) return `${diffHours}h ago`;
    const diffDays = Math.floor(diffHours / 24);
    return `${diffDays}d ago`;
  };

  const getSeverityColor = (severity: string) => {
    switch (severity) {
      case 'critical': return 'text-red-500 bg-red-50 dark:bg-red-950';
      case 'high': return 'text-orange-500 bg-orange-50 dark:bg-orange-950';
      case 'medium': return 'text-yellow-500 bg-yellow-50 dark:bg-yellow-950';
      default: return 'text-blue-500 bg-blue-50 dark:bg-blue-950';
    }
  };

  return (
    <div className="flex h-screen bg-background">
      <Sidebar />
      
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Header */}
        <div className="border-b border-border bg-card/50 backdrop-blur-sm p-6">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-2xl font-bold text-foreground flex items-center gap-2" data-testid="text-pump-detector-title">
                <TrendingUp className="h-6 w-6 text-green-500" />
                Pump Detector
                <Badge variant="secondary" className="ml-2">
                  Two-Stage Detection
                </Badge>
              </h1>
              <p className="text-muted-foreground mt-1">
                Advanced pump detection with instant alerts and delayed confirmations
              </p>
            </div>
            
            <div className="flex items-center gap-4">
              {/* Pump Detector Enable/Disable Toggle */}
              <div className="flex items-center gap-3 px-3 py-2 bg-card/80 rounded-lg border border-border">
                <Label htmlFor="pump-detector-toggle" className="text-sm font-medium">
                  Pump Detector
                </Label>
                <Switch
                  id="pump-detector-toggle"
                  checked={detectorStatus?.active || false}
                  onCheckedChange={handleToggleDetector}
                  disabled={toggleDetectorMutation.isPending}
                  data-testid="switch-pump-detector"
                />
                <div className="flex items-center gap-1">
                  {detectorStatus?.active ? (
                    <>
                      <CheckCircle className="h-4 w-4 text-green-500" />
                      <span className="text-sm text-green-600 font-medium">Active</span>
                    </>
                  ) : (
                    <>
                      <XCircle className="h-4 w-4 text-red-500" />
                      <span className="text-sm text-red-600 font-medium">Inactive</span>
                    </>
                  )}
                </div>
              </div>

              <Separator orientation="vertical" className="h-6" />
              
              <div className="flex items-center gap-2">
                <div className={`w-2 h-2 rounded-full ${isConnected ? 'bg-green-500' : 'bg-red-500'}`} />
                <span className="text-sm text-muted-foreground">
                  {isConnected ? 'Connected' : 'Disconnected'}
                </span>
              </div>
              
              <Button 
                onClick={handleTestAlert}
                disabled={testAlertMutation.isPending || !detectorStatus?.active}
                variant="outline"
                size="sm"
                data-testid="button-test-alert"
              >
                <Bell className="h-4 w-4 mr-2" />
                Test Alert
              </Button>
              
              <Button 
                onClick={handleSaveConfig}
                disabled={saveConfigMutation.isPending}
                data-testid="button-save-config"
              >
                <Settings className="h-4 w-4 mr-2" />
                {saveConfigMutation.isPending ? 'Saving...' : 'Save Settings'}
              </Button>
            </div>
          </div>
        </div>

        {/* Main Content */}
        <div className="flex-1 overflow-auto p-6">
          <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
            <TabsList className="grid w-full grid-cols-4 mb-6">
              <TabsTrigger value="overview" data-testid="tab-overview">
                <Activity className="h-4 w-4 mr-2" />
                Overview
              </TabsTrigger>
              <TabsTrigger value="thresholds" data-testid="tab-thresholds">
                <DollarSign className="h-4 w-4 mr-2" />
                Thresholds
              </TabsTrigger>
              <TabsTrigger value="networks" data-testid="tab-networks">
                <Network className="h-4 w-4 mr-2" />
                Networks
              </TabsTrigger>
              <TabsTrigger value="alerts" data-testid="tab-alerts">
                <Bell className="h-4 w-4 mr-2" />
                Alert History
              </TabsTrigger>
            </TabsList>

            {/* Overview Tab */}
            <TabsContent value="overview" className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm font-medium">Status</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="flex items-center gap-2">
                      {detectorStatus?.active ? (
                        <>
                          <CheckCircle className="h-4 w-4 text-green-500" />
                          <span className="text-sm text-green-500">Active</span>
                        </>
                      ) : (
                        <>
                          <XCircle className="h-4 w-4 text-red-500" />
                          <span className="text-sm text-red-500">Inactive</span>
                        </>
                      )}
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm font-medium">Instant Threshold</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="text-lg font-semibold" data-testid="text-instant-threshold">
                      {formatCurrency(config.instantAlertThreshold)}
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm font-medium">Confirmation Delay</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="text-lg font-semibold" data-testid="text-confirmation-delay">
                      {config.delayedConfirmationTime}s
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm font-medium">Active Networks</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="text-lg font-semibold" data-testid="text-active-networks">
                      {config?.enabledNetworks?.length || 0}
                    </div>
                  </CardContent>
                </Card>
              </div>

              {/* Two-Stage Detection Info */}
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Zap className="h-5 w-5 text-yellow-500" />
                    Two-Stage Pump Detection System
                  </CardTitle>
                  <CardDescription>
                    Advanced detection system with instant alerts and delayed confirmations
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-3">
                      <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-full bg-red-100 dark:bg-red-900 flex items-center justify-center">
                          <span className="text-red-600 font-bold text-sm">1</span>
                        </div>
                        <div>
                          <h4 className="font-medium">Instant Alert Stage</h4>
                          <p className="text-sm text-muted-foreground">
                            Immediate detection when liquidity ≥ {formatCurrency(config.instantAlertThreshold)}
                          </p>
                        </div>
                      </div>
                      
                      <div className="ml-10 space-y-2">
                        <div className="flex items-center gap-2 text-sm">
                          <div className={`w-2 h-2 rounded-full ${config.enableInstantAlerts ? 'bg-green-500' : 'bg-gray-400'}`} />
                          <span>Instant alerts: {config.enableInstantAlerts ? 'Enabled' : 'Disabled'}</span>
                        </div>
                        <div className="flex items-center gap-2 text-sm">
                          <div className={`w-2 h-2 rounded-full ${config.enableSoundAlerts ? 'bg-green-500' : 'bg-gray-400'}`} />
                          <span>Sound alerts: {config.enableSoundAlerts ? 'Enabled' : 'Disabled'}</span>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-3">
                      <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-full bg-blue-100 dark:bg-blue-900 flex items-center justify-center">
                          <span className="text-blue-600 font-bold text-sm">2</span>
                        </div>
                        <div>
                          <h4 className="font-medium">Delayed Confirmation</h4>
                          <p className="text-sm text-muted-foreground">
                            Verification after {config.delayedConfirmationTime}s delay
                          </p>
                        </div>
                      </div>
                      
                      <div className="ml-10 space-y-2">
                        <div className="flex items-center gap-2 text-sm">
                          <div className={`w-2 h-2 rounded-full ${config.enableDelayedConfirmation ? 'bg-green-500' : 'bg-gray-400'}`} />
                          <span>Confirmations: {config.enableDelayedConfirmation ? 'Enabled' : 'Disabled'}</span>
                        </div>
                        <div className="flex items-center gap-2 text-sm">
                          <div className={`w-2 h-2 rounded-full ${config.enableDesktopNotifications ? 'bg-green-500' : 'bg-gray-400'}`} />
                          <span>Desktop notifications: {config.enableDesktopNotifications ? 'Enabled' : 'Disabled'}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </TabsContent>

            {/* Thresholds Tab */}
            <TabsContent value="thresholds" className="space-y-6">
              <Card>
                <CardHeader>
                  <CardTitle>Detection Thresholds</CardTitle>
                  <CardDescription>
                    Configure the thresholds for pump detection and alerts
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-6">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="space-y-4">
                      <div>
                        <Label htmlFor="instant-threshold">Instant Alert Threshold</Label>
                        <Input
                          id="instant-threshold"
                          type="number"
                          value={config.instantAlertThreshold}
                          onChange={(e) => setConfig({...config, instantAlertThreshold: Number(e.target.value)})}
                          data-testid="input-instant-threshold"
                        />
                        <p className="text-xs text-muted-foreground mt-1">
                          Minimum liquidity USD for instant alerts
                        </p>
                      </div>

                      <div>
                        <Label htmlFor="confirmation-time">Confirmation Delay (seconds)</Label>
                        <Input
                          id="confirmation-time"
                          type="number"
                          value={config.delayedConfirmationTime}
                          onChange={(e) => setConfig({...config, delayedConfirmationTime: Number(e.target.value)})}
                          data-testid="input-confirmation-time"
                        />
                        <p className="text-xs text-muted-foreground mt-1">
                          Time to wait before confirmation alert
                        </p>
                      </div>

                      <div>
                        <Label htmlFor="min-liquidity">Minimum Liquidity USD</Label>
                        <Input
                          id="min-liquidity"
                          type="number"
                          value={config.minLiquidityUsd}
                          onChange={(e) => setConfig({...config, minLiquidityUsd: Number(e.target.value)})}
                          data-testid="input-min-liquidity"
                        />
                      </div>

                      <div>
                        <Label htmlFor="max-liquidity">Maximum Liquidity USD</Label>
                        <Input
                          id="max-liquidity"
                          type="number"
                          value={config.maxLiquidityUsd}
                          onChange={(e) => setConfig({...config, maxLiquidityUsd: Number(e.target.value)})}
                          data-testid="input-max-liquidity"
                        />
                      </div>
                    </div>

                    <div className="space-y-4">
                      <div>
                        <Label htmlFor="volume-threshold">Volume Threshold USD</Label>
                        <Input
                          id="volume-threshold"
                          type="number"
                          value={config.volumeThreshold}
                          onChange={(e) => setConfig({...config, volumeThreshold: Number(e.target.value)})}
                          data-testid="input-volume-threshold"
                        />
                      </div>

                      <div>
                        <Label htmlFor="price-change">Price Change Threshold (%)</Label>
                        <Input
                          id="price-change"
                          type="number"
                          value={config.priceChangeThreshold}
                          onChange={(e) => setConfig({...config, priceChangeThreshold: Number(e.target.value)})}
                          data-testid="input-price-change"
                        />
                      </div>

                      <div>
                        <Label htmlFor="holder-count">Minimum Holder Count</Label>
                        <Input
                          id="holder-count"
                          type="number"
                          value={config.holderCountThreshold}
                          onChange={(e) => setConfig({...config, holderCountThreshold: Number(e.target.value)})}
                          data-testid="input-holder-count"
                        />
                      </div>

                      <div>
                        <Label htmlFor="alert-priority">Alert Priority</Label>
                        <Select 
                          value={config.alertPriority} 
                          onValueChange={(value) => setConfig({...config, alertPriority: value})}
                        >
                          <SelectTrigger data-testid="select-alert-priority">
                            <SelectValue placeholder="Select priority" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="low">Low</SelectItem>
                            <SelectItem value="medium">Medium</SelectItem>
                            <SelectItem value="high">High</SelectItem>
                            <SelectItem value="critical">Critical</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </TabsContent>

            {/* Networks Tab */}
            <TabsContent value="networks" className="space-y-6">
              <Card>
                <CardHeader>
                  <CardTitle>Network Configuration</CardTitle>
                  <CardDescription>
                    Configure which blockchain networks to monitor for pump detection
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-6">
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <Label htmlFor="enable-instant">Enable Instant Alerts</Label>
                      <Switch
                        id="enable-instant"
                        checked={config.enableInstantAlerts}
                        onCheckedChange={(checked) => setConfig({...config, enableInstantAlerts: checked})}
                        data-testid="switch-instant-alerts"
                      />
                    </div>

                    <div className="flex items-center justify-between">
                      <Label htmlFor="enable-delayed">Enable Delayed Confirmations</Label>
                      <Switch
                        id="enable-delayed"
                        checked={config.enableDelayedConfirmation}
                        onCheckedChange={(checked) => setConfig({...config, enableDelayedConfirmation: checked})}
                        data-testid="switch-delayed-confirmations"
                      />
                    </div>

                    <div className="flex items-center justify-between">
                      <Label htmlFor="enable-sound">Enable Sound Alerts</Label>
                      <Switch
                        id="enable-sound"
                        checked={config.enableSoundAlerts}
                        onCheckedChange={(checked) => setConfig({...config, enableSoundAlerts: checked})}
                        data-testid="switch-sound-alerts"
                      />
                    </div>

                    <div className="flex items-center justify-between">
                      <Label htmlFor="enable-desktop">Enable Desktop Notifications</Label>
                      <Switch
                        id="enable-desktop"
                        checked={config.enableDesktopNotifications}
                        onCheckedChange={(checked) => setConfig({...config, enableDesktopNotifications: checked})}
                        data-testid="switch-desktop-notifications"
                      />
                    </div>
                  </div>

                  <Separator />

                  <div>
                    <Label>Monitored Networks</Label>
                    <div className="grid grid-cols-2 gap-4 mt-2">
                      <div className="flex items-center space-x-2">
                        <input
                          type="checkbox"
                          id="ethereum"
                          checked={config.enabledNetworks.includes('ethereum')}
                          onChange={(e) => {
                            const networks = e.target.checked 
                              ? [...config.enabledNetworks, 'ethereum']
                              : config.enabledNetworks.filter(n => n !== 'ethereum');
                            setConfig({...config, enabledNetworks: networks});
                          }}
                          data-testid="checkbox-ethereum"
                        />
                        <Label htmlFor="ethereum">Ethereum</Label>
                      </div>
                      
                      <div className="flex items-center space-x-2">
                        <input
                          type="checkbox"
                          id="bsc"
                          checked={config.enabledNetworks.includes('bsc')}
                          onChange={(e) => {
                            const networks = e.target.checked 
                              ? [...config.enabledNetworks, 'bsc']
                              : config.enabledNetworks.filter(n => n !== 'bsc');
                            setConfig({...config, enabledNetworks: networks});
                          }}
                          data-testid="checkbox-bsc"
                        />
                        <Label htmlFor="bsc">Binance Smart Chain</Label>
                      </div>
                    </div>
                  </div>

                  <div>
                    <Label htmlFor="alert-frequency">Alert Frequency</Label>
                    <Select 
                      value={config.alertFrequency} 
                      onValueChange={(value) => setConfig({...config, alertFrequency: value})}
                    >
                      <SelectTrigger data-testid="select-alert-frequency">
                        <SelectValue placeholder="Select frequency" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="realtime">Real-time</SelectItem>
                        <SelectItem value="every-minute">Every minute</SelectItem>
                        <SelectItem value="every-5-minutes">Every 5 minutes</SelectItem>
                        <SelectItem value="every-15-minutes">Every 15 minutes</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </CardContent>
              </Card>
            </TabsContent>

            {/* Alert History Tab */}
            <TabsContent value="alerts" className="space-y-6">
              <Card>
                <CardHeader>
                  <CardTitle>Recent Pump Alerts</CardTitle>
                  <CardDescription>
                    History of detected pump events and confirmations
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {alertsLoading ? (
                    <div className="text-center py-8">
                      <RefreshCw className="h-6 w-6 animate-spin mx-auto mb-2" />
                      <p className="text-muted-foreground">Loading alerts...</p>
                    </div>
                  ) : (pumpAlerts?.length || 0) === 0 ? (
                    <div className="text-center py-8">
                      <Info className="h-6 w-6 mx-auto mb-2 text-muted-foreground" />
                      <p className="text-muted-foreground">No pump alerts yet</p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {pumpAlerts.map((alert) => (
                        <div 
                          key={alert.id} 
                          className="border rounded-lg p-4 hover:bg-muted/50 transition-colors"
                          data-testid={`alert-${alert.id}`}
                        >
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-3">
                              <Badge className={getSeverityColor(alert.severity)}>
                                {alert.stage === 'instant' ? '⚡ Instant' : '✅ Confirmed'}
                              </Badge>
                              <div>
                                <p className="font-medium">{alert.token}</p>
                                <p className="text-sm text-muted-foreground">
                                  {alert.network.toUpperCase()} • {formatTimeAgo(alert.timestamp)}
                                </p>
                              </div>
                            </div>
                            
                            <div className="text-right">
                              <p className="font-medium">{formatCurrency(alert.liquidity)}</p>
                              <p className="text-sm text-muted-foreground">
                                {alert.priceChange > 0 ? '+' : ''}{alert.priceChange.toFixed(1)}%
                              </p>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
        </div>
      </div>
    </div>
  );
}