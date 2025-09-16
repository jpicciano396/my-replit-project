import { Switch, Route } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import Dashboard from "@/pages/dashboard";
import Analytics from "@/pages/analytics";
import Security from "@/pages/security";
import Alerts from "@/pages/alerts";
import Settings from "@/pages/settings";
import SavedCoins from "@/pages/saved-coins";
import AutoTrading from "@/pages/AutoTrading";
import NotFound from "@/pages/not-found";

function Router() {
  return (
    <Switch>
      <Route path="/" component={Dashboard} />
      <Route path="/analytics" component={Analytics} />
      <Route path="/security" component={Security} />
      <Route path="/alerts" component={Alerts} />
      <Route path="/auto-trading" component={AutoTrading} />
      <Route path="/settings" component={Settings} />
      <Route path="/saved-coins" component={SavedCoins} />
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <Toaster />
        <Router />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
