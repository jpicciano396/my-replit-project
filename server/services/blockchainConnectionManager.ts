// services/blockchainConnectionManager.ts - ROBUST RPC CONNECTION MANAGER
import { ethers } from 'ethers';

export class BlockchainConnectionManager {
  private providers: Map<string, ethers.JsonRpcProvider> = new Map();
  private connectionHealth: Map<string, boolean> = new Map();
  private lastHealthCheck: Map<string, number> = new Map();
  
  // Multiple RPC endpoints for redundancy
  private rpcEndpoints = {
    ethereum: [
      'https://eth-mainnet.public.blastapi.io',
      'https://rpc.flashbots.net/',
      'https://eth.llamarpc.com', 
      'https://rpc.ankr.com/eth',
      'https://ethereum.publicnode.com',
      'https://eth-mainnet.nodereal.io/v1/1659dfb40aa24bbb8153a677b98064d7'
    ],
    bsc: [
      'https://bsc-dataseed.binance.org/',
      'https://bsc-dataseed1.defibit.io/',
      'https://rpc.ankr.com/bsc',
      'https://bsc.public-node.com',
      'https://bsc-mainnet.nodereal.io/v1/64a9df0874fb4a93b9d0a3849de012d3'
    ]
  };

  async initialize(): Promise<void> {
    console.log('🚀 Initializing blockchain connections...');
    
    try {
      // Initialize both networks in parallel
      const [ethSuccess, bscSuccess] = await Promise.allSettled([
        this.initializeNetwork('ethereum'),
        this.initializeNetwork('bsc')
      ]);

      let successCount = 0;
      
      if (ethSuccess.status === 'fulfilled') {
        console.log('✅ Ethereum blockchain: CONNECTED');
        successCount++;
      } else {
        console.error('❌ Ethereum blockchain: FAILED -', ethSuccess.reason.message);
      }

      if (bscSuccess.status === 'fulfilled') {
        console.log('✅ BSC blockchain: CONNECTED');
        successCount++;
      } else {
        console.error('❌ BSC blockchain: FAILED -', bscSuccess.reason.message);
      }

      if (successCount === 0) {
        throw new Error('🚨 CRITICAL: No blockchain networks available - cannot monitor for new tokens');
      }

      console.log(`🎯 Blockchain initialization complete: ${successCount}/2 networks ready`);
      
    } catch (error) {
      console.error('💥 FATAL: Blockchain initialization failed:', (error as Error).message);
      throw error;
    }
  }

  private async initializeNetwork(network: string): Promise<void> {
    const endpoints = this.rpcEndpoints[network as keyof typeof this.rpcEndpoints];
    
    for (let i = 0; i < endpoints.length; i++) {
      const endpoint = endpoints[i];
      
      try {
        console.log(`🔄 Testing ${network} endpoint ${i + 1}/${endpoints.length}...`);
        
        const provider = await this.createAndTestProvider(endpoint, network);
        
        if (provider) {
          this.providers.set(network, provider);
          this.connectionHealth.set(network, true);
          this.lastHealthCheck.set(network, Date.now());
          
          console.log(`✅ ${network} connected via endpoint ${i + 1}`);
          return;
        }
        
      } catch (error) {
        console.warn(`⚠️ ${network} endpoint ${i + 1} failed: ${(error as Error).message}`);
        continue;
      }
    }
    
    throw new Error(`❌ All ${network} RPC endpoints failed`);
  }

  private async createAndTestProvider(endpoint: string, network: string): Promise<ethers.JsonRpcProvider | null> {
    try {
      // Create provider with explicit network configuration
      const networkConfig = {
        name: network,
        chainId: network === 'ethereum' ? 1 : 56
      };
      
      const provider = new ethers.JsonRpcProvider(endpoint, networkConfig);
      
      // Test with timeout
      const testPromise = Promise.all([
        provider.getNetwork(),
        provider.getBlockNumber()
      ]);
      
      const timeoutPromise = new Promise((_, reject) => 
        setTimeout(() => reject(new Error('Connection timeout after 15 seconds')), 15000)
      );
      
      const [networkInfo, blockNumber] = await Promise.race([
        testPromise,
        timeoutPromise
      ]) as [any, number];
      
      // Verify network
      const expectedChainId = BigInt(network === 'ethereum' ? 1 : 56);
      if (networkInfo.chainId !== expectedChainId) {
        throw new Error(`Wrong network: expected ${expectedChainId}, got ${networkInfo.chainId}`);
      }
      
      console.log(`🔍 ${network} test: Block ${blockNumber}, Chain ${networkInfo.chainId}`);
      return provider;
      
    } catch (error) {
      console.warn(`Provider test failed: ${(error as Error).message}`);
      return null;
    }
  }

  async getProvider(network: string): Promise<ethers.JsonRpcProvider> {
    const provider = this.providers.get(network);
    
    if (!provider) {
      throw new Error(`No ${network} provider available - run initialize() first`);
    }
    
    // Quick health check if needed
    const lastCheck = this.lastHealthCheck.get(network) || 0;
    if (Date.now() - lastCheck > 300000) { // 5 minutes
      try {
        await provider.getBlockNumber();
        this.connectionHealth.set(network, true);
        this.lastHealthCheck.set(network, Date.now());
      } catch (error) {
        console.warn(`❌ ${network} provider health check failed: ${(error as Error).message}`);
        this.connectionHealth.set(network, false);
        
        // Try to reinitialize this network
        await this.initializeNetwork(network);
        return this.providers.get(network)!;
      }
    }
    
    return provider;
  }

  async performHealthCheck(): Promise<{ [network: string]: boolean }> {
    const results: { [network: string]: boolean } = {};
    
    for (const [network, provider] of Array.from(this.providers.entries())) {
      try {
        await provider.getBlockNumber();
        results[network] = true;
        this.connectionHealth.set(network, true);
      } catch (error) {
        console.warn(`❌ Health check failed for ${network}: ${(error as Error).message}`);
        results[network] = false;
        this.connectionHealth.set(network, false);
      }
    }
    
    return results;
  }

  getConnectionStatus() {
    return {
      connectedNetworks: Array.from(this.providers.keys()),
      health: Object.fromEntries(this.connectionHealth),
      lastHealthCheck: Object.fromEntries(
        Array.from(this.lastHealthCheck.entries()).map(([k, v]) => [k, new Date(v).toISOString()])
      )
    };
  }

  // Legacy compatibility methods
  getWorkingProvider(network: string): Promise<ethers.JsonRpcProvider> {
    return this.getProvider(network);
  }

  initializeAllConnections(): Promise<void> {
    return this.initialize();
  }

  getConnectionStats() {
    return this.getConnectionStatus();
  }

  isReady(): boolean {
    return this.providers.size > 0;
  }

  getStatus(): any {
    return {
      initialized: this.isReady(),
      networksAvailable: Array.from(this.providers.keys()),
      providerCount: this.providers.size
    };
  }

  isProviderAvailable(network: string): boolean {
    return this.providers.has(network);
  }

  shutdown(): void {
    this.providers.clear();
    this.connectionHealth.clear();
    this.lastHealthCheck.clear();
    console.log('🔌 All blockchain connections shut down');
  }
}

export const blockchainConnectionManager = new BlockchainConnectionManager();