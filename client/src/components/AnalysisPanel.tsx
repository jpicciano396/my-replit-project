import { Card } from "@/components/ui/card";

export default function AnalysisPanel() {
  return (
    <Card className="bg-card rounded-lg card-glow">
      <div className="p-4 border-b border-border">
        <h3 className="font-semibold">Contract Analysis</h3>
      </div>
      <div className="p-4 space-y-4">
        <div className="text-center text-muted-foreground py-8">
          <i className="fas fa-search text-2xl mb-2"></i>
          <p className="text-sm">Select a token to analyze</p>
          <p className="text-xs">Detailed contract analysis will appear here</p>
        </div>
      </div>
    </Card>
  );
}
