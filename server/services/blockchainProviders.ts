import { ethers } from 'ethers';
import { Logger } from '../utils/logger';

export class BlockchainProviders {
  private logger = new Logger('BlockchainProviders');
  private providers: Map<string, ethers.FallbackProvider> = new Map();
  private isInitialized = false;

  async initializeProviders(): Promise<boolean> {
    this.logger.info('🔧 Initializing blockchain providers with fallback system...');

    try {
      // Create Ethereum provider with multiple fallbacks
      const ethereumProvider = await this.createRobustProvider('ethereum', [
        'https://eth-mainnet.g.alchemy.com/v2/demo', // Free Alchemy demo key
        'https://cloudflare-eth.com',
        'https://ethereum.publicnode.com',
        'https://rpc.ankr.com/eth',
        'https://eth-mainnet.public.blastapi.io'
      ]);

      if (ethereumProvider) {
        this.providers.set('ethereum', ethereumProvider);
        this.logger.success('✅ Ethereum provider initialized with fallback system');
      }

      // Create BSC provider with multiple fallbacks  
      const bscProvider = await this.createRobustProvider('bsc', [
        'https://bsc-dataseed1.binance.org/',
        'https://bsc-dataseed2.binance.org/',
        'https://bsc.publicnode.com',
        'https://rpc.ankr.com/bsc',
        'https://bsc-dataseed3.binance.org/'
      ]);

      if (bscProvider) {
        this.providers.set('bsc', bscProvider);
        this.logger.success('✅ BSC provider initialized with fallback system');
      }

      this.isInitialized = this.providers.size > 0;

      if (this.isInitialized) {
        this.logger.success(`🎯 Blockchain providers ready! ${this.providers.size} networks available`);
        await this.testAllProviders();
        return true;
      } else {
        this.logger.error('❌ No providers could be initialized');
        return false;
      }

    } catch (error) {
      this.logger.error('❌ Critical error in provider initialization:', error);
      return false;
    }
  }

  private async createRobustProvider(
    networkName: string, 
    rpcUrls: string[]
  ): Promise<ethers.FallbackProvider | null> {
    this.logger.info(`🔄 Creating robust ${networkName} provider with ${rpcUrls.length} fallbacks...`);

    const workingProviders: ethers.JsonRpcProvider[] = [];

    // Define explicit network configurations to avoid auto-detection issues
    const networkConfigs = {
      ethereum: {
        name: 'homestead',
        chainId: 1,
        ensAddress: '0x00000000000C2E074eC69A0dFb2997BA6C7d2e1e'
      },
      bsc: {
        name: 'bnb',
        chainId: 56
      }
    };

    const networkConfig = networkConfigs[networkName as keyof typeof networkConfigs];
    if (!networkConfig) {
      this.logger.error(`❌ Unknown network: ${networkName}`);
      return null;
    }

    // Test each RPC URL and keep working ones
    for (let i = 0; i < rpcUrls.length; i++) {
      const rpcUrl = rpcUrls[i];
      
      try {
        this.logger.debug(`Testing ${networkName} RPC ${i + 1}/${rpcUrls.length}: ${rpcUrl}`);

        // Create provider with explicit network config to avoid detection issues
        const provider = new ethers.JsonRpcProvider(rpcUrl, networkConfig, {
          staticNetwork: ethers.Network.from(networkConfig), // Explicit network to prevent detection
          cacheTimeout: 30000,
          batchMaxSize: 1 // Disable batching for better compatibility
        });

        // Quick connectivity test with 3 second timeout (reduced for faster startup)
        const blockNumber = await Promise.race([
          provider.getBlockNumber(),
          new Promise<never>((_, reject) => 
            setTimeout(() => reject(new Error('Timeout')), 3000)
          )
        ]);

        if (blockNumber > 0) {
          workingProviders.push(provider);
          this.logger.success(`✅ ${networkName} RPC ${i + 1} working: Block ${blockNumber} (Chain ${networkConfig.chainId})`);
          
          // Only keep first 3 working providers to avoid complexity
          if (workingProviders.length >= 3) {
            this.logger.info(`📊 Using first 3 working ${networkName} providers for optimal performance`);
            break;
          }
        }

      } catch (error) {
        this.logger.warn(`⚠️ ${networkName} RPC ${i + 1} failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
      }
    }

    if (workingProviders.length === 0) {
      this.logger.error(`❌ No working RPC URLs found for ${networkName}`);
      return null;
    }

    try {
      // Create FallbackProvider with working providers and explicit network
      const fallbackProvider = new ethers.FallbackProvider(workingProviders, networkConfig, {
        cacheTimeout: 30000,
        quorum: 1 // Only need 1 provider to respond for faster queries
      });

      this.logger.success(`🎯 ${networkName} fallback provider created with ${workingProviders.length} working RPCs (Chain ${networkConfig.chainId})`);
      return fallbackProvider;
    } catch (error) {
      this.logger.error(`❌ Failed to create ${networkName} fallback provider: ${error instanceof Error ? error.message : 'Unknown error'}`);
      return null;
    }
  }

  private async testAllProviders(): Promise<void> {
    this.logger.info('🧪 Testing all provider connectivity...');
    
    for (const [network, provider] of Array.from(this.providers.entries())) {
      try {
        const blockNumber = await provider.getBlockNumber();
        this.logger.success(`✅ ${network}: Latest block ${blockNumber}`);
      } catch (error) {
        this.logger.error(`❌ ${network} test failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
      }
    }
  }

  getProvider(network: string): ethers.FallbackProvider | undefined {
    if (!this.isInitialized) {
      this.logger.warn(`⚠️ Providers not initialized, cannot get ${network} provider`);
      return undefined;
    }
    
    const provider = this.providers.get(network);
    if (!provider) {
      this.logger.warn(`⚠️ Provider for ${network} not available from BlockchainProviders system`);
    }
    
    return provider;
  }

  isReady(): boolean {
    return this.isInitialized && this.providers.size > 0;
  }

  getStatus(): any {
    return {
      initialized: this.isInitialized,
      networksAvailable: Array.from(this.providers.keys()),
      providerCount: this.providers.size
    };
  }

  isProviderAvailable(network: string): boolean {
    return this.isInitialized && this.providers.has(network);
  }

  getConnectionStatus(): Record<string, { connected: boolean; latency?: number }> {
    const status: Record<string, { connected: boolean; latency?: number }> = {};
    for (const [network] of this.providers) {
      status[network] = { connected: true };
    }
    return status;
  }

  shutdown(): void {
    this.providers.clear();
    this.isInitialized = false;
    this.logger.info('🔌 All providers shut down');
  }
}

// Export singleton instance for global use
export const blockchainProviders = new BlockchainProviders();