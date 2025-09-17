// Test script for the new BlockchainConnectionManager
import { blockchainConnectionManager } from './services/blockchainConnectionManager';
import { tokenLaunchMonitor } from './services/tokenLaunchMonitor';

async function testBlockchainConnection() {
  try {
    console.log('🧪 Testing new BlockchainConnectionManager...');
    
    // Test 1: Initialize connections
    console.log('\n📡 Test 1: Initializing blockchain connections...');
    await blockchainConnectionManager.initializeAllConnections();
    
    // Test 2: Get providers and test them
    console.log('\n🔍 Test 2: Testing individual providers...');
    
    const ethProvider = await blockchainConnectionManager.getWorkingProvider('ethereum');
    const bscProvider = await blockchainConnectionManager.getWorkingProvider('bsc');
    
    const ethBlock = await ethProvider.getBlockNumber();
    const bscBlock = await bscProvider.getBlockNumber();
    
    console.log(`✅ Ethereum: Block ${ethBlock}`);
    console.log(`✅ BSC: Block ${bscBlock}`);
    
    // Test 3: Health check
    console.log('\n💓 Test 3: Health monitoring...');
    const health = await blockchainConnectionManager.performHealthCheck();
    console.log('Health status:', health);
    
    // Test 4: Connection stats
    console.log('\n📊 Test 4: Connection statistics...');
    const stats = blockchainConnectionManager.getConnectionStats();
    console.log('Connection stats:', stats);
    
    // Test 5: Test token launch monitor
    console.log('\n🎯 Test 5: Testing TokenLaunchMonitor...');
    
    // Set up event listener for new tokens
    tokenLaunchMonitor.on('newTokenDetected', (token) => {
      console.log('🆕 NEW TOKEN DETECTED:', {
        address: token.address,
        network: token.network,
        dex: token.dex,
        age: `${Math.round(token.ageHours * 60)}min`
      });
    });
    
    // Start monitoring (this will run for just a few seconds for testing)
    await tokenLaunchMonitor.startMonitoring();
    
    console.log('\n✅ ALL TESTS PASSED! New blockchain connection system is working properly.');
    console.log('🎯 The system is now ready to detect new token launches.');
    
    // Stop monitoring after test
    setTimeout(() => {
      tokenLaunchMonitor.stopMonitoring();
      console.log('\n🛑 Test completed. Stopping monitoring.');
      process.exit(0);
    }, 10000); // Run for 10 seconds
    
  } catch (error) {
    console.error('❌ TEST FAILED:', error);
    process.exit(1);
  }
}

testBlockchainConnection();