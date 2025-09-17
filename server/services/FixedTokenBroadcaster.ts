import { WebSocketChannelManager } from './WebSocketChannelManager';

export class FixedTokenBroadcaster {
  private channelManager: WebSocketChannelManager;

  constructor(channelManager: WebSocketChannelManager) {
    this.channelManager = channelManager;
  }

  public broadcastNewToken(tokenData: any): boolean {
    console.log(`🚀 Attempting to broadcast token: ${tokenData.symbol}`);

    const message = {
      type: 'new_token_launch',
      token: tokenData,
      timestamp: Date.now(),
      priority: tokenData.priority || 'MEDIUM'
    };

    // Broadcast to the new_token channel specifically
    const success = this.channelManager.broadcastToChannel('new_token', message);
    
    if (success) {
      console.log(`✅ TOKEN BROADCAST SUCCESS: ${tokenData.symbol} sent to new_token channel`);
    } else {
      console.error(`❌ TOKEN BROADCAST FAILED: ${tokenData.symbol} - no subscribers to new_token channel`);
      
      // Log current channel stats for debugging
      const stats = this.channelManager.getChannelStats();
      console.log('📊 Current channel stats:', stats);
    }

    return success;
  }

  public broadcastToStats(data: any): boolean {
    return this.channelManager.broadcastToChannel('stats', {
      type: 'token_stats',
      data,
      timestamp: Date.now()
    });
  }

  public broadcastAlert(alert: any): boolean {
    return this.channelManager.broadcastToChannel('alerts', {
      type: 'pump_alert',
      alert,
      timestamp: Date.now()
    });
  }
}