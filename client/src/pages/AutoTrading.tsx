import React from 'react';
import { AutoTradingPanel } from '@/components/AutoTradingPanel';
import Sidebar from '@/components/layout/Sidebar';
import { useQuery } from '@tanstack/react-query';
import { ConnectionStatus as ConnectionStatusType } from '@shared/schema';
import { useLocation } from 'wouter';
import ConnectionStatus from '@/components/ConnectionStatus';

export function AutoTrading() {
  const { data: connectionStatus = null } = useQuery<ConnectionStatusType>({
    queryKey: ['/api/connection-status'],
    refetchInterval: 5000,
  });

  const [location, setLocation] = useLocation();
  const isConnected = connectionStatus?.ethereum?.connected && connectionStatus?.bsc?.connected || false;

  // Paper trading toggle - navigates to dashboard and activates paper trading
  const handlePaperTradingToggle = () => {
    // Navigate to dashboard with paper trading parameter
    setLocation('/?paperTrading=true');
  };

  return (
    <div className="min-h-screen bg-background flex" data-testid="auto-trading-page">
      <Sidebar onPaperTradingToggle={handlePaperTradingToggle} />
      <div className="flex-1 flex flex-col">
        {/* Connection Status Bar */}
        <div className="h-10 bg-card border-b border-border flex items-center justify-between px-6">
          <h2 className="text-lg font-semibold">Ultra HFT Auto Trading</h2>
          <ConnectionStatus />
        </div>
        <main className="flex-1 overflow-y-auto p-6 pb-24 space-y-6">
          <div className="max-w-7xl mx-auto">
            <div className="mb-6">
              <h1 className="text-3xl font-bold gradient-text">Ultra HFT Auto Trading</h1>
              <p className="text-muted-foreground mt-2">
                Automated high-frequency trading with millisecond execution and custom profit targets
              </p>
            </div>
            
            <AutoTradingPanel />
          </div>
        </main>
      </div>
    </div>
  );
}

export default AutoTrading;