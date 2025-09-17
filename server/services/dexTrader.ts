import { EventEmitter } from 'events';
import { ethers } from 'ethers';

export interface SwapParams {
  tokenIn: string;
  tokenOut: string;
  amountIn: string;
  amountOutMin: string;
  slippageTolerance: number;
  deadline: number;
}

export interface SwapResult {
  txHash: string;
  amountIn: string;
  amountOut: string;
  gasUsed: string;
  effectiveGasPrice: string;
  status: 'pending' | 'confirmed' | 'failed';
}

export class DEXTrader extends EventEmitter {
  private providers: Map<string, ethers.JsonRpcProvider> = new Map();
  private wallets: Map<string, ethers.Wallet> = new Map();
  
  // DEX Router ABIs (simplified for swaps)
  private readonly UNISWAP_V2_ROUTER_ABI = [
    'function swapExactETHForTokens(uint amountOutMin, address[] calldata path, address to, uint deadline) external payable returns (uint[] memory amounts)',
    'function swapExactTokensForETH(uint amountIn, uint amountOutMin, address[] calldata path, address to, uint deadline) external returns (uint[] memory amounts)',
    'function getAmountsOut(uint amountIn, address[] calldata path) external view returns (uint[] memory amounts)',
    'function WETH() external pure returns (address)'
  ];

  private readonly ERC20_ABI = [
    'function approve(address spender, uint256 amount) external returns (bool)',
    'function balanceOf(address owner) external view returns (uint256)',
    'function allowance(address owner, address spender) external view returns (uint256)'
  ];

  // Router addresses
  private readonly ROUTERS = {
    ethereum: {
      uniswapV2: '0x7a250d5630B4cF539739dF2C5dAcb4c659F2488D',
      uniswapV3: '0xE592427A0AEce92De3Edee1F18E0157C05861564'
    },
    bsc: {
      pancakeSwap: '0x10ED43C718714eb63d5aA57B78B54704E256024E'
    }
  };

  // WETH/WBNB addresses
  private readonly WETH = {
    ethereum: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2',
    bsc: '0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c'
  };

  constructor() {
    super();
    this.initializeProviders();
  }

  private initializeProviders(): void {
    // Initialize blockchain providers with multiple RPC endpoints for reliability
    this.providers.set('ethereum', new ethers.JsonRpcProvider('https://cloudflare-eth.com'));
    this.providers.set('bsc', new ethers.JsonRpcProvider('https://bsc-dataseed.binance.org/'));
  }

  async addWallet(userId: string, privateKey: string, network: 'ethereum' | 'bsc'): Promise<void> {
    try {
      const provider = this.providers.get(network);
      if (!provider) {
        throw new Error(`Provider for ${network} not found`);
      }

      const wallet = new ethers.Wallet(privateKey, provider);
      this.wallets.set(`${userId}-${network}`, wallet);
      
      console.log(`[DEX TRADER] Institutional wallet configured: ${userId} on ${network} | Address: ${wallet.address}`);
    } catch (error) {
      console.error(`[DEX TRADER] Wallet configuration failed for ${userId}:`, error);
      throw error;
    }
  }

  async executeSwap(
    userId: string,
    network: 'ethereum' | 'bsc',
    tokenAddress: string,
    amountETH: string,
    slippage: number = 2.5,
    isReverseSwap: boolean = false
  ): Promise<SwapResult> {
    const walletKey = `${userId}-${network}`;
    const wallet = this.wallets.get(walletKey);
    
    if (!wallet) {
      throw new Error(`Wallet not found for user ${userId} on ${network}`);
    }

    try {
      const routerAddress = network === 'ethereum' 
        ? this.ROUTERS.ethereum.uniswapV2 
        : this.ROUTERS.bsc.pancakeSwap;
      
      const router = new ethers.Contract(routerAddress, this.UNISWAP_V2_ROUTER_ABI, wallet);
      const wethAddress = this.WETH[network];
      
      if (isReverseSwap) {
        // Sell tokens for ETH/BNB
        return await this.executeSellSwap(router, wallet, tokenAddress, wethAddress, amountETH, slippage);
      } else {
        // Buy tokens with ETH/BNB
        return await this.executeBuySwap(router, wallet, tokenAddress, wethAddress, amountETH, slippage);
      }
    } catch (error) {
      console.error(`Swap execution failed for user ${userId}:`, error);
      throw error;
    }
  }

  private async executeBuySwap(
    router: ethers.Contract,
    wallet: ethers.Wallet,
    tokenAddress: string,
    wethAddress: string,
    amountETH: string,
    slippage: number
  ): Promise<SwapResult> {
    const amountIn = ethers.parseEther(amountETH);
    const path = [wethAddress, tokenAddress];
    const deadline = Math.floor(Date.now() / 1000) + 300; // 5 minutes
    
    // Get expected amount out
    const amountsOut = await router.getAmountsOut(amountIn, path);
    const amountOutMin = amountsOut[1] * BigInt(Math.floor((100 - slippage) * 100)) / BigInt(10000);
    
    console.log(`🚀 Executing BUY swap: ${amountETH} ETH for ${tokenAddress}`);
    console.log(`Expected tokens: ${ethers.formatUnits(amountsOut[1], 18)}`);
    console.log(`Min tokens (${slippage}% slippage): ${ethers.formatUnits(amountOutMin, 18)}`);
    
    // Execute the swap with high gas limit for speed
    const tx = await router.swapExactETHForTokens(
      amountOutMin,
      path,
      wallet.address,
      deadline,
      {
        value: amountIn,
        gasLimit: 300000, // High gas limit for speed
        gasPrice: ethers.parseUnits('50', 'gwei') // High gas price for priority
      }
    );

    console.log(`✅ Buy transaction submitted: ${tx.hash}`);
    
    // Wait for confirmation
    const receipt = await tx.wait();
    
    return {
      txHash: tx.hash,
      amountIn: amountETH,
      amountOut: ethers.formatUnits(amountsOut[1], 18),
      gasUsed: receipt.gasUsed.toString(),
      effectiveGasPrice: receipt.effectiveGasPrice.toString(),
      status: receipt.status === 1 ? 'confirmed' : 'failed'
    };
  }

  private async executeSellSwap(
    router: ethers.Contract,
    wallet: ethers.Wallet,
    tokenAddress: string,
    wethAddress: string,
    tokenAmount: string,
    slippage: number
  ): Promise<SwapResult> {
    const tokenContract = new ethers.Contract(tokenAddress, this.ERC20_ABI, wallet);
    const amountIn = ethers.parseUnits(tokenAmount, 18);
    const path = [tokenAddress, wethAddress];
    const deadline = Math.floor(Date.now() / 1000) + 300; // 5 minutes
    
    // Check and approve tokens if needed
    const allowance = await tokenContract.allowance(wallet.address, router.target);
    if (allowance < amountIn) {
      console.log('🔄 Approving tokens for swap...');
      const approveTx = await tokenContract.approve(router.target, amountIn, {
        gasLimit: 100000,
        gasPrice: ethers.parseUnits('50', 'gwei')
      });
      await approveTx.wait();
      console.log('✅ Token approval confirmed');
    }
    
    // Get expected amount out
    const amountsOut = await router.getAmountsOut(amountIn, path);
    const amountOutMin = amountsOut[1] * BigInt(Math.floor((100 - slippage) * 100)) / BigInt(10000);
    
    console.log(`🚀 Executing SELL swap: ${tokenAmount} tokens for ETH`);
    console.log(`Expected ETH: ${ethers.formatEther(amountsOut[1])}`);
    console.log(`Min ETH (${slippage}% slippage): ${ethers.formatEther(amountOutMin)}`);
    
    // Execute the swap
    const tx = await router.swapExactTokensForETH(
      amountIn,
      amountOutMin,
      path,
      wallet.address,
      deadline,
      {
        gasLimit: 300000,
        gasPrice: ethers.parseUnits('50', 'gwei')
      }
    );

    console.log(`✅ Sell transaction submitted: ${tx.hash}`);
    
    // Wait for confirmation
    const receipt = await tx.wait();
    
    return {
      txHash: tx.hash,
      amountIn: tokenAmount,
      amountOut: ethers.formatEther(amountsOut[1]),
      gasUsed: receipt.gasUsed.toString(),
      effectiveGasPrice: receipt.effectiveGasPrice.toString(),
      status: receipt.status === 1 ? 'confirmed' : 'failed'
    };
  }

  async getTokenBalance(userId: string, network: 'ethereum' | 'bsc', tokenAddress: string): Promise<string> {
    const walletKey = `${userId}-${network}`;
    const wallet = this.wallets.get(walletKey);
    
    if (!wallet) {
      throw new Error(`Wallet not found for user ${userId} on ${network}`);
    }

    const tokenContract = new ethers.Contract(tokenAddress, this.ERC20_ABI, wallet);
    const balance = await tokenContract.balanceOf(wallet.address);
    
    return ethers.formatUnits(balance, 18);
  }

  async getETHBalance(userId: string, network: 'ethereum' | 'bsc'): Promise<string> {
    const walletKey = `${userId}-${network}`;
    const wallet = this.wallets.get(walletKey);
    
    if (!wallet) {
      throw new Error(`Wallet not found for user ${userId} on ${network}`);
    }

    const balance = await wallet.provider.getBalance(wallet.address);
    return ethers.formatEther(balance);
  }

  async estimateGas(
    userId: string,
    network: 'ethereum' | 'bsc',
    tokenAddress: string,
    amountETH: string
  ): Promise<{ gasLimit: string; gasPrice: string; estimatedFee: string }> {
    const walletKey = `${userId}-${network}`;
    const wallet = this.wallets.get(walletKey);
    
    if (!wallet) {
      throw new Error(`Wallet not found for user ${userId} on ${network}`);
    }

    try {
      const routerAddress = network === 'ethereum' 
        ? this.ROUTERS.ethereum.uniswapV2 
        : this.ROUTERS.bsc.pancakeSwap;
      
      const router = new ethers.Contract(routerAddress, this.UNISWAP_V2_ROUTER_ABI, wallet);
      const wethAddress = this.WETH[network];
      const amountIn = ethers.parseEther(amountETH);
      const path = [wethAddress, tokenAddress];
      const deadline = Math.floor(Date.now() / 1000) + 300;
      
      const amountsOut = await router.getAmountsOut(amountIn, path);
      const amountOutMin = amountsOut[1] * BigInt(9750) / BigInt(10000); // 2.5% slippage
      
      const gasLimit = await router.swapExactETHForTokens.estimateGas(
        amountOutMin,
        path,
        wallet.address,
        deadline,
        { value: amountIn }
      );
      
      const gasPrice = await wallet.provider.getFeeData();
      const estimatedFee = gasLimit * (gasPrice.gasPrice || BigInt(0));
      
      return {
        gasLimit: gasLimit.toString(),
        gasPrice: (gasPrice.gasPrice || BigInt(0)).toString(),
        estimatedFee: ethers.formatEther(estimatedFee)
      };
    } catch (error) {
      console.error('Gas estimation failed:', error);
      // Return fallback estimates
      return {
        gasLimit: '300000',
        gasPrice: ethers.parseUnits('30', 'gwei').toString(),
        estimatedFee: '0.009' // ~$30 at current ETH prices
      };
    }
  }
}

export const dexTrader = new DEXTrader();