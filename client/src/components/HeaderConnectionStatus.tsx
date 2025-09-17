import React from 'react';
import { useConnection } from '../contexts/ConnectionContext';

export function HeaderConnectionStatus() {
  const { isConnected, services, lastUpdate } = useConnection();

  return (
    <div className="header-connection-status">
      {/* Main Status Indicator */}
      <div className="status-indicator">
        <div className={`status-dot ${isConnected ? 'connected' : 'disconnected'}`} data-testid="connection-status-dot"></div>
        <span className="status-text" data-testid="connection-status-text">
          {isConnected ? 'Connected' : 'Disconnected'}
        </span>
      </div>

      {/* Detailed Service Status (Hover/Click to expand) */}
      <div className="service-details">
        {Object.entries(services).map(([service, connected]) => (
          <div key={service} className={`service-status ${connected ? 'online' : 'offline'}`} data-testid={`service-${service}`}>
            <span className="service-name">{service}</span>
            <div className={`service-dot ${connected ? 'green' : 'red'}`}></div>
          </div>
        ))}
      </div>

      {lastUpdate > 0 && (
        <div className="last-update" data-testid="connection-last-update">
          Updated: {new Date(lastUpdate).toLocaleTimeString()}
        </div>
      )}
    </div>
  );
}