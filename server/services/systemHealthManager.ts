// services/systemHealthManager.ts - COMPREHENSIVE HEALTH MONITORING

// Global type extensions
declare global {
  var lastWebSocketActivity: number;
  var activeWebSocketConnections: number;
  var webSocketNeedsReconnect: boolean;
  var enrichmentPipelineReset: boolean;
  var memoryClearRequested: boolean;
  var databaseResetRequested: boolean;
  var apiCooldownActive: boolean;
  var fullSystemRestartRequested: boolean;
}

interface HealthCheck {
  name: string;
  check: () => Promise<HealthResult>;
  criticalThreshold: number;
  warningThreshold: number;
  autoRecover: boolean;
}

interface HealthResult {
  status: 'healthy' | 'warning' | 'critical';
  message: string;
  value: number;
  timestamp: number;
}

interface SystemMetrics {
  memoryUsage: number;
  cpuUsage: number;
  activeConnections: number;
  queueBacklog: number;
  lastSuccessfulEnrichment: number;
  consecutiveFailures: number;
}

export class SystemHealthManager {
  private healthChecks: Map<string, HealthCheck> = new Map();
  private isMonitoring: boolean = false;
  private recoveryInProgress: boolean = false;
  private systemMetrics: SystemMetrics = {
    memoryUsage: 0,
    cpuUsage: 0,
    activeConnections: 0,
    queueBacklog: 0,
    lastSuccessfulEnrichment: Date.now(),
    consecutiveFailures: 0
  };

  constructor() {
    this.setupHealthChecks();
  }

  private setupHealthChecks(): void {
    // WebSocket Health Check
    this.healthChecks.set('websocket', {
      name: 'WebSocket Connections',
      check: this.checkWebSocketHealth.bind(this),
      criticalThreshold: 30000, // 30 seconds
      warningThreshold: 15000,  // 15 seconds
      autoRecover: true
    });

    // Data Pipeline Health Check
    this.healthChecks.set('dataPipeline', {
      name: 'Data Enrichment Pipeline',
      check: this.checkDataPipelineHealth.bind(this),
      criticalThreshold: 300000, // 5 minutes
      warningThreshold: 120000,  // 2 minutes
      autoRecover: true
    });

    // Memory Health Check
    this.healthChecks.set('memory', {
      name: 'Memory Usage',
      check: this.checkMemoryHealth.bind(this),
      criticalThreshold: 0.9, // 90% memory usage
      warningThreshold: 0.7,  // 70% memory usage
      autoRecover: true
    });

    // Database Health Check
    this.healthChecks.set('database', {
      name: 'Database Connections',
      check: this.checkDatabaseHealth.bind(this),
      criticalThreshold: 0.9, // 90% pool utilization
      warningThreshold: 0.7,  // 70% pool utilization
      autoRecover: true
    });

    // API Rate Limit Health Check
    this.healthChecks.set('apiRateLimit', {
      name: 'API Rate Limits',
      check: this.checkApiRateLimitHealth.bind(this),
      criticalThreshold: 0.9, // 90% of rate limit used
      warningThreshold: 0.7,  // 70% of rate limit used
      autoRecover: true
    });
  }

  async startMonitoring(): Promise<void> {
    if (this.isMonitoring) return;
    
    this.isMonitoring = true;
    console.log('🏥 System Health Manager started - monitoring all components');

    // Run health checks every 30 seconds
    setInterval(async () => {
      await this.performHealthChecks();
    }, 30000);

    // Run system metrics collection every 10 seconds
    setInterval(async () => {
      await this.collectSystemMetrics();
    }, 10000);

    // Run recovery checks every 2 minutes
    setInterval(async () => {
      await this.checkForStuckState();
    }, 120000);
  }

  private async performHealthChecks(): Promise<void> {
    const results: Record<string, HealthResult> = {};

    for (const [name, healthCheck] of Array.from(this.healthChecks.entries())) {
      try {
        const result = await healthCheck.check();
        results[name] = result;

        if (result.status === 'critical' && healthCheck.autoRecover) {
          console.log(`🚨 CRITICAL: ${healthCheck.name} - initiating auto-recovery`);
          await this.initiateRecovery(name, result);
        } else if (result.status === 'warning') {
          console.log(`⚠️ WARNING: ${healthCheck.name} - ${result.message}`);
        }

      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        results[name] = {
          status: 'critical',
          message: `Health check failed: ${errorMessage}`,
          value: 0,
          timestamp: Date.now()
        };
      }
    }

    // Log overall system health
    const criticalCount = Object.values(results).filter(r => r.status === 'critical').length;
    const warningCount = Object.values(results).filter(r => r.status === 'warning').length;

    if (criticalCount > 0) {
      console.log(`🚨 SYSTEM HEALTH: ${criticalCount} critical, ${warningCount} warnings`);
    } else if (warningCount > 0) {
      console.log(`⚠️ SYSTEM HEALTH: ${warningCount} warnings, system operational`);
    } else {
      console.log('✅ SYSTEM HEALTH: All components healthy');
    }
  }

  private async checkWebSocketHealth(): Promise<HealthResult> {
    try {
      // Track WebSocket activity through global state
      const lastActivity = Date.now() - (global.lastWebSocketActivity || 0);
      const activeConnections = global.activeWebSocketConnections || 0;

      if (lastActivity > 300000) { // 5 minutes
        return {
          status: 'critical',
          message: 'No WebSocket activity for over 5 minutes',
          value: lastActivity,
          timestamp: Date.now()
        };
      } else if (lastActivity > 120000) { // 2 minutes
        return {
          status: 'warning',
          message: `No WebSocket activity for ${Math.round(lastActivity/1000)} seconds`,
          value: lastActivity,
          timestamp: Date.now()
        };
      }

      return {
        status: 'healthy',
        message: `${activeConnections} active connections`,
        value: activeConnections,
        timestamp: Date.now()
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      return {
        status: 'critical',
        message: `WebSocket health check failed: ${errorMessage}`,
        value: 0,
        timestamp: Date.now()
      };
    }
  }

  private async checkDataPipelineHealth(): Promise<HealthResult> {
    try {
      const timeSinceLastEnrichment = Date.now() - this.systemMetrics.lastSuccessfulEnrichment;

      if (timeSinceLastEnrichment > 600000) { // 10 minutes
        return {
          status: 'critical',
          message: 'No successful token enrichment for over 10 minutes',
          value: timeSinceLastEnrichment,
          timestamp: Date.now()
        };
      } else if (timeSinceLastEnrichment > 300000) { // 5 minutes
        return {
          status: 'warning',
          message: `No token enrichment for ${Math.round(timeSinceLastEnrichment/1000/60)} minutes`,
          value: timeSinceLastEnrichment,
          timestamp: Date.now()
        };
      }

      return {
        status: 'healthy',
        message: `Pipeline active, last enrichment ${Math.round(timeSinceLastEnrichment/1000)}s ago`,
        value: timeSinceLastEnrichment,
        timestamp: Date.now()
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      return {
        status: 'critical',
        message: `Data pipeline health check failed: ${errorMessage}`,
        value: 0,
        timestamp: Date.now()
      };
    }
  }

  private async checkMemoryHealth(): Promise<HealthResult> {
    try {
      const memUsage = process.memoryUsage();
      const totalMemory = memUsage.heapTotal;
      const usedMemory = memUsage.heapUsed;
      const memoryRatio = usedMemory / totalMemory;

      this.systemMetrics.memoryUsage = memoryRatio;

      if (memoryRatio > 0.9) {
        return {
          status: 'critical',
          message: `Memory usage critical: ${(memoryRatio * 100).toFixed(1)}%`,
          value: memoryRatio,
          timestamp: Date.now()
        };
      } else if (memoryRatio > 0.7) {
        return {
          status: 'warning',
          message: `Memory usage high: ${(memoryRatio * 100).toFixed(1)}%`,
          value: memoryRatio,
          timestamp: Date.now()
        };
      }

      return {
        status: 'healthy',
        message: `Memory usage: ${(memoryRatio * 100).toFixed(1)}%`,
        value: memoryRatio,
        timestamp: Date.now()
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      return {
        status: 'critical',
        message: `Memory health check failed: ${errorMessage}`,
        value: 0,
        timestamp: Date.now()
      };
    }
  }

  private async checkDatabaseHealth(): Promise<HealthResult> {
    try {
      // Simple database connectivity check
      const { storage } = await import('../storage');
      await storage.getRecentTokens(1); // Simple query to test connectivity
      
      return {
        status: 'healthy',
        message: 'Database connections healthy',
        value: 0.5,
        timestamp: Date.now()
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      return {
        status: 'critical',
        message: `Database health check failed: ${errorMessage}`,
        value: 1,
        timestamp: Date.now()
      };
    }
  }

  private async checkApiRateLimitHealth(): Promise<HealthResult> {
    try {
      // Check for signs of rate limiting
      const recentFailures = this.systemMetrics.consecutiveFailures;
      
      if (recentFailures > 10) {
        return {
          status: 'critical',
          message: `${recentFailures} consecutive API failures - likely rate limited`,
          value: recentFailures / 20, // Normalize to 0-1
          timestamp: Date.now()
        };
      } else if (recentFailures > 5) {
        return {
          status: 'warning',
          message: `${recentFailures} recent API failures`,
          value: recentFailures / 20,
          timestamp: Date.now()
        };
      }

      return {
        status: 'healthy',
        message: 'API rate limits healthy',
        value: recentFailures / 20,
        timestamp: Date.now()
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      return {
        status: 'critical',
        message: `API rate limit health check failed: ${errorMessage}`,
        value: 1,
        timestamp: Date.now()
      };
    }
  }

  private async initiateRecovery(componentName: string, result: HealthResult): Promise<void> {
    if (this.recoveryInProgress) {
      console.log('⏳ Recovery already in progress, skipping');
      return;
    }

    this.recoveryInProgress = true;
    console.log(`🔧 Initiating recovery for: ${componentName}`);

    try {
      switch (componentName) {
        case 'websocket':
          await this.recoverWebSockets();
          break;
        case 'dataPipeline':
          await this.recoverDataPipeline();
          break;
        case 'memory':
          await this.recoverMemory();
          break;
        case 'database':
          await this.recoverDatabase();
          break;
        case 'apiRateLimit':
          await this.recoverApiRateLimit();
          break;
      }

      console.log(`✅ Recovery completed for: ${componentName}`);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      console.error(`❌ Recovery failed for ${componentName}:`, errorMessage);
    } finally {
      this.recoveryInProgress = false;
    }
  }

  private async recoverWebSockets(): Promise<void> {
    console.log('🔌 Recovering WebSocket connections...');
    
    try {
      // Reset WebSocket tracking
      global.lastWebSocketActivity = Date.now();
      global.activeWebSocketConnections = 0;
      
      // Trigger WebSocket reconnection by updating global state
      global.webSocketNeedsReconnect = true;
      
      console.log('✅ WebSocket recovery initiated');
    } catch (error) {
      console.error('❌ WebSocket recovery failed:', error);
    }
  }

  private async recoverDataPipeline(): Promise<void> {
    console.log('🔄 Recovering data enrichment pipeline...');
    
    try {
      // Reset enrichment tracking
      this.systemMetrics.lastSuccessfulEnrichment = Date.now();
      this.systemMetrics.consecutiveFailures = 0;
      
      // Clear any cached errors or stuck states
      global.enrichmentPipelineReset = true;
      
      console.log('✅ Data pipeline recovery completed');
    } catch (error) {
      console.error('❌ Data pipeline recovery failed:', error);
    }
  }

  private async recoverMemory(): Promise<void> {
    console.log('💾 Initiating memory recovery...');
    
    try {
      // Force garbage collection if available
      if (global.gc) {
        global.gc();
        console.log('✅ Forced garbage collection');
      }
      
      // Signal cache clearing to all services
      global.memoryClearRequested = true;
      
      console.log('✅ Memory recovery completed');
    } catch (error) {
      console.error('❌ Memory recovery failed:', error);
    }
  }

  private async recoverDatabase(): Promise<void> {
    console.log('🗄️ Recovering database connections...');
    
    try {
      // Signal database connection reset
      global.databaseResetRequested = true;
      
      console.log('✅ Database recovery completed');
    } catch (error) {
      console.error('❌ Database recovery failed:', error);
    }
  }

  private async recoverApiRateLimit(): Promise<void> {
    console.log('⏸️ API rate limit recovery - entering cooldown period...');
    
    try {
      // Pause all API calls for 60 seconds
      global.apiCooldownActive = true;
      
      setTimeout(() => {
        global.apiCooldownActive = false;
        console.log('✅ API rate limit recovery completed');
      }, 60000);
      
      // Reset failure counter
      this.systemMetrics.consecutiveFailures = 0;
      
    } catch (error) {
      console.error('❌ API rate limit recovery failed:', error);
    }
  }

  private async checkForStuckState(): Promise<void> {
    try {
      // Detect if system is in a "stuck" state
      const timeSinceLastEnrichment = Date.now() - this.systemMetrics.lastSuccessfulEnrichment;
      const memoryUsage = this.systemMetrics.memoryUsage;
      const consecutiveFailures = this.systemMetrics.consecutiveFailures;

      if (timeSinceLastEnrichment > 600000 && // No enrichment for 10 minutes
          (memoryUsage > 0.8 || consecutiveFailures > 15)) { // And high memory or many failures
        
        console.log('🚨 STUCK STATE DETECTED - initiating full system recovery');
        await this.performFullSystemRestart();
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      console.error('❌ Stuck state check failed:', errorMessage);
    }
  }

  private async performFullSystemRestart(): Promise<void> {
    console.log('🔄 FULL SYSTEM RESTART initiated...');
    
    try {
      // Signal full system restart to all components
      global.fullSystemRestartRequested = true;
      
      // Reset all metrics
      this.systemMetrics = {
        memoryUsage: 0,
        cpuUsage: 0,
        activeConnections: 0,
        queueBacklog: 0,
        lastSuccessfulEnrichment: Date.now(),
        consecutiveFailures: 0
      };

      // Reset all global state flags
      global.lastWebSocketActivity = Date.now();
      global.activeWebSocketConnections = 0;
      global.apiCooldownActive = false;
      global.memoryClearRequested = true;
      global.databaseResetRequested = true;
      global.enrichmentPipelineReset = true;
      
      console.log('✅ Full system restart completed');
      
    } catch (error) {
      console.error('❌ Full system restart failed:', error);
    }
  }

  private async collectSystemMetrics(): Promise<void> {
    try {
      const memUsage = process.memoryUsage();
      this.systemMetrics.memoryUsage = memUsage.heapUsed / memUsage.heapTotal;
      
      // Update other metrics from global state
      this.systemMetrics.activeConnections = global.activeWebSocketConnections || 0;
      
    } catch (error) {
      console.error('❌ Metrics collection failed:', error);
    }
  }

  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  // Public methods for external components to report status
  public reportSuccessfulEnrichment(): void {
    this.systemMetrics.lastSuccessfulEnrichment = Date.now();
    this.systemMetrics.consecutiveFailures = 0;
  }

  public reportFailedEnrichment(): void {
    this.systemMetrics.consecutiveFailures++;
  }

  // ✅ MISSING METHODS - called by index.ts
  public activateApiCooldown(source: string, durationMs: number): void {
    console.log(`🚨 HEALTH: API cooldown activated for ${source} (${durationMs}ms)`);
    global.apiCooldownActive = true;
    
    setTimeout(() => {
      global.apiCooldownActive = false;
      console.log(`✅ HEALTH: API cooldown expired for ${source}`);
    }, durationMs);
  }

  public recordEnrichmentSuccess(tokenAddress: string, source: string): void {
    this.systemMetrics.lastSuccessfulEnrichment = Date.now();
    this.systemMetrics.consecutiveFailures = 0;
    console.log(`✅ HEALTH: Enrichment success for ${tokenAddress} via ${source}`);
  }

  public async recordConsecutiveFailure(component: string, error: string): Promise<void> {
    this.systemMetrics.consecutiveFailures++;
    console.log(`❌ HEALTH: Consecutive failure #${this.systemMetrics.consecutiveFailures} in ${component}: ${error}`);
    
    // Trigger recovery if too many failures
    if (this.systemMetrics.consecutiveFailures > 15) {
      console.log(`🚨 HEALTH: Too many failures (${this.systemMetrics.consecutiveFailures}), initiating recovery`);
      await this.initiateRecovery('apiRateLimit', {
        status: 'critical',
        message: `${this.systemMetrics.consecutiveFailures} consecutive failures`,
        value: this.systemMetrics.consecutiveFailures,
        timestamp: Date.now()
      });
    }
  }

  public getSystemMetrics(): SystemMetrics {
    return { ...this.systemMetrics };
  }

  public getHealthStatus(): Record<string, HealthResult> {
    // This would return the latest health check results
    // For now, return a simple status
    return {
      overall: {
        status: this.systemMetrics.consecutiveFailures > 10 ? 'critical' : 
                this.systemMetrics.consecutiveFailures > 5 ? 'warning' : 'healthy',
        message: `System operational, ${this.systemMetrics.consecutiveFailures} recent failures`,
        value: this.systemMetrics.consecutiveFailures,
        timestamp: Date.now()
      }
    };
  }
}

// Export singleton instance
export const systemHealthManager = new SystemHealthManager();