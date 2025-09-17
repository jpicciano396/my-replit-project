import React from 'react';
import { usePolling } from '../hooks/usePolling';
import { useConnection } from '../contexts/ConnectionContext';
import Sidebar from '../components/layout/Sidebar';

interface AnalyticsData {
  totals: { tvlUsd: number; tx24h: number };
  pairs: Array<{ symbol: string; vol24hUsd: number }>;
  lastUpdate: number;
}

export default function AnalyticsPage() {
  const { data, lastUpdate } = usePolling<AnalyticsData>('analytics', {
    totals: { tvlUsd: 0, tx24h: 0 },
    pairs: [],
    lastUpdate: 0
  }, 3000); // Poll every 3 seconds

  // Use unified connection context instead of individual connection logic
  const { isConnected, services } = useConnection();
  const analyticsConnected = services.analytics;

  return (
    <div className="flex h-screen bg-gray-900 text-white">
      <Sidebar />
      <div className="flex-1 p-6">
      <div className="flex items-center gap-2 mb-4" data-testid="analytics-header">
        <h1 className="text-xl font-bold">Analytics</h1>
        <div className={`w-3 h-3 rounded-full ${analyticsConnected ? 'bg-green-500' : 'bg-red-500'}`} data-testid="analytics-connection-dot"></div>
        <span className={analyticsConnected ? 'text-green-400' : 'text-red-400'} data-testid="analytics-connection-text">
          {analyticsConnected ? 'Connected' : 'Disconnected'}
        </span>
      </div>

      {lastUpdate > 0 && (
        <div className="text-sm text-gray-400 mb-4">
          Last update: {new Date(lastUpdate).toLocaleTimeString()}
        </div>
      )}

      <div className="grid grid-cols-2 gap-4 mb-6">
        <div className="bg-gray-800 p-4 rounded">
          <h3 className="text-sm text-gray-400">TVL (USD)</h3>
          <p className="text-2xl font-bold text-green-400">
            ${data.totals?.tvlUsd?.toLocaleString() || '0'}
          </p>
        </div>
        <div className="bg-gray-800 p-4 rounded">
          <h3 className="text-sm text-gray-400">24h Transactions</h3>
          <p className="text-2xl font-bold text-blue-400">
            {data.totals?.tx24h?.toLocaleString() || '0'}
          </p>
        </div>
      </div>

      <div className="space-y-2">
        {data.pairs?.map((pair, idx) => (
          <div key={idx} className="bg-gray-800 p-3 rounded flex justify-between">
            <span className="font-medium">{pair.symbol}</span>
            <span className="font-mono">${pair.vol24hUsd?.toLocaleString()}</span>
          </div>
        ))}
      </div>
      </div>
    </div>
  );
}