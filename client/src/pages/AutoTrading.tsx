import React from 'react';
import { AutoTradingPanel } from '@/components/AutoTradingPanel';
import Sidebar from '@/components/layout/Sidebar';
import Header from '@/components/layout/Header';
import { useQuery } from '@tanstack/react-query';
import { ConnectionStatus } from '@shared/schema';
import { useLocation } from 'wouter';

export function AutoTrading() {
  const { data: connectionStatus = null } = useQuery<ConnectionStatus>({
    queryKey: ['/api/connection-status'],
    refetchInterval: 5000,
  });

  const [location, setLocation] = useLocation();
  const isConnected = connectionStatus?.ethereum.connected && connectionStatus?.bsc.connected || false;

  // Paper trading toggle - navigates to dashboard and activates paper trading
  const handlePaperTradingToggle = () => {
    // Navigate to dashboard with paper trading parameter
    setLocation('/?paperTrading=true');
  };

  return (
    <div className="min-h-screen bg-background flex" data-testid="auto-trading-page">
      <Sidebar connectionStatus={connectionStatus} onPaperTradingToggle={handlePaperTradingToggle} />
      <div className="flex-1 flex flex-col">
        <Header stats={null} isConnected={isConnected} />
        <main className="flex-1 p-6 space-y-6 overflow-auto">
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