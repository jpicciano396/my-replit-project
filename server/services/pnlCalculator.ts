// services/pnlCalculator.ts - ACCURATE PNL CALCULATIONS
export class PnLCalculator {
  
  calculateTradePnL(trade: any, currentPrice: number): {
    pnl: number;
    pnlPercent: number;
    isProfit: boolean;
  } {
    try {
      const entryPrice = parseFloat(trade.entryPrice || '0');
      const quantity = parseFloat(trade.quantity || '0');
      const fees = parseFloat(trade.fees || '0');

      // Validate inputs
      if (entryPrice <= 0 || quantity <= 0 || currentPrice <= 0) {
        console.warn(`Invalid PnL calculation inputs: entry=${entryPrice}, current=${currentPrice}, qty=${quantity}`);
        return {
          pnl: 0,
          pnlPercent: 0,
          isProfit: false
        };
      }

      // Calculate raw profit/loss
      const rawPnL = (currentPrice - entryPrice) * quantity;
      
      // Subtract fees
      const netPnL = rawPnL - fees;
      
      // Calculate percentage
      const pnlPercent = ((currentPrice - entryPrice) / entryPrice) * 100;
      
      // Ensure values are finite
      const safePnL = isFinite(netPnL) ? netPnL : 0;
      const safePnLPercent = isFinite(pnlPercent) ? pnlPercent : 0;

      return {
        pnl: Number(safePnL.toFixed(8)),
        pnlPercent: Number(safePnLPercent.toFixed(2)),
        isProfit: safePnL > 0
      };

    } catch (error) {
      console.error('PnL calculation error:', error);
      return {
        pnl: 0,
        pnlPercent: 0,
        isProfit: false
      };
    }
  }

  formatPnL(pnl: number): string {
    if (pnl === 0) return '$0.00';
    
    const sign = pnl > 0 ? '+' : '';
    const absValue = Math.abs(pnl);
    
    if (absValue < 0.01) {
      return `${sign}$${pnl.toFixed(8)}`;
    }
    
    return `${sign}$${pnl.toFixed(2)}`;
  }

  formatPnLPercent(pnlPercent: number): string {
    if (pnlPercent === 0) return '0.00%';
    
    const sign = pnlPercent > 0 ? '+' : '';
    return `${sign}${pnlPercent.toFixed(2)}%`;
  }

  getPnLColor(pnl: number): string {
    if (pnl > 0) return 'green';
    if (pnl < 0) return 'red';
    return 'gray';
  }

  calculatePortfolioPnL(trades: any[], currentPrices: Map<string, number>): {
    totalPnL: number;
    totalPnLPercent: number;
    totalInvested: number;
    profitableTrades: number;
    totalTrades: number;
  } {
    let totalPnL = 0;
    let totalInvested = 0;
    let profitableTrades = 0;

    for (const trade of trades) {
      const currentPrice = currentPrices.get(trade.tokenAddress) || 0;
      const entryPrice = parseFloat(trade.entryPrice || '0');
      const quantity = parseFloat(trade.quantity || '0');

      if (entryPrice > 0 && quantity > 0) {
        const tradeValue = entryPrice * quantity;
        totalInvested += tradeValue;

        if (currentPrice > 0) {
          const tradePnL = this.calculateTradePnL(trade, currentPrice);
          totalPnL += tradePnL.pnl;
          
          if (tradePnL.isProfit) {
            profitableTrades++;
          }
        }
      }
    }

    const totalPnLPercent = totalInvested > 0 ? (totalPnL / totalInvested) * 100 : 0;

    return {
      totalPnL: Number(totalPnL.toFixed(2)),
      totalPnLPercent: Number(totalPnLPercent.toFixed(2)),
      totalInvested: Number(totalInvested.toFixed(2)),
      profitableTrades,
      totalTrades: trades.length
    };
  }
}

export const pnlCalculator = new PnLCalculator();