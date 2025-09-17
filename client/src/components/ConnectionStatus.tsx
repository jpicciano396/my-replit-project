import { useConnection } from '@/contexts/ConnectionContext';

export default function ConnectionStatus() {
  // Use unified connection context instead of old WebSocket provider
  const { isConnected, services } = useConnection();
  
  // For blockchain networks, we'll show connected if the unified system is connected
  const blockchainConnected = isConnected;

  return (
    <div className="flex items-center space-x-2">
      <div className={`w-2 h-2 rounded-full ${blockchainConnected ? 'bg-green-500' : 'bg-red-500'}`} />
      <span className="text-xs text-muted-foreground">
        {blockchainConnected ? 'Connected' : 'Disconnected'}
      </span>
      <div className="flex items-center space-x-2 ml-2">
        <div className="flex items-center space-x-1">
          <div className="w-1.5 h-1.5 bg-blue-500 rounded-full animate-pulse"></div>
          <span className="text-[10px] font-medium">ETH</span>
        </div>
        <div className="flex items-center space-x-1">
          <div className="w-1.5 h-1.5 bg-yellow-500 rounded-full animate-pulse"></div>
          <span className="text-[10px] font-medium">BSC</span>
        </div>
      </div>
    </div>
  );
}