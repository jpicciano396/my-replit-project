// config/monitoring.ts - PRODUCTION MONITORING CONFIGURATION
export interface MonitoringEnvironment {
  enableTokenMonitoring: boolean;
  enableLiveStream: boolean;
  enableHistoricalBackfill: boolean;
  
  // RPC Configuration
  ethereumRpcHttp: string;
  ethereumRpcWs?: string;
  bscRpcHttp: string;
  bscRpcWs?: string;
  
  // Monitoring Settings
  maxBlocksPerCall: number;
  rateLimitPerSecond: number;
  maxConsecutiveFailures: number;
  backoffBaseMs: number;
  
  // Starting Block Cursors
  ethereumStartBlock?: number;
  bscStartBlock?: number;
  
  // Queue Configuration
  maxQueueSize: number;
  processingIntervalMs: number;
  batchSize: number;
  maxTokenAge: number;
  
  // Two-Stage Alert System
  fastWindowMs: number;           // Confirm window for delayed scoring (default: 2 minutes)
  instantPingUSD: number;         // Immediate alert liquidity threshold (default: $50k)
  enableInstantAlerts: boolean;   // Enable immediate alerts on high liquidity
  enableDelayedConfirm: boolean;  // Enable delayed confirmation scoring
}

export function loadMonitoringConfig(): MonitoringEnvironment {
  const config: MonitoringEnvironment = {
    // Feature flags
    enableTokenMonitoring: true, // Force enable new token monitoring
    enableLiveStream: process.env.ENABLE_LIVE_STREAM !== 'false', // Default true
    enableHistoricalBackfill: process.env.ENABLE_HISTORICAL_BACKFILL !== 'false', // Default true
    
    // RPC endpoints
    ethereumRpcHttp: process.env.ETHEREUM_RPC_HTTP || 'https://ethereum-rpc.publicnode.com',
    ethereumRpcWs: process.env.ETHEREUM_RPC_WS,
    bscRpcHttp: process.env.BSC_RPC_HTTP || 'https://bsc-rpc.publicnode.com',
    bscRpcWs: process.env.BSC_RPC_WS,
    
    // Rate limiting and safety
    maxBlocksPerCall: parseInt(process.env.MAX_BLOCKS_PER_CALL || '500'),
    rateLimitPerSecond: parseInt(process.env.RATE_LIMIT_PER_SECOND || '20'),
    maxConsecutiveFailures: parseInt(process.env.MAX_CONSECUTIVE_FAILURES || '3'),
    backoffBaseMs: parseInt(process.env.BACKOFF_BASE_MS || '5000'),
    
    // Block cursors for resuming from last position
    ethereumStartBlock: process.env.ETHEREUM_START_BLOCK ? parseInt(process.env.ETHEREUM_START_BLOCK) : undefined,
    bscStartBlock: process.env.BSC_START_BLOCK ? parseInt(process.env.BSC_START_BLOCK) : undefined,
    
    // Queue configuration
    maxQueueSize: parseInt(process.env.PAIR_QUEUE_MAX_SIZE || '1000'),
    processingIntervalMs: parseInt(process.env.PAIR_PROCESSING_INTERVAL_MS || '5000'),
    batchSize: parseInt(process.env.TOKEN_BATCH_SIZE || '50'),
    maxTokenAge: parseInt(process.env.MAX_TOKEN_AGE_HOURS || '48'),
    
    // Two-Stage Alert System
    fastWindowMs: parseInt(process.env.FAST_WINDOW_MS || '120000'),         // 2 minutes
    instantPingUSD: parseInt(process.env.INSTANT_PING_USD || '50000'),      // $50k
    enableInstantAlerts: process.env.ENABLE_INSTANT_ALERTS !== 'false',    // Default true
    enableDelayedConfirm: process.env.ENABLE_DELAYED_CONFIRM !== 'false'   // Default true
  };
  
  // Validation
  if (config.maxBlocksPerCall > 500) {
    console.warn(`⚠️ MAX_BLOCKS_PER_CALL (${config.maxBlocksPerCall}) exceeds 500, capping at 500`);
    config.maxBlocksPerCall = 500;
  }
  
  if (config.rateLimitPerSecond > 50) {
    console.warn(`⚠️ RATE_LIMIT_PER_SECOND (${config.rateLimitPerSecond}) exceeds 50, capping at 50`);
    config.rateLimitPerSecond = 50;
  }
  
  console.log('📋 Monitoring configuration loaded:', {
    enableTokenMonitoring: config.enableTokenMonitoring,
    enableLiveStream: config.enableLiveStream,
    enableHistoricalBackfill: config.enableHistoricalBackfill,
    maxBlocksPerCall: config.maxBlocksPerCall,
    rateLimitPerSecond: config.rateLimitPerSecond,
    batchSize: config.batchSize,
    maxTokenAge: config.maxTokenAge
  });
  
  return config;
}

export function validateMonitoringConfig(config: MonitoringEnvironment): string[] {
  const errors: string[] = [];
  
  if (config.enableTokenMonitoring) {
    if (!config.ethereumRpcHttp) {
      errors.push('ETHEREUM_RPC_HTTP is required when token monitoring is enabled');
    }
    
    if (!config.bscRpcHttp) {
      errors.push('BSC_RPC_HTTP is required when token monitoring is enabled');
    }
    
    if (config.enableLiveStream && (!config.ethereumRpcWs || !config.bscRpcWs)) {
      console.warn('⚠️ Live stream enabled but WebSocket RPCs not configured, falling back to HTTP polling');
    }
    
    if (config.maxBlocksPerCall <= 0 || config.maxBlocksPerCall > 500) {
      errors.push('MAX_BLOCKS_PER_CALL must be between 1 and 500');
    }
    
    if (config.rateLimitPerSecond <= 0 || config.rateLimitPerSecond > 50) {
      errors.push('RATE_LIMIT_PER_SECOND must be between 1 and 50');
    }
  }
  
  return errors;
}

// Environment variable template for documentation
export const ENVIRONMENT_TEMPLATE = `
# Token Launch Monitoring Configuration
ENABLE_TOKEN_MONITORING=true
ENABLE_LIVE_STREAM=true
ENABLE_HISTORICAL_BACKFILL=true

# RPC Endpoints (Required)
ETHEREUM_RPC_HTTP=https://eth-mainnet.public.blastapi.io
ETHEREUM_RPC_WS=wss://eth-mainnet.gateway.pokt.network/v1/ws/[YOUR_KEY]
BSC_RPC_HTTP=https://bsc-dataseed.binance.org/
BSC_RPC_WS=wss://bsc-ws-node.nariox.org:443

# Rate Limiting & Safety (Optional - defaults shown)
MAX_BLOCKS_PER_CALL=500
RATE_LIMIT_PER_SECOND=20
MAX_CONSECUTIVE_FAILURES=3
BACKOFF_BASE_MS=5000

# Block Cursors for Resume (Optional - auto-calculated if not set)
# ETHEREUM_START_BLOCK=18500000
# BSC_START_BLOCK=32000000

# Queue Configuration (Optional - defaults shown)
PAIR_QUEUE_MAX_SIZE=1000
PAIR_PROCESSING_INTERVAL_MS=5000
TOKEN_BATCH_SIZE=50
MAX_TOKEN_AGE_HOURS=48

# Two-Stage Alert System (Optional - defaults shown)
FAST_WINDOW_MS=120000         # 2 minutes confirm window
INSTANT_PING_USD=50000        # $50k instant alert threshold
ENABLE_INSTANT_ALERTS=true    # Immediate alerts on high liquidity
ENABLE_DELAYED_CONFIRM=true   # Delayed confirmation scoring
`;

export default loadMonitoringConfig;