import { WebSocketServer, WebSocket } from 'ws';

export class SingletonWebSocketServer {
  private static instance: SingletonWebSocketServer;
  private wss: WebSocketServer | null = null;
  private channels = new Map<string, Set<WebSocket>>();
  private initialized = false;

  private constructor() {}

  public static getInstance(): SingletonWebSocketServer {
    if (!SingletonWebSocketServer.instance) {
      SingletonWebSocketServer.instance = new SingletonWebSocketServer();
    }
    return SingletonWebSocketServer.instance;
  }

  public initialize(server: any): void {
    if (this.initialized) {
      console.log('⚠️ WebSocket server already initialized - preventing duplicate');
      return;
    }

    // Close any existing WebSocket server first
    if (this.wss) {
      this.wss.close();
    }

    this.wss = new WebSocketServer({ 
      server, 
      path: '/ws'
    });

    this.setupConnectionHandling();
    this.initialized = true;
    console.log('✅ Singleton WebSocket server initialized');
  }

  private setupConnectionHandling(): void {
    if (!this.wss) return;

    this.wss.on('connection', (ws: WebSocket, req) => {
      console.log('🔌 New client connected');
      
      // Prevent immediate disconnection by not auto-subscribing
      ws.on('message', (data) => {
        try {
          const message = JSON.parse(data.toString());
          this.handleClientMessage(ws, message);
        } catch (error) {
          console.error('❌ Invalid message:', error);
        }
      });

      ws.on('close', () => {
        this.removeClientFromAllChannels(ws);
        console.log('❌ Client disconnected');
      });

      ws.on('error', (error) => {
        console.error('💥 WebSocket error:', error);
        this.removeClientFromAllChannels(ws);
      });

      // Send welcome without auto-subscribing
      this.sendSafe(ws, {
        type: 'welcome',
        availableChannels: ['new_token', 'stats', 'alerts'],
        instruction: 'Send {"action":"subscribe","channel":"new_token"} to receive tokens'
      });
    });
  }

  private handleClientMessage(ws: WebSocket, message: any): void {
    switch (message.action) {
      case 'subscribe':
        this.subscribeClient(ws, message.channel);
        break;
      case 'unsubscribe':
        this.unsubscribeClient(ws, message.channel);
        break;
      case 'ping':
        this.sendSafe(ws, { type: 'pong', timestamp: Date.now() });
        break;
    }
  }

  private subscribeClient(ws: WebSocket, channelName: string): void {
    if (!channelName) return;

    // Remove from previous channels
    this.removeClientFromAllChannels(ws);

    // Add to new channel
    if (!this.channels.has(channelName)) {
      this.channels.set(channelName, new Set());
    }

    this.channels.get(channelName)!.add(ws);
    (ws as any).currentChannel = channelName;

    console.log(`✅ Client subscribed to: ${channelName} (${this.channels.get(channelName)!.size} total)`);
    
    this.sendSafe(ws, {
      type: 'subscription_confirmed',
      channel: channelName,
      timestamp: Date.now()
    });
  }

  private unsubscribeClient(ws: WebSocket, channelName: string): void {
    const clients = this.channels.get(channelName);
    if (clients) {
      clients.delete(ws);
      console.log(`❌ Client unsubscribed from: ${channelName}`);
    }
  }

  private removeClientFromAllChannels(ws: WebSocket): void {
    this.channels.forEach((clients, channelName) => {
      if (clients.delete(ws)) {
        console.log(`🧹 Removed client from: ${channelName}`);
      }
    });
  }

  public broadcast(channelName: string, data: any): boolean {
    const clients = this.channels.get(channelName);
    
    if (!clients || clients.size === 0) {
      console.log(`📭 No subscribers to channel: ${channelName}`);
      return false;
    }

    let successCount = 0;
    const deadClients: WebSocket[] = [];

    clients.forEach(client => {
      if (client.readyState === WebSocket.OPEN) {
        if (this.sendSafe(client, data)) {
          successCount++;
        }
      } else {
        deadClients.push(client);
      }
    });

    // Clean up dead connections
    deadClients.forEach(client => clients.delete(client));

    console.log(`📡 Broadcast SUCCESS: ${channelName} → ${successCount} clients`);
    return successCount > 0;
  }

  private sendSafe(ws: WebSocket, data: any): boolean {
    try {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(data));
        return true;
      }
    } catch (error) {
      console.error('💥 Send failed:', error);
    }
    return false;
  }

  public getStats(): any {
    const stats: Record<string, number> = {};
    this.channels.forEach((clients, channel) => {
      stats[channel] = clients.size;
    });
    return {
      channels: stats,
      totalClients: Object.values(stats).reduce((a, b) => a + b, 0)
    };
  }
}