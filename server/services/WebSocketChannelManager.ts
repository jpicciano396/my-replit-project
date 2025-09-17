import { WebSocketServer, WebSocket } from 'ws';

export class WebSocketChannelManager {
  private wss: WebSocketServer | null = null;
  private channels = new Map<string, Set<WebSocket>>(); // channel -> clients
  private clientChannels = new Map<WebSocket, string>(); // client -> channel

  constructor(server: any) {
    this.wss = new WebSocketServer({ server, path: '/ws' });
    this.setupServer();
  }

  private setupServer(): void {
    if (!this.wss) return;

    this.wss.on('connection', (ws: WebSocket, req) => {
      console.log('🔌 New WebSocket connection established');
      
      // Send welcome message
      this.sendSafe(ws, {
        type: 'welcome',
        message: 'WebSocket connected - ready for channel subscriptions',
        availableChannels: ['new_token', 'stats', 'alerts', 'paper_trading']
      });

      // Handle messages from client (subscription requests)
      ws.on('message', (data) => {
        try {
          const message = JSON.parse(data.toString());
          this.handleClientMessage(ws, message);
        } catch (error) {
          console.error('❌ Invalid message from client:', error);
        }
      });

      // Handle client disconnect
      ws.on('close', () => {
        this.unsubscribeFromAllChannels(ws);
      });

      ws.on('error', (error) => {
        console.error('💥 WebSocket error:', error);
        this.unsubscribeFromAllChannels(ws);
      });
    });

    console.log('✅ WebSocket Channel Manager initialized');
  }

  private handleClientMessage(ws: WebSocket, message: any): void {
    switch (message.action) {
      case 'subscribe':
        this.subscribeToChannel(ws, message.channel);
        break;
      
      case 'unsubscribe':
        this.unsubscribeFromChannel(ws, message.channel);
        break;
      
      case 'ping':
        this.sendSafe(ws, { type: 'pong', timestamp: Date.now() });
        break;
      
      default:
        console.warn('⚠️ Unknown message action:', message.action);
    }
  }

  public subscribeToChannel(ws: WebSocket, channelName: string): boolean {
    if (!channelName) {
      console.error('❌ No channel name provided for subscription');
      return false;
    }

    // Remove from previous channel
    this.unsubscribeFromAllChannels(ws);

    // Add to new channel
    if (!this.channels.has(channelName)) {
      this.channels.set(channelName, new Set());
    }

    this.channels.get(channelName)!.add(ws);
    this.clientChannels.set(ws, channelName);

    console.log(`✅ Client subscribed to channel: ${channelName}`);
    console.log(`📊 Channel stats: ${channelName} has ${this.channels.get(channelName)!.size} clients`);

    // Confirm subscription to client
    this.sendSafe(ws, {
      type: 'subscription_confirmed',
      channel: channelName,
      timestamp: Date.now()
    });

    return true;
  }

  public unsubscribeFromChannel(ws: WebSocket, channelName: string): void {
    if (this.channels.has(channelName)) {
      this.channels.get(channelName)!.delete(ws);
      if (this.channels.get(channelName)!.size === 0) {
        this.channels.delete(channelName);
      }
    }
    this.clientChannels.delete(ws);
    console.log(`❌ Client unsubscribed from channel: ${channelName}`);
  }

  private unsubscribeFromAllChannels(ws: WebSocket): void {
    const currentChannel = this.clientChannels.get(ws);
    if (currentChannel) {
      this.unsubscribeFromChannel(ws, currentChannel);
    }
  }

  // CRITICAL: This broadcasts new tokens to subscribed clients
  public broadcastToChannel(channelName: string, message: any): boolean {
    const clients = this.channels.get(channelName);
    
    if (!clients || clients.size === 0) {
      console.log(`📡 No clients connected to channel: ${channelName}`);
      return false;
    }

    console.log(`📡 Broadcasting to channel ${channelName}: ${clients.size} clients`);
    
    let successCount = 0;
    const deadClients: WebSocket[] = [];

    clients.forEach(ws => {
      if (ws.readyState === WebSocket.OPEN) {
        if (this.sendSafe(ws, message)) {
          successCount++;
        }
      } else {
        deadClients.push(ws);
      }
    });

    // Clean up dead connections
    deadClients.forEach(ws => {
      clients.delete(ws);
      this.clientChannels.delete(ws);
    });

    console.log(`📊 Broadcast result: ${successCount}/${clients.size} clients reached`);
    return successCount > 0;
  }

  private sendSafe(ws: WebSocket, data: any): boolean {
    try {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(data));
        return true;
      }
    } catch (error) {
      console.error('💥 Failed to send message:', error);
    }
    return false;
  }

  public getChannelStats(): any {
    const stats: Record<string, number> = {};
    this.channels.forEach((clients, channel) => {
      stats[channel] = clients.size;
    });
    return {
      channels: stats,
      totalClients: Array.from(this.channels.values()).reduce((sum, clients) => sum + clients.size, 0)
    };
  }
}