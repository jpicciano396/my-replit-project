// test-real-data.ts - TEST REAL DATA FLOW
import { emergencyDataOverride } from './services/emergencyDataOverride';

async function testRealDataFlow(): Promise<void> {
  console.log('🧪 TESTING REAL DATA FLOW...');

  // Test with known tokens that should have real liquidity
  const testTokens = [
    { address: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2', chain: 'ethereum' }, // WETH
    { address: '0xA0b86a33E6824307e5397B5312f1899BCCa9d36C', chain: 'ethereum' }, // USDC
  ];

  for (const token of testTokens) {
    try {
      console.log(`\n🔍 Testing ${token.address} on ${token.chain}...`);
      
      const realData = await emergencyDataOverride.forceRealTokenData(
        token.address, 
        token.chain
      );

      if (realData && realData.liquidityUsd > 0) {
        console.log(`✅ SUCCESS: Real data retrieved`);
        console.log(`   Symbol: ${realData.symbol}`);
        console.log(`   Price: $${realData.priceUsd}`);
        console.log(`   Liquidity: $${realData.liquidityUsd.toLocaleString()}`);
        console.log(`   Volume: $${realData.volume24h.toLocaleString()}`);
      } else {
        console.log(`❌ FAILED: No real data retrieved`);
      }

    } catch (error) {
      console.error(`❌ ERROR testing ${token.address}: ${error.message}`);
    }
  }

  console.log('\n📊 Real data flow test complete');
}

// Run the test
testRealDataFlow().then(() => {
  console.log('🎯 Real data test finished');
}).catch(error => {
  console.error('💥 Test failed:', error);
});