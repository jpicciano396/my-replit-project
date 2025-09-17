import { Switch, Route } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { WebSocketProvider } from "@/providers/WebSocketProvider";
import { ConnectionProvider } from "@/contexts/ConnectionContext";
import { HeaderConnectionStatus } from "@/components/HeaderConnectionStatus";
import { useEffect } from "react";
import Dashboard from "@/pages/dashboard";
import AnalyticsPage from "@/pages/AnalyticsPage";
import PumpDetector from "@/pages/pump-detector";
import TxSniperAI from "@/pages/TxSniperAI";
import SecurityPage from "@/pages/SecurityPage";
import Alerts from "@/pages/alerts";
import AlertConfiguration from "@/pages/alert-configuration";
import Settings from "@/pages/settings";
import SavedCoins from "@/pages/saved-coins";
import AutoTradingPage from "@/pages/AutoTradingPage";
import PaperTradingPage from "@/pages/paper-trading";
import NotFound from "@/pages/not-found";

function Router() {
  return (
    <Switch>
      <Route path="/" component={Dashboard} />
      <Route path="/analytics" component={AnalyticsPage} />
      <Route path="/pump-detector" component={PumpDetector} />
      <Route path="/tx-sniper-ai" component={TxSniperAI} />
      <Route path="/security" component={SecurityPage} />
      <Route path="/alerts" component={Alerts} />
      <Route path="/alert-configuration" component={AlertConfiguration} />
      <Route path="/auto-trading" component={AutoTradingPage} />
      <Route path="/paper-trading" component={PaperTradingPage} />
      <Route path="/settings" component={Settings} />
      <Route path="/saved-coins" component={SavedCoins} />
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  // Development-only DOM scanner to detect undefined values
  useEffect(() => {
    if (import.meta.env.DEV) {
      const scanForUndefined = () => {
        const walker = document.createTreeWalker(
          document.body,
          NodeFilter.SHOW_TEXT
        );

        let node;
        while ((node = walker.nextNode())) {
          const text = node.textContent || '';
          if (text.includes('undefined') || text.includes('null')) {
            // Find closest element with data-testid or create path
            let element = node.parentElement;
            while (element && !element.getAttribute('data-testid')) {
              element = element.parentElement;
            }
            
            const testId = element?.getAttribute('data-testid') || 'no-testid';
            const path = element ? element.tagName.toLowerCase() : 'unknown';
            
            console.error('🚨 UNDEFINED DETECTED:', {
              text: text.trim(),
              testId,
              element: path,
              content: text
            });
          }
        }
      };

      // Scan initially and then periodically
      const interval = setInterval(scanForUndefined, 3000);
      scanForUndefined(); // Initial scan
      
      return () => clearInterval(interval);
    }
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <ConnectionProvider>
        <WebSocketProvider>
          <TooltipProvider>
            <div className="app">
              {/* Main content without global header - connection status managed per page */}
              <main className="app-content">
                <Toaster />
                <Router />
              </main>
            </div>
          </TooltipProvider>
        </WebSocketProvider>
      </ConnectionProvider>
    </QueryClientProvider>
  );
}

export default App;
