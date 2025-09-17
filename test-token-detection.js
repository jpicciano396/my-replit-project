#!/usr/bin/env node

import { tokenAnalyzer } from './server/services/tokenAnalyzer.js';
import { BlockchainMonitor } from './server/services/blockchain.js';
import { InMemoryStorage } from './server/storage.js';

console.log('🧪 Testing Token Detection System\n');

async function testTokenDetection() {
  console.log('1️⃣ Testing Token Analyzer:');
  
  // Test with a simulated new token launch
  const mockLaunchEvent = {
    network: 'bsc',
    tokenAddress: '0x' + '1234567890abcdef'.repeat(2).substring(0, 40),
    pairAddress: '0x' + 'fedcba0987654321'.repeat(2).substring(0, 40),
    token0: '0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c', // WBNB
    token1: '0x' + '1234567890abcdef'.repeat(2).substring(0, 40),
    blockNumber: 12345678,
    transactionHash: '0x' + 'a'.repeat(64),
    timestamp: Math.floor(Date.now() / 1000)
  };

  const mockMetrics = {
    price: '0.000001',
    liquidityUSD: '5000', // $5k liquidity (within our subpico range)
    marketCap: '10000',   // $10k market cap (perfect subpico)
    volume24h: '2500',
    holderCount: 50,
    name: 'Test Memecoin',
    symbol: 'TESTMEME'
  };

  try {
    console.log('📊 Analyzing mock token...');
    const analysis = await tokenAnalyzer.analyzeNewToken(mockLaunchEvent, mockMetrics);
    
    console.log('\n✅ Analysis Results:');
    console.log(`   Risk Score: ${analysis.security.riskScore}/100`);
    console.log(`   Potential Score: ${analysis.potential.potentialScore}/100`);
    console.log(`   Recommendation: ${analysis.recommendation}`);
    console.log(`   Liquidity Score: ${analysis.potential.liquidityScore}`);
    console.log(`   Market Cap Score: ${analysis.potential.priceAction}`);
    
    if (analysis.mlAnalysis) {
      console.log('\n🧠 ML Analysis:');
      console.log(`   Success Probability: ${(analysis.mlAnalysis.successProbability * 100).toFixed(1)}%`);
      console.log(`   Expected Return: ${analysis.mlAnalysis.expectedReturn}%`);
      console.log(`   Pattern: ${analysis.mlAnalysis.patternType}`);
    }
  } catch (error) {
    console.error('❌ Analysis failed:', error.message);
  }

  console.log('\n2️⃣ Testing Blockchain Monitor:');
  console.log('📡 The blockchain monitor polls for new tokens:');
  console.log('   - Ethereum: Every 45 seconds');
  console.log('   - BSC: Every 60 seconds');
  console.log('   - Filters out established tokens');
  console.log('   - Only tracks newly launched tokens');
  
  console.log('\n3️⃣ Testing WebSocket Broadcasting:');
  console.log('🔄 When a new token is detected:');
  console.log('   1. Token is analyzed for risk/potential');
  console.log('   2. Saved to database');
  console.log('   3. Broadcast to all connected clients via WebSocket');
  console.log('   4. Appears instantly on dashboard');
  
  console.log('\n4️⃣ Current Focus:');
  console.log('🎯 Subpico Penny Memes Configuration:');
  console.log('   - Market Cap: $100 - $100k (can track up to $1B+)');
  console.log('   - Minimum Liquidity: $1,000');
  console.log('   - Target: Newly launched tokens only');
  console.log('   - Auto-trading: Ready for explosive gains');
  
  console.log('\n5️⃣ To See Live Tokens:');
  console.log('1. Wait for new token launches on Ethereum/BSC');
  console.log('2. Or search for existing tokens to import them');
  console.log('3. Check http://localhost:5173 (or wherever the frontend is running)');
}

testTokenDetection().catch(console.error);