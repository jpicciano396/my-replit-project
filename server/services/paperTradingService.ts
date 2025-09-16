import { eq, and } from 'drizzle-orm';
import { storage } from '../storage.js';
import { 
  paperTradingAccounts, 
  paperTradingTransactions, 
  paperTradingHoldings,
  tokens,
  type InsertPaperTradingAccount,
  type InsertPaperTradingTransaction,
  type InsertPaperTradingHolding,
  type PaperTradingAccount,
  type PaperTradingTransaction,
  type PaperTradingHolding,
  type Token
} from '@shared/schema.js';

interface TradeResult {
  success: boolean;
  message: string;
  transactionId?: string;
}

interface PortfolioSummary {
  account: PaperTradingAccount;
  holdings: (PaperTradingHolding & { token: Token })[];
  totalValue: number;
  totalPnL: number;
  totalPnLPercent: number;
  cashBalance: number;
}

export class PaperTradingService {
  // Create a new paper trading account
  async createAccount(data: InsertPaperTradingAccount): Promise<PaperTradingAccount> {
    const account = await db.insert(paperTradingAccounts).values({
      ...data,
      currentBalance: data.initialBalance,
      totalValue: data.initialBalance,
    }).returning();

    return account[0];
  }

  // Get all accounts for a user
  async getUserAccounts(userId: string): Promise<PaperTradingAccount[]> {
    return db.select()
      .from(paperTradingAccounts)
      .where(eq(paperTradingAccounts.userId, userId))
      .orderBy(paperTradingAccounts.createdAt);
  }

  // Get account by ID
  async getAccount(accountId: string): Promise<PaperTradingAccount | null> {
    const accounts = await db.select()
      .from(paperTradingAccounts)
      .where(eq(paperTradingAccounts.id, accountId));
    
    return accounts[0] || null;
  }

  // Get portfolio summary with current positions
  async getPortfolioSummary(accountId: string): Promise<PortfolioSummary | null> {
    const account = await this.getAccount(accountId);
    if (!account) return null;

    // Get current holdings with token info
    const holdings = await db.select({
      id: paperTradingHoldings.id,
      accountId: paperTradingHoldings.accountId,
      tokenId: paperTradingHoldings.tokenId,
      quantity: paperTradingHoldings.quantity,
      averageBuyPrice: paperTradingHoldings.averageBuyPrice,
      totalInvested: paperTradingHoldings.totalInvested,
      currentValue: paperTradingHoldings.currentValue,
      unrealizedPnL: paperTradingHoldings.unrealizedPnL,
      unrealizedPnLPercent: paperTradingHoldings.unrealizedPnLPercent,
      createdAt: paperTradingHoldings.createdAt,
      updatedAt: paperTradingHoldings.updatedAt,
      token: {
        id: tokens.id,
        address: tokens.address,
        name: tokens.name,
        symbol: tokens.symbol,
        network: tokens.network,
        currentPrice: tokens.currentPrice,
        priceChange24h: tokens.priceChange24h,
        liquidityUSD: tokens.liquidityUSD,
        marketCapUSD: tokens.marketCapUSD,
        volume24hUSD: tokens.volume24hUSD,
        riskScore: tokens.riskScore,
        potentialScore: tokens.potentialScore,
        holderCount: tokens.holderCount,
        contractVerified: tokens.contractVerified,
        isRugPull: tokens.isRugPull,
        launchedAt: tokens.launchedAt,
        discoveredAt: tokens.discoveredAt,
        dexAddress: tokens.dexAddress,
        initialPrice: tokens.initialPrice,
        metadata: tokens.metadata,
      }
    })
    .from(paperTradingHoldings)
    .innerJoin(tokens, eq(paperTradingHoldings.tokenId, tokens.id))
    .where(eq(paperTradingHoldings.accountId, accountId));

    // Update unrealized P&L for all holdings with current prices
    const updatedHoldings = [];
    let totalCurrentValue = 0;

    for (const holding of holdings) {
      const currentPrice = parseFloat(holding.token.currentPrice);
      const quantity = parseFloat(holding.quantity);
      const currentValue = currentPrice * quantity;
      const totalInvested = parseFloat(holding.totalInvested);
      const unrealizedPnL = currentValue - totalInvested;
      const unrealizedPnLPercent = totalInvested > 0 ? (unrealizedPnL / totalInvested) * 100 : 0;

      // Update the holding with current values
      await this.updateHoldingValues(holding.id, currentValue, unrealizedPnL, unrealizedPnLPercent);

      updatedHoldings.push({
        ...holding,
        currentValue: currentValue.toString(),
        unrealizedPnL: unrealizedPnL.toString(),
        unrealizedPnLPercent: unrealizedPnLPercent.toString(),
      });

      totalCurrentValue += currentValue;
    }

    const totalValue = parseFloat(account.currentBalance) + totalCurrentValue;
    const totalPnL = totalValue - parseFloat(account.initialBalance);
    const totalPnLPercent = parseFloat(account.initialBalance) > 0 ? 
      (totalPnL / parseFloat(account.initialBalance)) * 100 : 0;

    // Update account totals
    await this.updateAccountTotals(accountId, totalValue, totalPnL, totalPnLPercent);

    return {
      account: {
        ...account,
        totalValue: totalValue.toString(),
        totalPnL: totalPnL.toString(),
        totalPnLPercent: totalPnLPercent.toString(),
      },
      holdings: updatedHoldings,
      totalValue,
      totalPnL,
      totalPnLPercent,
      cashBalance: parseFloat(account.currentBalance),
    };
  }

  // Execute a buy order
  async buyToken(
    accountId: string, 
    tokenAddress: string, 
    usdAmount: number
  ): Promise<TradeResult> {
    const account = await this.getAccount(accountId);
    if (!account) {
      return { success: false, message: 'Account not found' };
    }

    const currentBalance = parseFloat(account.currentBalance);
    if (currentBalance < usdAmount) {
      return { success: false, message: 'Insufficient balance' };
    }

    // Get current token price
    const token = await db.select()
      .from(tokens)
      .where(eq(tokens.address, tokenAddress));

    if (token.length === 0) {
      return { success: false, message: 'Token not found' };
    }

    const currentToken = token[0];
    const currentPrice = parseFloat(currentToken.currentPrice);
    const quantity = usdAmount / currentPrice;

    try {
      // Start transaction
      await db.transaction(async (tx) => {
        // Record the transaction
        const transaction = await tx.insert(paperTradingTransactions).values({
          accountId,
          tokenId: currentToken.id,
          type: 'buy',
          quantity: quantity.toString(),
          price: currentPrice.toString(),
          totalValue: usdAmount.toString(),
          riskScoreAtExecution: currentToken.riskScore,
          potentialScoreAtExecution: currentToken.potentialScore,
          liquidityAtExecution: currentToken.liquidityUSD,
        }).returning();

        // Update or create holding
        const existingHolding = await tx.select()
          .from(paperTradingHoldings)
          .where(and(
            eq(paperTradingHoldings.accountId, accountId),
            eq(paperTradingHoldings.tokenId, currentToken.id)
          ));

        if (existingHolding.length > 0) {
          // Update existing holding
          const holding = existingHolding[0];
          const existingQuantity = parseFloat(holding.quantity);
          const existingInvested = parseFloat(holding.totalInvested);
          const newQuantity = existingQuantity + quantity;
          const newInvested = existingInvested + usdAmount;
          const newAveragePrice = newInvested / newQuantity;

          await tx.update(paperTradingHoldings)
            .set({
              quantity: newQuantity.toString(),
              totalInvested: newInvested.toString(),
              averageBuyPrice: newAveragePrice.toString(),
              updatedAt: new Date(),
            })
            .where(eq(paperTradingHoldings.id, holding.id));
        } else {
          // Create new holding
          await tx.insert(paperTradingHoldings).values({
            accountId,
            tokenId: currentToken.id,
            quantity: quantity.toString(),
            averageBuyPrice: currentPrice.toString(),
            totalInvested: usdAmount.toString(),
          });
        }

        // Update account balance
        const newBalance = currentBalance - usdAmount;
        const newTotalTrades = account.totalTrades + 1;
        
        await tx.update(paperTradingAccounts)
          .set({
            currentBalance: newBalance.toString(),
            totalTrades: newTotalTrades,
            updatedAt: new Date(),
          })
          .where(eq(paperTradingAccounts.id, accountId));

        return { success: true, message: 'Buy order executed successfully', transactionId: transaction[0].id };
      });

      return { success: true, message: 'Buy order executed successfully' };
    } catch (error) {
      console.error('Error executing buy order:', error);
      return { success: false, message: 'Failed to execute buy order' };
    }
  }

  // Execute a sell order
  async sellToken(
    accountId: string,
    tokenAddress: string,
    quantityToSell: number
  ): Promise<TradeResult> {
    const account = await this.getAccount(accountId);
    if (!account) {
      return { success: false, message: 'Account not found' };
    }

    // Get current token price
    const token = await db.select()
      .from(tokens)
      .where(eq(tokens.address, tokenAddress));

    if (token.length === 0) {
      return { success: false, message: 'Token not found' };
    }

    const currentToken = token[0];
    const currentPrice = parseFloat(currentToken.currentPrice);

    // Get current holding
    const holdings = await db.select()
      .from(paperTradingHoldings)
      .where(and(
        eq(paperTradingHoldings.accountId, accountId),
        eq(paperTradingHoldings.tokenId, currentToken.id)
      ));

    if (holdings.length === 0) {
      return { success: false, message: 'No holdings found for this token' };
    }

    const holding = holdings[0];
    const availableQuantity = parseFloat(holding.quantity);

    if (availableQuantity < quantityToSell) {
      return { success: false, message: 'Insufficient quantity to sell' };
    }

    const saleValue = quantityToSell * currentPrice;
    const averageBuyPrice = parseFloat(holding.averageBuyPrice);
    const totalInvested = parseFloat(holding.totalInvested);
    const soldPortion = quantityToSell / availableQuantity;
    const soldInvestment = totalInvested * soldPortion;
    const pnlUSD = saleValue - soldInvestment;
    const pnlPercent = soldInvestment > 0 ? (pnlUSD / soldInvestment) * 100 : 0;

    try {
      await db.transaction(async (tx) => {
        // Record the transaction
        await tx.insert(paperTradingTransactions).values({
          accountId,
          tokenId: currentToken.id,
          type: 'sell',
          quantity: quantityToSell.toString(),
          price: currentPrice.toString(),
          totalValue: saleValue.toString(),
          buyPrice: averageBuyPrice.toString(),
          pnlUSD: pnlUSD.toString(),
          pnlPercent: pnlPercent.toString(),
          riskScoreAtExecution: currentToken.riskScore,
          potentialScoreAtExecution: currentToken.potentialScore,
          liquidityAtExecution: currentToken.liquidityUSD,
        });

        // Update holding
        const newQuantity = availableQuantity - quantityToSell;
        const newTotalInvested = totalInvested - soldInvestment;

        if (newQuantity <= 0.000001) {
          // Remove holding if quantity is essentially zero
          await tx.delete(paperTradingHoldings)
            .where(eq(paperTradingHoldings.id, holding.id));
        } else {
          await tx.update(paperTradingHoldings)
            .set({
              quantity: newQuantity.toString(),
              totalInvested: newTotalInvested.toString(),
              updatedAt: new Date(),
            })
            .where(eq(paperTradingHoldings.id, holding.id));
        }

        // Update account balance and stats
        const newBalance = parseFloat(account.currentBalance) + saleValue;
        const newTotalTrades = account.totalTrades + 1;
        const newWinningTrades = pnlUSD > 0 ? account.winningTrades + 1 : account.winningTrades;
        const newWinRate = newTotalTrades > 0 ? (newWinningTrades / newTotalTrades) * 100 : 0;

        await tx.update(paperTradingAccounts)
          .set({
            currentBalance: newBalance.toString(),
            totalTrades: newTotalTrades,
            winningTrades: newWinningTrades,
            winRate: newWinRate.toString(),
            updatedAt: new Date(),
          })
          .where(eq(paperTradingAccounts.id, accountId));
      });

      return { success: true, message: 'Sell order executed successfully' };
    } catch (error) {
      console.error('Error executing sell order:', error);
      return { success: false, message: 'Failed to execute sell order' };
    }
  }

  // Get transaction history
  async getTransactionHistory(accountId: string): Promise<(PaperTradingTransaction & { token: Token })[]> {
    return db.select({
      id: paperTradingTransactions.id,
      accountId: paperTradingTransactions.accountId,
      tokenId: paperTradingTransactions.tokenId,
      type: paperTradingTransactions.type,
      status: paperTradingTransactions.status,
      quantity: paperTradingTransactions.quantity,
      price: paperTradingTransactions.price,
      totalValue: paperTradingTransactions.totalValue,
      riskScoreAtExecution: paperTradingTransactions.riskScoreAtExecution,
      potentialScoreAtExecution: paperTradingTransactions.potentialScoreAtExecution,
      liquidityAtExecution: paperTradingTransactions.liquidityAtExecution,
      buyPrice: paperTradingTransactions.buyPrice,
      pnlUSD: paperTradingTransactions.pnlUSD,
      pnlPercent: paperTradingTransactions.pnlPercent,
      executedAt: paperTradingTransactions.executedAt,
      token: {
        id: tokens.id,
        address: tokens.address,
        name: tokens.name,
        symbol: tokens.symbol,
        network: tokens.network,
        currentPrice: tokens.currentPrice,
        priceChange24h: tokens.priceChange24h,
        liquidityUSD: tokens.liquidityUSD,
        marketCapUSD: tokens.marketCapUSD,
        volume24hUSD: tokens.volume24hUSD,
        riskScore: tokens.riskScore,
        potentialScore: tokens.potentialScore,
        holderCount: tokens.holderCount,
        contractVerified: tokens.contractVerified,
        isRugPull: tokens.isRugPull,
        launchedAt: tokens.launchedAt,
        discoveredAt: tokens.discoveredAt,
        dexAddress: tokens.dexAddress,
        initialPrice: tokens.initialPrice,
        metadata: tokens.metadata,
      }
    })
    .from(paperTradingTransactions)
    .innerJoin(tokens, eq(paperTradingTransactions.tokenId, tokens.id))
    .where(eq(paperTradingTransactions.accountId, accountId))
    .orderBy(paperTradingTransactions.executedAt);
  }

  // Update account balance (for resetting)
  async updateAccountBalance(accountId: string, newBalance: number): Promise<boolean> {
    try {
      await db.update(paperTradingAccounts)
        .set({
          currentBalance: newBalance.toString(),
          initialBalance: newBalance.toString(),
          totalValue: newBalance.toString(),
          totalPnL: '0',
          totalPnLPercent: '0',
          totalTrades: 0,
          winningTrades: 0,
          winRate: '0',
          updatedAt: new Date(),
        })
        .where(eq(paperTradingAccounts.id, accountId));

      // Clear all holdings
      await db.delete(paperTradingHoldings)
        .where(eq(paperTradingHoldings.accountId, accountId));

      return true;
    } catch (error) {
      console.error('Error updating account balance:', error);
      return false;
    }
  }

  // Helper methods
  private async updateHoldingValues(
    holdingId: string,
    currentValue: number,
    unrealizedPnL: number,
    unrealizedPnLPercent: number
  ): Promise<void> {
    await db.update(paperTradingHoldings)
      .set({
        currentValue: currentValue.toString(),
        unrealizedPnL: unrealizedPnL.toString(),
        unrealizedPnLPercent: unrealizedPnLPercent.toString(),
        updatedAt: new Date(),
      })
      .where(eq(paperTradingHoldings.id, holdingId));
  }

  private async updateAccountTotals(
    accountId: string,
    totalValue: number,
    totalPnL: number,
    totalPnLPercent: number
  ): Promise<void> {
    await db.update(paperTradingAccounts)
      .set({
        totalValue: totalValue.toString(),
        totalPnL: totalPnL.toString(),
        totalPnLPercent: totalPnLPercent.toString(),
        updatedAt: new Date(),
      })
      .where(eq(paperTradingAccounts.id, accountId));
  }
}

export const paperTradingService = new PaperTradingService();