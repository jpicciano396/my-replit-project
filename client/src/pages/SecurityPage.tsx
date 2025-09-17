import React from 'react';
import { usePolling } from '../hooks/usePolling';
import Sidebar from '../components/layout/Sidebar';

interface SecurityData {
  alerts: Array<{ id: string; level: string; msg: string; timestamp: number }>;
  status: string;
  lastScan: number;
}

export default function SecurityPage() {
  const { data, connected } = usePolling<SecurityData>('security', {
    alerts: [],
    status: 'monitoring',
    lastScan: 0
  });

  return (
    <div className="flex h-screen bg-gray-900 text-white">
      <Sidebar />
      <div className="flex-1 p-6">
      <div className="flex items-center gap-2 mb-4">
        <h1 className="text-xl font-bold">Security</h1>
        <div className={`w-3 h-3 rounded-full ${connected ? 'bg-green-500' : 'bg-red-500'}`}></div>
        <span className={connected ? 'text-green-400' : 'text-red-400'}>
          {connected ? 'Connected' : 'Disconnected'}
        </span>
      </div>

      <div className="mb-4">
        <p className="text-sm text-gray-400">Status: <span className="text-white">{data.status}</span></p>
        {data.lastScan && (
          <p className="text-sm text-gray-400">
            Last scan: {new Date(data.lastScan).toLocaleTimeString()}
          </p>
        )}
      </div>

      <div className="space-y-2">
        {data.alerts?.length > 0 ? data.alerts.map(alert => (
          <div key={alert.id} className={`p-3 rounded border-l-4 ${
            alert.level === 'warn' ? 'bg-yellow-900/20 border-yellow-500' : 'bg-blue-900/20 border-blue-500'
          }`}>
            <div className="flex items-center gap-2 mb-1">
              <span className={`w-2 h-2 rounded-full ${
                alert.level === 'warn' ? 'bg-yellow-500' : 'bg-blue-500'
              }`}></span>
              <span className="text-sm font-medium uppercase">{alert.level}</span>
            </div>
            <p>{alert.msg}</p>
          </div>
        )) : (
          <div className="text-center text-gray-400 py-8">
            No security alerts
          </div>
        )}
      </div>
      </div>
    </div>
  );
}