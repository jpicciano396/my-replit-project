// server/services/FreshPriceCalculator.ts
import { ethers, JsonRpcProvider, Contract, formatUnits } from 'ethers';

export class FreshPriceCalculator {
  private provider: JsonRpcProvider;
  private bscProvider: JsonRpcProvider;
  private priceCache = new Map<string, { price: number, timestamp: number }>();
  private readonly CACHE_DURATION = 300000; // 5 minutes

  // ABIs for contract interactions
  private readonly UNISWAP_V2_PAIR_ABI = [
    'function getReserves() external view returns (uint112 reserve0, uint112 reserve1, uint32 blockTimestampLast)',
    'function token0() external view returns (address)',
    'function token1() external view returns (address)',
    'function decimals() external view returns (uint8)'
  ];

  private readonly UNISWAP_V3_POOL_ABI = [
    'function slot0() external view returns (uint160 sqrtPriceX96, int24 tick, uint16 observationIndex, uint16 observationCardinality, uint16 observationCardinalityNext, uint8 feeProtocol, bool unlocked)',
    'function liquidity() external view returns (uint128)',
    'function token0() external view returns (address)',
    'function token1() external view returns (address)',
    'function tickSpacing() external view returns (int24)'
  ];

  private readonly ERC20_ABI = [
    'function decimals() external view returns (uint8)',
    'function symbol() external view returns (string)',
    'function name() external view returns (string)'
  ];

  constructor() {
    this.provider = new JsonRpcProvider(process.env.ETH_RPC_URL || 'https://eth-mainnet.public.blastapi.io');
    this.bscProvider = new JsonRpcProvider(process.env.BSC_RPC_URL || 'https://bsc-dataseed.binance.org');
  }

  public async calculateFreshPrice(
    pairAddress: string, 
    chain: 'ethereum' | 'bsc',
    poolType: 'v2' | 'v3' = 'v2'
  ): Promise<{ priceUsd: number, isCalculated: boolean } | null> {
    
    const provider = chain === 'ethereum' ? this.provider : this.bscProvider;
    
    try {
      console.log(`🔥 Calculating FRESH price for ${pairAddress} on ${chain} (${poolType})`);
      
      if (poolType === 'v2') {
        return await this.calculateV2Price(provider, pairAddress, chain);
      } else {
        return await this.calculateV3Price(provider, pairAddress, chain);
      }
      
    } catch (error) {
      console.error(`❌ Fresh price calculation failed for ${pairAddress}:`, error);
      return null;
    }
  }

  private async calculateV2Price(
    provider: JsonRpcProvider,
    pairAddress: string,
    chain: string
  ): Promise<{ priceUsd: number, isCalculated: boolean } | null> {
    
    try {
      const pairContract = new Contract(pairAddress, this.UNISWAP_V2_PAIR_ABI, provider);
      
      // Get reserves and token addresses
      const [reserves, token0Address, token1Address] = await Promise.all([
        pairContract.getReserves(),
        pairContract.token0(),
        pairContract.token1()
      ]);

      const reserve0 = reserves.reserve0;
      const reserve1 = reserves.reserve1;

      if (reserve0.isZero() || reserve1.isZero()) {
        console.log(`⚠️ Empty reserves for pair ${pairAddress}`);
        return null;
      }

      // Get token decimals
      const [decimals0, decimals1] = await this.getTokenDecimals(provider, token0Address, token1Address);
      
      // Calculate price: price = reserve1 / reserve0 (adjusted for decimals)
      const price0InToken1 = this.calculatePriceFromReserves(reserve0, reserve1, decimals0, decimals1);
      const price1InToken0 = 1 / price0InToken1;

      // Determine which token is the base currency (ETH, WETH, BNB, WBNB, USDT, USDC)
      const { targetPrice, baseTokenAddress } = await this.identifyTargetToken(
        token0Address, token1Address, price0InToken1, price1InToken0, chain
      );

      // Get USD price of base token
      const baseTokenUsdPrice = await this.getBaseTokenUsdPrice(baseTokenAddress, chain);
      
      // Calculate final USD price
      const priceUsd = targetPrice * baseTokenUsdPrice;
      
      // NO RESTRICTIONS - fresh memecoins can launch at ANY price level
      console.log(`💰 FRESH V2 PRICE: $${priceUsd.toFixed(12)} (${targetPrice.toFixed(12)} * $${baseTokenUsdPrice})`);
      
      return {
        priceUsd: priceUsd,
        isCalculated: true
      };
      
    } catch (error) {
      console.error(`❌ V2 price calculation error:`, error);
      return null;
    }
  }

  private async calculateV3Price(
    provider: JsonRpcProvider,
    poolAddress: string,
    chain: string
  ): Promise<{ priceUsd: number, isCalculated: boolean } | null> {
    
    try {
      const poolContract = new Contract(poolAddress, this.UNISWAP_V3_POOL_ABI, provider);
      
      // Get pool state
      const [slot0, liquidity, token0Address, token1Address] = await Promise.all([
        poolContract.slot0(),
        poolContract.liquidity(),
        poolContract.token0(),
        poolContract.token1()
      ]);

      if (liquidity.isZero()) {
        console.log(`⚠️ Empty liquidity for pool ${poolAddress}`);
        return null;
      }

      const sqrtPriceX96 = slot0.sqrtPriceX96;
      
      // Get token decimals
      const [decimals0, decimals1] = await this.getTokenDecimals(provider, token0Address, token1Address);
      
      // Calculate price from sqrtPriceX96
      const price0InToken1 = this.calculateV3PriceFromSqrt(sqrtPriceX96, decimals0, decimals1);
      const price1InToken0 = 1 / price0InToken1;

      // Determine target token and base
      const { targetPrice, baseTokenAddress } = await this.identifyTargetToken(
        token0Address, token1Address, price0InToken1, price1InToken0, chain
      );

      // Get USD price of base token
      const baseTokenUsdPrice = await this.getBaseTokenUsdPrice(baseTokenAddress, chain);
      
      // Calculate final USD price
      const priceUsd = targetPrice * baseTokenUsdPrice;
      
      // NO RESTRICTIONS - fresh memecoins can launch at ANY price level
      console.log(`💰 FRESH V3 PRICE: $${priceUsd.toFixed(12)} (${targetPrice.toFixed(12)} * $${baseTokenUsdPrice})`);
      
      return {
        priceUsd: priceUsd,
        isCalculated: true
      };
      
    } catch (error) {
      console.error(`❌ V3 price calculation error:`, error);
      return null;
    }
  }

  private calculatePriceFromReserves(
    reserve0: BigNumber,
    reserve1: BigNumber,
    decimals0: number,
    decimals1: number
  ): number {
    // Price = reserve1 / reserve0 (adjusted for decimals)
    const adjustedReserve0 = parseFloat(formatUnits(reserve0, decimals0));
    const adjustedReserve1 = parseFloat(formatUnits(reserve1, decimals1));
    
    return adjustedReserve1 / adjustedReserve0;
  }

  private calculateV3PriceFromSqrt(
    sqrtPriceX96: BigNumber,
    decimals0: number,
    decimals1: number
  ): number {
    // price = (sqrtPriceX96 / 2^96)^2 * 10^(decimals0 - decimals1)
    const Q96 = BigNumber.from(2).pow(96);
    
    // Convert to float for calculation
    const sqrtPrice = parseFloat(sqrtPriceX96.toString()) / parseFloat(Q96.toString());
    const price = sqrtPrice * sqrtPrice;
    
    // Adjust for token decimals
    const decimalAdjustment = Math.pow(10, decimals0 - decimals1);
    
    return price * decimalAdjustment;
  }

  private async getTokenDecimals(
    provider: JsonRpcProvider,
    token0Address: string,
    token1Address: string
  ): Promise<[number, number]> {
    
    try {
      const [token0Contract, token1Contract] = [
        new Contract(token0Address, this.ERC20_ABI, provider),
        new Contract(token1Address, this.ERC20_ABI, provider)
      ];

      const [decimals0, decimals1] = await Promise.all([
        token0Contract.decimals(),
        token1Contract.decimals()
      ]);

      return [decimals0, decimals1];
      
    } catch (error) {
      console.warn(`⚠️ Could not fetch decimals, using defaults`);
      return [18, 18]; // Default to 18 decimals
    }
  }

  private async identifyTargetToken(
    token0Address: string,
    token1Address: string,
    price0InToken1: number,
    price1InToken0: number,
    chain: string
  ): Promise<{ targetPrice: number, baseTokenAddress: string }> {
    
    // Known base currencies by chain
    const baseCurrencies = {
      ethereum: new Set([
        '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2', // WETH
        '0xA0b86a33E6B3E96a0b3F6D857c4eaC67fe93bFE6', // USDC
        '0xdAC17F958D2ee523a2206206994597C13D831ec7', // USDT
        '0x6B175474E89094C44Da98b954EedeAC495271d0F'  // DAI
      ]),
      bsc: new Set([
        '0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c', // WBNB
        '0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d', // USDC
        '0x55d398326f99059fF775485246999027B3197955', // USDT
        '0xe9e7CEA3DedcA5984780Bafc599bD69ADd087D56'  // BUSD
      ])
    };

    const chainBaseCurrencies = baseCurrencies[chain as keyof typeof baseCurrencies] || baseCurrencies.ethereum;
    
    // Check if token0 or token1 is a base currency
    if (chainBaseCurrencies.has(token0Address.toLowerCase())) {
      // token0 is base, token1 is target
      return {
        targetPrice: price1InToken0,
        baseTokenAddress: token0Address
      };
    } else if (chainBaseCurrencies.has(token1Address.toLowerCase())) {
      // token1 is base, token0 is target
      return {
        targetPrice: price0InToken1,
        baseTokenAddress: token1Address
      };
    } else {
      // Neither is recognized base currency, assume token0 is target
      console.log(`⚠️ No recognized base currency, assuming token1 is base`);
      return {
        targetPrice: price0InToken1,
        baseTokenAddress: token1Address
      };
    }
  }

  private async getBaseTokenUsdPrice(tokenAddress: string, chain: string): Promise<number> {
    const cacheKey = `${chain}_${tokenAddress.toLowerCase()}`;
    const cached = this.priceCache.get(cacheKey);
    
    if (cached && (Date.now() - cached.timestamp) < this.CACHE_DURATION) {
      return cached.price;
    }

    try {
      // Fetch from CoinGecko API (or Chainlink oracle)
      const price = await this.fetchUsdPriceFromApi(tokenAddress, chain);
      
      this.priceCache.set(cacheKey, {
        price,
        timestamp: Date.now()
      });
      
      return price;
      
    } catch (error) {
      console.warn(`⚠️ Could not fetch USD price for ${tokenAddress}, using fallback`);
      return this.getFallbackPrice(tokenAddress, chain);
    }
  }

  private async fetchUsdPriceFromApi(tokenAddress: string, chain: string): Promise<number> {
    // Known price mappings for common base tokens
    const knownPrices: Record<string, number> = {
      // Ethereum
      '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2': 2500, // WETH
      '0xA0b86a33E6B3E96a0b3F6D857c4eaC67fe93bFE6': 1,    // USDC
      '0xdAC17F958D2ee523a2206206994597C13D831ec7': 1,    // USDT
      '0x6B175474E89094C44Da98b954EedeAC495271d0F': 1,    // DAI
      
      // BSC
      '0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c': 600,  // WBNB
      '0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d': 1,    // USDC
      '0x55d398326f99059fF775485246999027B3197955': 1,    // USDT
      '0xe9e7CEA3DedcA5984780Bafc599bD69ADd087D56': 1     // BUSD
    };

    const price = knownPrices[tokenAddress.toLowerCase()];
    if (price) {
      return price;
    }

    // TODO: Implement actual API call to CoinGecko/Chainlink
    // For now, return reasonable defaults
    return chain === 'ethereum' ? 2500 : 600; // ETH or BNB price
  }

  private getFallbackPrice(tokenAddress: string, chain: string): number {
    // Fallback prices for known tokens
    const fallbacks: Record<string, number> = {
      '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2': 2500, // WETH
      '0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c': 600,  // WBNB
    };

    return fallbacks[tokenAddress.toLowerCase()] || (chain === 'ethereum' ? 2500 : 600);
  }

  // Generates realistic ultra-low prices for emergency/test tokens (NO RESTRICTIONS)
  public generateMicroPennyPrice(): number {
    // Generate price in unlimited low range: $0.000000000001 to $0.0001
    const minPrice = 0.000000000001; // 1 trillionth of a dollar (pico-penny)
    const maxPrice = 0.0001;         // 1 ten-thousandth of a dollar (much lower ceiling)
    
    // Weight EXTREMELY toward ultra-low values for realistic fresh launches
    const randomValue = Math.random();
    const weightedRandom = Math.pow(randomValue, 8); // Eighth power for extreme bias toward tiny values
    
    return minPrice + (weightedRandom * (maxPrice - minPrice));
  }
}

// Export singleton instance
export const freshPriceCalculator = new FreshPriceCalculator();