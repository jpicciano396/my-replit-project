import React, { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Slider } from "@/components/ui/slider";
import { useToast } from "@/hooks/use-toast";
import { Filter, X, Save, RotateCcw, DollarSign } from "lucide-react";
import { useQuery } from "@tanstack/react-query";

interface FilterPanelProps {
  trigger?: React.ReactNode;
}

export default function FilterPanel({ trigger }: FilterPanelProps) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  
  // Get paper trading accounts for position sizing info
  const { data: paperAccounts = [] } = useQuery({
    queryKey: ['/api/paper-trading/accounts'],
  });
  
  // Get selected paper account from localStorage
  const [selectedPaperAccount, setSelectedPaperAccount] = useState(() => {
    return localStorage.getItem('selectedPaperAccount') || '';
  });
  
  // Load filters from localStorage on mount
  const [filters, setFilters] = useState(() => {
    try {
      const saved = localStorage.getItem('filterSettings');
      if (saved) {
        return JSON.parse(saved);
      }
    } catch (error) {
      console.error('Error loading filter settings:', error);
    }
    return {
      minLiquidityUSD: 0,
      maxRiskScore: 80,
      minPotentialScore: 20,
      enableContractVerifiedOnly: false,
      enableLiquidityLockedOnly: false,
      excludeRugPulls: false,
    };
  });

  const saveFilters = () => {
    localStorage.setItem('filterSettings', JSON.stringify(filters));
    
    // Notify other components
    window.dispatchEvent(new CustomEvent('filterSettingsChanged', { 
      detail: { filterSettings: filters } 
    }));
    
    toast({
      title: "Filters Applied",
      description: "Your filter settings have been updated",
    });
    
    setOpen(false);
  };

  const resetFilters = () => {
    const defaultFilters = {
      minLiquidityUSD: 0,
      maxRiskScore: 80,
      minPotentialScore: 20,
      enableContractVerifiedOnly: false,
      enableLiquidityLockedOnly: false,
      excludeRugPulls: false,
    };
    setFilters(defaultFilters);
    toast({
      title: "Filters Reset",
      description: "All filters have been reset to default values",
    });
  };

  const cancelChanges = () => {
    // Reload from localStorage to cancel changes
    try {
      const saved = localStorage.getItem('filterSettings');
      if (saved) {
        setFilters(JSON.parse(saved));
      }
    } catch (error) {
      console.error('Error loading filter settings:', error);
    }
    setOpen(false);
    toast({
      title: "Changes Cancelled",
      description: "All unsaved changes have been discarded",
    });
  };

  const getActiveFilterCount = () => {
    let count = 0;
    if (filters.minLiquidityUSD > 1000) count++;
    if (filters.maxRiskScore < 80) count++;
    if (filters.minPotentialScore > 20) count++;
    if (filters.enableContractVerifiedOnly) count++;
    if (filters.enableLiquidityLockedOnly) count++;
    if (filters.excludeRugPulls) count++;
    return count;
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger || (
          <Button variant="outline" className="relative" data-testid="filter-trigger">
            <Filter className="h-4 w-4 mr-2" />
            Filters
            {getActiveFilterCount() > 0 && (
              <Badge variant="secondary" className="ml-2 h-5 px-1.5 text-xs">
                {getActiveFilterCount()}
              </Badge>
            )}
          </Button>
        )}
      </DialogTrigger>
      
      <DialogContent className="max-w-md max-h-[80vh] overflow-y-auto" data-testid="filter-dialog" aria-describedby="filter-description">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Filter className="h-5 w-5" />
            Token Filters
          </DialogTitle>
        </DialogHeader>
        <div id="filter-description" className="sr-only">
          Configure filtering options for token detection
        </div>

        <div className="space-y-6">
          {/* Position Sizing Info */}
          {selectedPaperAccount && (paperAccounts?.length || 0) > 0 && (
            <div className="p-3 bg-green-50 dark:bg-green-900/20 rounded-lg">
              <div className="flex items-center gap-2 mb-2">
                <DollarSign className="h-4 w-4 text-green-600" />
                <span className="text-sm font-medium">Paper Trading Position Size</span>
              </div>
              {(() => {
                const account = (paperAccounts as any[])?.find((acc: any) => acc.id === selectedPaperAccount);
                const balance = account ? parseFloat(account.currentBalance) : 0;
                const buyAmount = 100; // Default buy amount
                const sellAmount = 100; // Default sell amount  
                const exitAmount = 500; // Default exit amount
                const buyRisk = balance > 0 ? (buyAmount / balance * 100) : 0;
                const sellRisk = balance > 0 ? (sellAmount / balance * 100) : 0;
                const exitRisk = balance > 0 ? (exitAmount / balance * 100) : 0;
                
                // Calculate max risk per trade (assuming worst case 100% loss)
                const maxBuyLoss = buyAmount;
                const maxSellLoss = sellAmount; 
                const maxExitLoss = exitAmount;
                
                return (
                  <div className="text-xs space-y-1 text-muted-foreground">
                    <div className="font-medium text-green-700 dark:text-green-400">
                      Account: {account?.name || 'Unknown'} (${balance.toFixed(0)})
                    </div>
                    <div className="border-b border-border pb-1 mb-2">
                      <div className="font-medium text-orange-600">Max Risk Per Trade:</div>
                    </div>
                    <div>🚀 Buy Risk: ${maxBuyLoss} ({buyRisk.toFixed(1)}% of balance)</div>
                    <div>💰 Sell Risk: ${maxSellLoss} ({sellRisk.toFixed(1)}% of balance)</div>
                    <div>🚨 Exit Risk: ${maxExitLoss} ({exitRisk.toFixed(1)}% of balance)</div>
                  </div>
                );
              })()}
            </div>
          )}

          {/* Current Active Filters */}
          {getActiveFilterCount() > 0 && (
            <div className="p-3 bg-blue-50 dark:bg-blue-900/20 rounded-lg">
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm font-medium">Active Filters</span>
                <Badge variant="secondary">{getActiveFilterCount()}</Badge>
              </div>
              <div className="text-xs space-y-1 text-muted-foreground">
                {filters.minLiquidityUSD > 1000 && <div>Min Liquidity: ${filters.minLiquidityUSD.toLocaleString()}</div>}
                {filters.maxRiskScore < 80 && <div>Max Risk: {filters.maxRiskScore}%</div>}
                {filters.minPotentialScore > 20 && <div>Min Potential: {filters.minPotentialScore}%</div>}
                {filters.enableContractVerifiedOnly && <div>Contract Verified Only</div>}
                {filters.excludeRugPulls && <div>Exclude Rug Pulls</div>}
              </div>
            </div>
          )}

          {/* Liquidity Filter */}
          <div className="space-y-2">
            <Label htmlFor="liquidity">Minimum Liquidity (USD)</Label>
            <Input
              id="liquidity"
              type="number"
              value={filters.minLiquidityUSD}
              onChange={(e) => setFilters((prev: typeof filters) => ({
                ...prev,
                minLiquidityUSD: parseInt(e.target.value) || 0
              }))}
              data-testid="liquidity-filter"
            />
            <p className="text-xs text-muted-foreground">Filter out tokens with low liquidity</p>
          </div>

          {/* Risk Score Filter */}
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="risk">Maximum Risk Score (%)</Label>
              <Input
                id="risk"
                type="number"
                min="0"
                max="100"
                value={filters.maxRiskScore}
                onChange={(e) => setFilters((prev: typeof filters) => ({
                  ...prev,
                  maxRiskScore: parseInt(e.target.value) || 0
                }))}
                data-testid="risk-filter"
              />
              <p className="text-xs text-muted-foreground">Hide tokens above this risk level</p>
            </div>

            {/* Quick Risk Limit Tabs */}
            <div className="space-y-2">
              <Label className="text-sm font-medium">Quick Risk Limits</Label>
              <div className="grid grid-cols-4 gap-2">
                <Button
                  variant={filters.maxRiskScore === 5 ? "default" : "outline"}
                  size="sm"
                  onClick={() => setFilters((prev: typeof filters) => ({
                    ...prev,
                    maxRiskScore: 5
                  }))}
                  className="text-xs py-1 h-8"
                  data-testid="risk-tab-5"
                >
                  5%
                </Button>
                <Button
                  variant={filters.maxRiskScore === 10 ? "default" : "outline"}
                  size="sm"
                  onClick={() => setFilters((prev: typeof filters) => ({
                    ...prev,
                    maxRiskScore: 10
                  }))}
                  className="text-xs py-1 h-8"
                  data-testid="risk-tab-10"
                >
                  10%
                </Button>
                <Button
                  variant={filters.maxRiskScore === 20 ? "default" : "outline"}
                  size="sm"
                  onClick={() => setFilters((prev: typeof filters) => ({
                    ...prev,
                    maxRiskScore: 20
                  }))}
                  className="text-xs py-1 h-8"
                  data-testid="risk-tab-20"
                >
                  20%
                </Button>
                <Button
                  variant={filters.maxRiskScore === 50 ? "default" : "outline"}
                  size="sm"
                  onClick={() => setFilters((prev: typeof filters) => ({
                    ...prev,
                    maxRiskScore: 50
                  }))}
                  className="text-xs py-1 h-8"
                  data-testid="risk-tab-50"
                >
                  50%
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">Click to quickly set risk limit</p>
            </div>

            {/* Risk Slider */}
            <div className="space-y-3">
              <Label className="text-sm font-medium">Risk Slider: {filters.maxRiskScore}%</Label>
              <div className="px-2">
                <Slider
                  value={[filters.maxRiskScore]}
                  onValueChange={([value]) => setFilters((prev: typeof filters) => ({
                    ...prev,
                    maxRiskScore: value
                  }))}
                  max={100}
                  min={0}
                  step={1}
                  className="w-full"
                  data-testid="risk-slider"
                />
              </div>
              <div className="flex justify-between text-xs text-muted-foreground px-1">
                <span>0% (Safest)</span>
                <span>50% (Moderate)</span>
                <span>100% (Highest Risk)</span>
              </div>
              <p className="text-xs text-muted-foreground">Drag to fine-tune risk tolerance</p>
            </div>
          </div>

          {/* Potential Score Filter */}
          <div className="space-y-2">
            <Label htmlFor="potential">Minimum Potential Score (%)</Label>
            <Input
              id="potential"
              type="number"
              min="0"
              max="100"
              value={filters.minPotentialScore}
              onChange={(e) => setFilters((prev: typeof filters) => ({
                ...prev,
                minPotentialScore: parseInt(e.target.value) || 0
              }))}
              data-testid="potential-filter"
            />
            <p className="text-xs text-muted-foreground">Only show high-potential tokens</p>
          </div>

          {/* Toggle Filters */}
          <div className="space-y-3">
            <div className="flex items-center justify-between p-3 border rounded-lg">
              <div>
                <Label>Contract Verified Only</Label>
                <p className="text-xs text-muted-foreground">Only verified contracts</p>
              </div>
              <Switch
                checked={filters.enableContractVerifiedOnly}
                onCheckedChange={(checked) => setFilters((prev: typeof filters) => ({
                  ...prev,
                  enableContractVerifiedOnly: checked
                }))}
                data-testid="verified-filter"
              />
            </div>

            <div className="flex items-center justify-between p-3 border rounded-lg">
              <div>
                <Label>Exclude Rug Pulls</Label>
                <p className="text-xs text-muted-foreground">Hide suspicious tokens</p>
              </div>
              <Switch
                checked={filters.excludeRugPulls}
                onCheckedChange={(checked) => setFilters((prev: typeof filters) => ({
                  ...prev,
                  excludeRugPulls: checked
                }))}
                data-testid="rugpull-filter"
              />
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex gap-2 pt-4">
            <Button onClick={saveFilters} className="flex-1" data-testid="save-filters">
              <Save className="h-4 w-4 mr-2" />
              Apply Filters
            </Button>
            <Button variant="outline" onClick={resetFilters} data-testid="reset-filters">
              <X className="h-4 w-4 mr-2" />
              Reset
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}