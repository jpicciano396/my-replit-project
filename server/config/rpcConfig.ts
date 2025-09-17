/**
 * RPC Configuration for different speed modes
 */

export interface RPCConfig {
  ethereum: {
    endpoints: string[];
    pollingInterval: number;
  };
  bsc: {
    endpoints: string[];
    pollingInterval: number;
  };
}

// Standard mode - Public RPCs with safe intervals
export const STANDARD_CONFIG: RPCConfig = {
  ethereum: {
    endpoints: [
      'https://eth.llamarpc.com',
      'https://ethereum-rpc.publicnode.com',
      'https://rpc.ankr.com/eth'
    ],
    pollingInterval: 15000 // 15 seconds
  },
  bsc: {
    endpoints: [
      'https://bsc-dataseed.binance.org/',
      'https://bsc-dataseed1.defibit.io/',
      'https://rpc.ankr.com/bsc'
    ],
    pollingInterval: 20000 // 20 seconds
  }
};

// Turbo mode - For private RPCs (Alchemy, Infura, QuickNode)
export const TURBO_CONFIG: RPCConfig = {
  ethereum: {
    endpoints: [
      process.env.ETHEREUM_RPC_URL || 'https://eth.llamarpc.com'
    ],
    pollingInterval: 3000 // 3 seconds - ONLY with private RPC!
  },
  bsc: {
    endpoints: [
      process.env.BSC_RPC_URL || 'https://bsc-dataseed.binance.org/'
    ],
    pollingInterval: 3000 // 3 seconds - ONLY with private RPC!
  }
};

// Ultra mode - Maximum speed (requires premium RPCs)
export const ULTRA_CONFIG: RPCConfig = {
  ethereum: {
    endpoints: [
      process.env.ETHEREUM_RPC_URL || 'https://eth.llamarpc.com'
    ],
    pollingInterval: 1000 // 1 second - REQUIRES premium RPC!
  },
  bsc: {
    endpoints: [
      process.env.BSC_RPC_URL || 'https://bsc-dataseed.binance.org/'
    ],
    pollingInterval: 1000 // 1 second - REQUIRES premium RPC!
  }
};

// Get config based on environment
export function getRPCConfig(): RPCConfig {
  const mode = process.env.POLLING_MODE || 'standard';
  
  switch (mode) {
    case 'turbo':
      console.log('🚀 TURBO MODE: 3-second polling enabled (requires private RPC)');
      return TURBO_CONFIG;
    case 'ultra':
      console.log('⚡ ULTRA MODE: 1-second polling enabled (requires premium RPC)');
      return ULTRA_CONFIG;
    default:
      console.log('🔍 STANDARD MODE: Safe polling intervals for public RPCs');
      return STANDARD_CONFIG;
  }
}