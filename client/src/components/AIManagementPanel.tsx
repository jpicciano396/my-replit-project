import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Brain, Trash2, RefreshCw, AlertTriangle, TrendingUp, TrendingDown, Activity } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';

interface AIInsights {
  patternStats: { total: number, active: number, avoided: number, archived: number };
  qualityMetrics: { good: number, corrupted: number, suspect: number };
  performanceStats: { avgReturn: number, successRate: number, totalTrades: number };
  confidenceDistribution: { high: number, medium: number, low: number };
  recentPatterns: Array<{ key: string, outcome: number, trades: number, confidence: number }>;
}

export default function AIManagementPanel() {
  const [showClearDialog, setShowClearDialog] = useState(false);
  const [clearType, setClearType] = useState<'corrupted' | 'bad-patterns' | 'full-reset'>('corrupted');
  const [hoursBack, setHoursBack] = useState('24');
  const [lossThreshold, setLossThreshold] = useState('-20');
  
  const { toast } = useToast();
  const queryClient = useQueryClient();

  // Get AI insights
  const { data: insights, isLoading } = useQuery<AIInsights>({
    queryKey: ['/api/ai/insights'],
    refetchInterval: 5000, // Refresh every 5 seconds
  });

  // Clear corrupted patterns mutation
  const clearCorruptedMutation = useMutation({
    mutationFn: async (hours: number) => {
      const response = await fetch('/api/ai/clear-corrupted', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hours }),
      });
      if (!response.ok) throw new Error('Failed to clear corrupted patterns');
      return response.json();
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['/api/ai/insights'] });
      toast({
        title: "✅ Corrupted Patterns Cleared",
        description: `Marked ${data.markedCount} patterns for avoidance from the last ${hoursBack} hours.`,
      });
      setShowClearDialog(false);
    },
    onError: (error: any) => {
      toast({
        title: "❌ Clearing Failed",
        description: error.message || "Failed to clear corrupted patterns",
        variant: "destructive",
      });
    },
  });

  // Clear bad patterns mutation
  const clearBadPatternsMutation = useMutation({
    mutationFn: async (threshold: number) => {
      const response = await fetch('/api/ai/clear-bad-patterns', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lossThreshold: threshold }),
      });
      if (!response.ok) throw new Error('Failed to clear bad patterns');
      return response.json();
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['/api/ai/insights'] });
      toast({
        title: "✅ Bad Patterns Cleared",
        description: `Removed ${data.patternsCleared} patterns with losses worse than ${lossThreshold}%.`,
      });
      setShowClearDialog(false);
    },
    onError: (error: any) => {
      toast({
        title: "❌ Clearing Failed",
        description: error.message || "Failed to clear bad patterns",
        variant: "destructive",
      });
    },
  });

  // Full reset mutation
  const fullResetMutation = useMutation({
    mutationFn: async () => {
      const response = await fetch('/api/ai/full-reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      if (!response.ok) throw new Error('Failed to reset AI');
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/ai/insights'] });
      toast({
        title: "🧠 AI Memory Reset",
        description: "Complete fresh start - all patterns and learning cleared.",
        variant: "destructive",
      });
      setShowClearDialog(false);
    },
    onError: (error: any) => {
      toast({
        title: "❌ Reset Failed",
        description: error.message || "Failed to reset AI",
        variant: "destructive",
      });
    },
  });

  const handleClear = () => {
    if (clearType === 'corrupted') {
      clearCorruptedMutation.mutate(parseInt(hoursBack));
    } else if (clearType === 'bad-patterns') {
      clearBadPatternsMutation.mutate(parseInt(lossThreshold));
    } else if (clearType === 'full-reset') {
      fullResetMutation.mutate();
    }
  };

  if (isLoading || !insights) {
    return (
      <div className="bg-card rounded-lg card-glow p-2">
        <h3 className="font-semibold mb-2 text-xs flex items-center gap-1">
          <Brain className="h-3 w-3" />
          AI Engine
        </h3>
        <div className="flex items-center justify-center h-16">
          <RefreshCw className="h-4 w-4 animate-spin text-muted-foreground" />
        </div>
      </div>
    );
  }

  return (
    <div className="bg-card rounded-lg card-glow p-2" data-testid="ai-management-panel">
      <h3 className="font-semibold mb-2 text-xs flex items-center gap-1">
        <Brain className="h-3 w-3" />
        AI Engine
      </h3>
      
      {/* AI Stats Grid */}
      <div className="space-y-2">
        {/* Pattern Status */}
        <div className="bg-muted/30 rounded p-1">
          <div className="text-[10px] text-muted-foreground mb-1">Patterns</div>
          <div className="flex justify-between text-[10px]">
            <span>Active: <Badge variant="default" className="text-[8px] px-1 py-0 ml-1">{insights.patternStats?.active || 0}</Badge></span>
            <span>Avoided: <Badge variant="destructive" className="text-[8px] px-1 py-0 ml-1">{insights.patternStats?.avoided || 0}</Badge></span>
          </div>
        </div>

        {/* Performance Stats */}
        <div className="bg-muted/30 rounded p-1">
          <div className="text-[10px] text-muted-foreground mb-1">Performance</div>
          <div className="grid grid-cols-3 gap-1 text-center">
            <div>
              <div className={`text-[10px] font-bold ${(insights.performanceStats?.successRate || 0) >= 50 ? 'text-green-400' : 'text-red-400'}`}>
                {(insights.performanceStats?.successRate || 0).toFixed(0)}%
              </div>
              <div className="text-[8px] text-muted-foreground">Success</div>
            </div>
            <div>
              <div className={`text-[10px] font-bold ${(insights.performanceStats?.avgReturn || 0) >= 0 ? 'text-green-400' : 'text-red-400'}`}>
                {(insights.performanceStats?.avgReturn || 0).toFixed(0)}%
              </div>
              <div className="text-[8px] text-muted-foreground">Return</div>
            </div>
            <div>
              <div className="text-[10px] font-bold text-blue-300">{insights.performanceStats?.totalTrades || 0}</div>
              <div className="text-[8px] text-muted-foreground">Trades</div>
            </div>
          </div>
        </div>

        {/* Data Quality */}
        <div className="bg-muted/30 rounded p-1">
          <div className="text-[10px] text-muted-foreground mb-1">Data Quality</div>
          <div className="grid grid-cols-3 gap-1 text-center">
            <div>
              <div className="text-[10px] font-bold text-green-400">{insights.qualityMetrics?.good || 0}</div>
              <div className="text-[8px] text-muted-foreground">Good</div>
            </div>
            <div>
              <div className="text-[10px] font-bold text-yellow-400">{insights.qualityMetrics?.suspect || 0}</div>
              <div className="text-[8px] text-muted-foreground">Suspect</div>
            </div>
            <div>
              <div className="text-[10px] font-bold text-red-400">{insights.qualityMetrics?.corrupted || 0}</div>
              <div className="text-[8px] text-muted-foreground">Corrupted</div>
            </div>
          </div>
        </div>

        {/* Recent Top Patterns - Compact */}
        <div className="bg-muted/30 rounded p-1">
          <div className="text-[10px] text-muted-foreground mb-1">Top Patterns</div>
          <div className="space-y-0.5 max-h-16 overflow-y-auto">
            {(insights.recentPatterns || []).slice(0, 3).map((pattern, index) => (
              <div key={pattern.key} className="flex justify-between items-center text-[10px]">
                <span className="font-mono text-[9px] truncate max-w-12">{pattern.key}</span>
                <div className="flex items-center gap-0.5">
                  <span className={`font-semibold ${pattern.outcome >= 0 ? 'text-green-400' : 'text-red-400'}`}>
                    {pattern.outcome.toFixed(0)}%
                  </span>
                  <Badge variant="outline" className="text-[7px] px-0.5 py-0">{pattern.trades}</Badge>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Management Controls */}
        <div>
          <Dialog open={showClearDialog} onOpenChange={setShowClearDialog}>
            <DialogTrigger asChild>
              <Button variant="outline" size="sm" className="w-full text-[10px] h-6" data-testid="button-manage-ai">
                <AlertTriangle className="h-2 w-2 mr-1" />
                Manage
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>AI Memory Management</DialogTitle>
                <DialogDescription>
                  Manage AI's learned patterns using mathematical analysis only.
                </DialogDescription>
              </DialogHeader>
              
              <div className="space-y-4">
                <div className="space-y-3">
                  <Label>Clear Type</Label>
                  <div className="space-y-2">
                    <div className="flex items-center space-x-2">
                      <input
                        type="radio"
                        id="corrupted"
                        name="clearType"
                        value="corrupted"
                        checked={clearType === 'corrupted'}
                        onChange={(e) => setClearType(e.target.value as any)}
                      />
                      <label htmlFor="corrupted" className="text-sm">
                        Mark corrupted patterns (rate-limit data) for avoidance
                      </label>
                    </div>
                    <div className="flex items-center space-x-2">
                      <input
                        type="radio"
                        id="bad-patterns"
                        name="clearType"
                        value="bad-patterns"
                        checked={clearType === 'bad-patterns'}
                        onChange={(e) => setClearType(e.target.value as any)}
                      />
                      <label htmlFor="bad-patterns" className="text-sm">
                        Remove patterns with loss threshold
                      </label>
                    </div>
                    <div className="flex items-center space-x-2">
                      <input
                        type="radio"
                        id="full-reset"
                        name="clearType"
                        value="full-reset"
                        checked={clearType === 'full-reset'}
                        onChange={(e) => setClearType(e.target.value as any)}
                      />
                      <label htmlFor="full-reset" className="text-sm text-red-400">
                        Complete AI reset (extreme cases only)
                      </label>
                    </div>
                  </div>
                </div>

                {clearType === 'corrupted' && (
                  <div className="space-y-2">
                    <Label htmlFor="hours">Hours back to check</Label>
                    <Input
                      id="hours"
                      type="number"
                      value={hoursBack}
                      onChange={(e) => setHoursBack(e.target.value)}
                      placeholder="24"
                    />
                  </div>
                )}

                {clearType === 'bad-patterns' && (
                  <div className="space-y-2">
                    <Label htmlFor="threshold">Loss threshold (%)</Label>
                    <Input
                      id="threshold"
                      type="number"
                      value={lossThreshold}
                      onChange={(e) => setLossThreshold(e.target.value)}
                      placeholder="-20"
                    />
                  </div>
                )}

                <div className="flex justify-end space-x-3">
                  <Button
                    variant="outline"
                    onClick={() => setShowClearDialog(false)}
                  >
                    Cancel
                  </Button>
                  <Button
                    onClick={handleClear}
                    disabled={clearCorruptedMutation.isPending || clearBadPatternsMutation.isPending || fullResetMutation.isPending}
                    variant={clearType === 'full-reset' ? 'destructive' : 'default'}
                    data-testid="button-confirm-clear"
                  >
                    {clearCorruptedMutation.isPending || clearBadPatternsMutation.isPending || fullResetMutation.isPending ? (
                      <RefreshCw className="h-4 w-4 animate-spin" />
                    ) : (
                      'Confirm'
                    )}
                  </Button>
                </div>
              </div>
            </DialogContent>
          </Dialog>
        </div>
      </div>
    </div>
  );
}