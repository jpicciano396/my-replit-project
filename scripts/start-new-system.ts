// scripts/start-new-system.ts - CLEAN STARTUP
import { tokenLaunchMonitor } from '../server/services/tokenLaunchMonitor';

async function startCleanTXSniper(): Promise<void> {
  console.log('🚀 Starting TX Sniper with NEW blockchain system only...');
  
  // Set environment to disable all old blockchain code
  process.env.DISABLE_OLD_BLOCKCHAIN = 'true';
  process.env.BLOCKCHAIN_MONITORING_V2 = 'true';
  process.env.FORCE_NEW_SYSTEM = 'true';
  process.env.DISABLE_OLD_BLOCKCHAIN_TUNNEL = 'true';
  process.env.DISABLE_OLD_TOKEN_MONITOR = 'true';
  
  console.log('🔧 Environment configured:');
  console.log('   DISABLE_OLD_BLOCKCHAIN =', process.env.DISABLE_OLD_BLOCKCHAIN);
  console.log('   BLOCKCHAIN_MONITORING_V2 =', process.env.BLOCKCHAIN_MONITORING_V2);
  console.log('   DISABLE_OLD_BLOCKCHAIN_TUNNEL =', process.env.DISABLE_OLD_BLOCKCHAIN_TUNNEL);
  console.log('   DISABLE_OLD_TOKEN_MONITOR =', process.env.DISABLE_OLD_TOKEN_MONITOR);
  
  try {
    // Start ONLY the new token launch monitor
    console.log('🎯 Starting NEW TokenLaunchMonitor...');
    await tokenLaunchMonitor.startMonitoring();
    
    console.log('✅ NEW BLOCKCHAIN SYSTEM ACTIVE:');
    console.log('   🔗 New blockchain connections: WORKING');
    console.log('   👁️  Token launch monitoring: RUNNING');
    console.log('   🚫 Old blockchain system: DISABLED');
    console.log('');
    console.log('🎉 JsonRpcProvider errors should STOP now!');
    console.log('🎯 New tokens will be detected and displayed!');
    
    // Health monitoring
    setInterval(async () => {
      const status = tokenLaunchMonitor.getMonitoringStatus();
      
      if (status.isMonitoring) {
        console.log('💓 NEW SYSTEM STATUS: Token monitoring ACTIVE ✅');
      } else {
        console.error('🚨 WARNING: New token monitoring is INACTIVE!');
      }
    }, 300000); // Every 5 minutes
    
  } catch (error) {
    console.error('💥 NEW system startup failed:', (error as Error).message);
    console.error('🔧 Check that all old blockchain code is properly disabled');
    throw error;
  }
}

// Graceful shutdown
process.on('SIGINT', () => {
  console.log('\n🛑 Shutting down NEW system...');
  tokenLaunchMonitor.stopMonitoring();
  console.log('✅ Clean shutdown completed');
  process.exit(0);
});

// Start the clean system
startCleanTXSniper().catch(error => {
  console.error('🔥 Critical failure:', error);
  process.exit(1);
});