import { ScannerStats } from "@shared/schema";
import { Button } from "@/components/ui/button";
import FilterPanel from "@/components/FilterPanel";

interface HeaderProps {
  stats: ScannerStats | null;
  isConnected: boolean;
}

export default function Header({ stats, isConnected }: HeaderProps) {
  return (
    <header className="h-10 bg-card border-b border-border flex items-center justify-between px-3">
      <div className="flex items-center space-x-4">
        <h2 className="text-lg font-semibold">Real-Time Token Scanner</h2>
        <div className="flex items-center space-x-2">
          <div className="relative">
            <div className="w-3 h-3 bg-chart-1 rounded-full pulse-ring"></div>
            <div className="absolute inset-0 w-3 h-3 bg-chart-1 rounded-full"></div>
          </div>
          <span className={`text-sm font-medium ${isConnected ? 'text-chart-1' : 'text-destructive'}`}>
            {isConnected ? 'Live Scanning' : 'Disconnected'}
          </span>
        </div>
      </div>
      
      <div className="flex items-center space-x-3">
        {/* Network Status */}
        <div className="flex items-center space-x-3">
          <div className="flex items-center space-x-2">
            <div className="w-2 h-2 bg-blue-500 rounded-full animate-pulse"></div>
            <span className="text-xs font-medium">ETH</span>
          </div>
          <div className="flex items-center space-x-2">
            <div className="w-2 h-2 bg-yellow-500 rounded-full animate-pulse"></div>
            <span className="text-xs font-medium">BSC</span>
          </div>
        </div>

        {/* Quick Stats - Ultra Compact */}
        <div className="flex items-center space-x-1">
          <div className="text-center px-1">
            <div className="text-[10px] font-semibold crypto-mono" data-testid="stats-scanned">
              {stats?.tokensScanned?.toLocaleString() || '0'}
            </div>
            <div className="text-[8px] text-muted-foreground">Total</div>
          </div>
          <div className="text-center px-1">
            <div className="text-[10px] font-semibold crypto-mono text-green-500" data-testid="stats-speed">
              {stats?.scansPerMinute || '0'}/min
            </div>
            <div className="text-[8px] text-muted-foreground">Speed</div>
          </div>
          <div className="text-center px-1">
            <div className="text-[10px] font-semibold crypto-mono text-accent" data-testid="stats-profitable">
              {stats?.profitableDetected || '0'}
            </div>
            <div className="text-[8px] text-muted-foreground">Opps</div>
          </div>
        </div>
        
        {/* Controls */}
        <div className="flex items-center space-x-2">
          <FilterPanel 
            trigger={
              <Button 
                variant="secondary" 
                size="sm"
                data-testid="button-filters"
              >
                <i className="fas fa-filter mr-2"></i>
                Filters
              </Button>
            }
          />
          <Button 
            variant="default" 
            size="sm"
            data-testid="button-pause"
          >
            <i className="fas fa-pause mr-2"></i>
            Pause
          </Button>
        </div>
      </div>
    </header>
  );
}
