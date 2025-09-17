import React from 'react';
import { useNewTokenWebSocket } from '../hooks/useNewTokenWebSocket';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { RefreshCw, Wifi, WifiOff } from 'lucide-react';

export function NewTokenFeed() {
  const { tokens, connected, subscribed, retrySubscription } = useNewTokenWebSocket();

  const getPriorityColor = (priority: string) => {
    switch (priority?.toUpperCase()) {
      case 'ULTRA': return 'bg-red-500';
      case 'HIGH': return 'bg-orange-500';
      case 'MEDIUM': return 'bg-yellow-500';
      case 'LOW': return 'bg-green-500';
      default: return 'bg-gray-500';
    }
  };

  const getConnectionStatus = () => {
    if (!connected) return { icon: WifiOff, text: 'Disconnected', color: 'text-red-500' };
    if (!subscribed) return { icon: RefreshCw, text: 'Connecting...', color: 'text-yellow-500' };
    return { icon: Wifi, text: 'Live', color: 'text-green-500' };
  };

  const status = getConnectionStatus();
  const StatusIcon = status.icon;

  return (
    <Card className="h-full">
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
        <CardTitle className="text-lg font-semibold">
          🚀 New Token Launches
        </CardTitle>
        <div className="flex items-center space-x-2">
          <div className={`flex items-center space-x-1 ${status.color}`}>
            <StatusIcon className="h-4 w-4" />
            <span className="text-sm font-medium">{status.text}</span>
          </div>
          {connected && !subscribed && (
            <Button 
              size="sm" 
              variant="outline" 
              onClick={retrySubscription}
              data-testid="button-retry-subscription"
            >
              Retry
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {!connected && (
          <div className="text-center py-8 text-muted-foreground">
            <WifiOff className="h-8 w-8 mx-auto mb-2" />
            <p>WebSocket disconnected</p>
            <p className="text-sm">Attempting to reconnect...</p>
          </div>
        )}
        
        {connected && !subscribed && (
          <div className="text-center py-8 text-muted-foreground">
            <RefreshCw className="h-8 w-8 mx-auto mb-2 animate-spin" />
            <p>Subscribing to token feed...</p>
          </div>
        )}
        
        {connected && subscribed && tokens.length === 0 && (
          <div className="text-center py-8 text-muted-foreground">
            <div className="h-8 w-8 mx-auto mb-2 rounded-full bg-green-100 dark:bg-green-900 flex items-center justify-center">
              <Wifi className="h-4 w-4 text-green-600 dark:text-green-400" />
            </div>
            <p>Listening for new tokens...</p>
            <p className="text-sm">Ultra-fresh launches will appear here</p>
          </div>
        )}

        <div className="space-y-2 max-h-96 overflow-y-auto" data-testid="token-list">
          {tokens.length > 0 && (
            <div className="text-xs text-muted-foreground mb-2">
              Showing {tokens.length} live tokens
            </div>
          )}
          {tokens.map((token: any, index) => (
            <div 
              key={`${token.symbol}-${token.timestamp || index}`}
              className="flex items-center justify-between p-3 bg-muted/50 rounded-lg hover:bg-muted/70 transition-colors"
              data-testid={`token-item-${token.symbol}`}
            >
              <div className="flex items-center space-x-3">
                <div className="flex flex-col">
                  <div className="flex items-center space-x-2">
                    <span className="font-semibold" data-testid={`text-symbol-${token.symbol}`}>
                      {token.symbol}
                    </span>
                    <Badge 
                      className={`${getPriorityColor(token.priority)} text-white text-xs`}
                      data-testid={`badge-priority-${token.symbol}`}
                    >
                      {token.priority || 'MEDIUM'}
                    </Badge>
                  </div>
                  <div className="text-sm text-muted-foreground">
                    <span data-testid={`text-chain-${token.symbol}`}>
                      {token.chain === 'ethereum' || token.chainId === '1' ? '🔷 ETH' : '🟡 BSC'}
                    </span>
                    {(token.ageFormatted || token.age) && (
                      <span className="ml-2" data-testid={`text-age-${token.symbol}`}>
                        • {token.ageFormatted || token.age}
                      </span>
                    )}
                  </div>
                </div>
              </div>
              
              <div className="text-right">
                {token.priceUsd && (
                  <div className="text-sm font-medium" data-testid={`text-price-${token.symbol}`}>
                    ${parseFloat(token.priceUsd).toFixed(6)}
                  </div>
                )}
                {token.liquidity && (
                  <div className="text-xs text-muted-foreground" data-testid={`text-liquidity-${token.symbol}`}>
                    Liq: ${token.liquidity.toLocaleString()}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}