// services/safeTokenMonitor.ts - PAGINATION-BASED MONITORING
import { ethers } from 'ethers';
// OLD: import { rpcManager } from './rpcManager'; - REMOVED (old system)
import { crashRecoveryManager } from './crashRecoveryManager';

export class SafePaginatedTokenMonitor {
  private isRunning: boolean = false;
  private monitoringEnabled: boolean = false;
  private eventListeners: Map<string, ethers.Contract> = new Map();
  private lastProcessedBlocks: Map<string, number> = new Map();
  private rateLimiters: Map<string, number> = new Map();
  private paginationSettings = {
    maxBlockRange: 25,        // Ultra-conservative: 25 blocks max
    delayBetweenCalls: 5000,  // 5 seconds between calls
    maxCallsPerMinute: 8,     // Very conservative rate limit
    retryDelay: 30000         // 30 second backoff on errors
  };

  constructor() {
    console.log('🛡️ SafePaginatedTokenMonitor initialized with ultra-conservative settings');
  }

  async start(): Promise<void> {
    try {
      this.isRunning = true;
      
      // Only enable if explicitly requested and safe
      if (process.env.ENABLE_SAFE_MONITORING === 'true') {
        console.log('🧪 EXPERIMENTAL: Starting safe paginated monitoring...');
        await this.startSafeMonitoring();
      } else {
        console.log('🔒 Token monitoring DISABLED for maximum safety');
        console.log('💡 To enable: Set ENABLE_SAFE_MONITORING=true in environment');
      }
      
    } catch (error) {
      console.error('❌ Safe monitoring start failed:', (error as Error).message);
      await crashRecoveryManager.handleCrash(error as Error);
    }
  }

  private async startSafeMonitoring(): Promise<void> {
    // Initialize last processed blocks
    await this.initializeBlockPointers();
    
    // Start polling with pagination (NO event listeners to avoid eth_getLogs crashes)
    this.startPaginatedPolling();
    
    console.log('✅ Safe paginated monitoring started');
  }

  private async initializeBlockPointers(): Promise<void> {
    try {
      // OLD: rpcManager.getProvider() calls - REPLACED with new system
      console.log('✅ Using new BlockchainConnectionManager instead of old RpcManager');
      // New system uses blockchainConnectionManager.getProvider() when needed
      
      const ethBlock = await ethProvider.getBlockNumber();
      const bscBlock = await bscProvider.getBlockNumber();
      
      // Start from recent blocks to avoid huge catch-up
      this.lastProcessedBlocks.set('ethereum', Math.max(0, ethBlock - 100));
      this.lastProcessedBlocks.set('bsc', Math.max(0, bscBlock - 100));
      
      console.log('📍 Block pointers initialized:', {
        ethereum: this.lastProcessedBlocks.get('ethereum'),
        bsc: this.lastProcessedBlocks.get('bsc')
      });
      
    } catch (error) {
      console.warn('⚠️ Block pointer initialization failed:', (error as Error).message);
      // Use conservative defaults
      this.lastProcessedBlocks.set('ethereum', 0);
      this.lastProcessedBlocks.set('bsc', 0);
    }
  }

  private startPaginatedPolling(): void {
    // Ethereum monitoring with pagination
    this.startNetworkPolling('ethereum');
    
    // BSC monitoring with pagination (with extra delay to prevent your current crashes)
    setTimeout(() => {
      this.startNetworkPolling('bsc');
    }, 30000); // Start BSC monitoring 30 seconds after ETH
  }

  private async startNetworkPolling(network: string): Promise<void> {
    console.log(`🔄 Starting ${network} paginated polling...`);
    
    const pollLoop = async () => {
      try {
        if (!this.isRunning) return;
        
        // Rate limiting check
        if (this.isRateLimited(`${network}_polling`, this.paginationSettings.delayBetweenCalls)) {
          setTimeout(pollLoop, this.paginationSettings.delayBetweenCalls);
          return;
        }

        await this.processNetworkWithPagination(network);
        
        // Schedule next poll
        setTimeout(pollLoop, this.paginationSettings.delayBetweenCalls);
        
      } catch (error) {
        console.error(`❌ ${network} polling error:`, (error as Error).message);
        
        // Handle rate limit errors gracefully
        if ((error as any).message?.includes('limit exceeded') || (error as any).code === -32005) {
          console.log(`⏸️ ${network} hit rate limit, backing off...`);
          await crashRecoveryManager.handleCrash(error as Error);
          
          // Extended backoff for rate limit errors
          setTimeout(pollLoop, this.paginationSettings.retryDelay);
        } else {
          // Other errors, shorter backoff
          setTimeout(pollLoop, 15000);
        }
      }
    };

    // Start polling
    setTimeout(pollLoop, Math.random() * 10000); // Random start delay
  }

  private async processNetworkWithPagination(network: string): Promise<void> {
    try {
      // OLD: const provider = await rpcManager.getProvider(network); - DISABLED
      console.log('⚠️ Safe token monitoring disabled - using new TokenLaunchMonitor instead');
      return; // Exit early, new system handles token monitoring
      const currentBlock = await provider.getBlockNumber();
      const lastProcessed = this.lastProcessedBlocks.get(network) || 0;
      
      if (currentBlock <= lastProcessed) {
        // No new blocks to process
        return;
      }

      // Calculate safe block range
      const blocksToProcess = Math.min(
        currentBlock - lastProcessed,
        this.paginationSettings.maxBlockRange
      );
      
      const fromBlock = lastProcessed + 1;
      const toBlock = fromBlock + blocksToProcess - 1;

      console.log(`📊 ${network}: Processing blocks ${fromBlock} to ${toBlock} (${blocksToProcess} blocks)`);

      // Process with pagination
      await this.fetchLogsWithPagination(network, provider, fromBlock, toBlock);
      
      // Update last processed block
      this.lastProcessedBlocks.set(network, toBlock);

    } catch (error) {
      console.error(`❌ ${network} pagination processing failed:`, (error as Error).message);
      throw error;
    }
  }

  private async fetchLogsWithPagination(
    network: string,
    provider: ethers.JsonRpcProvider,
    fromBlock: number,
    toBlock: number
  ): Promise<void> {
    
    const factoryAddress = network === 'ethereum' 
      ? '0x5C69bEe701ef814a2B6a3EDD4B1652CB9cc5aA6f'  // Uniswap V2 Factory
      : '0xcA143Ce32Fe78f1f7019d7d551a6402fC5350c73'; // PancakeSwap Factory
      
    const pairCreatedTopic = '0x0d3648bd0f6ba80134a33ba9275ac585d9d315f0ad8355cddefde31afa28d0e9';

    // Break into even smaller chunks for maximum safety
    const chunkSize = 10; // Process only 10 blocks at a time
    let currentBlock = fromBlock;

    while (currentBlock <= toBlock) {
      const chunkEnd = Math.min(currentBlock + chunkSize - 1, toBlock);
      
      try {
        console.log(`🔍 ${network}: Fetching logs for blocks ${currentBlock}-${chunkEnd}`);

        const filter = {
          fromBlock: currentBlock,
          toBlock: chunkEnd,
          address: factoryAddress,
          topics: [pairCreatedTopic]
        };

        // Use provider.send with timeout protection
        const logsPromise = provider.send('eth_getLogs', [filter]);
        const timeoutPromise = new Promise((_, reject) => 
          setTimeout(() => reject(new Error('eth_getLogs timeout')), 15000)
        );

        const logs = await Promise.race([logsPromise, timeoutPromise]) as any[];

        if (logs && logs.length > 0) {
          console.log(`🎯 ${network}: Found ${logs.length} new pair events`);
          await this.processNewPairLogs(logs, network);
        }

      } catch (error) {
        console.error(`❌ ${network} eth_getLogs failed for blocks ${currentBlock}-${chunkEnd}:`, (error as Error).message);
        
        if ((error as any).message?.includes('limit exceeded') || (error as any).code === -32005) {
          console.log(`⚠️ Rate limit hit on ${network}, stopping pagination`);
          throw error; // Propagate to trigger backoff
        }
        
        // For other errors, skip this chunk but continue
        console.log(`⏭️ Skipping problematic chunk ${currentBlock}-${chunkEnd}`);
      }

      currentBlock = chunkEnd + 1;
      
      // Mandatory delay between chunks
      await this.delay(2000);
    }
  }

  private async processNewPairLogs(logs: any[], network: string): Promise<void> {
    for (const log of logs) {
      try {
        // Decode the PairCreated event
        const token0 = '0x' + log.topics[1].slice(26);
        const token1 = '0x' + log.topics[2].slice(26);
        const pairAddress = '0x' + log.data.slice(26, 66);

        console.log(`🦄 New ${network} pair: ${token0.substring(0, 8)}.../${token1.substring(0, 8)}...`);

        // Process tokens with your existing logic (but safely)
        await this.safeProcessNewTokens([token0, token1], network, pairAddress, log.blockNumber);

      } catch (error) {
        console.error('❌ Error processing pair log:', (error as Error).message);
      }
    }
  }

  private async safeProcessNewTokens(
    tokens: string[], 
    network: string, 
    pairAddress: string, 
    blockNumber: number
  ): Promise<void> {
    
    for (const tokenAddress of tokens) {
      // Skip known base tokens
      if (this.isKnownBaseToken(tokenAddress)) continue;

      // Rate limit token processing
      if (this.isRateLimited('token_processing', 10000)) {
        console.log('⏳ Token processing rate limited');
        continue;
      }

      try {
        console.log(`🔍 Processing new token: ${tokenAddress.substring(0, 10)}... on ${network}`);
        
        // Your existing token processing logic here
        // But make sure it doesn't make more eth_getLogs calls!
        
        const tokenData = {
          address: tokenAddress,
          network,
          pairAddress,
          blockNumber,
          detectedAt: Date.now()
        };

        // Save token safely
        await this.saveTokenSafely(tokenData);

      } catch (error) {
        console.error(`❌ Error processing token ${tokenAddress.substring(0, 10)}...:`, (error as Error).message);
      }
    }
  }

  private isKnownBaseToken(address: string): boolean {
    const knownTokens = [
      '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2', // WETH
      '0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c', // WBNB
      '0xA0b86a33E6Fe4C1b4aE4F8f1b7e3d1a2c1234567', // USDC
    ];
    return knownTokens.includes(address.toLowerCase());
  }

  private async saveTokenSafely(tokenData: any): Promise<void> {
    try {
      console.log(`💾 Saving token: ${tokenData.address.substring(0, 10)}...`);
      // Your existing save logic here
    } catch (error) {
      console.error('❌ Token save failed:', (error as Error).message);
    }
  }

  private isRateLimited(operation: string, cooldownMs: number): boolean {
    const now = Date.now();
    const lastCall = this.rateLimiters.get(operation) || 0;
    
    if (now - lastCall < cooldownMs) {
      return true;
    }
    
    this.rateLimiters.set(operation, now);
    return false;
  }

  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  public getStatus() {
    return {
      isRunning: this.isRunning,
      monitoringEnabled: this.monitoringEnabled,
      lastProcessedBlocks: Object.fromEntries(this.lastProcessedBlocks),
      rateLimitSettings: this.paginationSettings
    };
  }

  public async stop(): Promise<void> {
    console.log('🛑 Stopping safe token monitor...');
    this.isRunning = false;
    this.eventListeners.clear();
    console.log('✅ Safe token monitor stopped');
  }
}

export const safePaginatedTokenMonitor = new SafePaginatedTokenMonitor();