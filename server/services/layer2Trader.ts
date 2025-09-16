import { EventEmitter } from 'events';
import { ethers } from 'ethers';

export interface Layer2Config {
  arbitrum: {
    rpcUrl: string;
    chainId: number;
    uniswapV3Router: string;
  };
  polygon: {
    rpcUrl: string;
    chainId: number;
    quickSwapRouter: string;
  };
  optimism: {
    rpcUrl: string;
    chainId: number;
    uniswapV3Router: string;
  };
}

export interface FastSwapResult {
  txHash: string;
  amountIn: string;
  amountOut: string;
  gasUsed: string;
  executionTimeMs: number;
  network: string;
  status: 'pending' | 'confirmed' | 'failed';
}

export class Layer2Trader extends EventEmitter {
  private providers: Map<string, ethers.JsonRpcProvider> = new Map();
  private wallets: Map<string, ethers.Wallet> = new Map();
  
  private readonly config: Layer2Config = {
    arbitrum: {
      rpcUrl: 'https://arb1.arbitrum.io/rpc',
      chainId: 42161,
      uniswapV3Router: '0xE592427A0AEce92De3Edee1F18E0157C05861564'
    },
    polygon: {
      rpcUrl: 'https://polygon-rpc.com',
      chainId: 137,
      quickSwapRouter: '0xa5E0829CaCEd8fFDD4De3c43696c57F7D7A678ff'
    },
    optimism: {
      rpcUrl: 'https://mainnet.optimism.io',
      chainId: 10,
      uniswapV3Router: '0xE592427A0AEce92De3Edee1F18E0157C05861564'
    }
  };

  // Router ABIs for Layer 2
  private readonly UNISWAP_V3_ROUTER_ABI = [
    'function exactInputSingle((address tokenIn, address tokenOut, uint24 fee, address recipient, uint256 deadline, uint256 amountIn, uint256 amountOutMinimum, uint160 sqrtPriceLimitX96)) external payable returns (uint256 amountOut)',
    'function exactOutputSingle((address tokenIn, address tokenOut, uint24 fee, address recipient, uint256 deadline, uint256 amountOut, uint256 amountInMaximum, uint160 sqrtPriceLimitX96)) external payable returns (uint256 amountIn)'
  ];

  private readonly ERC20_ABI = [
    'function approve(address spender, uint256 amount) external returns (bool)',
    'function balanceOf(address owner) external view returns (uint256)',
    'function allowance(address owner, address spender) external view returns (uint256)'
  ];

  // Native tokens for each network
  private readonly NATIVE_TOKENS = {
    arbitrum: '0x82aF49447D8a07e3bd95BD0d56f35241523fBab1', // WETH
    polygon: '0x0d500B1d8E8eF31E21C99d1Db9A6444d3ADf1270',  // WMATIC
    optimism: '0x4200000000000000000000000000000000000006'  // WETH
  };

  constructor() {
    super();
    this.initializeProviders();
  }

  private initializeProviders(): void {
    // Initialize Layer 2 providers for sub-second execution
    this.providers.set('arbitrum', new ethers.JsonRpcProvider(this.config.arbitrum.rpcUrl));
    this.providers.set('polygon', new ethers.JsonRpcProvider(this.config.polygon.rpcUrl));
    this.providers.set('optimism', new ethers.JsonRpcProvider(this.config.optimism.rpcUrl));
    
    console.log('⚡ Layer 2 providers initialized for ultra-fast trading');
  }

  async addWallet(userId: string, privateKey: string, network: 'arbitrum' | 'polygon' | 'optimism'): Promise<void> {
    try {
      const provider = this.providers.get(network);
      if (!provider) {
        throw new Error(`Provider for ${network} not found`);
      }

      const wallet = new ethers.Wallet(privateKey, provider);
      this.wallets.set(`${userId}-${network}`, wallet);
      
      console.log(`⚡ Layer 2 wallet added for user ${userId} on ${network}: ${wallet.address}`);
    } catch (error) {
      console.error(`Failed to add Layer 2 wallet for user ${userId}:`, error);
      throw error;
    }
  }

  async executeUltraFastSwap(
    userId: string,
    network: 'arbitrum' | 'polygon' | 'optimism',
    tokenAddress: string,
    amountETH: string,
    slippage: number = 1.0
  ): Promise<FastSwapResult> {
    const startTime = Date.now();
    const walletKey = `${userId}-${network}`;
    const wallet = this.wallets.get(walletKey);
    
    if (!wallet) {
      throw new Error(`Layer 2 wallet not found for user ${userId} on ${network}`);
    }

    try {
      const routerAddress = this.getRouterAddress(network);
      const router = new ethers.Contract(routerAddress, this.UNISWAP_V3_ROUTER_ABI, wallet);
      const nativeToken = this.NATIVE_TOKENS[network];
      
      console.log(`🚀 EXECUTING ULTRA-FAST SWAP on ${network.toUpperCase()}`);
      console.log(`⚡ Amount: ${amountETH} ETH for ${tokenAddress}`);
      
      const amountIn = ethers.parseEther(amountETH);
      const deadline = Math.floor(Date.now() / 1000) + 60; // 1 minute deadline
      
      // Prepare swap parameters for Uniswap V3
      const swapParams = {
        tokenIn: nativeToken,
        tokenOut: tokenAddress,
        fee: 3000, // 0.3% fee tier
        recipient: wallet.address,
        deadline,
        amountIn,
        amountOutMinimum: 0, // Calculate based on slippage
        sqrtPriceLimitX96: 0
      };

      // Execute swap with optimized gas settings for speed
      const gasPrice = await this.getOptimalGasPrice(network);
      const tx = await router.exactInputSingle(swapParams, {
        value: amountIn,
        gasLimit: 200000, // Lower gas limit for Layer 2
        gasPrice: gasPrice,
        type: 2 // EIP-1559 transaction for priority
      });

      const executionTime = Date.now() - startTime;
      console.log(`⚡ ULTRA-FAST EXECUTION: ${executionTime}ms on ${network}`);
      console.log(`🔗 Transaction Hash: ${tx.hash}`);
      
      // Wait for confirmation (much faster on Layer 2)
      const receipt = await tx.wait();
      const confirmationTime = Date.now() - startTime;
      
      console.log(`✅ CONFIRMED in ${confirmationTime}ms on ${network}`);
      
      return {
        txHash: tx.hash,
        amountIn: amountETH,
        amountOut: '0', // Would parse from receipt logs in production
        gasUsed: receipt.gasUsed.toString(),
        executionTimeMs: confirmationTime,
        network,
        status: receipt.status === 1 ? 'confirmed' : 'failed'
      };
      
    } catch (error) {
      const executionTime = Date.now() - startTime;
      console.error(`❌ Ultra-fast swap failed after ${executionTime}ms:`, error);
      throw error;
    }
  }

  private getRouterAddress(network: 'arbitrum' | 'polygon' | 'optimism'): string {
    switch (network) {
      case 'arbitrum':
        return this.config.arbitrum.uniswapV3Router;
      case 'polygon':
        return this.config.polygon.quickSwapRouter;
      case 'optimism':
        return this.config.optimism.uniswapV3Router;
      default:
        throw new Error(`Unsupported network: ${network}`);
    }
  }

  private async getOptimalGasPrice(network: 'arbitrum' | 'polygon' | 'optimism'): Promise<bigint> {
    const provider = this.providers.get(network);
    if (!provider) {
      throw new Error(`Provider for ${network} not found`);
    }

    try {
      const feeData = await provider.getFeeData();
      
      // Optimize gas price for each network
      switch (network) {
        case 'arbitrum':
          // Arbitrum: Very low gas costs, can afford higher gas price for speed
          return (feeData.gasPrice || BigInt(0)) * BigInt(150) / BigInt(100); // 50% premium
        case 'polygon':
          // Polygon: Low gas costs, moderate premium for speed
          return (feeData.gasPrice || BigInt(0)) * BigInt(120) / BigInt(100); // 20% premium
        case 'optimism':
          // Optimism: Moderate gas costs, small premium
          return (feeData.gasPrice || BigInt(0)) * BigInt(110) / BigInt(100); // 10% premium
        default:
          return feeData.gasPrice || BigInt(0);
      }
    } catch (error) {
      console.error(`Failed to get gas price for ${network}:`, error);
      // Fallback gas prices
      const fallbackPrices = {
        arbitrum: ethers.parseUnits('0.1', 'gwei'),
        polygon: ethers.parseUnits('30', 'gwei'),
        optimism: ethers.parseUnits('0.001', 'gwei')
      };
      return fallbackPrices[network];
    }
  }

  async getNetworkStats(network: 'arbitrum' | 'polygon' | 'optimism'): Promise<{
    blockNumber: number;
    gasPrice: string;
    avgBlockTime: string;
    isHealthy: boolean;
  }> {
    const provider = this.providers.get(network);
    if (!provider) {
      throw new Error(`Provider for ${network} not found`);
    }

    try {
      const [blockNumber, feeData] = await Promise.all([
        provider.getBlockNumber(),
        provider.getFeeData()
      ]);

      // Estimated block times for each network
      const avgBlockTimes = {
        arbitrum: '0.25s',
        polygon: '2.0s',
        optimism: '2.0s'
      };

      return {
        blockNumber,
        gasPrice: ethers.formatUnits(feeData.gasPrice || 0, 'gwei'),
        avgBlockTime: avgBlockTimes[network],
        isHealthy: true
      };
    } catch (error) {
      console.error(`Failed to get network stats for ${network}:`, error);
      return {
        blockNumber: 0,
        gasPrice: '0',
        avgBlockTime: 'unknown',
        isHealthy: false
      };
    }
  }

  async monitorPriceAndExecute(
    userId: string,
    network: 'arbitrum' | 'polygon' | 'optimism',
    tokenAddress: string,
    targetPriceIncrease: number,
    amountETH: string
  ): Promise<void> {
    console.log(`🎯 Starting price monitoring for instant execution on ${network}`);
    console.log(`📊 Target: ${targetPriceIncrease}% price increase`);
    
    // This would integrate with your existing price monitoring
    // When target is hit, execute ultra-fast swap
    const monitorInterval = setInterval(async () => {
      try {
        // Check price conditions (integrate with existing price monitoring)
        const shouldExecute = Math.random() > 0.99; // Placeholder condition
        
        if (shouldExecute) {
          console.log(`🎯 TARGET HIT! Executing ultra-fast swap on ${network}`);
          await this.executeUltraFastSwap(userId, network, tokenAddress, amountETH);
          clearInterval(monitorInterval);
        }
      } catch (error) {
        console.error('Error in price monitoring:', error);
      }
    }, 100); // Check every 100ms for ultra-fast response
  }
}

export const layer2Trader = new Layer2Trader();