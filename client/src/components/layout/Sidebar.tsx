import { Link, useLocation } from "wouter";
import { ConnectionStatus, Token } from "@shared/schema";
import { useQuery } from "@tanstack/react-query";
import { Star, TrendingUp, TrendingDown } from "lucide-react";
import { ScrollArea } from "@/components/ui/scroll-area";
import txSniperLogo from "@assets/image_1757273197683.png";
import { safeProp, safeNumber } from "@/utils/dataHelpers";

interface SidebarProps {
  onPaperTradingToggle?: () => void;
}

// Saved Coins Content Component
function SavedCoinsContent() {
  const { data: savedCoins, isLoading, error } = useQuery<Token[]>({
    queryKey: ['/api/saved-coins'],
    refetchInterval: 30000, // Refresh every 30 seconds
  });

  // Ensure savedCoins is always an array
  const safeCoins = Array.isArray(savedCoins) ? savedCoins : [];

  if (isLoading) {
    return <div className="text-xs text-muted-foreground">Loading...</div>;
  }

  if (error) {
    return <div className="text-xs text-muted-foreground">Error loading coins</div>;
  }

  if (safeCoins.length === 0) {
    return <div className="text-xs text-muted-foreground">No saved coins yet</div>;
  }

  return (
    <ScrollArea className="max-h-[500px]">
      <div className="space-y-2">
        {safeCoins.slice(0, 10).map((token: Token) => (
          <div
            key={token.address}
            className="p-3 rounded-lg border bg-muted/20 hover:bg-muted/50 cursor-pointer transition-colors"
            data-testid={`saved-coin-${token.symbol}`}
            onClick={() => window.location.href = '/saved-coins'}
          >
            <div className="space-y-2">
              {/* Header with symbol and price change */}
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-2">
                  <div className="w-6 h-6 bg-gradient-to-r from-accent to-primary rounded-full flex items-center justify-center">
                    <span className="text-xs font-bold text-background">
                      {safeProp(token.symbol, 'T').charAt(0)}
                    </span>
                  </div>
                  <span className="text-sm font-semibold">{safeProp(token.symbol, 'UNKNOWN')}</span>
                  <span className="text-xs text-muted-foreground uppercase">
                    {safeProp(token.network, 'ETH')}
                  </span>
                </div>
                <div className="flex items-center space-x-1">
                  {parseFloat(token.priceChange24h || "0") > 0 ? (
                    <TrendingUp className="h-3 w-3 text-green-500" />
                  ) : (
                    <TrendingDown className="h-3 w-3 text-red-500" />
                  )}
                  <span className={`text-xs font-medium ${
                    parseFloat(token.priceChange24h || "0") > 0 ? 'text-green-500' : 'text-red-500'
                  }`}>
                    {parseFloat(token.priceChange24h || "0") > 0 ? "+" : ""}
                    {parseFloat(token.priceChange24h || "0").toFixed(1)}%
                  </span>
                </div>
              </div>
              
              {/* Token name */}
              <div className="text-xs text-muted-foreground truncate">
                {safeProp(token.name, 'Unknown Token')}
              </div>
              
              {/* Price and Contract */}
              <div className="space-y-1">
                <div className="flex justify-between items-center text-xs">
                  <span className="text-muted-foreground">Price:</span>
                  <span className="font-medium crypto-mono">
                    ${safeNumber(parseFloat(safeProp(token.currentPrice, '0')), 0).toFixed(8)}
                  </span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-muted-foreground">Contract:</span>
                  <span className="font-medium crypto-mono truncate ml-2 max-w-24" title={safeProp(token.address, '')}>
                    {safeProp(token.address, '0x000000').substring(0, 6)}...{safeProp(token.address, '0x000000').substring(safeProp(token.address, '0x000000').length - 4)}
                  </span>
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </ScrollArea>
  );
}



export default function Sidebar({ onPaperTradingToggle }: SidebarProps) {
  // Fetch connection status directly
  const { data: connectionStatus } = useQuery<ConnectionStatus>({
    queryKey: ['/api/connection-status'],
    refetchInterval: 5000, // Refresh every 5 seconds
  });
  const [location, setLocation] = useLocation();

  const navigation = [
    { name: "Live Scanner", href: "/", icon: "fa-radar-dish", current: location === "/" },
    { name: "Analytics", href: "/analytics", icon: "fa-chart-line", current: location === "/analytics" },
    { name: "Pump Detector", href: "/pump-detector", icon: "fa-rocket", current: location === "/pump-detector", badge: "NEW" },
    { name: "TX Sniper AI", href: "/tx-sniper-ai", icon: "fa-brain", current: location === "/tx-sniper-ai", badge: "NEW" },
    { name: "Auto Trading", href: "/auto-trading", icon: "fa-bolt", current: location === "/auto-trading", badge: "NEW" },
    { name: "Security Check", href: "/security", icon: "fa-shield-alt", current: location === "/security" },
    { name: "Alerts", href: "/alerts", icon: "fa-bell", current: location === "/alerts" },
    { name: "Settings", href: "/settings", icon: "fa-cog", current: location === "/settings" },
  ];

  return (
    <div className="w-64 bg-card border-r border-border flex flex-col" data-testid="sidebar">
      {/* Logo & Brand */}
      <div className="p-6 border-b border-border bg-gradient-to-br from-slate-900/50 to-slate-800/30">
        <div className="flex justify-center">
          <img 
            src={txSniperLogo} 
            alt="TX Sniper Logo" 
            className="w-48 h-36 object-contain drop-shadow-2xl"
          />
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 p-4 space-y-2">
        {/* Live Paper Trading Toggle - stays on dashboard */}
        <button
          onClick={() => {
            if (location !== "/") {
              setLocation("/");
            }
            if (onPaperTradingToggle) {
              onPaperTradingToggle();
            }
          }}
          className="w-full group flex items-center px-3 py-2 text-sm font-medium rounded-lg transition-all duration-200 hover:bg-accent hover:text-accent-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          data-testid="nav-live-paper-trading"
        >
          <i className="fa-solid fa-chart-area w-5 h-5 mr-3 text-muted-foreground group-hover:text-accent-foreground flex-shrink-0"></i>
          <span className="truncate">
            <span className="text-white font-semibold">Live</span> Paper Trading
          </span>
          <span className="ml-auto">
            <span className="inline-flex items-center px-2 py-1 rounded-full text-xs font-medium bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200">
              NEW
            </span>
          </span>
        </button>

        {navigation.map((item) => (
          <div
            key={item.name}
            className={`flex items-center space-x-3 p-3 rounded-lg transition-colors cursor-pointer ${
              item.current
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:bg-muted hover:text-foreground"
            }`}
            data-testid={`nav-${item.name.toLowerCase().replace(" ", "-")}`}
            onClick={() => {
              console.log(`Navigating to: ${item.href}`);
              setLocation(item.href);
            }}
          >
            <i className={`fas ${item.icon} w-4`}></i>
            <div className="flex items-center relative">
              <span>
                {item.name}
              </span>
              {item.badge && (
                <span className="ml-0.5 px-1.5 py-0.5 text-xs font-bold text-black bg-yellow-400 rounded transform -rotate-12 animate-pulse">
                  {item.badge}
                </span>
              )}
            </div>
          </div>
        ))}
      </nav>

      {/* Saved Coins Section */}
      <div className="p-4 border-t border-border">
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <div 
              className="flex items-center space-x-2 hover:text-foreground transition-colors cursor-pointer" 
              data-testid="nav-saved-coins"
              onClick={() => {
                console.log('Navigating to: /saved-coins');
                setLocation('/saved-coins');
              }}
            >
              <Star className="h-4 w-4 text-yellow-500" />
              <span className="text-sm text-muted-foreground">Saved Coins</span>
            </div>
          </div>
          
          <button 
            onClick={() => window.location.href = '/saved-coins'}
            className="text-xs text-blue-400 hover:text-blue-300 transition-colors cursor-pointer text-left w-full"
            data-testid="view-all-saved-coins"
          >
            View All Saved Coins →
          </button>
          
          <SavedCoinsContent />
        </div>
      </div>

      {/* Connection Status */}
      <div className="p-4 border-t border-border">
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-sm text-muted-foreground">Blockchain Status</span>
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center">
                <span 
                  className={`status-indicator ${
                    connectionStatus?.ethereum?.connected ? 'status-live' : 'status-danger'
                  }`}
                ></span>
                <span className="text-xs">Ethereum</span>
              </div>
              <span className="text-xs crypto-mono text-chart-1">
                {connectionStatus?.ethereum?.connected 
                  ? `${safeNumber(connectionStatus.ethereum.latency, 0)}ms`
                  : 'Offline'
                }
              </span>
            </div>
            <div className="flex items-center justify-between">
              <div className="flex items-center">
                <span 
                  className={`status-indicator ${
                    connectionStatus?.bsc?.connected ? 'status-live' : 'status-danger'
                  }`}
                ></span>
                <span className="text-xs">BSC</span>
              </div>
              <span className="text-xs crypto-mono text-chart-1">
                {connectionStatus?.bsc?.connected 
                  ? `${safeNumber(connectionStatus.bsc.latency, 0)}ms`
                  : 'Offline'
                }
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
