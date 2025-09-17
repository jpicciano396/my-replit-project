import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import Header from "@/components/layout/Header";
import Sidebar from "@/components/layout/Sidebar";
import { useWebSocket } from "@/hooks/useWebSocket";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { Bell, BellOff, Settings, Trash2, ExternalLink, AlertTriangle } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { useLocation } from "wouter";

interface Alert {
  id: string;
  tokenId?: string;
  type: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
}

export default function Alerts() {
  // Remove direct WebSocket usage - using HTTP polling instead
  // const { isConnected } = useWebSocket();
  const isConnected = true; // Using HTTP polling, always consider connected
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [location, setLocation] = useLocation();
  
  // Mock connection status for alerts page
  const connectionStatus = {
    ethereum: { connected: true, latency: 12 },
    bsc: { connected: true, latency: 8 }
  };

  // Paper trading toggle - navigates to dashboard and activates paper trading
  const handlePaperTradingToggle = () => {
    setLocation('/?paperTrading=true');
  };
  const [alertSettings, setAlertSettings] = useState({
    enableHighPotential: true,
    enableLowRisk: true,
    enableRugPullDetection: true,
    enableLiquidityAlerts: false,
    minPotentialScore: 60,
    maxRiskScore: 30,
    minLiquidityUSD: 10000,
  });

  // Fetch alerts
  const { data: alerts = [], isLoading } = useQuery<Alert[]>({
    queryKey: ["/api/alerts"],
    refetchInterval: 5000, // Refresh every 5 seconds
  });

  // Mark alert as read
  const markAsReadMutation = useMutation({
    mutationFn: async (alertId: string) => {
      const response = await apiRequest("PATCH", `/api/alerts/${alertId}`, { isRead: true });
      if (!response.ok) throw new Error('Failed to update alert');
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/alerts"] });
    },
  });

  // Delete alert
  const deleteAlertMutation = useMutation({
    mutationFn: async (alertId: string) => {
      const response = await apiRequest("DELETE", `/api/alerts/${alertId}`);
      if (!response.ok) throw new Error('Failed to delete alert');
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/alerts"] });
      toast({
        title: "Alert Deleted",
        description: "Alert has been removed",
      });
    },
  });

  // Clear all alerts
  const clearAllMutation = useMutation({
    mutationFn: async () => {
      const response = await apiRequest("DELETE", "/api/alerts");
      if (!response.ok) throw new Error('Failed to clear alerts');
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/alerts"] });
      toast({
        title: "All Alerts Cleared",
        description: "All alerts have been removed",
      });
    },
  });

  const getSeverityColor = (severity: string) => {
    switch (severity) {
      case 'critical': return 'destructive';
      case 'high': return 'destructive';
      case 'medium': return 'secondary';
      case 'low': return 'outline';
      default: return 'outline';
    }
  };

  const getSeverityIcon = (severity: string) => {
    switch (severity) {
      case 'critical': return '🔴';
      case 'high': return '🟠';
      case 'medium': return '🟡';
      case 'low': return '🟢';
      default: return '📢';
    }
  };

  const unreadCount = (alerts || []).filter((alert) => !alert.isRead).length;

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background flex">
        <Sidebar onPaperTradingToggle={handlePaperTradingToggle} />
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
    <div className="min-h-screen bg-background flex" data-testid="alerts-page">
      <Sidebar onPaperTradingToggle={handlePaperTradingToggle} />
      <div className="flex-1 flex flex-col">
        <Header stats={null} isConnected={isConnected} />
        <main className="flex-1 p-6 space-y-6 overflow-auto">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-3xl font-bold gradient-text flex items-center space-x-2" data-testid="page-title">
                <Bell className="h-8 w-8" />
                <span>Alerts</span>
                {unreadCount > 0 && (
                  <Badge variant="destructive" className="ml-2" data-testid="unread-count">
                    {unreadCount}
                  </Badge>
                )}
              </h1>
              <p className="text-muted-foreground mt-1">Manage notifications and alert preferences</p>
            </div>
            {alerts.length > 0 && (
              <Button 
                variant="outline" 
                onClick={() => clearAllMutation.mutate()}
                disabled={clearAllMutation.isPending}
                data-testid="clear-all-button"
              >
                <Trash2 className="h-4 w-4 mr-2" />
                Clear All
              </Button>
            )}
          </div>

          <Tabs defaultValue="alerts" className="space-y-4">
            <TabsList data-testid="alerts-tabs">
              <TabsTrigger value="alerts">
                Active Alerts {unreadCount > 0 && `(${unreadCount})`}
              </TabsTrigger>
              <TabsTrigger value="settings">Settings</TabsTrigger>
            </TabsList>

            <TabsContent value="alerts" className="space-y-4">
              {(alerts?.length || 0) === 0 ? (
                <Card data-testid="no-alerts">
                  <CardContent className="flex flex-col items-center justify-center py-12">
                    <BellOff className="h-12 w-12 text-muted-foreground mb-4" />
                    <h3 className="text-lg font-medium mb-2">No alerts yet</h3>
                    <p className="text-muted-foreground text-center">
                      Alert notifications will appear here when tokens match your criteria or security risks are detected.
                    </p>
                  </CardContent>
                </Card>
              ) : (
                <div className="space-y-4">
                  {(alerts || []).map((alert) => (
                    <Card 
                      key={alert.id} 
                      className={`${!alert.isRead ? 'border-primary' : ''}`}
                      data-testid={`alert-${alert.id}`}
                    >
                      <CardHeader>
                        <div className="flex items-start justify-between">
                          <div className="flex items-start space-x-3">
                            <span className="text-lg">{getSeverityIcon(alert.severity)}</span>
                            <div className="flex-1">
                              <div className="flex items-center space-x-2 mb-1">
                                <CardTitle className="text-lg">{alert.title}</CardTitle>
                                <Badge variant={getSeverityColor(alert.severity)} className="capitalize">
                                  {alert.severity}
                                </Badge>
                                {!alert.isRead && (
                                  <Badge variant="default" data-testid="unread-badge">New</Badge>
                                )}
                              </div>
                              <CardDescription>{alert.message}</CardDescription>
                            </div>
                          </div>
                          <div className="flex items-center space-x-2">
                            {!alert.isRead && (
                              <Button 
                                size="sm" 
                                variant="ghost"
                                onClick={() => markAsReadMutation.mutate(alert.id)}
                                data-testid={`mark-read-${alert.id}`}
                              >
                                Mark Read
                              </Button>
                            )}
                            <Button 
                              size="sm" 
                              variant="ghost"
                              onClick={() => deleteAlertMutation.mutate(alert.id)}
                              data-testid={`delete-${alert.id}`}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </div>
                      </CardHeader>
                      <CardContent>
                        <div className="flex items-center justify-between">
                          <span className="text-sm text-muted-foreground">
                            {formatDistanceToNow(new Date(alert.createdAt), { addSuffix: true })}
                          </span>
                          {alert.tokenId && (
                            <Button size="sm" variant="outline" data-testid={`view-token-${alert.id}`}>
                              <ExternalLink className="h-4 w-4 mr-1" />
                              View Token
                            </Button>
                          )}
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              )}
            </TabsContent>

            <TabsContent value="settings" className="space-y-6">
              <Card data-testid="alert-settings">
                <CardHeader>
                  <CardTitle className="flex items-center space-x-2">
                    <Settings className="h-5 w-5" />
                    <span>Alert Settings</span>
                  </CardTitle>
                  <CardDescription>
                    Configure when you want to receive alerts about new tokens
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-6">
                  {/* Alert Type Settings */}
                  <div className="space-y-4">
                    <h4 className="font-medium">Alert Types</h4>
                    <div className="space-y-4">
                      <div className="flex items-center justify-between">
                        <div>
                          <Label htmlFor="high-potential">High Potential Alerts</Label>
                          <p className="text-sm text-muted-foreground">
                            Get notified when tokens with high potential scores are detected
                          </p>
                        </div>
                        <Switch
                          id="high-potential"
                          checked={alertSettings.enableHighPotential}
                          onCheckedChange={(checked) => 
                            setAlertSettings(prev => ({ ...prev, enableHighPotential: checked }))
                          }
                          data-testid="toggle-high-potential"
                        />
                      </div>

                      <div className="flex items-center justify-between">
                        <div>
                          <Label htmlFor="low-risk">Low Risk Alerts</Label>
                          <p className="text-sm text-muted-foreground">
                            Get notified when tokens with low risk scores are found
                          </p>
                        </div>
                        <Switch
                          id="low-risk"
                          checked={alertSettings.enableLowRisk}
                          onCheckedChange={(checked) => 
                            setAlertSettings(prev => ({ ...prev, enableLowRisk: checked }))
                          }
                          data-testid="toggle-low-risk"
                        />
                      </div>

                      <div className="flex items-center justify-between">
                        <div>
                          <Label htmlFor="rug-pull">Rug Pull Detection</Label>
                          <p className="text-sm text-muted-foreground">
                            Get warned about tokens with potential rug pull indicators
                          </p>
                        </div>
                        <Switch
                          id="rug-pull"
                          checked={alertSettings.enableRugPullDetection}
                          onCheckedChange={(checked) => 
                            setAlertSettings(prev => ({ ...prev, enableRugPullDetection: checked }))
                          }
                          data-testid="toggle-rug-pull"
                        />
                      </div>

                      <div className="flex items-center justify-between">
                        <div>
                          <Label htmlFor="liquidity">Liquidity Alerts</Label>
                          <p className="text-sm text-muted-foreground">
                            Get notified about significant liquidity changes
                          </p>
                        </div>
                        <Switch
                          id="liquidity"
                          checked={alertSettings.enableLiquidityAlerts}
                          onCheckedChange={(checked) => 
                            setAlertSettings(prev => ({ ...prev, enableLiquidityAlerts: checked }))
                          }
                          data-testid="toggle-liquidity"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Threshold Settings */}
                  <div className="space-y-4">
                    <h4 className="font-medium">Alert Thresholds</h4>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <div className="space-y-2">
                        <Label htmlFor="min-potential">Min Potential Score (%)</Label>
                        <Input
                          id="min-potential"
                          type="number"
                          min="0"
                          max="100"
                          value={alertSettings.minPotentialScore}
                          onChange={(e) => 
                            setAlertSettings(prev => ({ 
                              ...prev, 
                              minPotentialScore: parseInt(e.target.value) || 0 
                            }))
                          }
                          data-testid="min-potential-input"
                        />
                      </div>

                      <div className="space-y-2">
                        <Label htmlFor="max-risk">Max Risk Score (%)</Label>
                        <Input
                          id="max-risk"
                          type="number"
                          min="0"
                          max="100"
                          value={alertSettings.maxRiskScore}
                          onChange={(e) => 
                            setAlertSettings(prev => ({ 
                              ...prev, 
                              maxRiskScore: parseInt(e.target.value) || 0 
                            }))
                          }
                          data-testid="max-risk-input"
                        />
                      </div>

                      <div className="space-y-2">
                        <Label htmlFor="min-liquidity">Min Liquidity (USD)</Label>
                        <Input
                          id="min-liquidity"
                          type="number"
                          min="0"
                          value={alertSettings.minLiquidityUSD}
                          onChange={(e) => 
                            setAlertSettings(prev => ({ 
                              ...prev, 
                              minLiquidityUSD: parseInt(e.target.value) || 0 
                            }))
                          }
                          data-testid="min-liquidity-input"
                        />
                      </div>
                    </div>
                  </div>

                  <Button className="w-full" data-testid="save-settings">
                    Save Alert Settings
                  </Button>
                </CardContent>
              </Card>

              <Card data-testid="alert-preview">
                <CardHeader>
                  <CardTitle>Alert Preview</CardTitle>
                  <CardDescription>
                    Based on your current settings, you will receive alerts for:
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="space-y-2 text-sm">
                    {alertSettings.enableHighPotential && (
                      <div className="flex items-center space-x-2">
                        <span>🟢</span>
                        <span>Tokens with potential score ≥ {alertSettings.minPotentialScore}%</span>
                      </div>
                    )}
                    {alertSettings.enableLowRisk && (
                      <div className="flex items-center space-x-2">
                        <span>🟢</span>
                        <span>Tokens with risk score ≤ {alertSettings.maxRiskScore}%</span>
                      </div>
                    )}
                    {alertSettings.enableRugPullDetection && (
                      <div className="flex items-center space-x-2">
                        <span>🔴</span>
                        <span>Tokens with potential rug pull indicators</span>
                      </div>
                    )}
                    {alertSettings.enableLiquidityAlerts && (
                      <div className="flex items-center space-x-2">
                        <span>🟡</span>
                        <span>Liquidity changes ≥ ${alertSettings.minLiquidityUSD.toLocaleString()}</span>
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