import { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";

export default function SimpleFilters() {
  const { toast } = useToast();
  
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
      minLiquidityUSD: 5000,
      maxRiskScore: 50,
      minPotentialScore: 30,
      enableContractVerifiedOnly: false,
      enableLiquidityLockedOnly: false,
      excludeRugPulls: true,
    };
  });

  const saveFilters = () => {
    localStorage.setItem('filterSettings', JSON.stringify(filters));
    
    // Notify other components
    window.dispatchEvent(new CustomEvent('filterSettingsChanged', { 
      detail: { filterSettings: filters } 
    }));
    
    toast({
      title: "Filters Saved",
      description: "Your filter settings have been applied to the token feed",
    });
  };

  return (
    <Card className="w-full">
      <CardHeader>
        <CardTitle>Token Filters</CardTitle>
      </CardHeader>
      <CardContent className="space-y-6">
        
        {/* Current Status */}
        <div className="p-4 bg-blue-50 dark:bg-blue-900/20 rounded-lg">
          <h4 className="font-medium mb-2">Active Filters</h4>
          <div className="text-sm space-y-1">
            <div>Min Liquidity: ${filters.minLiquidityUSD.toLocaleString()}</div>
            <div>Max Risk: {filters.maxRiskScore}%</div>
            <div>Min Potential: {filters.minPotentialScore}%</div>
            <div>Exclude Rugs: {filters.excludeRugPulls ? 'Yes' : 'No'}</div>
          </div>
        </div>

        {/* Liquidity */}
        <div>
          <Label htmlFor="liquidity">Minimum Liquidity (USD)</Label>
          <Input
            id="liquidity"
            type="number"
            value={filters.minLiquidityUSD}
            onChange={(e) => setFilters((prev: any) => ({
              ...prev,
              minLiquidityUSD: parseInt(e.target.value) || 0
            }))}
            className="mt-2"
          />
        </div>

        {/* Risk Score */}
        <div>
          <Label htmlFor="risk">Maximum Risk Score (%)</Label>
          <Input
            id="risk"
            type="number"
            min="0"
            max="100"
            value={filters.maxRiskScore}
            onChange={(e) => setFilters((prev: any) => ({
              ...prev,
              maxRiskScore: parseInt(e.target.value) || 0
            }))}
            className="mt-2"
          />
        </div>

        {/* Potential Score */}
        <div>
          <Label htmlFor="potential">Minimum Potential Score (%)</Label>
          <Input
            id="potential"
            type="number"
            min="0"
            max="100"
            value={filters.minPotentialScore}
            onChange={(e) => setFilters((prev: any) => ({
              ...prev,
              minPotentialScore: parseInt(e.target.value) || 0
            }))}
            className="mt-2"
          />
        </div>

        {/* Toggles */}
        <div className="space-y-3">
          <div className="flex items-center justify-between p-3 border rounded">
            <Label>Exclude Rug Pulls</Label>
            <Switch
              checked={filters.excludeRugPulls}
              onCheckedChange={(checked) => setFilters((prev: any) => ({
                ...prev,
                excludeRugPulls: checked
              }))}
            />
          </div>

          <div className="flex items-center justify-between p-3 border rounded">
            <Label>Contract Verified Only</Label>
            <Switch
              checked={filters.enableContractVerifiedOnly}
              onCheckedChange={(checked) => setFilters((prev: any) => ({
                ...prev,
                enableContractVerifiedOnly: checked
              }))}
            />
          </div>

          <div className="flex items-center justify-between p-3 border rounded">
            <Label>Liquidity Locked Only</Label>
            <Switch
              checked={filters.enableLiquidityLockedOnly}
              onCheckedChange={(checked) => setFilters((prev: any) => ({
                ...prev,
                enableLiquidityLockedOnly: checked
              }))}
            />
          </div>
        </div>

        <Button onClick={saveFilters} className="w-full">
          Save Filter Settings
        </Button>

      </CardContent>
    </Card>
  );
}