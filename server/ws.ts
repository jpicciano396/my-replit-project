import { WebSocketServer } from 'ws';
import http from 'http';
import { initializeETHBSCProcessor } from './routes-minimal.js';

// Global storage for connections and broadcast function
const channels = new Map<string, Set<any>>();
let globalBroadcast: ((channel: string, data: any) => void) | null = null;

export function setupWebSocket(server: http.Server) {
  const wss = new WebSocketServer({ 
    server,
    path: '/ws',
    perMessageDeflate: false, // Disable compression to prevent issues
    maxPayload: 64 * 1024 // 64KB max payload
  });

  console.log('🚀 WebSocket server initializing...');

  wss.on('connection', (ws, req) => {
    const url = new URL(req.url || '/ws', 'http://localhost');
    const channel = url.searchParams.get('ch') || 'default';
    
    console.log(`🔌 Client connected to channel: ${channel}`);
    
    // Add to channel tracking
    if (!channels.has(channel)) {
      channels.set(channel, new Set());
    }
    channels.get(channel)!.add(ws);

    // Send immediate connection confirmation
    const initialData = {
      type: 'connected',
      channel,
      timestamp: Date.now(),
      data: getChannelDefaults(channel)
    };
    
    ws.send(JSON.stringify(initialData));

    // Setup heartbeat
    (ws as any).isAlive = true;
    ws.on('pong', () => {
      (ws as any).isAlive = true;
    });

    // Handle messages
    ws.on('message', (data) => {
      console.log(`📨 Message from ${channel}:`, data.toString());
    });

    // Handle disconnection
    ws.on('close', (code, reason) => {
      console.log(`🔌 Client disconnected from ${channel} (code: ${code})`);
      channels.get(channel)?.delete(ws);
      if (channels.get(channel)?.size === 0) {
        channels.delete(channel);
      }
    });

    ws.on('error', (err) => {
      console.error(`❌ WebSocket error on ${channel}:`, err);
      channels.get(channel)?.delete(ws);
    });
  });

  // Heartbeat interval - critical for preventing 1005/1006 errors
  const heartbeat = setInterval(() => {
    wss.clients.forEach((ws) => {
      if (!(ws as any).isAlive) {
        console.log('💀 Terminating dead connection');
        return ws.terminate();
      }
      (ws as any).isAlive = false;
      ws.ping();
    });
  }, 30000); // 30 second intervals

  // Set up the global broadcast function
  globalBroadcast = (channel: string, data: any) => {
    const clients = channels.get(channel);
    if (!clients || clients.size === 0) {
      console.log(`📡 No clients connected to channel: ${channel}`);
      return false;
    }

    const message = JSON.stringify({
      type: 'data',
      channel,
      data,
      timestamp: Date.now()
    });

    let sent = 0;
    clients.forEach((client) => {
      if (client.readyState === 1) { // WebSocket.OPEN
        try {
          client.send(message);
          sent++;
        } catch (err) {
          console.error('❌ Failed to send to client:', err);
          clients.delete(client);
        }
      } else {
        clients.delete(client); // Clean up dead connections
      }
    });

    console.log(`📡 Broadcasted to ${sent} clients on ${channel}`);
    return sent > 0;
  };

  // Initialize the ETH/BSC Token Processor with WebSocket broadcasting
  console.log('🎯 Initializing ETH/BSC Token Processor with WebSocket support...');
  try {
    initializeETHBSCProcessor(globalBroadcast);
    console.log('✅ ETH/BSC Token Processor successfully integrated with WebSocket');
  } catch (error) {
    console.error('❌ Failed to initialize ETH/BSC Token Processor:', error);
  }

  wss.on('close', () => {
    clearInterval(heartbeat);
    console.log('🔌 WebSocket server closed');
  });

  console.log('✅ WebSocket server ready with broadcasting');
  return wss;
}

function getChannelDefaults(channel: string) {
  switch (channel) {
    case 'analytics':
      return {
        totals: { tvlUsd: 0, tx24h: 0 },
        pairs: [],
        lastUpdate: Date.now()
      };
    case 'security':
      return {
        alerts: [],
        status: 'monitoring',
        lastScan: Date.now()
      };
    case 'autotrade':
      return {
        pnl: 0,
        openPositions: 0,
        status: 'active',
        lastSignal: null
      };
    default:
      return { status: 'connected', timestamp: Date.now() };
  }
}

// Export the broadcast function for use by other services
export function broadcast(channel: string, data: any): boolean {
  if (globalBroadcast) {
    // CRITICAL: Filter out non-ETH/BSC tokens from ALL sources
    if (data && typeof data === 'object') {
      // Filter new_token broadcasts to only allow ETH/BSC chains
      if (data.newToken && data.newToken.chain && 
          data.newToken.chain !== 'ethereum' && data.newToken.chain !== 'bsc') {
        console.log(`🚫 BLOCKED non-ETH/BSC token: ${data.newToken.symbol} (${data.newToken.chain})`);
        return false;
      }
      
      // Filter direct token objects with chain property
      if (data.chain && data.chain !== 'ethereum' && data.chain !== 'bsc') {
        console.log(`🚫 BLOCKED non-ETH/BSC token: ${data.symbol || data.name || 'Unknown'} (${data.chain})`);
        return false;
      }
      
      // Filter arrays of tokens
      if (data.pairs && Array.isArray(data.pairs)) {
        data.pairs = data.pairs.filter((pair: any) => {
          if (pair.chain && pair.chain !== 'ethereum' && pair.chain !== 'bsc') {
            console.log(`🚫 BLOCKED non-ETH/BSC pair: ${pair.symbol || pair.name || 'Unknown'} (${pair.chain})`);
            return false;
          }
          return true;
        });
      }
    }
    
    return globalBroadcast(channel, data);
  } else {
    console.warn('⚠️ Broadcast function not available - WebSocket server may not be initialized');
    return false;
  }
}

// Export connection status check
export function getConnectionStatus() {
  const status: Record<string, number> = {};
  channels.forEach((clients, channel) => {
    status[channel] = clients.size;
  });
  return status;
}