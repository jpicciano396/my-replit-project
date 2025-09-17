import { WebSocketServer, WebSocket } from 'ws';
import { TokenBroadcastQueue } from './TokenBroadcastQueue.js';

export class EnhancedWebSocketServer {
  private static instance: EnhancedWebSocketServer;
  private wss: WebSocketServer | null = null;
  private channels = new Map<string, Set<WebSocket>>();
  private initialized = false;
  private tokenQueue: TokenBroadcastQueue | null = null;

  private constructor() {}

  public static getInstance(): EnhancedWebSocketServer {
    if (!EnhancedWebSocketServer.instance) {
      EnhancedWebSocketServer.instance = new EnhancedWebSocketServer();
    }
    return EnhancedWebSocketServer.instance;
  }

  public initialize(server: any): void {
    if (this.initialized) {
      console.log('⚠️ Enhanced WebSocket server already initialized');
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
    this.tokenQueue = new TokenBroadcastQueue(this);
    
    // CLEAR OLD TOKENS - Force fresh token discovery only
    this.tokenQueue.clearQueue();
    
    this.initialized = true;
    console.log('✅ Enhanced WebSocket server initialized with queue');
  }

  private setupConnectionHandling(): void {
    if (!this.wss) return;

    this.wss.on('connection', (ws: WebSocket, req) => {
      console.log('🔌 New client connected');
      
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

    // Flush token queue when clients subscribe to new_token channel
    if (channelName === 'new_token' && this.tokenQueue) {
      console.log('🔔 New client subscribed to new_token - flushing queue...');
      setTimeout(() => {
        this.tokenQueue?.flushQueue();
      }, 100); // Small delay to ensure subscription is fully established
    }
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

  public addTokenToQueue(token: any): void {
    if (this.tokenQueue) {
      this.tokenQueue.addToken(token);
    }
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

  public getQueueStats(): any {
    return this.tokenQueue?.getQueueStats() || { queueSize: 0, tokens: [] };
  }
  
  public clearTokenQueue(): void {
    console.log('🧹 FORCE CLEARING TOKEN QUEUE - Preparing for fresh ultra-low pricing');
    if (this.tokenQueue) {
      // TokenBroadcastQueue doesn't have clearQueue - just create new instance
      this.tokenQueue = new TokenBroadcastQueue(this);
    }
  }

  public hasConnectedClients(channelName: string = 'new_token'): boolean {
    const clients = this.channels.get(channelName);
    if (!clients || clients.size === 0) {
      return false;
    }
    
    // Check for active connections
    let activeCount = 0;
    clients.forEach(client => {
      if (client.readyState === WebSocket.OPEN) {
        activeCount++;
      }
    });
    
    return activeCount > 0;
  }

  public queueMessage(channelName: string, data: any): void {
    if (this.tokenQueue && channelName === 'new_token') {
      this.tokenQueue.addToken(data);
      console.log(`📦 QUEUED TOKEN: ${data.symbol || 'Unknown'} (queue: ${this.tokenQueue.getQueueStats().queueSize})`);
    }
  }
}