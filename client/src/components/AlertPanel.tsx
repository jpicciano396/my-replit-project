import { Alert } from "@shared/schema";
import { Card } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";

interface AlertPanelProps {
  alerts: Alert[];
}

export default function AlertPanel({ alerts }: AlertPanelProps) {
  const getAlertIcon = (type: string) => {
    switch (type) {
      case 'high_potential':
        return 'fa-exclamation-triangle';
      case 'security_warning':
        return 'fa-shield-alt';
      case 'rug_pull':
        return 'fa-times-circle';
      case 'price_spike':
        return 'fa-arrow-up';
      default:
        return 'fa-bell';
    }
  };

  const getAlertColor = (severity: string) => {
    switch (severity) {
      case 'critical':
        return 'text-destructive';
      case 'high':
        return 'text-accent';
      case 'medium':
        return 'text-chart-2';
      case 'low':
        return 'text-chart-1';
      default:
        return 'text-muted-foreground';
    }
  };

  const formatTimeAgo = (timestamp: Date) => {
    const now = new Date();
    const diff = now.getTime() - new Date(timestamp).getTime();
    
    const seconds = Math.floor(diff / 1000);
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);
    
    if (seconds < 60) return `${seconds}s`;
    if (minutes < 60) return `${minutes}m`;
    return `${hours}h`;
  };

  return (
    <Card className="bg-card rounded-lg card-glow">
      <div className="p-3 border-b border-border">
        <div className="flex items-center justify-between">
          <h3 className="font-semibold text-sm">Live Alerts</h3>
          <div className="flex items-center space-x-2">
            <div className="w-2 h-2 bg-accent rounded-full animate-pulse"></div>
            <span className="text-xs text-muted-foreground">Active</span>
          </div>
        </div>
      </div>
      
      <ScrollArea className="h-32">
        <div className="p-3 space-y-2">
          {alerts.length === 0 ? (
            <div className="text-center py-4 text-muted-foreground">
              <i className="fas fa-bell text-lg mb-1"></i>
              <p className="text-xs">No alerts yet</p>
            </div>
          ) : (
            alerts.map((alert, index) => (
              <div 
                key={alert.id} 
                className="bg-muted/50 rounded-lg p-3"
                data-testid={`alert-${index}`}
              >
                <div className="flex items-start justify-between mb-2">
                  <div className="flex items-center space-x-2">
                    <i className={`fas ${getAlertIcon(alert.type)} ${getAlertColor(alert.severity)} text-sm`}></i>
                    <span className={`text-sm font-medium ${getAlertColor(alert.severity)}`}>
                      {alert.title || 'Alert'}
                    </span>
                  </div>
                  <span className="text-xs text-muted-foreground">
                    {alert.createdAt ? formatTimeAgo(alert.createdAt) : 'now'}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">
                  {alert.message || '—'}
                </p>
              </div>
            ))
          )}
        </div>
      </ScrollArea>
    </Card>
  );
}
