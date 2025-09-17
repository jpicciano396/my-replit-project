import { ScannerStats } from "@shared/schema";
import { Card } from "@/components/ui/card";
import { safeProp, safeNumber } from "@/utils/dataHelpers";

interface PerformancePanelProps {
  stats: ScannerStats | null;
}

export default function PerformancePanel({ stats }: PerformancePanelProps) {
  return (
    <Card className="bg-card rounded-lg card-glow">
      <div className="p-4 border-b border-border">
        <h3 className="font-semibold">Scanning Performance</h3>
      </div>
      <div className="p-4 space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <div className="text-center">
            <div className="text-2xl font-bold crypto-mono text-chart-1" data-testid="scans-per-minute">
              {safeProp(stats?.scansPerMinute, '0')}
            </div>
            <div className="text-xs text-muted-foreground">Scans/min</div>
          </div>
          <div className="text-center">
            <div className="text-2xl font-bold crypto-mono text-accent" data-testid="avg-response-time">
              {safeProp(stats?.avgResponseTimeMs, '0')}ms
            </div>
            <div className="text-xs text-muted-foreground">Avg Response</div>
          </div>
        </div>
        <div className="space-y-2">
          <div className="flex justify-between text-sm">
            <span>Success Rate</span>
            <span className="crypto-mono text-chart-1" data-testid="success-rate">
              {safeProp(stats?.successRate, '0')}%
            </span>
          </div>
          <div className="w-full bg-muted rounded-full h-2">
            <div 
              className="bg-chart-1 h-2 rounded-full transition-all duration-300"
              style={{ width: `${safeNumber(stats?.successRate, 0)}%` }}
            ></div>
          </div>
        </div>
      </div>
    </Card>
  );
}
