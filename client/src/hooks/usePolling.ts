import { useEffect, useState } from 'react';

export function usePolling<T>(endpoint: string, defaultData: T, intervalMs = 3000) {
  const [data, setData] = useState<T>(defaultData);
  const [connected, setConnected] = useState(false);
  const [lastUpdate, setLastUpdate] = useState<number>(0);

  useEffect(() => {
    let isMounted = true;
    
    const poll = async () => {
      try {
        const response = await fetch(`/api/${endpoint}`);
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }
        
        const result = await response.json();
        
        if (isMounted) {
          setData(result);
          setConnected(true);
          setLastUpdate(Date.now());
        }
      } catch (error) {
        console.error(`Polling error for ${endpoint}:`, error);
        if (isMounted) {
          setConnected(false);
        }
      }
    };

    // Initial poll
    poll();
    
    // Set up interval
    const interval = setInterval(poll, intervalMs);
    
    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, [endpoint, intervalMs]);

  return { data, connected, lastUpdate };
}