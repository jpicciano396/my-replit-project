import React, { useState, useEffect } from 'react';

const channels = ['analytics', 'settings', 'autotrade', 'txsniper', 'security'];

export function UnifiedConnectionStatus() {
  const [statusMap, setStatusMap] = useState<Record<string, boolean>>({});

  useEffect(() => {
    let active = true;

    async function fetchStatus() {
      try {
        const response = await fetch('/api/status');
        const data = await response.json();
        if (active) {
          const results: Record<string, boolean> = {};
          let allConnected = true;
          
          channels.forEach(ch => {
            results[ch] = data.websockets && data.websockets[ch] > 0;
            if (!results[ch]) allConnected = false;
          });
          
          results['allConnected'] = allConnected;
          setStatusMap(results);
        }
      } catch {
        if (active) {
          const results: Record<string, boolean> = {};
          channels.forEach(ch => results[ch] = false);
          results['allConnected'] = false;
          setStatusMap(results);
        }
      }
    }

    fetchStatus();
    const interval = setInterval(fetchStatus, 5000); // Poll every 5 seconds
    
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, []);

  return (
    <div className="connection-status-indicator">
      <div className={`status-dot ${statusMap.allConnected ? 'connected' : 'disconnected'}`}></div>
      <span className="status-text">
        {statusMap.allConnected ? 'Connected' : 'Disconnected'}
      </span>
    </div>
  );
}