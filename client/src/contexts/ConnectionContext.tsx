import React, { createContext, useContext, useState, useEffect } from 'react';

interface ConnectionState {
  isConnected: boolean;
  services: Record<string, boolean>;
  lastUpdate: number;
}

const ConnectionContext = createContext<ConnectionState>({
  isConnected: false,
  services: {},
  lastUpdate: 0
});

export function ConnectionProvider({ children }: { children: React.ReactNode }) {
  const [connectionState, setConnectionState] = useState<ConnectionState>({
    isConnected: false,
    services: {},
    lastUpdate: 0
  });

  useEffect(() => {
    let mounted = true;

    async function checkConnections() {
      try {
        const response = await fetch('/api/status');
        if (response.ok) {
          const data = await response.json();
          
          if (mounted) {
            const services = {
              analytics: data.websockets?.analytics > 0,
              settings: data.websockets?.settings > 0,
              autotrade: data.websockets?.autotrade > 0,
              txsniper: data.websockets?.txsniper > 0,
              security: data.websockets?.security > 0
            };

            const allConnected = Object.values(services).every(Boolean);

            setConnectionState({
              isConnected: allConnected,
              services,
              lastUpdate: Date.now()
            });
          }
        }
      } catch (error) {
        if (mounted) {
          setConnectionState({
            isConnected: false,
            services: {},
            lastUpdate: Date.now()
          });
        }
      }
    }

    checkConnections();
    const interval = setInterval(checkConnections, 3000); // Check every 3 seconds

    return () => {
      mounted = false;
      clearInterval(interval);
    };
  }, []);

  return (
    <ConnectionContext.Provider value={connectionState}>
      {children}
    </ConnectionContext.Provider>
  );
}

export const useConnection = () => useContext(ConnectionContext);