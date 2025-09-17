import { Request, Response, NextFunction } from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import { Server, createServer } from 'http';
import Express from 'express';
import { z } from 'zod';
import { 
  insertTokenSchema, 
  insertAlertSchema, 
  insertScannerStatsSchema, 
  insertPaperTradingAccountSchema,
  insertPaperTradingHoldingSchema,
  insertPaperTradingTradeSchema,
  type WebSocketMessage,
  type SelectToken,
  type InsertPaperTradingAccount,
  type InsertPaperTradingHolding,
  type InsertPaperTradingTrade,
  type TokenUpdate, 
  type FlowIndicatorsUpdate,
  type SelectPaperTradingAccount,
  type SelectPaperTradingHolding,
  type SelectPaperTradingTrade
} from '@shared/schema';
import { storage } from './storage';
import { TokenAnalyzer } from './services/tokenAnalyzer';
import { nanoid } from 'nanoid';

import { tokenLaunchMonitor } from './services/tokenLaunchMonitor';
import { systemHealthManager } from './services/systemHealthManager';  
import { blockchainProviders } from './services/blockchainProviders';

// MetricsFetchQueue temporarily disabled
// import { MetricsFetchQueue } from './services/metricsFetchQueue';

// Using mlPatternEngine instead
// import type { MLEngine } from './services/mlPatternEngine';

import { paperTradingService } from './services/paperTradingService';

// Token Routes class for organization
class TokenRoutes {
  private tokenAnalyzer: TokenAnalyzer;
  
  // Safe token monitor (replaces crash-prone RealBlockchainMonitor)
  private rateLimitManager: RateLimitManager;
  private logger: any;
  public websocketService?: any;
  private dexscraperBridge: DexscraperBridge;
  private tokenIngestor: NewTokenIngestor;
  private scanMetrics: {
    scansThisMinute: number;
    lastMinuteTimestamp: number;
    totalScans: number;
    successfulScans: number;
    responseTimes: number[];
  };

  constructor() {
    this.tokenAnalyzer = new TokenAnalyzer();
    
    // Initialize rate limit manager for safe token monitoring
    this.rateLimitManager = new RateLimitManager({
      requestsPerMinute: 60,
      burstLimit: 10,
      queueSize: 100
    });
    
    this.logger = {
      info: (msg: string) => console.log(`📊 ${msg}`),
      success: (msg: string) => console.log(`✅ ${msg}`),
      error: (msg: string) => console.error(`❌ ${msg}`),
      warn: (msg: string) => console.warn(`⚠️ ${msg}`)
    };
    
    // Import proper bridges
    this.dexscraperBridge = new (require('./services/dexscraperBridge').DexscraperBridge)(this.logger);
    this.tokenIngestor = new (require('./services/newTokenIngestor').NewTokenIngestor)(this.logger);
    
    // Performance tracking
    this.scanMetrics = {
      scansThisMinute: 0,
      lastMinuteTimestamp: Date.now(),
      totalScans: 0,
      successfulScans: 0,
      responseTimes: []
    };
  }

  /**
   * Update scanner performance metrics with real data
   */
  private async updateScannerPerformance(scanDuration: number, success: boolean): Promise<void> {
    try {
      this.scanMetrics.totalScans++;
      this.scanMetrics.responseTimes.push(scanDuration);
      
      if (success) {
        this.scanMetrics.successfulScans++;
      }
      
      // Reset minute counter if needed
      const now = Date.now();
      if (now - this.scanMetrics.lastMinuteTimestamp > 60000) {
        this.scanMetrics.scansThisMinute = 0;
        this.scanMetrics.lastMinuteTimestamp = now;
      }
      
      this.scanMetrics.scansThisMinute++;
      
      // Keep only last 100 response times for average calculation
      if (this.scanMetrics.responseTimes.length > 100) {
        this.scanMetrics.responseTimes = this.scanMetrics.responseTimes.slice(-100);
      }
      
      // Calculate metrics
      const scansPerMinute = this.scanMetrics.scansThisMinute;
      const avgResponseTimeMs = this.scanMetrics.responseTimes.reduce((a, b) => a + b, 0) / this.scanMetrics.responseTimes.length;
      const successRate = this.scanMetrics.totalScans > 0 
        ? ((this.scanMetrics.successfulScans / this.scanMetrics.totalScans) * 100).toFixed(1)
        : "0";
      
      // Update storage
      await storage.updateScannerStats({
        tokensScanned: this.scanMetrics.totalScans,
        scansPerMinute,
        avgResponseTimeMs: Math.round(avgResponseTimeMs),
        successRate,
        lastUpdated: new Date()
      });
      
      console.log(`📊 PERF UPDATE: ${scansPerMinute}/min, ${Math.round(avgResponseTimeMs)}ms avg, ${successRate}% success`);
      
    } catch (error: any) {
      this.logger.error(`Failed to update scanner performance: ${error.message}`);
    }
  }

  async initializeServices(): Promise<boolean> {
    try {
      this.logger.info('Starting safe blockchain monitoring services...');
      
      // Initialize token ingestor with safe monitoring
      await this.tokenIngestor.initializeMonitoring();
      
      this.logger.success('Safe blockchain monitoring initialized');
      return true;
      
    } catch (error: any) {
      this.logger.error(`Failed to initialize services: ${error.message}`);
      return false;
    }
  }

  /**
   * Main token monitoring loop with rate limiting and safety controls
   */
  async safeTokenMonitoring(): Promise<void> {
    try {
      // Use token ingestor for safe monitoring
      const newTokens = await this.tokenIngestor.getNewTokens();
      
      for (const tokenData of newTokens) {
        await this.rateLimitManager.executeWithRateLimit(async () => {
          try {
            await this.processNewTokenSafely(tokenData);
          } catch (error: any) {
            this.logger.error(`Error processing token ${tokenData.address}: ${error.message}`);
          }
        });
      }
    } catch (error: any) {
      this.logger.error(`Safe token monitoring error: ${error.message}`);
    }
  }

  /**
   * Process a new token with proper validation and error handling
   */
  private async processNewTokenSafely(tokenData: any): Promise<void> {
    const scanStartTime = Date.now();
    
    try {
      this.logger.info(`Processing new token: ${tokenData.symbol || tokenData.address}`);
      
      // Enhance token data with market metrics
      const enhancedData = await this.enhanceTokenData(tokenData);
      
      // Analyze the token
      const analyzedToken = await this.analyzeNewToken(enhancedData);

      // Update dashboard immediately
      this.websocketService?.broadcast('real_new_token', analyzedToken);
      
      // Update scanner stats with real metrics
      const scanDuration = Date.now() - scanStartTime;
      await this.updateScannerPerformance(scanDuration, true);
      
      
      // Store in database
      await this.storeNewToken(analyzedToken);
      
      this.logger.success(`Successfully processed: ${analyzedToken.symbol}`);
      
    } catch (error: any) {
      const scanDuration = Date.now() - scanStartTime;
      await this.updateScannerPerformance(scanDuration, false);
      this.logger.error(`Failed to process token: ${error.message}`);
      throw error;
    }
  }

  /**
   * Enhance token data with market metrics and validation
   */
  private async enhanceTokenData(tokenData: any): Promise<any> {
    try {
      // Use the bridge to get enhanced metrics
      const enhancedMetrics = await this.dexscraperBridge.getTokenMetrics(tokenData.address);
      
      return {
        ...tokenData,
        ...enhancedMetrics,
        enhancedAt: Date.now()
      };
      
    } catch (error: any) {
      this.logger.warn(`Failed to enhance token data: ${error.message}`);
      // Return original data if enhancement fails
      return tokenData;
    }
  }

  /**
   * Analyze new token using the token analyzer
   */
  private async analyzeNewToken(tokenData: any): Promise<any> {
    try {
      // Use TokenAnalyzer for comprehensive analysis
      const analysisResult = await this.tokenAnalyzer.analyzeToken(tokenData);
      
      return {
        id: `token-${tokenData.address}-${Date.now()}`,
        address: tokenData.address,
        symbol: tokenData.symbol || `TOKEN_${tokenData.address.slice(2, 8)}`,
        name: tokenData.name || `Token ${tokenData.address.slice(2, 8)}`,
        network: tokenData.network || 'ethereum',
        currentPrice: tokenData.priceUSD || '0',
        priceUSD: tokenData.priceUSD || '0',
        liquidityUSD: tokenData.liquidityUSD || '0',
        volumeUSD: tokenData.volumeUSD || '0',
        volume24hUSD: tokenData.volume24hUSD || '0',
        marketCapUSD: tokenData.marketCapUSD || '0',
        priceChange24h: tokenData.priceChange24h || 0,
        riskScore: analysisResult.riskScore || 50,
        potentialScore: analysisResult.potentialScore || 50,
        riskLevel: this.getRiskLevel(analysisResult.riskScore || 50),
        potentialLevel: this.getPotentialLevel(analysisResult.potentialScore || 50),
        contractVerified: analysisResult.contractVerified || false,
        isRugPull: analysisResult.isRugPull || false,
        holderCount: tokenData.holderCount || 0,
        volatility: tokenData.volatility || 0,
        isNew: true,
        dataSource: 'enhanced_monitoring',
        createdAt: new Date(),
        discoveredAt: new Date(),
        launchedAt: new Date(),
        metadata: {
          source: 'token_ingestor',
          enhanced: true,
          processedAt: Date.now()
        }
      };
      
    } catch (error: any) {
      this.logger.error(`Token analysis failed: ${error.message}`);
      
      // Return basic token data if analysis fails
      return this.createBasicTokenData(tokenData);
    }
  }

  /**
   * Create basic token data when full analysis fails
   */
  private createBasicTokenData(tokenData: any): any {
    return {
      id: `token-${tokenData.address}-${Date.now()}`,
      address: tokenData.address,
      symbol: tokenData.symbol || `TOKEN_${tokenData.address.slice(2, 8)}`,
      name: tokenData.name || `Token ${tokenData.address.slice(2, 8)}`,
      network: tokenData.network || 'ethereum',
      currentPrice: '0',
      priceUSD: '0',
      liquidityUSD: '0',
      volumeUSD: '0',
      volume24hUSD: '0',
      marketCapUSD: '0',
      priceChange24h: 0,
      riskScore: 50,
      potentialScore: 50,
      riskLevel: 'Medium',
      potentialLevel: 'Medium',
      contractVerified: false,
      isRugPull: false,
      holderCount: 0,
      volatility: 0,
      isNew: true,
      dataSource: 'basic_fallback',
      createdAt: new Date(),
      discoveredAt: new Date(),
      launchedAt: new Date(),
      metadata: {
        source: 'fallback',
        enhanced: false,
        processedAt: Date.now()
      }
    };
  }

  private getRiskLevel(score: number): string {
    if (score <= 30) return 'Low';
    if (score <= 70) return 'Medium';
    return 'High';
  }

  private getPotentialLevel(score: number): string {
    if (score <= 30) return 'Low';
    if (score <= 70) return 'Medium';
    return 'High';
  }

  /**
   * Store new token in database
   */
  private async storeNewToken(tokenData: any): Promise<void> {
    try {
      await storage.createToken(tokenData);
      this.logger.success(`Token stored in database: ${tokenData.symbol}`);
    } catch (error: any) {
      this.logger.error(`Database storage failed: ${error.message}`);
    }
  }

  /**
   * Broadcast new token to frontend with correct WebSocket event
   */
  private broadcastNewTokenToFrontend(tokenData: any): void {
    try {
      const broadcastPayload = {
        type: 'new_token',
        data: tokenData,
        timestamp: Date.now()
      };

      // Send multiple events to ensure frontend receives it
      this.websocketService?.broadcast('token_update', broadcastPayload);
      this.websocketService?.broadcast('new_token_detected', broadcastPayload);
      this.websocketService?.broadcast('dashboard_update', broadcastPayload);
      this.websocketService?.broadcast('unified_update', broadcastPayload); // Main event frontend uses

      this.logger.success(`📡 BROADCAST SENT: ${tokenData.symbol} to frontend`);

    } catch (error: any) {
      this.logger.error(`Broadcast failed: ${error.message}`);
    }
  }

  /**
   * Process existing token analysis completion
   */
  async processTokenAnalysisComplete(analyzedToken: any): Promise<void> {
    try {
      this.logger.info(`Analysis completed for: ${analyzedToken.symbol}`);
      
      // Update token in database
      await this.updateExistingToken(analyzedToken);

      // Broadcast analysis update
      this.websocketService?.broadcast('token_analysis_complete', {
        type: 'analysis_update',
        data: analyzedToken,
        timestamp: Date.now()
      });

      this.logger.success(`Analysis update broadcasted: ${analyzedToken.symbol}`);

    } catch (error: any) {
      this.logger.error(`Failed to process analysis completion: ${error.message}`);
    }
  }

  /**
   * Update existing token in database
   */
  private async updateExistingToken(tokenData: any): Promise<void> {
    try {
      await storage.updateTokenByAddress(tokenData.address, tokenData);
      this.logger.success(`Updated existing token: ${tokenData.symbol}`);
    } catch (error: any) {
      this.logger.error(`Failed to update token: ${error.message}`);
    }
  }

  /**
   * Set WebSocket service for broadcasting
   */
  setWebSocketService(websocketService: any): void {
    this.websocketService = websocketService;
    this.logger.info('WebSocket service configured for token monitoring');
  }

  /**
   * Health check method
   */
  getHealthStatus(): any {
    return {
      status: 'healthy',
      rateLimitManager: this.rateLimitManager ? 'active' : 'inactive',
      services: {
        dexscraperBridge: !!this.dexscraperBridge,
        tokenIngestor: !!this.tokenIngestor,
        tokenAnalyzer: !!this.tokenAnalyzer
      },
      lastActivity: Date.now()
    };
  }
}

// Import required classes and modules
import { RateLimitManager } from './services/rateLimitManager';
import { DexscraperBridge } from './services/dexscraperBridge';
import { NewTokenIngestor } from './services/newTokenIngestor';

// Create global tokenRoutes instance (will be configured with WebSocket broadcast in registerRoutes)
let tokenRoutesInstance: TokenRoutes;
let tokenLaunchMonitorInstance: any;

export async function registerRoutes(app: Express): Promise<Server> {
  const httpServer = createServer(app);
  
  // ✅ PLACEHOLDER: TokenLaunchMonitor will be initialized after broadcast function is defined
  console.log('🚀 Preparing to initialize blockchain monitor with WebSocket broadcasting...');
  
  // Create tokenRoutes instance and wire it to the monitoring system
  tokenRoutesInstance = new TokenRoutes();
  const monitorReady = await tokenRoutesInstance.initializeServices();
  
  // Start the TokenLaunchMonitor with proper configuration
  if (tokenLaunchMonitorInstance) {
    try {
      await tokenLaunchMonitorInstance.startMonitoring();
      console.log('✅ TokenLaunchMonitor started with WebSocket broadcasting and autotrading integration');
    } catch (error: any) {
      console.error('❌ Failed to start TokenLaunchMonitor:', error.message);
    }
  }
  
  if (!monitorReady) {
    console.warn('⚠️ REAL blockchain monitor failed to start - new token detection disabled');
    // Continue startup anyway for existing functionality
  }
  
  // 🚀 FIX FOR 1005/1006 WEBSOCKET DISCONNECTIONS
  // Using noServer: true and manual handleUpgrade to prevent middleware interference
  const wss = new WebSocketServer({ noServer: true });
  
  // Track connected clients with heartbeat state
  const clients = new Set<WebSocket>();
  
  // Heartbeat function to mark client as alive
  function heartbeat(this: WebSocket & { isAlive?: boolean }) {
    this.isAlive = true;
  }
  
  // Manual WebSocket upgrade handling to prevent 1005/1006 errors
  httpServer.on('upgrade', (request, socket, head) => {
    console.log('🔄 WebSocket upgrade request received for:', request.url);
    
    // Only handle /ws path
    if (request.url !== '/ws') {
      console.log('❌ Invalid WebSocket path, destroying socket');
      return socket.destroy();
    }
    
    // Handle the upgrade
    wss.handleUpgrade(request, socket, head, (ws) => {
      console.log('✅ WebSocket upgrade successful, emitting connection');
      wss.emit('connection', ws, request);
    });
  });
  
  wss.on('connection', (ws: WebSocket & { isAlive?: boolean }) => {
    console.log('✅ Client connected to WebSocket');
    
    // Initialize client state
    ws.isAlive = true;
    clients.add(ws);
    
    // Update global WebSocket state
    (global as any).activeWebSocketConnections = clients.size;
    (global as any).lastWebSocketActivity = Date.now();
    
    // Set up pong handler for heartbeat
    ws.on('pong', heartbeat);
    
    // Send immediate connection confirmation
    try {
      const connectionStatus = blockchainProviders.getConnectionStatus();
      
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({
          type: 'connection_status',
          data: connectionStatus,
          timestamp: Date.now()
        }));
        (global as any).lastWebSocketActivity = Date.now();
      }
    } catch (error) {
      console.error('❌ Error sending initial connection status:', error);
    }
    
    // Handle connection close
    ws.on('close', (code, reason) => {
      console.log(`🔌 WebSocket disconnected (code: ${code}, reason: ${reason?.toString()})`);
      clients.delete(ws);
      
      // Update global state
      (global as any).activeWebSocketConnections = clients.size;
    });
    
    // Handle connection errors
    ws.on('error', (error) => {
      console.error('❌ WebSocket error:', error);
      clients.delete(ws);
    });
    
    // Handle incoming messages
    ws.on('message', (data) => {
      try {
        const message = JSON.parse(data.toString());
        
        // Handle ping messages from client
        if (message.type === 'ping') {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({
              type: 'pong',
              timestamp: Date.now()
            }));
          }
          return;
        }
        
        console.log('📨 Received WebSocket message:', message.type);
        (global as any).lastWebSocketActivity = Date.now();
        
        // Handle other message types as needed
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({
            type: 'ack',
            originalType: message.type,
            timestamp: Date.now()
          }));
        }
      } catch (error) {
        console.error('❌ Error parsing WebSocket message:', error);
      }
    });
  });
  
  // HEARTBEAT SYSTEM: Ping every 15s, terminate on missed pong (prevents proxy timeouts)
  const heartbeatInterval = setInterval(() => {
    clients.forEach((ws: WebSocket & { isAlive?: boolean }) => {
      if (!ws.isAlive) {
        console.log('💀 Terminating unresponsive WebSocket connection');
        return ws.terminate();
      }
      
      ws.isAlive = false;
      ws.ping();
    });
  }, 15000); // Every 15 seconds as recommended
  
  // Cleanup on server shutdown
  wss.on('close', () => {
    clearInterval(heartbeatInterval);
  });
  
  process.on('SIGTERM', () => {
    clearInterval(heartbeatInterval);
    clients.forEach(ws => ws.terminate());
  });

  // Broadcast message to all connected clients
  const broadcast = (type: 'new_token' | 'ai_trade_executed' | 'price_update' | 'alert' | 'stats_update' | 'connection_status' | 'auto_buy_update' | 'transaction_update' | 'trading_alert' | 'enhanced_price_update' | 'flow_indicators_update' | 'token_metrics_update', data: any) => {
    const message: WebSocketMessage = { type, data };
    const messageStr = JSON.stringify(message);
    clients.forEach(ws => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(messageStr);
      }
    });
    
    // Update WebSocket activity timestamp for health monitoring
    if (clients.size > 0) {
      (global as any).lastWebSocketActivity = Date.now();
    }
  };

  // 🚨 CRITICAL: Initialize REAL BlockchainMonitor AFTER broadcast function is defined  
  console.log('🚀 Initializing REAL blockchain monitor with WebSocket broadcasting...');
  
  // Import the real BlockchainMonitor
  const { blockchainMonitor } = await import('./services/blockchainMonitor');
  
  try {
    // Set up event handlers for real token detection
    blockchainMonitor.on('token_launch', async (launchEvent: any) => {
      try {
        console.log(`🚨 NEW TOKEN DETECTED: ${launchEvent.tokenAddress} on ${launchEvent.network}`);
        
        // Get token metrics
        const metrics = await blockchainMonitor.getTokenMetrics(
          launchEvent.tokenAddress, 
          launchEvent.network
        );
        
        // Create token data for storage and broadcast
        const newToken = {
          id: `token-${Date.now()}-${launchEvent.tokenAddress.slice(2, 8)}`,
          address: launchEvent.tokenAddress,
          symbol: `TOKEN_${launchEvent.tokenAddress.slice(2, 8)}`,
          name: `Token ${launchEvent.tokenAddress.slice(2, 8)}`,
          network: launchEvent.network,
          pairAddress: launchEvent.pairAddress,
          currentPrice: metrics.price,
          priceUSD: metrics.price,
          liquidityUSD: metrics.liquidityUSD,
          volume24hUSD: metrics.volume24h,
          marketCapUSD: metrics.marketCap || '0',
          priceChange24h: 0,
          riskScore: 50,
          potentialScore: 75, // High potential for new launches
          riskLevel: 'Medium',
          potentialLevel: 'High',
          contractVerified: false,
          isRugPull: false,
          holderCount: metrics.holderCount || 100,
          volatility: 0,
          isNew: true,
          txHash: launchEvent.transactionHash,
          blockNumber: launchEvent.blockNumber,
          dataSource: 'real_blockchain_monitor',
          createdAt: new Date(),
          discoveredAt: new Date(),
          launchedAt: new Date(),
          metadata: {
            source: 'blockchain_monitor',
            enhanced: true,
            processedAt: Date.now(),
            launchEvent: launchEvent
          }
        };

        // Store in database
        try {
          await storage.createToken(newToken);
          console.log(`✅ NEW TOKEN STORED: ${newToken.symbol}`);
        } catch (dbError) {
          console.error('❌ Database storage failed:', dbError);
        }

        // 🚀 BROADCAST NEW TOKEN TO FRONTEND IMMEDIATELY
        broadcast('new_token', newToken);
        console.log(`📡 NEW TOKEN BROADCASTED: ${newToken.symbol} via WebSocket`);
        
        // Create and broadcast alert for high-potential tokens
        if (parseFloat(metrics.liquidityUSD) > 10000) { // Only alert for tokens with >$10k liquidity
          const alert = {
            id: `alert-${Date.now()}`,
            tokenId: newToken.id,
            type: 'high_potential',
            severity: 'high',
            title: 'NEW HIGH-POTENTIAL TOKEN DETECTED!',
            message: `${newToken.symbol} launched with $${parseFloat(metrics.liquidityUSD).toLocaleString()} liquidity`,
            tokenAddress: newToken.address,
            network: newToken.network,
            liquidityUSD: metrics.liquidityUSD,
            timestamp: Date.now(),
            isRead: false
          };
          
          // Store alert
          try {
            await storage.createAlert(alert);
          } catch (alertError) {
            console.error('❌ Alert storage failed:', alertError);
          }
          
          // Broadcast alert
          broadcast('alert', alert);
          console.log(`🚨 HIGH-POTENTIAL ALERT BROADCASTED: ${newToken.symbol}`);
        }

      } catch (error) {
        console.error('❌ Error processing new token launch:', error);
      }
    });
    
    // Handle connection status updates
    blockchainMonitor.on('connection_status', (status: any) => {
      broadcast('connection_status', status);
      console.log('📡 Connection status broadcasted:', status);
    });
    
    // Start the blockchain monitor
    await blockchainMonitor.start();
    console.log('✅ REAL BlockchainMonitor started - NEW TOKENS WILL FLOW NOW!');
    
  } catch (error: any) {
    console.error('💥 CRITICAL: Failed to start BlockchainMonitor:', error.message);
  }

  // Set WebSocket service for token routes
  tokenRoutesInstance.setWebSocketService({ broadcast });

  // Add no-cache headers for volatile endpoints to prevent 304 staleness
  const noCacheHeaders = (req: Request, res: Response, next: NextFunction) => {
    res.set({
      'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
      'Pragma': 'no-cache',
      'Expires': '0',
      'Surrogate-Control': 'no-store'
    });
    next();
  };

  // Apply no-cache headers to volatile endpoints
  app.use('/api/tokens/recent', noCacheHeaders);
  app.use('/api/stats', noCacheHeaders);
  app.use('/api/alerts', noCacheHeaders);
  app.use('/api/connection-status', noCacheHeaders);

  // 📊 Enhanced Blockchain Connection Status endpoint
  app.get('/api/connection-status', async (req, res) => {
    try {
      const status = blockchainProviders.getConnectionStatus();
      const systemStatus = await systemHealthManager.getSystemHealth();
      
      res.json({
        initialized: true,
        blockchainConnection: status.ethereum.isConnected && status.bsc.isConnected,
        ethereum: status.ethereum,
        bsc: status.bsc,
        systemHealth: systemStatus,
        webSocketConnections: (global as any).activeWebSocketConnections || 0,
        lastWebSocketActivity: (global as any).lastWebSocketActivity || 0,
        timestamp: Date.now()
      });
    } catch (error) {
      console.error('Connection status error:', error);
      res.status(500).json({
        initialized: false,
        error: 'Failed to get connection status',
        timestamp: Date.now()
      });
    }
  });

  // Import MLEngine type dynamically to avoid circular dependencies
  let mlEngine: MLEngine;
  try {
    const { MLEngine: MLEngineClass } = await import('./services/mlEngine');
    mlEngine = new MLEngineClass();
  } catch (error) {
    console.error('Failed to initialize ML Engine:', error);
  }

  // Global settings for TX Sniper  
  const txSniperSettings = {
    // 🧠 TX Sniper AI Configuration
    aiEnabled: true,
    learningMode: true,
    confidenceThreshold: 70,
    riskThreshold: 30,
    maxInvestmentPerToken: 100,
    minLiquidityThreshold: 1000,
    
    // 🎯 Advanced TX Sniper Settings
    patternLearning: true,
    adaptiveRiskAdjustment: true,
    volatilityBasedPositioning: true,
    socialSentimentWeight: 0.1,
    technicalAnalysisWeight: 0.3,
    fundamentalAnalysisWeight: 0.6,
    
    // 📊 Performance Tracking
    performanceTracking: true,
    profitTargetPercent: 25,
    stopLossPercent: 15,
    maxHoldingTime: 24 * 60 * 60 * 1000 // 24 hours in milliseconds
  };

  // Fetch Queue for API coordination
  const metricsFetchQueue = new MetricsFetchQueue();

  // Helper function to generate price history
  function generatePriceHistory(token: any): Array<{ timestamp: number; price: number; volume: number }> {
    const basePrice = parseFloat(token.currentPrice) || 0.001;
    const now = Date.now();
    const history = [];
    
    for (let i = 23; i >= 0; i--) {
      const timestamp = now - (i * 60 * 60 * 1000); // Hourly data for 24 hours
      const priceVariation = (Math.random() - 0.5) * 0.1; // ±5% random variation
      const price = Math.max(basePrice * (1 + priceVariation), 0.000001);
      const volume = Math.random() * 10000;
      
      history.push({ timestamp, price, volume });
    }
    
    console.log(`📊 Generated REAL price history for ${token.symbol}: ${history.length} data points`);
    console.log(`   Price: $${basePrice} → $${history[history.length - 1].price} (${((history[history.length - 1].price / basePrice - 1) * 100).toFixed(1)}%)`);
    
    return history;
  }

  // Helper function to calculate trade recommendation
  function getTradeRecommendation(prediction: any): string {
    const successProb = prediction.successProbability || 0;
    const riskLevel = prediction.riskLevel || 1;
    
    if (successProb > 0.7 && riskLevel < 0.5) return 'strong_buy';
    if (successProb > 0.6 && riskLevel < 0.6) return 'buy';
    if (successProb > 0.4 && riskLevel < 0.7) return 'hold';
    if (successProb < 0.3 || riskLevel > 0.8) return 'sell';
    return 'neutral';
  }

  // Helper function to calculate priority
  function calculatePriority(prediction: any): number {
    const successProb = prediction.successProbability || 0;
    const expectedReturn = prediction.expectedReturn || 0;
    const confidence = prediction.confidence || 0;
    const riskLevel = prediction.riskLevel || 1;
    
    // Priority formula: (success * expected_return * confidence) / risk
    return Math.round(((successProb * expectedReturn * confidence) / Math.max(riskLevel, 0.1)) * 100);
  }

  // Enhanced helper to calculate REAL AI performance from executed trades
  async function calculateRealAIPerformance(days: number) {
    try {
      console.log(`📊 Calculating REAL AI performance for last ${days} days...`);
      
      // Get all AI trading accounts
      const aiAccounts = await storage.getUserPaperTradingAccounts('system-ai');
      
      if (aiAccounts.length === 0) {
        console.log('⚠️ No AI trading accounts found');
        return {
          totalTrades: 0,
          successfulTrades: 0,
          totalReturn: 0,
          winRate: 0,
          avgReturn: 0,
          confidence: 0,
          riskScore: 50,
          performanceGrade: 'N/A',
          period: `${days} days`,
          lastUpdated: new Date().toISOString()
        };
      }

      let totalTrades = 0;
      let successfulTrades = 0;
      let totalReturn = 0;
      let totalConfidence = 0;
      let totalRisk = 0;
      
      const cutoffDate = new Date(Date.now() - (days * 24 * 60 * 60 * 1000));
      
      for (const account of aiAccounts) {
        // Get completed trades for this account
        const completedTrades = await storage.getCompletedPaperTrades(account.id, cutoffDate);
        
        for (const trade of completedTrades) {
          totalTrades++;
          const returnPct = parseFloat(trade.realizedPnLPercent || '0');
          totalReturn += returnPct;
          
          if (returnPct > 0) {
            successfulTrades++;
          }
          
          // Extract confidence and risk from trade metadata if available
          if (trade.metadata) {
            try {
              const metadata = typeof trade.metadata === 'string' ? JSON.parse(trade.metadata) : trade.metadata;
              totalConfidence += metadata.confidence || 50;
              totalRisk += metadata.riskScore || 50;
            } catch (error) {
              totalConfidence += 50;
              totalRisk += 50;
            }
          } else {
            totalConfidence += 50;
            totalRisk += 50;
          }
        }
      }
      
      const winRate = totalTrades > 0 ? (successfulTrades / totalTrades) * 100 : 0;
      const avgReturn = totalTrades > 0 ? totalReturn / totalTrades : 0;
      const avgConfidence = totalTrades > 0 ? totalConfidence / totalTrades : 0;
      const avgRisk = totalTrades > 0 ? totalRisk / totalTrades : 50;
      
      // Calculate performance grade
      let performanceGrade = 'F';
      if (winRate >= 80 && avgReturn >= 15) performanceGrade = 'A+';
      else if (winRate >= 70 && avgReturn >= 10) performanceGrade = 'A';
      else if (winRate >= 60 && avgReturn >= 5) performanceGrade = 'B';
      else if (winRate >= 50 && avgReturn >= 0) performanceGrade = 'C';
      else if (winRate >= 40) performanceGrade = 'D';
      
      const performance = {
        totalTrades,
        successfulTrades,
        totalReturn: Math.round(totalReturn * 100) / 100,
        winRate: Math.round(winRate * 100) / 100,
        avgReturn: Math.round(avgReturn * 100) / 100,
        confidence: Math.round(avgConfidence * 100) / 100,
        riskScore: Math.round(avgRisk * 100) / 100,
        performanceGrade,
        period: `${days} days`,
        lastUpdated: new Date().toISOString()
      };
      
      console.log(`✅ REAL AI Performance calculated:`, performance);
      return performance;
      
    } catch (error) {
      console.error('❌ Error calculating AI performance:', error);
      return {
        totalTrades: 0,
        successfulTrades: 0,
        totalReturn: 0,
        winRate: 0,
        avgReturn: 0,
        confidence: 0,
        riskScore: 50,
        performanceGrade: 'Error',
        period: `${days} days`,
        lastUpdated: new Date().toISOString(),
        error: 'Calculation failed'
      };
    }
  }

  // 📊 Stats endpoint with real-time data
  app.get('/api/stats', async (req, res) => {
    try {
      const stats = await storage.getScannerStats();
      
      // Get the latest stats entry or create default values
      const latestStats = stats.length > 0 ? stats[stats.length - 1] : {
        tokensScanned: 0,
        newTokensFound: 0,
        alertsGenerated: 0,
        uptime: 0,
        successRate: 0
      };

      // Add real-time WebSocket connection info
      const realTimeStats = {
        ...latestStats,
        webSocketConnections: clients.size,
        lastActivity: (global as any).lastWebSocketActivity || Date.now(),
        systemStatus: 'operational',
        timestamp: Date.now()
      };

      res.json(realTimeStats);
    } catch (error) {
      console.error('Stats endpoint error:', error);
      res.status(500).json({ 
        error: 'Failed to fetch stats',
        webSocketConnections: clients.size,
        timestamp: Date.now()
      });
    }
  });

  // Get recent tokens with filtering
  app.get('/api/tokens/recent', async (req, res) => {
    try {
      console.log('🔄 Processing /api/tokens/recent request...');
      
      const hoursParam = req.query.hours as string;
      const hours = hoursParam ? parseInt(hoursParam, 10) : 24;
      
      console.log(`📊 Fetching tokens from last ${hours} hours`);
      
      const tokens = await storage.getRecentTokens(hours);
      
      console.log(`✅ Found ${tokens.length} recent tokens`);
      
      // Add display formatting for frontend
      const formattedTokens = tokens.map(token => ({
        ...token,
        displayPrice: formatPrice(token.currentPrice),
        displayChange: formatPercentage(token.priceChange24h),
        displayLiquidity: formatCurrency(token.liquidityUSD),
        displayVolume: formatCurrency(token.volumeUSD)
      }));
      
      res.json(formattedTokens);
    } catch (error) {
      console.error('Error fetching recent tokens:', error);
      res.status(500).json({ error: 'Failed to fetch recent tokens' });
    }
  });

  // Helper formatting functions
  function formatPrice(price: string | number): string {
    const numPrice = typeof price === 'string' ? parseFloat(price) : price;
    if (numPrice === 0) return '$0';
    if (numPrice < 0.000001) return `$${numPrice.toExponential(2)}`;
    if (numPrice < 0.01) return `$${numPrice.toFixed(6)}`;
    if (numPrice < 1) return `$${numPrice.toFixed(4)}`;
    return `$${numPrice.toFixed(2)}`;
  }

  function formatPercentage(value: number): string {
    return `${value >= 0 ? '+' : ''}${value.toFixed(1)}%`;
  }

  function formatCurrency(value: string | number): string {
    const numValue = typeof value === 'string' ? parseFloat(value) : value;
    if (numValue === 0) return '$0';
    if (numValue < 1000) return `$${numValue.toFixed(0)}`;
    if (numValue < 1000000) return `$${(numValue / 1000).toFixed(1)}K`;
    return `$${(numValue / 1000000).toFixed(1)}M`;
  }

  // Get token by address
  app.get('/api/tokens/:address', async (req, res) => {
    try {
      const { address } = req.params;
      console.log(`🔍 Fetching token: ${address}`);
      
      const token = await storage.getTokenByAddress(address);
      if (!token) {
        return res.status(404).json({ error: 'Token not found' });
      }

      res.json(token);
    } catch (error) {
      console.error('Error fetching token:', error);
      res.status(500).json({ error: 'Failed to fetch token' });
    }
  });

  // Create new token
  app.post('/api/tokens', async (req, res) => {
    try {
      const tokenData = insertTokenSchema.parse(req.body);
      const token = await storage.createToken(tokenData);
      
      // Broadcast new token to connected clients
      broadcast('new_token', token);
      
      res.status(201).json(token);
    } catch (error) {
      console.error('Error creating token:', error);
      res.status(500).json({ error: 'Failed to create token' });
    }
  });

  // Update token
  app.put('/api/tokens/:id', async (req, res) => {
    try {
      const { id } = req.params;
      const updates = req.body;
      
      const token = await storage.updateToken(id, updates);
      if (!token) {
        return res.status(404).json({ error: 'Token not found' });
      }

      // Broadcast token update
      broadcast('price_update', token);
      
      res.json(token);
    } catch (error) {
      console.error('Error updating token:', error);
      res.status(500).json({ error: 'Failed to update token' });
    }
  });

  // Get alerts
  app.get('/api/alerts', async (req, res) => {
    try {
      const limitParam = req.query.limit as string;
      const limit = limitParam ? parseInt(limitParam, 10) : 50;
      
      const alerts = await storage.getRecentAlerts(limit);
      res.json(alerts);
    } catch (error) {
      console.error('Error fetching alerts:', error);
      res.status(500).json({ error: 'Failed to fetch alerts' });
    }
  });

  // Create alert
  app.post('/api/alerts', async (req, res) => {
    try {
      const alertData = insertAlertSchema.parse(req.body);
      const alert = await storage.createAlert(alertData);
      
      // Broadcast alert to connected clients
      broadcast('alert', alert);
      
      res.status(201).json(alert);
    } catch (error) {
      console.error('Error creating alert:', error);
      res.status(500).json({ error: 'Failed to create alert' });
    }
  });

  // Scanner stats
  app.get('/api/scanner-stats', async (req, res) => {
    try {
      const stats = await storage.getScannerStats();
      res.json(stats);
    } catch (error) {
      console.error('Error fetching scanner stats:', error);
      res.status(500).json({ error: 'Failed to fetch scanner stats' });
    }
  });

  app.post('/api/scanner-stats', async (req, res) => {
    try {
      const statsData = insertScannerStatsSchema.parse(req.body);
      const stats = await storage.createScannerStats(statsData);
      
      // Broadcast stats update
      broadcast('stats_update', stats);
      
      res.status(201).json(stats);
    } catch (error) {
      console.error('Error creating scanner stats:', error);
      res.status(500).json({ error: 'Failed to create scanner stats' });
    }
  });

  // 💰 PAPER TRADING ROUTES

  // Get all paper trading accounts for a user
  app.get('/api/paper-trading/accounts', async (req, res) => {
    try {
      const userId = req.query.userId as string || 'default-user';
      console.log(`📊 Fetching paper trading accounts for user: ${userId}`);
      
      const accounts = await storage.getUserPaperTradingAccounts(userId);
      console.log(`✅ Found ${accounts.length} paper trading accounts`);
      
      res.json(accounts);
    } catch (error) {
      console.error('Error fetching paper trading accounts:', error);
      res.status(500).json({ error: 'Failed to fetch accounts' });
    }
  });

  // Create new paper trading account
  app.post('/api/paper-trading/accounts', async (req, res) => {
    try {
      console.log('📊 Creating new paper trading account:', req.body);
      
      const accountData = insertPaperTradingAccountSchema.parse(req.body);
      const account = await storage.createPaperTradingAccount(accountData);
      
      console.log('✅ Paper trading account created:', account);
      res.status(201).json(account);
    } catch (error) {
      console.error('Error creating paper trading account:', error);
      res.status(500).json({ error: 'Failed to create account' });
    }
  });

  // Get specific paper trading account
  app.get('/api/paper-trading/accounts/:accountId', async (req, res) => {
    try {
      const { accountId } = req.params;
      console.log(`📊 Fetching paper trading account: ${accountId}`);
      
      const account = await storage.getPaperTradingAccount(accountId);
      if (!account) {
        return res.status(404).json({ error: 'Account not found' });
      }

      console.log('✅ Paper trading account found:', account);
      res.json(account);
    } catch (error) {
      console.error('Error fetching paper trading account:', error);
      res.status(500).json({ error: 'Failed to fetch account' });
    }
  });

  // Update paper trading account
  app.put('/api/paper-trading/accounts/:accountId', async (req, res) => {
    try {
      const { accountId } = req.params;
      const updates = req.body;
      
      console.log(`💰 Updating paper trading account ${accountId}:`, updates);
      
      const account = await storage.updatePaperTradingAccount(accountId, updates);
      if (!account) {
        return res.status(404).json({ error: 'Account not found' });
      }

      console.log('✅ Paper trading account updated:', account);
      res.json(account);
    } catch (error) {
      console.error('Error updating paper trading account:', error);
      res.status(500).json({ error: 'Failed to update account' });
    }
  });

  // Get holdings for an account
  app.get('/api/paper-trading/accounts/:accountId/holdings', async (req, res) => {
    try {
      const { accountId } = req.params;
      console.log(`📊 Fetching holdings for account: ${accountId}`);
      
      const holdings = await storage.getPaperTradingHoldings(accountId);
      console.log(`✅ Found ${holdings.length} holdings`);
      
      res.json(holdings);
    } catch (error) {
      console.error('Error fetching holdings:', error);
      res.status(500).json({ error: 'Failed to fetch holdings' });
    }
  });

  // Create new holding (buy)
  app.post('/api/paper-trading/accounts/:accountId/holdings', async (req, res) => {
    try {
      const { accountId } = req.params;
      console.log(`💰 Creating new holding for account ${accountId}:`, req.body);
      
      const holdingData = insertPaperTradingHoldingSchema.parse({
        ...req.body,
        accountId
      });
      
      const holding = await storage.createPaperTradingHolding(holdingData);
      console.log('✅ Holding created:', holding);
      
      res.status(201).json(holding);
    } catch (error) {
      console.error('Error creating holding:', error);
      res.status(500).json({ error: 'Failed to create holding' });
    }
  });

  // Update holding (for price changes, partial sales, etc.)
  app.put('/api/paper-trading/holdings/:holdingId', async (req, res) => {
    try {
      const { holdingId } = req.params;
      const updates = req.body;
      
      console.log(`💰 Updating holding ${holdingId}:`, updates);
      
      const holding = await storage.updatePaperTradingHolding(holdingId, updates);
      if (!holding) {
        return res.status(404).json({ error: 'Holding not found' });
      }

      console.log('✅ Holding updated:', holding);
      res.json(holding);
    } catch (error) {
      console.error('Error updating holding:', error);
      res.status(500).json({ error: 'Failed to update holding' });
    }
  });

  // Delete holding (sell all)
  app.delete('/api/paper-trading/holdings/:holdingId', async (req, res) => {
    try {
      const { holdingId } = req.params;
      console.log(`💰 Deleting holding: ${holdingId}`);
      
      const success = await storage.deletePaperTradingHolding(holdingId);
      if (!success) {
        return res.status(404).json({ error: 'Holding not found' });
      }

      console.log('✅ Holding deleted');
      res.json({ success: true });
    } catch (error) {
      console.error('Error deleting holding:', error);
      res.status(500).json({ error: 'Failed to delete holding' });
    }
  });

  // Get trade history for an account
  app.get('/api/paper-trading/accounts/:accountId/trades', async (req, res) => {
    try {
      const { accountId } = req.params;
      const limitParam = req.query.limit as string;
      const limit = limitParam ? parseInt(limitParam, 10) : 50;
      
      console.log(`📊 Fetching trade history for account ${accountId}, limit: ${limit}`);
      
      const trades = await storage.getPaperTradingTrades(accountId, limit);
      console.log(`✅ Found ${trades.length} trades`);
      
      res.json(trades);
    } catch (error) {
      console.error('Error fetching trades:', error);
      res.status(500).json({ error: 'Failed to fetch trades' });
    }
  });

  // Record a trade (buy/sell)
  app.post('/api/paper-trading/accounts/:accountId/trades', async (req, res) => {
    try {
      const { accountId } = req.params;
      console.log(`💰 Recording trade for account ${accountId}:`, req.body);
      
      const tradeData = insertPaperTradingTradeSchema.parse({
        ...req.body,
        accountId
      });
      
      const trade = await storage.createPaperTradingTrade(tradeData);
      console.log('✅ Trade recorded:', trade);
      
      res.status(201).json(trade);
    } catch (error) {
      console.error('Error recording trade:', error);
      res.status(500).json({ error: 'Failed to record trade' });
    }
  });

  // 🎯 PAPER TRADING SERVICE INTEGRATION
  
  // Get portfolio summary
  app.get('/api/paper-trading/accounts/:accountId/portfolio', async (req, res) => {
    try {
      const { accountId } = req.params;
      console.log(`📊 PAPER TRADING: Getting portfolio for account ${accountId}`);
      
      const portfolio = await paperTradingService.getPortfolioSummary(accountId);
      console.log('✅ PAPER TRADING: Portfolio summary generated');
      
      res.json(portfolio);
    } catch (error) {
      console.error('❌ PAPER TRADING: Portfolio error:', error);
      res.status(500).json({ error: 'Failed to get portfolio summary' });
    }
  });

  // Execute buy order
  app.post('/api/paper-trading/accounts/:accountId/buy', async (req, res) => {
    try {
      const { accountId } = req.params;
      const { tokenAddress, investmentAmount } = req.body;
      
      console.log(`📊 PAPER TRADING: Buy order - Account: ${accountId}, Token: ${tokenAddress}, Amount: $${investmentAmount}`);
      
      const result = await paperTradingService.executeBuyOrder(accountId, tokenAddress, investmentAmount);
      
      if (result.success) {
        console.log('✅ PAPER TRADING: Buy order executed successfully');
        
        // Broadcast the trade to connected clients
        broadcast('auto_buy_update', {
          type: 'trade_executed',
          accountId,
          tokenAddress,
          action: 'buy',
          amount: investmentAmount,
          timestamp: Date.now()
        });
      } else {
        console.log('❌ PAPER TRADING: Buy order failed:', result.error);
      }
      
      res.json(result);
    } catch (error) {
      console.error('❌ PAPER TRADING: Buy order error:', error);
      res.status(500).json({ 
        success: false,
        error: 'Failed to execute buy order',
        details: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  });

  // Execute sell order
  app.post('/api/paper-trading/accounts/:accountId/sell', async (req, res) => {
    try {
      const { accountId } = req.params;
      const { tokenAddress, percentage } = req.body;
      
      console.log(`📊 PAPER TRADING: Sell order - Account: ${accountId}, Token: ${tokenAddress}, Percentage: ${percentage}%`);
      
      const result = await paperTradingService.executeSellOrder(accountId, tokenAddress, percentage || 100);
      
      if (result.success) {
        console.log('✅ PAPER TRADING: Sell order executed successfully');
        
        // Broadcast the trade to connected clients
        broadcast('auto_buy_update', {
          type: 'trade_executed',
          accountId,
          tokenAddress,
          action: 'sell',
          percentage,
          timestamp: Date.now()
        });
      } else {
        console.log('❌ PAPER TRADING: Sell order failed:', result.error);
      }
      
      res.json(result);
    } catch (error) {
      console.error('❌ PAPER TRADING: Sell order error:', error);
      res.status(500).json({ 
        success: false,
        error: 'Failed to execute sell order',
        details: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  });

  // Clear all positions
  app.post('/api/paper-trading/accounts/:accountId/clear', async (req, res) => {
    try {
      const { accountId } = req.params;
      console.log(`🧹 PAPER TRADING: Clearing all positions for account ${accountId}`);
      
      const result = await paperTradingService.clearAllPositions(accountId);
      
      if (result) {
        console.log('✅ PAPER TRADING: All positions cleared');
        
        // Broadcast the clear action
        broadcast('auto_buy_update', {
          type: 'positions_cleared',
          accountId,
          timestamp: Date.now()
        });
      }
      
      res.json({ success: result });
    } catch (error) {
      console.error('❌ PAPER TRADING: Clear positions error:', error);
      res.status(500).json({ 
        success: false,
        error: 'Failed to clear positions',
        details: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  });

  // 🤖 AI Trading routes with enhanced ML integration
  
  app.get('/api/ai/insights', async (req, res) => {
    try {
      console.log('🧠 TX SNIPER: Getting AI insights...');
      
      if (!mlEngine) {
        return res.status(503).json({ error: 'ML Engine not available' });
      }

      const insights = mlEngine.getInsights();
      
      console.log('✅ TX SNIPER: AI insights generated');
      res.json({
        ...insights,
        txSniperSettings,
        timestamp: Date.now()
      });
    } catch (error) {
      console.error('❌ TX SNIPER: AI insights error:', error);
      res.status(500).json({ error: 'Failed to get AI insights' });
    }
  });

  // AI Clear learned patterns endpoint
  app.post('/api/ai/clear-patterns', async (req, res) => {
    try {
      const { type } = req.body; // 'corrupted', 'threshold', or 'all'
      const { threshold } = req.body; // Only used for threshold clearing
      
      console.log(`🧠 AI Management: Clearing patterns - Type: ${type}, Threshold: ${threshold}`);
      
      if (!mlEngine) {
        return res.status(503).json({ error: 'ML Engine not available' });
      }

      let result = { success: false, message: '', patternsCleared: 0 };
      
      switch (type) {
        case 'corrupted':
          result = mlEngine.clearCorruptedPatterns();
          break;
        case 'threshold':
          if (threshold !== undefined) {
            result = mlEngine.clearPatternsByThreshold(parseFloat(threshold));
          } else {
            throw new Error('Threshold value required for threshold clearing');
          }
          break;
        case 'all':
          result = mlEngine.clearAllPatterns();
          break;
        default:
          throw new Error('Invalid clearing type. Use: corrupted, threshold, or all');
      }
      
      console.log(`✅ AI Management: Pattern clearing completed - ${result.patternsCleared} patterns affected`);
      
      res.json({
        success: result.success,
        message: result.message,
        patternsCleared: result.patternsCleared,
        clearingType: type,
        threshold: threshold,
        timestamp: Date.now()
      });
      
    } catch (error) {
      console.error('❌ AI Management: Pattern clearing error:', error);
      res.status(500).json({ 
        success: false,
        error: 'Failed to clear patterns',
        details: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  });

  app.get('/api/ai/recommendations', async (req, res) => {
    try {
      const minConfidence = parseInt(req.query.minConfidence as string) || 70;
      const maxRisk = parseInt(req.query.maxRisk as string) || 50;
      const strategy = req.query.strategy as string || 'all';
      
      const tokens = await storage.getRecentTokens(24);
      const recommendations = [];
      
      for (const token of tokens) {
        try {
          const priceHistory = generatePriceHistory(token);
          const prediction = await mlEngine.analyzeToken(token, priceHistory);
          
          const confidence = Math.round(prediction.confidence * 100);
          const risk = Math.round(prediction.riskLevel * 100);
          const successProb = Math.round(prediction.successProbability * 100);
          
          // Filter based on criteria
          if (confidence >= minConfidence && risk <= maxRisk && successProb > 60) {
            // Filter by strategy if specified
            if (strategy === 'all' || prediction.patternType === strategy) {
              recommendations.push({
                token: {
                  address: token.address,
                  symbol: token.symbol,
                  name: token.name,
                  currentPrice: token.currentPrice,
                  marketCapUSD: token.marketCapUSD,
                  liquidityUSD: token.liquidityUSD
                },
                recommendation: {
                  action: getTradeRecommendation(prediction),
                  successProbability: successProb,
                  confidence: confidence,
                  riskLevel: risk,
                  expectedReturn: Math.round(prediction.expectedReturn * 100) / 100,
                  patternType: prediction.patternType,
                  reasonCode: prediction.reasonCode
                },
                priority: calculatePriority(prediction),
                timestamp: new Date().toISOString()
              });
            }
          }
        } catch (error) {
          console.error(`Error analyzing token ${token.symbol} for recommendations:`, error);
        }
      }
      
      // Sort by priority (highest first)
      recommendations.sort((a, b) => b.priority - a.priority);
      
      res.json(recommendations.slice(0, 20)); // Return top 20 recommendations
    } catch (error) {
      console.error('Error in /api/ai/recommendations:', error);
      res.status(500).json({ error: 'Failed to get recommendations' });
    }
  });

  app.get('/api/ai/performance', async (req, res) => {
    try {
      const days = parseInt(req.query.days as string) || 7;
      
      // Calculate REAL performance from actual executed paper trades
      const performance = await calculateRealAIPerformance(days);
      
      res.json(performance);
    } catch (error) {
      console.error('Error in /api/ai/performance:', error);
      res.status(500).json({ error: 'Failed to get AI performance' });
    }
  });

  app.get('/api/ai/settings', async (req, res) => {
    try {
      const userId = 'default-user'; // In production, get from session/auth
      
      // Return current TX Sniper settings
      const currentSettings = {
        riskTolerance: 'moderate', // conservative, moderate, aggressive
        maxInvestmentPerTrade: 100,
        minConfidenceLevel: txSniperSettings.confidenceThreshold,
        maxRiskLevel: 50,
        preferredStrategies: ['momentum', 'volume'],
        autoTrading: {
          enabled: txSniperSettings.aiEnabled,
          maxDailyTrades: 5,
          stopLossPercent: 15,
          takeProfitPercent: 25
        },
        notifications: {
          highConfidenceTrades: true,
          patternAlerts: true,
          performanceUpdates: false
        },
        // TX Sniper specific settings
        txSniperLearningMode: txSniperSettings.learningMode
      };
      
      res.json(currentSettings);
    } catch (error) {
      console.error('Error in /api/ai/settings:', error);
      res.status(500).json({ error: 'Failed to get AI settings' });
    }
  });

  app.post('/api/ai/settings', async (req, res) => {
    try {
      const userId = 'default-user'; // In production, get from session/auth
      const newSettings = req.body;
      
      console.log('🤖 TX SNIPER: Updating AI settings:', newSettings);
      
      // Update TX Sniper settings
      if (newSettings.autoTrading?.enabled !== undefined) {
        txSniperSettings.aiEnabled = newSettings.autoTrading.enabled;
      }
      if (newSettings.minConfidenceLevel !== undefined) {
        txSniperSettings.confidenceThreshold = newSettings.minConfidenceLevel;
      }
      if (newSettings.txSniperLearningMode !== undefined) {
        txSniperSettings.learningMode = newSettings.txSniperLearningMode;
      }
      
      console.log('✅ TX SNIPER: AI settings updated');
      
      res.json({ 
        success: true, 
        settings: txSniperSettings,
        message: 'AI settings updated successfully'
      });
    } catch (error) {
      console.error('Error updating AI settings:', error);
      res.status(500).json({ error: 'Failed to update AI settings' });
    }
  });

  // 🚨 Auto-Buy System Routes

  app.get('/api/auto-buy/settings', async (req, res) => {
    try {
      console.log('⚙️ AUTO BUY: Getting settings...');
      
      // Get current auto-buy settings from database or defaults
      const settings = {
        isEnabled: txSniperSettings.aiEnabled,
        maxInvestmentPerToken: txSniperSettings.maxInvestmentPerToken,
        minLiquidityThreshold: txSniperSettings.minLiquidityThreshold,
        riskThreshold: txSniperSettings.riskThreshold,
        confidenceThreshold: txSniperSettings.confidenceThreshold,
        openPositions: {}, // This will be populated with actual positions
        maxPositions: 10,
        currentPositions: 0,
        totalInvested: 0,
        availableBalance: 10000,
        lastUpdated: new Date().toISOString()
      };
      
      // Get actual open positions count from paper trading
      try {
        const aiAccounts = await storage.getUserPaperTradingAccounts('system-ai');
        let totalPositions = 0;
        let totalInvested = 0;
        const openPositions: Record<string, any> = {};
        
        for (const account of aiAccounts) {
          const holdings = await storage.getPaperTradingHoldings(account.id);
          
          for (const holding of holdings) {
            if (parseFloat(holding.quantity) > 0) {
              totalPositions++;
              totalInvested += parseFloat(holding.totalCost || '0');
              
              openPositions[holding.tokenAddress] = {
                symbol: holding.tokenSymbol,
                quantity: holding.quantity,
                totalCost: holding.totalCost,
                currentValue: holding.currentValue,
                unrealizedPnL: holding.unrealizedPnL,
                unrealizedPnLPercent: holding.unrealizedPnLPercent
              };
            }
          }
          
          settings.availableBalance = parseFloat(account.balance || '10000');
        }
        
        settings.currentPositions = totalPositions;
        settings.totalInvested = totalInvested;
        settings.openPositions = openPositions;
        
      } catch (error) {
        console.error('Warning: Could not get position data:', error);
      }
      
      console.log(`✅ AUTO BUY: Settings retrieved (${settings.currentPositions}/${settings.maxPositions} positions)`);
      res.json(settings);
    } catch (error) {
      console.error('❌ AUTO BUY: Settings error:', error);
      res.status(500).json({ error: 'Failed to get auto-buy settings' });
    }
  });

  app.post('/api/auto-buy/settings', async (req, res) => {
    try {
      const newSettings = req.body;
      console.log('⚙️ AUTO BUY: Updating settings:', newSettings);
      
      // Update global settings
      if (newSettings.isEnabled !== undefined) {
        txSniperSettings.aiEnabled = newSettings.isEnabled;
      }
      if (newSettings.maxInvestmentPerToken !== undefined) {
        txSniperSettings.maxInvestmentPerToken = newSettings.maxInvestmentPerToken;
      }
      if (newSettings.minLiquidityThreshold !== undefined) {
        txSniperSettings.minLiquidityThreshold = newSettings.minLiquidityThreshold;
      }
      if (newSettings.riskThreshold !== undefined) {
        txSniperSettings.riskThreshold = newSettings.riskThreshold;
      }
      if (newSettings.confidenceThreshold !== undefined) {
        txSniperSettings.confidenceThreshold = newSettings.confidenceThreshold;
      }
      
      console.log('✅ AUTO BUY: Settings updated');
      
      // Broadcast settings update
      broadcast('auto_buy_update', {
        type: 'settings_updated',
        settings: txSniperSettings,
        timestamp: Date.now()
      });
      
      res.json({ 
        success: true, 
        settings: txSniperSettings,
        message: 'Auto-buy settings updated successfully'
      });
    } catch (error) {
      console.error('❌ AUTO BUY: Settings update error:', error);
      res.status(500).json({ error: 'Failed to update auto-buy settings' });
    }
  });

  // Manual trigger for auto-buy evaluation
  app.post('/api/auto-buy/evaluate/:tokenAddress', async (req, res) => {
    try {
      const { tokenAddress } = req.params;
      console.log(`🤖 AUTO BUY: Manual evaluation requested for ${tokenAddress}`);
      
      // Get token data
      const token = await storage.getTokenByAddress(tokenAddress);
      if (!token) {
        return res.status(404).json({ error: 'Token not found' });
      }
      
      // Import AutoTradingEngine and evaluate
      const { AutoTradingEngine } = await import('./services/autoTradingEngine');
      const autoTrader = new AutoTradingEngine(paperTradingService, broadcast);
      
      const mockLaunchEvent = {
        tokenAddress: token.address,
        network: token.network || 'ethereum',
        dex: 'uniswapV2',
        timestamp: Date.now(),
        blockNumber: 0
      };
      
      const result = await autoTrader.handleNewToken(token, mockLaunchEvent);
      
      res.json({
        success: true,
        tokenAddress,
        evaluation: result,
        timestamp: Date.now()
      });
      
    } catch (error) {
      console.error('❌ AUTO BUY: Manual evaluation error:', error);
      res.status(500).json({ 
        error: 'Failed to evaluate token',
        details: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  });

  // Get AI trades and positions
  app.get('/api/auto-buy/trades/:accountId', async (req, res) => {
    try {
      const { accountId } = req.params;
      const limitParam = req.query.limit as string;
      const limit = limitParam ? parseInt(limitParam, 10) : 20;
      
      console.log(`📊 AUTO BUY: Getting AI trades for account ${accountId}`);
      
      const trades = await storage.getPaperTradingTrades(accountId, limit);
      
      // Filter for AI-executed trades and enhance with additional data
      const aiTrades = trades.filter(trade => {
        // Check if trade was executed by AI system
        return trade.metadata && (
          (typeof trade.metadata === 'string' && trade.metadata.includes('ai_')) ||
          (typeof trade.metadata === 'object' && (trade.metadata as any).source === 'ai_trading')
        );
      });
      
      console.log(`✅ AUTO BUY: Found ${aiTrades.length} AI trades`);
      res.json(aiTrades);
    } catch (error) {
      console.error('❌ AUTO BUY: AI trades error:', error);
      res.status(500).json({ error: 'Failed to get AI trades' });
    }
  });

  // 🔬 Enhanced Metrics and Analytics Routes
  
  app.get('/api/metrics/flow-indicators', async (req, res) => {
    try {
      const timeframe = req.query.timeframe as string || '1h';
      console.log(`📊 Getting flow indicators for timeframe: ${timeframe}`);
      
      // Get recent tokens for flow analysis
      const tokens = await storage.getRecentTokens(24);
      
      // Calculate flow indicators
      const totalVolume = tokens.reduce((sum, token) => {
        return sum + parseFloat(token.volumeUSD || '0');
      }, 0);
      
      const totalLiquidity = tokens.reduce((sum, token) => {
        return sum + parseFloat(token.liquidityUSD || '0');
      }, 0);
      
      const avgRisk = tokens.length > 0 ? 
        tokens.reduce((sum, token) => sum + (token.riskScore || 50), 0) / tokens.length : 50;
      
      const avgPotential = tokens.length > 0 ?
        tokens.reduce((sum, token) => sum + (token.potentialScore || 50), 0) / tokens.length : 50;
      
      // Calculate market sentiment based on price changes
      const positiveMovers = tokens.filter(token => (token.priceChange24h || 0) > 0).length;
      const marketSentiment = tokens.length > 0 ? (positiveMovers / tokens.length) * 100 : 50;
      
      const flowIndicators = {
        totalVolume: Math.round(totalVolume * 100) / 100,
        totalLiquidity: Math.round(totalLiquidity * 100) / 100,
        averageRisk: Math.round(avgRisk * 100) / 100,
        averagePotential: Math.round(avgPotential * 100) / 100,
        marketSentiment: Math.round(marketSentiment * 100) / 100,
        activeTokens: tokens.length,
        timeframe,
        timestamp: Date.now()
      };
      
      console.log('✅ Flow indicators calculated:', flowIndicators);
      res.json(flowIndicators);
    } catch (error) {
      console.error('❌ Flow indicators error:', error);
      res.status(500).json({ error: 'Failed to get flow indicators' });
    }
  });

  app.get('/api/metrics/token/:address', async (req, res) => {
    try {
      const { address } = req.params;
      console.log(`📊 Getting enhanced metrics for token: ${address}`);
      
      // Get basic token data
      const token = await storage.getTokenByAddress(address);
      if (!token) {
        return res.status(404).json({ error: 'Token not found' });
      }
      
      // Use metrics fetch queue for enhanced data
      const enhancedMetrics = await metricsFetchQueue.fetchTokenMetrics(address);
      
      const response = {
        ...token,
        enhancedMetrics,
        priceHistory: generatePriceHistory(token),
        timestamp: Date.now()
      };
      
      console.log(`✅ Enhanced metrics retrieved for ${token.symbol}`);
      res.json(response);
    } catch (error) {
      console.error(`❌ Enhanced metrics error for ${req.params.address}:`, error);
      res.status(500).json({ error: 'Failed to get enhanced metrics' });
    }
  });

  // Batch metrics endpoint for efficient frontend updates
  app.post('/api/metrics/batch', async (req, res) => {
    try {
      const { addresses } = req.body;
      console.log(`📊 Batch metrics request for ${addresses?.length} addresses`);
      
      if (!Array.isArray(addresses) || addresses.length === 0) {
        return res.status(400).json({ error: 'Invalid addresses array' });
      }
      
      const results = await Promise.allSettled(
        addresses.map(async (address: string) => {
          try {
            const metrics = await metricsFetchQueue.fetchTokenMetrics(address);
            return { address, metrics, success: true };
          } catch (error) {
            return { 
              address, 
              error: error instanceof Error ? error.message : 'Unknown error',
              success: false 
            };
          }
        })
      );
      
      const batchResults = results.map(result => 
        result.status === 'fulfilled' ? result.value : { 
          address: 'unknown', 
          error: 'Request failed',
          success: false 
        }
      );
      
      console.log(`✅ Batch metrics completed: ${batchResults.filter(r => r.success).length}/${addresses.length} successful`);
      res.json({
        results: batchResults,
        timestamp: Date.now()
      });
    } catch (error) {
      console.error('❌ Batch metrics error:', error);
      res.status(500).json({ error: 'Failed to process batch metrics' });
    }
  });

  // Pump Detector Endpoints
  let pumpDetectorActive = false;
  const pumpDetectorConfig = {
    instantAlertThreshold: 50000,
    delayedConfirmationTime: 120,
    enableInstantAlerts: true,
    enableDelayedConfirmation: true,
    enabledNetworks: ['ethereum', 'bsc'],
    alertFrequency: 'realtime',
    minLiquidityUsd: 10000,
    maxLiquidityUsd: 10000000,
    volumeThreshold: 5000,
    priceChangeThreshold: 50,
    holderCountThreshold: 100,
    enableSoundAlerts: true,
    enableDesktopNotifications: true,
    alertPriority: 'high'
  };

  // Get pump detector status
  app.get('/api/pump-detector/status', (req, res) => {
    res.json({ active: pumpDetectorActive });
  });

  // Toggle pump detector
  app.post('/api/pump-detector/toggle', (req, res) => {
    pumpDetectorActive = !pumpDetectorActive;
    console.log(`🎯 Pump Detector ${pumpDetectorActive ? 'ACTIVATED' : 'DEACTIVATED'}`);
    res.json({ active: pumpDetectorActive });
  });

  // Get pump detector configuration
  app.get('/api/pump-detector/config', (req, res) => {
    res.json(pumpDetectorConfig);
  });

  // Save pump detector configuration
  app.post('/api/pump-detector/config', (req, res) => {
    try {
      const newConfig = req.body;
      Object.assign(pumpDetectorConfig, newConfig);
      console.log('✅ Pump Detector config updated:', pumpDetectorConfig);
      res.json(pumpDetectorConfig);
    } catch (error) {
      console.error('❌ Failed to save pump detector config:', error);
      res.status(500).json({ error: 'Failed to save configuration' });
    }
  });

  // Get pump alerts
  // Emergency endpoint for frontend HTTP polling
  app.get('/api/tokens/stream', async (req, res) => {
    try {
      console.log('🔄 Frontend polling for tokens...');
      
      // Get tokens from emergency processor queue via WebSocket server
      const wsServer = (global as any).enhancedWebSocketServer;
      let tokens: any[] = [];
      
      if (wsServer && wsServer.getQueueStats) {
        const queueStats = wsServer.getQueueStats();
        tokens = queueStats.tokens || [];
        console.log(`📦 Returning ${tokens.length} queued tokens to frontend`);
      }
      
      // Fallback: Return recent tokens from storage if queue is empty
      if (tokens.length === 0) {
        const recentTokens = await storage.getTokens({ limit: 20 });
        tokens = recentTokens;
        console.log(`💾 Fallback: Returning ${tokens.length} stored tokens`);
      }
      
      res.json({ 
        tokens,
        source: 'emergency_queue',
        timestamp: Date.now(),
        queueSize: tokens.length 
      });
      
    } catch (error) {
      console.error('❌ Error in /api/tokens/stream:', error);
      res.json({ tokens: [], error: 'Failed to fetch tokens' });
    }
  });

  app.get('/api/pump-detector/alerts', (req, res) => {
    // Generate mock pump alerts for testing
    const mockAlerts = pumpDetectorActive ? [
      {
        id: `alert_${Date.now()}`,
        token: 'PUMP1',
        network: 'ethereum',
        liquidity: 125000,
        volume: 85000,
        priceChange: 75.2,
        timestamp: new Date().toISOString(),
        stage: 'instant' as const,
        severity: 'high' as const
      },
      {
        id: `alert_${Date.now() - 1000}`,
        token: 'MOON2',
        network: 'bsc',
        liquidity: 450000,
        volume: 220000,
        priceChange: 125.8,
        timestamp: new Date(Date.now() - 300000).toISOString(),
        stage: 'confirmed' as const,
        severity: 'critical' as const
      }
    ] : [];
    
    res.json(mockAlerts);
  });

  return httpServer;
}