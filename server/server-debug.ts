// server-debug.ts - EMERGENCY SERVER WITH FULL LOGGING
import express from 'express';
import { createServer } from 'http';
import WebSocket from 'ws';
import cors from 'cors';

// Enhanced logging setup
const log = (level: string, message: string, data?: any) => {
  const timestamp = new Date().toISOString();
  console.log(`[${timestamp}] [${level}] ${message}`, data ? JSON.stringify(data, null, 2) : '');
};

const app = express();
const server = createServer(app);

log('INFO', '🚀 Starting TX Sniper Server with Enhanced Logging');

// Basic middleware with logging
app.use(cors());
app.use(express.json());

// Request logging middleware
app.use((req, res, next) => {
  log('INFO', `${req.method} ${req.path}`, { 
    ip: req.ip, 
    userAgent: req.get('User-Agent'),
    timestamp: Date.now() 
  });
  next();
});

// 🚫 FORCE DISABLE OLD SYSTEMS
process.env.DISABLE_OLD_BLOCKCHAIN_TUNNEL = 'true';
process.env.DISABLE_OLD_TOKEN_MONITOR = 'true';
process.env.FORCE_NEW_DEXSCRAPER_SYSTEM = 'true';
process.env.NODE_ENV = process.env.NODE_ENV || 'development';

log('INFO', '🚫 Old systems disabled via environment variables');

// Test endpoint
app.get('/api/health', (req, res) => {
  try {
    log('INFO', '💓 Health check requested');
    
    const healthData = {
      status: 'operational',
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      memory: process.memoryUsage(),
      environment: {
        nodeVersion: process.version,
        nodeEnv: process.env.NODE_ENV,
        disableOldSystems: {
          blockchainTunnel: process.env.DISABLE_OLD_BLOCKCHAIN_TUNNEL,
          tokenMonitor: process.env.DISABLE_OLD_TOKEN_MONITOR,
          forceNewSystem: process.env.FORCE_NEW_DEXSCRAPER_SYSTEM
        }
      },
      systems: {
        oldSystemsDisabled: true,
        dexscraperStatus: 'initializing',
        apiServer: 'running'
      }
    };

    log('INFO', '✅ Health check successful', healthData);
    res.json(healthData);
  } catch (error: any) {
    log('ERROR', '❌ Health check failed', { error: error.message, stack: error.stack });
    res.status(500).json({ 
      error: 'Health check failed', 
      message: error.message,
      timestamp: new Date().toISOString() 
    });
  }
});

// Fixed connection status endpoint
app.get('/api/connection-status', (req, res) => {
  try {
    log('INFO', '🔗 Connection status requested');
    
    const connectionStatus = {
      success: true,
      status: 'DEXScraper system initializing',
      message: 'Old blockchain tunnel systems disabled - using DEXScraper integration',
      systems: {
        oldBlockchainTunnel: false,
        oldTokenMonitor: false,
        dexscraperBridge: 'starting',
        realTimeDetection: 'pending'
      },
      timestamp: new Date().toISOString()
    };

    log('INFO', '✅ Connection status response', connectionStatus);
    res.json(connectionStatus);
  } catch (error: any) {
    log('ERROR', '❌ Connection status failed', { error: error.message, stack: error.stack });
    res.status(500).json({ 
      error: 'Connection status check failed', 
      message: error.message,
      timestamp: new Date().toISOString()
    });
  }
});

// Basic WebSocket setup
const wss = new WebSocket.Server({ server, path: '/ws/tokens' });
let connectedClients = 0;

wss.on('connection', (ws, req) => {
  connectedClients++;
  log('INFO', `📡 WebSocket client connected (total: ${connectedClients})`);

  ws.send(JSON.stringify({
    type: 'connection_established',
    message: 'Connected to TX Sniper (DEXScraper system starting)',
    timestamp: Date.now()
  }));

  ws.on('close', () => {
    connectedClients--;
    log('INFO', `📡 WebSocket client disconnected (total: ${connectedClients})`);
  });

  ws.on('error', (error) => {
    log('ERROR', '📡 WebSocket error', { error: error.message });
  });
});

// Global error handlers
process.on('uncaughtException', (error) => {
  log('ERROR', '💥 Uncaught Exception', { error: error.message, stack: error.stack });
});

process.on('unhandledRejection', (reason, promise) => {
  log('ERROR', '💥 Unhandled Rejection', { reason, promise });
});

// Express error handler
app.use((error: any, req: any, res: any, next: any) => {
  log('ERROR', '💥 Express Error Handler', { 
    error: error.message, 
    stack: error.stack,
    url: req.url,
    method: req.method
  });
  
  res.status(500).json({
    success: false,
    error: 'Internal server error',
    message: error.message,
    timestamp: new Date().toISOString()
  });
});

// Start DEXScraper system after server starts
async function initializeDEXScraper(): Promise<void> {
  try {
    log('INFO', '🎯 Initializing DEXScraper system...');
    
    // Import DEXScraper components with error handling
    let realTimeTokenDetection: any;
    
    try {
      const module = await import('./services/realTimeTokenDetection');
      realTimeTokenDetection = module.realTimeTokenDetection;
      log('INFO', '✅ DEXScraper modules imported successfully');
    } catch (importError: any) {
      log('ERROR', '❌ Failed to import DEXScraper modules', { 
        error: importError.message, 
        stack: importError.stack 
      });
      
      // Continue without DEXScraper for now
      log('WARN', '⚠️ Running in fallback mode without DEXScraper');
      return;
    }

    // Start the real-time detection
    if (realTimeTokenDetection) {
      log('INFO', '🚀 Starting real-time token detection...');
      await realTimeTokenDetection.start();
      log('INFO', '✅ Real-time token detection started successfully');
    }

  } catch (error: any) {
    log('ERROR', '❌ DEXScraper initialization failed', { 
      error: error.message, 
      stack: error.stack 
    });
    
    // Don't crash the server - continue in fallback mode
    log('WARN', '⚠️ Continuing in fallback mode');
  }
}

// Server startup
const PORT = process.env.PORT || 3000;

server.listen(PORT, async () => {
  log('INFO', `🌐 TX Sniper server listening on port ${PORT}`);
  log('INFO', `📡 WebSocket endpoint: ws://localhost:${PORT}/ws/tokens`);
  log('INFO', `🔗 Health check: http://localhost:${PORT}/api/health`);
  log('INFO', `🔗 Connection status: http://localhost:${PORT}/api/connection-status`);
  
  // Initialize DEXScraper system with delay
  setTimeout(async () => {
    log('INFO', '⏰ Starting delayed DEXScraper initialization...');
    await initializeDEXScraper();
  }, 5000); // 5 second delay to ensure server is fully ready
});

// Graceful shutdown
process.on('SIGINT', () => {
  log('INFO', '\n🛑 Shutting down TX Sniper server...');
  
  server.close(() => {
    log('INFO', '✅ Server shutdown complete');
    process.exit(0);
  });
});

log('INFO', '📋 Server setup complete - waiting for startup');

export { app, server, wss };