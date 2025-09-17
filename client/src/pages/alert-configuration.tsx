import { useState, useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Badge } from '@/components/ui/badge';
import { Slider } from '@/components/ui/slider';
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { AlertTriangle, Settings, Volume2, VolumeX, Smartphone, SmartphoneNfc, Network, DollarSign, Clock, Shield, Zap, TestTube, RotateCcw, Save, Play, Pause, AlertCircle } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { apiRequest } from '@/lib/queryClient';
import Sidebar from '@/components/layout/Sidebar';
import { 
  alertConfigurationSchema, 
  testAlertSchema,
  resetAlertConfigSchema,
  type AlertConfiguration, 
  type TestAlertRequest,
  type ResetAlertConfigRequest,
  DEFAULT_ALERT_CONFIG
} from '@shared/schema';

// Form schema for the alert configuration
const alertConfigFormSchema = alertConfigurationSchema;

export default function AlertConfiguration() {
  const [activeTab, setActiveTab] = useState('thresholds');
  const [showResetDialog, setShowResetDialog] = useState(false);
  const [showTestDialog, setShowTestDialog] = useState(false);
  const { toast } = useToast();
  const queryClient = useQueryClient();

  // Fetch current alert configuration
  const { data: alertConfig, isLoading: isLoadingConfig } = useQuery<{success: boolean, config: AlertConfiguration}>({
    queryKey: ['/api/alert-config'],
  });

  // Form setup with current configuration
  const form = useForm<AlertConfiguration>({
    resolver: zodResolver(alertConfigFormSchema),
    defaultValues: DEFAULT_ALERT_CONFIG,
  });

  // Update form when config is loaded
  useEffect(() => {
    if (alertConfig?.config) {
      form.reset(alertConfig.config);
    }
  }, [alertConfig, form]);

  // Update configuration mutation
  const updateConfigMutation = useMutation({
    mutationFn: async (data: Partial<AlertConfiguration>) => {
      const response = await apiRequest('POST', '/api/alert-config', data);
      return response.json();
    },
    onSuccess: (data) => {
      toast({
        title: 'Configuration Updated',
        description: 'Your alert configuration has been saved successfully.',
      });
      queryClient.invalidateQueries({ queryKey: ['/api/alert-config'] });
    },
    onError: (error) => {
      toast({
        title: 'Update Failed',
        description: `Failed to update configuration: ${error.message}`,
        variant: 'destructive',
      });
    },
  });

  // Reset configuration mutation
  const resetConfigMutation = useMutation({
    mutationFn: async (data: ResetAlertConfigRequest) => {
      const response = await apiRequest('POST', '/api/alert-config/reset', data);
      return response.json();
    },
    onSuccess: (data) => {
      toast({
        title: 'Configuration Reset',
        description: 'Alert configuration has been reset to defaults.',
      });
      form.reset(data.config);
      queryClient.invalidateQueries({ queryKey: ['/api/alert-config'] });
      setShowResetDialog(false);
    },
    onError: (error) => {
      toast({
        title: 'Reset Failed',
        description: `Failed to reset configuration: ${error.message}`,
        variant: 'destructive',
      });
    },
  });

  // Test alert mutation
  const testAlertMutation = useMutation({
    mutationFn: async (data: TestAlertRequest) => {
      const response = await apiRequest('POST', '/api/alert-config/test', data);
      return response.json();
    },
    onSuccess: () => {
      toast({
        title: 'Test Alert Sent',
        description: 'Check your alert panel for the test notification.',
      });
      setShowTestDialog(false);
    },
    onError: (error) => {
      toast({
        title: 'Test Failed',
        description: `Failed to send test alert: ${error.message}`,
        variant: 'destructive',
      });
    },
  });

  // Form submission handler
  const onSubmit = (data: AlertConfiguration) => {
    updateConfigMutation.mutate(data);
  };

  // Reset handler
  const handleReset = () => {
    resetConfigMutation.mutate({ confirmReset: true });
  };

  // Test alert handler
  const handleTestAlert = (data: TestAlertRequest) => {
    testAlertMutation.mutate(data);
  };

  if (isLoadingConfig) {
    return (
      <div className="flex">
        <Sidebar />
        <div className="flex-1 p-6">
          <div className="flex items-center justify-center h-64">
            <div className="text-center">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-4"></div>
              <p className="text-muted-foreground">Loading configuration...</p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex">
      <Sidebar />
      <div className="flex-1 p-6 space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold" data-testid="page-title">Alert Configuration</h1>
            <p className="text-muted-foreground">Configure your two-stage alert system for optimal memecoin detection</p>
          </div>
          <div className="flex gap-2">
            <Dialog open={showTestDialog} onOpenChange={setShowTestDialog}>
              <DialogTrigger asChild>
                <Button variant="outline" data-testid="button-test-alert">
                  <TestTube className="h-4 w-4 mr-2" />
                  Test Alert
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Test Alert System</DialogTitle>
                  <DialogDescription>
                    Send a test alert to verify your configuration is working properly.
                  </DialogDescription>
                </DialogHeader>
                <TestAlertForm onSubmit={handleTestAlert} isLoading={testAlertMutation.isPending} />
              </DialogContent>
            </Dialog>

            <Dialog open={showResetDialog} onOpenChange={setShowResetDialog}>
              <DialogTrigger asChild>
                <Button variant="outline" data-testid="button-reset-config">
                  <RotateCcw className="h-4 w-4 mr-2" />
                  Reset to Defaults
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Reset Configuration</DialogTitle>
                  <DialogDescription>
                    This will reset all alert settings to their default values. This action cannot be undone.
                  </DialogDescription>
                </DialogHeader>
                <div className="flex justify-end gap-2 pt-4">
                  <Button variant="outline" onClick={() => setShowResetDialog(false)} data-testid="button-cancel-reset">
                    Cancel
                  </Button>
                  <Button 
                    variant="destructive" 
                    onClick={handleReset} 
                    disabled={resetConfigMutation.isPending}
                    data-testid="button-confirm-reset"
                  >
                    {resetConfigMutation.isPending ? 'Resetting...' : 'Reset Configuration'}
                  </Button>
                </div>
              </DialogContent>
            </Dialog>
          </div>
        </div>

        {/* Configuration Form */}
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
            <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
              <TabsList className="grid w-full grid-cols-5">
                <TabsTrigger value="thresholds" data-testid="tab-thresholds">
                  <DollarSign className="h-4 w-4 mr-2" />
                  Thresholds
                </TabsTrigger>
                <TabsTrigger value="preferences" data-testid="tab-preferences">
                  <Settings className="h-4 w-4 mr-2" />
                  Preferences
                </TabsTrigger>
                <TabsTrigger value="networks" data-testid="tab-networks">
                  <Network className="h-4 w-4 mr-2" />
                  Networks
                </TabsTrigger>
                <TabsTrigger value="trading" data-testid="tab-trading">
                  <Zap className="h-4 w-4 mr-2" />
                  Trading
                </TabsTrigger>
                <TabsTrigger value="advanced" data-testid="tab-advanced">
                  <Shield className="h-4 w-4 mr-2" />
                  Advanced
                </TabsTrigger>
              </TabsList>

              {/* Threshold Settings */}
              <TabsContent value="thresholds" className="space-y-6">
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <DollarSign className="h-5 w-5" />
                      Liquidity Thresholds
                    </CardTitle>
                    <CardDescription>
                      Configure the liquidity thresholds for different alert categories
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-6">
                    <div className="grid gap-6 md:grid-cols-2">
                      <FormField
                        control={form.control}
                        name="thresholds.instantAlertLiquidityUSD"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Instant Alert Threshold</FormLabel>
                            <FormControl>
                              <div className="flex items-center gap-2">
                                <span className="text-sm">$</span>
                                <Input
                                  type="number"
                                  min={1000}
                                  max={10000000}
                                  {...field}
                                  onChange={(e) => field.onChange(parseInt(e.target.value))}
                                  data-testid="input-instant-alert-threshold"
                                />
                              </div>
                            </FormControl>
                            <FormDescription>
                              Minimum liquidity for instant alerts (triggers immediately)
                            </FormDescription>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={form.control}
                        name="thresholds.delayedConfirmWindowMs"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Delayed Confirmation Window</FormLabel>
                            <FormControl>
                              <div className="flex items-center gap-2">
                                <Input
                                  type="number"
                                  min={30000}
                                  max={600000}
                                  {...field}
                                  onChange={(e) => field.onChange(parseInt(e.target.value))}
                                  data-testid="input-delayed-window"
                                />
                                <span className="text-sm">ms</span>
                              </div>
                            </FormControl>
                            <FormDescription>
                              Time to wait for delayed confirmation ({Math.round(field.value / 1000)}s)
                            </FormDescription>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={form.control}
                        name="thresholds.massiveLiquidityUSD"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Massive Launch Threshold</FormLabel>
                            <FormControl>
                              <div className="flex items-center gap-2">
                                <span className="text-sm">$</span>
                                <Input
                                  type="number"
                                  min={100000}
                                  max={50000000}
                                  {...field}
                                  onChange={(e) => field.onChange(parseInt(e.target.value))}
                                  data-testid="input-massive-threshold"
                                />
                              </div>
                            </FormControl>
                            <FormDescription>
                              Threshold for massive token launches
                            </FormDescription>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={form.control}
                        name="thresholds.largeLiquidityUSD"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Large Launch Threshold</FormLabel>
                            <FormControl>
                              <div className="flex items-center gap-2">
                                <span className="text-sm">$</span>
                                <Input
                                  type="number"
                                  min={50000}
                                  max={10000000}
                                  {...field}
                                  onChange={(e) => field.onChange(parseInt(e.target.value))}
                                  data-testid="input-large-threshold"
                                />
                              </div>
                            </FormControl>
                            <FormDescription>
                              Threshold for large token launches
                            </FormDescription>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </div>
                  </CardContent>
                </Card>
              </TabsContent>

              {/* Alert Preferences */}
              <TabsContent value="preferences" className="space-y-6">
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <Settings className="h-5 w-5" />
                      Alert Preferences
                    </CardTitle>
                    <CardDescription>
                      Configure how you want to receive alerts
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-6">
                    <div className="grid gap-6 md:grid-cols-2">
                      <FormField
                        control={form.control}
                        name="preferences.enableInstantAlerts"
                        render={({ field }) => (
                          <FormItem className="flex flex-row items-center justify-between rounded-lg border p-4">
                            <div className="space-y-0.5">
                              <FormLabel className="text-base">Instant Alerts</FormLabel>
                              <FormDescription>
                                Enable immediate alerts for high-liquidity launches
                              </FormDescription>
                            </div>
                            <FormControl>
                              <Switch
                                checked={field.value}
                                onCheckedChange={field.onChange}
                                data-testid="switch-instant-alerts"
                              />
                            </FormControl>
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={form.control}
                        name="preferences.enableDelayedConfirmations"
                        render={({ field }) => (
                          <FormItem className="flex flex-row items-center justify-between rounded-lg border p-4">
                            <div className="space-y-0.5">
                              <FormLabel className="text-base">Delayed Confirmations</FormLabel>
                              <FormDescription>
                                Enable confirmation alerts after analysis window
                              </FormDescription>
                            </div>
                            <FormControl>
                              <Switch
                                checked={field.value}
                                onCheckedChange={field.onChange}
                                data-testid="switch-delayed-confirmations"
                              />
                            </FormControl>
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={form.control}
                        name="preferences.soundNotifications"
                        render={({ field }) => (
                          <FormItem className="flex flex-row items-center justify-between rounded-lg border p-4">
                            <div className="space-y-0.5">
                              <FormLabel className="text-base flex items-center gap-2">
                                {field.value ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
                                Sound Notifications
                              </FormLabel>
                              <FormDescription>
                                Play audio alerts for new notifications
                              </FormDescription>
                            </div>
                            <FormControl>
                              <Switch
                                checked={field.value}
                                onCheckedChange={field.onChange}
                                data-testid="switch-sound-notifications"
                              />
                            </FormControl>
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={form.control}
                        name="preferences.desktopNotifications"
                        render={({ field }) => (
                          <FormItem className="flex flex-row items-center justify-between rounded-lg border p-4">
                            <div className="space-y-0.5">
                              <FormLabel className="text-base flex items-center gap-2">
                                {field.value ? <SmartphoneNfc className="h-4 w-4" /> : <Smartphone className="h-4 w-4" />}
                                Desktop Notifications
                              </FormLabel>
                              <FormDescription>
                                Show browser desktop notifications
                              </FormDescription>
                            </div>
                            <FormControl>
                              <Switch
                                checked={field.value}
                                onCheckedChange={field.onChange}
                                data-testid="switch-desktop-notifications"
                              />
                            </FormControl>
                          </FormItem>
                        )}
                      />
                    </div>

                    <div className="grid gap-6 md:grid-cols-2">
                      <FormField
                        control={form.control}
                        name="preferences.alertFrequencyLimit"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Alert Frequency Limit</FormLabel>
                            <FormControl>
                              <div className="flex items-center gap-2">
                                <Input
                                  type="number"
                                  min={1}
                                  max={100}
                                  {...field}
                                  onChange={(e) => field.onChange(parseInt(e.target.value))}
                                  data-testid="input-frequency-limit"
                                />
                                <span className="text-sm">per hour</span>
                              </div>
                            </FormControl>
                            <FormDescription>
                              Maximum alerts per hour to prevent spam
                            </FormDescription>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={form.control}
                        name="preferences.cooldownPeriodMs"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Cooldown Period</FormLabel>
                            <FormControl>
                              <div className="flex items-center gap-2">
                                <Input
                                  type="number"
                                  min={5000}
                                  max={300000}
                                  {...field}
                                  onChange={(e) => field.onChange(parseInt(e.target.value))}
                                  data-testid="input-cooldown-period"
                                />
                                <span className="text-sm">ms</span>
                              </div>
                            </FormControl>
                            <FormDescription>
                              Cooldown between similar alerts ({Math.round(field.value / 1000)}s)
                            </FormDescription>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </div>
                  </CardContent>
                </Card>
              </TabsContent>

              {/* Network Settings */}
              <TabsContent value="networks" className="space-y-6">
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <Network className="h-5 w-5" />
                      Network Configuration
                    </CardTitle>
                    <CardDescription>
                      Configure which blockchain networks to monitor
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-6">
                    <div className="grid gap-6">
                      {/* Ethereum */}
                      <Card>
                        <CardContent className="pt-6">
                          <div className="flex items-center justify-between mb-4">
                            <div className="flex items-center gap-3">
                              <div className="w-8 h-8 rounded-full bg-blue-500 flex items-center justify-center">
                                <span className="text-white font-bold text-xs">ETH</span>
                              </div>
                              <div>
                                <h3 className="font-semibold">Ethereum</h3>
                                <p className="text-sm text-muted-foreground">Main Ethereum network</p>
                              </div>
                            </div>
                            <FormField
                              control={form.control}
                              name="networks.ethereum.enabled"
                              render={({ field }) => (
                                <FormItem>
                                  <FormControl>
                                    <Switch
                                      checked={field.value}
                                      onCheckedChange={field.onChange}
                                      data-testid="switch-ethereum-enabled"
                                    />
                                  </FormControl>
                                </FormItem>
                              )}
                            />
                          </div>
                          <div className="grid gap-4 md:grid-cols-2">
                            <FormField
                              control={form.control}
                              name="networks.ethereum.minLiquidityUSD"
                              render={({ field }) => (
                                <FormItem>
                                  <FormLabel>Min Liquidity</FormLabel>
                                  <FormControl>
                                    <div className="flex items-center gap-2">
                                      <span className="text-sm">$</span>
                                      <Input
                                        type="number"
                                        min={1000}
                                        max={10000000}
                                        {...field}
                                        onChange={(e) => field.onChange(parseInt(e.target.value))}
                                        data-testid="input-ethereum-min-liquidity"
                                      />
                                    </div>
                                  </FormControl>
                                </FormItem>
                              )}
                            />
                            <FormField
                              control={form.control}
                              name="networks.ethereum.priority"
                              render={({ field }) => (
                                <FormItem>
                                  <FormLabel>Priority</FormLabel>
                                  <FormControl>
                                    <Input
                                      type="number"
                                      min={1}
                                      max={10}
                                      {...field}
                                      onChange={(e) => field.onChange(parseInt(e.target.value))}
                                      data-testid="input-ethereum-priority"
                                    />
                                  </FormControl>
                                </FormItem>
                              )}
                            />
                          </div>
                        </CardContent>
                      </Card>

                      {/* BSC */}
                      <Card>
                        <CardContent className="pt-6">
                          <div className="flex items-center justify-between mb-4">
                            <div className="flex items-center gap-3">
                              <div className="w-8 h-8 rounded-full bg-yellow-500 flex items-center justify-center">
                                <span className="text-white font-bold text-xs">BSC</span>
                              </div>
                              <div>
                                <h3 className="font-semibold">Binance Smart Chain</h3>
                                <p className="text-sm text-muted-foreground">BSC network</p>
                              </div>
                            </div>
                            <FormField
                              control={form.control}
                              name="networks.bsc.enabled"
                              render={({ field }) => (
                                <FormItem>
                                  <FormControl>
                                    <Switch
                                      checked={field.value}
                                      onCheckedChange={field.onChange}
                                      data-testid="switch-bsc-enabled"
                                    />
                                  </FormControl>
                                </FormItem>
                              )}
                            />
                          </div>
                          <div className="grid gap-4 md:grid-cols-2">
                            <FormField
                              control={form.control}
                              name="networks.bsc.minLiquidityUSD"
                              render={({ field }) => (
                                <FormItem>
                                  <FormLabel>Min Liquidity</FormLabel>
                                  <FormControl>
                                    <div className="flex items-center gap-2">
                                      <span className="text-sm">$</span>
                                      <Input
                                        type="number"
                                        min={1000}
                                        max={10000000}
                                        {...field}
                                        onChange={(e) => field.onChange(parseInt(e.target.value))}
                                        data-testid="input-bsc-min-liquidity"
                                      />
                                    </div>
                                  </FormControl>
                                </FormItem>
                              )}
                            />
                            <FormField
                              control={form.control}
                              name="networks.bsc.priority"
                              render={({ field }) => (
                                <FormItem>
                                  <FormLabel>Priority</FormLabel>
                                  <FormControl>
                                    <Input
                                      type="number"
                                      min={1}
                                      max={10}
                                      {...field}
                                      onChange={(e) => field.onChange(parseInt(e.target.value))}
                                      data-testid="input-bsc-priority"
                                    />
                                  </FormControl>
                                </FormItem>
                              )}
                            />
                          </div>
                        </CardContent>
                      </Card>
                    </div>
                  </CardContent>
                </Card>
              </TabsContent>

              {/* Trading Integration */}
              <TabsContent value="trading" className="space-y-6">
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <Zap className="h-5 w-5" />
                      Trading Integration
                    </CardTitle>
                    <CardDescription>
                      Configure automated trading settings for instant alerts
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-6">
                    <FormField
                      control={form.control}
                      name="tradingIntegration.enableAutotradingOnInstantAlerts"
                      render={({ field }) => (
                        <FormItem className="flex flex-row items-center justify-between rounded-lg border p-4">
                          <div className="space-y-0.5">
                            <FormLabel className="text-base">Enable Auto-Trading</FormLabel>
                            <FormDescription>
                              Automatically execute trades on instant alerts
                            </FormDescription>
                          </div>
                          <FormControl>
                            <Switch
                              checked={field.value}
                              onCheckedChange={field.onChange}
                              data-testid="switch-autotrading-enabled"
                            />
                          </FormControl>
                        </FormItem>
                      )}
                    />

                    <div className="grid gap-6 md:grid-cols-2">
                      <FormField
                        control={form.control}
                        name="tradingIntegration.riskTolerance"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Risk Tolerance</FormLabel>
                            <FormControl>
                              <Select value={field.value} onValueChange={field.onChange}>
                                <SelectTrigger data-testid="select-risk-tolerance">
                                  <SelectValue placeholder="Select risk level" />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="conservative">Conservative</SelectItem>
                                  <SelectItem value="moderate">Moderate</SelectItem>
                                  <SelectItem value="aggressive">Aggressive</SelectItem>
                                </SelectContent>
                              </Select>
                            </FormControl>
                            <FormDescription>
                              Determines position sizing and risk management
                            </FormDescription>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={form.control}
                        name="tradingIntegration.maxDailyTrades"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Max Daily Trades</FormLabel>
                            <FormControl>
                              <Input
                                type="number"
                                min={1}
                                max={100}
                                {...field}
                                onChange={(e) => field.onChange(parseInt(e.target.value))}
                                data-testid="input-max-daily-trades"
                              />
                            </FormControl>
                            <FormDescription>
                              Maximum number of trades per day
                            </FormDescription>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={form.control}
                        name="tradingIntegration.stopLossPercent"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Stop Loss (%)</FormLabel>
                            <FormControl>
                              <Input
                                type="number"
                                min={1}
                                max={50}
                                {...field}
                                onChange={(e) => field.onChange(parseInt(e.target.value))}
                                data-testid="input-stop-loss-percent"
                              />
                            </FormControl>
                            <FormDescription>
                              Automatic stop loss percentage
                            </FormDescription>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={form.control}
                        name="tradingIntegration.takeProfitPercent"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Take Profit (%)</FormLabel>
                            <FormControl>
                              <Input
                                type="number"
                                min={10}
                                max={1000}
                                {...field}
                                onChange={(e) => field.onChange(parseInt(e.target.value))}
                                data-testid="input-take-profit-percent"
                              />
                            </FormControl>
                            <FormDescription>
                              Automatic take profit percentage
                            </FormDescription>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </div>
                  </CardContent>
                </Card>
              </TabsContent>

              {/* Advanced Settings */}
              <TabsContent value="advanced" className="space-y-6">
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <Shield className="h-5 w-5" />
                      Advanced Settings
                    </CardTitle>
                    <CardDescription>
                      Advanced configuration options for power users
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-6">
                    <div className="grid gap-6">
                      <FormField
                        control={form.control}
                        name="advanced.enableMLPredictiveAlerts"
                        render={({ field }) => (
                          <FormItem className="flex flex-row items-center justify-between rounded-lg border p-4">
                            <div className="space-y-0.5">
                              <FormLabel className="text-base">ML Predictive Alerts</FormLabel>
                              <FormDescription>
                                Use machine learning for enhanced token analysis
                              </FormDescription>
                            </div>
                            <FormControl>
                              <Switch
                                checked={field.value}
                                onCheckedChange={field.onChange}
                                data-testid="switch-ml-predictive"
                              />
                            </FormControl>
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={form.control}
                        name="advanced.enableCrossChainArbitrage"
                        render={({ field }) => (
                          <FormItem className="flex flex-row items-center justify-between rounded-lg border p-4">
                            <div className="space-y-0.5">
                              <FormLabel className="text-base">Cross-Chain Arbitrage</FormLabel>
                              <FormDescription>
                                Monitor cross-chain arbitrage opportunities
                              </FormDescription>
                            </div>
                            <FormControl>
                              <Switch
                                checked={field.value}
                                onCheckedChange={field.onChange}
                                data-testid="switch-cross-chain-arbitrage"
                              />
                            </FormControl>
                          </FormItem>
                        )}
                      />

                      <div className="grid gap-6 md:grid-cols-2">
                        <FormField
                          control={form.control}
                          name="advanced.alertSensitivity"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>Alert Sensitivity</FormLabel>
                              <FormControl>
                                <Select value={field.value} onValueChange={field.onChange}>
                                  <SelectTrigger data-testid="select-alert-sensitivity">
                                    <SelectValue placeholder="Select sensitivity" />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="low">Low</SelectItem>
                                    <SelectItem value="medium">Medium</SelectItem>
                                    <SelectItem value="high">High</SelectItem>
                                    <SelectItem value="maximum">Maximum</SelectItem>
                                  </SelectContent>
                                </Select>
                              </FormControl>
                              <FormDescription>
                                Higher sensitivity = more alerts
                              </FormDescription>
                              <FormMessage />
                            </FormItem>
                          )}
                        />

                        <FormField
                          control={form.control}
                          name="advanced.dataQualityThreshold"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>Data Quality Threshold</FormLabel>
                              <FormControl>
                                <div className="flex items-center gap-2">
                                  <Input
                                    type="number"
                                    step="0.1"
                                    min={0.1}
                                    max={1.0}
                                    {...field}
                                    onChange={(e) => field.onChange(parseFloat(e.target.value))}
                                    data-testid="input-data-quality-threshold"
                                  />
                                  <span className="text-sm">%</span>
                                </div>
                              </FormControl>
                              <FormDescription>
                                Minimum data quality required ({Math.round(field.value * 100)}%)
                              </FormDescription>
                              <FormMessage />
                            </FormItem>
                          )}
                        />

                        <FormField
                          control={form.control}
                          name="advanced.minVolume24hUSD"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>Min 24h Volume</FormLabel>
                              <FormControl>
                                <div className="flex items-center gap-2">
                                  <span className="text-sm">$</span>
                                  <Input
                                    type="number"
                                    min={100}
                                    max={10000000}
                                    {...field}
                                    onChange={(e) => field.onChange(parseInt(e.target.value))}
                                    data-testid="input-min-volume-24h"
                                  />
                                </div>
                              </FormControl>
                              <FormDescription>
                                Minimum 24-hour trading volume
                              </FormDescription>
                              <FormMessage />
                            </FormItem>
                          )}
                        />

                        <FormField
                          control={form.control}
                          name="advanced.maxTokenAgeHours"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>Max Token Age</FormLabel>
                              <FormControl>
                                <div className="flex items-center gap-2">
                                  <Input
                                    type="number"
                                    min={1}
                                    max={168}
                                    {...field}
                                    onChange={(e) => field.onChange(parseInt(e.target.value))}
                                    data-testid="input-max-token-age"
                                  />
                                  <span className="text-sm">hours</span>
                                </div>
                              </FormControl>
                              <FormDescription>
                                Only alert for tokens newer than this
                              </FormDescription>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </TabsContent>
            </Tabs>

            {/* Save Button */}
            <div className="flex justify-end">
              <Button
                type="submit"
                disabled={updateConfigMutation.isPending}
                data-testid="button-save-config"
                className="min-w-[120px]"
              >
                {updateConfigMutation.isPending ? (
                  <>
                    <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></div>
                    Saving...
                  </>
                ) : (
                  <>
                    <Save className="h-4 w-4 mr-2" />
                    Save Configuration
                  </>
                )}
              </Button>
            </div>
          </form>
        </Form>
      </div>
    </div>
  );
}

// Test Alert Form Component
function TestAlertForm({ onSubmit, isLoading }: { onSubmit: (data: TestAlertRequest) => void; isLoading: boolean }) {
  const form = useForm<TestAlertRequest>({
    resolver: zodResolver(testAlertSchema),
    defaultValues: {
      alertType: 'instant_alert',
      severity: 'medium',
      testMessage: 'This is a test alert to verify your configuration.',
      includeSound: true,
      includeDesktop: false,
    },
  });

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
        <FormField
          control={form.control}
          name="alertType"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Alert Type</FormLabel>
              <FormControl>
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger data-testid="select-test-alert-type">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="instant_alert">Instant Alert</SelectItem>
                    <SelectItem value="delayed_confirmation">Delayed Confirmation</SelectItem>
                    <SelectItem value="high_potential">High Potential</SelectItem>
                    <SelectItem value="massive_launch">Massive Launch</SelectItem>
                    <SelectItem value="security_warning">Security Warning</SelectItem>
                  </SelectContent>
                </Select>
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="severity"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Severity</FormLabel>
              <FormControl>
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger data-testid="select-test-alert-severity">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="low">Low</SelectItem>
                    <SelectItem value="medium">Medium</SelectItem>
                    <SelectItem value="high">High</SelectItem>
                    <SelectItem value="critical">Critical</SelectItem>
                  </SelectContent>
                </Select>
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="testMessage"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Test Message</FormLabel>
              <FormControl>
                <Input {...field} placeholder="Custom test message" data-testid="input-test-message" />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <div className="flex gap-4">
          <FormField
            control={form.control}
            name="includeSound"
            render={({ field }) => (
              <FormItem className="flex flex-row items-center space-x-2">
                <FormControl>
                  <Switch
                    checked={field.value}
                    onCheckedChange={field.onChange}
                    data-testid="switch-test-include-sound"
                  />
                </FormControl>
                <FormLabel>Include Sound</FormLabel>
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="includeDesktop"
            render={({ field }) => (
              <FormItem className="flex flex-row items-center space-x-2">
                <FormControl>
                  <Switch
                    checked={field.value}
                    onCheckedChange={field.onChange}
                    data-testid="switch-test-include-desktop"
                  />
                </FormControl>
                <FormLabel>Include Desktop</FormLabel>
              </FormItem>
            )}
          />
        </div>

        <div className="flex justify-end gap-2 pt-4">
          <Button type="submit" disabled={isLoading} data-testid="button-send-test-alert">
            {isLoading ? 'Sending...' : 'Send Test Alert'}
          </Button>
        </div>
      </form>
    </Form>
  );
}