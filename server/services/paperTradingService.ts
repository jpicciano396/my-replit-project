import { storage } from '../storage.js';
import { 
  type InsertPaperTradingAccount,
  type InsertPaperTradingTransaction,
  type InsertPaperTradingHolding,
  type PaperTradingAccount,
  type PaperTradingTransaction,
  type PaperTradingHolding,
  type Token
} from '@shared/schema.js';
import type { IStorage } from '../storage.js';
import { MLPatternEngine } from './mlPatternEngine.js';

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
  private storage: IStorage;
  private mlEngine: MLPatternEngine;

  constructor(storage: IStorage) {
    this.storage = storage;
    this.mlEngine = new MLPatternEngine();
  }

  // Create a new paper trading account
  async createAccount(data: InsertPaperTradingAccount): Promise<PaperTradingAccount> {
    return this.storage.createPaperTradingAccount(data);
  }

  // Get all accounts for a user
  async getUserAccounts(userId: string): Promise<PaperTradingAccount[]> {
    return this.storage.getUserPaperTradingAccounts(userId);
  }

  // Get account by ID
  async getAccount(accountId: string): Promise<PaperTradingAccount | null> {
    const account = await this.storage.getPaperTradingAccount(accountId);
    return account || null;
  }

  // Update account (for pause/resume functionality)
  async updateAccount(accountId: string, updateData: any): Promise<PaperTradingAccount | null> {
    try {
      await this.storage.updatePaperTradingAccount(accountId, updateData);
      return this.getAccount(accountId);
    } catch (error) {
      console.error('Error updating paper trading account:', error);
      return null;
    }
  }

  // Delete account (for permanent closure)
  async deleteAccount(accountId: string): Promise<boolean> {
    try {
      await this.storage.deletePaperTradingAccount(accountId);
      return true;
    } catch (error) {
      console.error('Error deleting paper trading account:', error);
      return false;
    }
  }

  // Get portfolio summary with current positions
  async getPortfolioSummary(accountId: string): Promise<PortfolioSummary | null> {
    const account = await this.getAccount(accountId);
    if (!account) return null;

    // Get current holdings with token info
    const holdings = await this.storage.getPaperTradingHoldings(accountId);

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
    console.log(`📊 PAPER TRADING: Buy attempt - Account: ${accountId}, Token: ${tokenAddress}, Amount: $${usdAmount}`);
    
    const account = await this.getAccount(accountId);
    if (!account) {
      console.log(`❌ PAPER TRADING: Account not found - ${accountId}`);
      return { success: false, message: 'Account not found' };
    }

    console.log(`💰 PAPER TRADING: Account found - Name: ${account.name}, Balance: $${account.currentBalance}`);
    
    const currentBalance = parseFloat(account.currentBalance);
    if (currentBalance < usdAmount) {
      console.log(`❌ PAPER TRADING: Insufficient balance - Need: $${usdAmount}, Have: $${currentBalance}`);
      return { success: false, message: 'Insufficient balance' };
    }

    // Get current token price
    const token = await this.storage.getTokenByAddress(tokenAddress);
    if (!token) {
      return { success: false, message: 'Token not found' };
    }

    const currentPrice = parseFloat(token.currentPrice);
    const quantity = usdAmount / currentPrice;

    try {
      // Record the transaction
      const transaction = await this.storage.createPaperTradingTransaction({
        accountId,
        tokenId: token.id,
        type: 'buy',
        quantity: quantity.toString(),
        price: currentPrice.toString(),
        totalValue: usdAmount.toString(),
        riskScoreAtExecution: token.riskScore,
        potentialScoreAtExecution: token.potentialScore,
        liquidityAtExecution: token.liquidityUSD,
      });

      // Update or create holding
      const existingHolding = await this.storage.getPaperTradingHolding(accountId, token.id);

      if (existingHolding) {
        // Update existing holding
        const existingQuantity = parseFloat(existingHolding.quantity);
        const existingInvested = parseFloat(existingHolding.totalInvested);
        const newQuantity = existingQuantity + quantity;
        const newInvested = existingInvested + usdAmount;
        const newAveragePrice = newInvested / newQuantity;

        await this.storage.updatePaperTradingHolding(existingHolding.id, {
          quantity: newQuantity.toString(),
          totalInvested: newInvested.toString(),
          averageBuyPrice: newAveragePrice.toString(),
          updatedAt: new Date(),
        });
      } else {
        // Create new holding
        await this.storage.createPaperTradingHolding({
          accountId,
          tokenId: token.id,
          quantity: quantity.toString(),
          averageBuyPrice: currentPrice.toString(),
          totalInvested: usdAmount.toString(),
        });
      }

      // Update account balance
      const newBalance = currentBalance - usdAmount;
      const newTotalTrades = (account.totalTrades || 0) + 1;
      
      await this.storage.updatePaperTradingAccount(accountId, {
        currentBalance: newBalance.toString(),
        totalTrades: newTotalTrades,
        updatedAt: new Date(),
      });

      return { success: true, message: 'Buy order executed successfully', transactionId: transaction.id };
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
    const token = await this.storage.getTokenByAddress(tokenAddress);
    if (!token) {
      return { success: false, message: 'Token not found' };
    }

    const currentPrice = parseFloat(token.currentPrice);

    // Get current holding
    const holding = await this.storage.getPaperTradingHolding(accountId, token.id);
    if (!holding) {
      return { success: false, message: 'No holdings found for this token' };
    }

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
      // Record the transaction
      await this.storage.createPaperTradingTransaction({
        accountId,
        tokenId: token.id,
        type: 'sell',
        quantity: quantityToSell.toString(),
        price: currentPrice.toString(),
        totalValue: saleValue.toString(),
        buyPrice: averageBuyPrice.toString(),
        pnlUSD: pnlUSD.toString(),
        pnlPercent: pnlPercent.toString(),
        riskScoreAtExecution: token.riskScore,
        potentialScoreAtExecution: token.potentialScore,
        liquidityAtExecution: token.liquidityUSD,
      });

      // Update holding
      const newQuantity = availableQuantity - quantityToSell;
      const newTotalInvested = totalInvested - soldInvestment;

      if (newQuantity <= 0.000001) {
        // Remove holding if quantity is essentially zero
        await this.storage.deletePaperTradingHolding(holding.id);
      } else {
        await this.storage.updatePaperTradingHolding(holding.id, {
          quantity: newQuantity.toString(),
          totalInvested: newTotalInvested.toString(),
          updatedAt: new Date(),
        });
      }

      // Update account balance and stats
      const newBalance = parseFloat(account.currentBalance) + saleValue;
      const newTotalTrades = (account.totalTrades || 0) + 1;
      const newWinningTrades = (account.winningTrades || 0) + (pnlUSD > 0 ? 1 : 0);
      const newWinRate = newTotalTrades > 0 ? (newWinningTrades / newTotalTrades) * 100 : 0;

      await this.storage.updatePaperTradingAccount(accountId, {
        currentBalance: newBalance.toString(),
        totalTrades: newTotalTrades,
        winningTrades: newWinningTrades,
        winRate: newWinRate.toString(),
        updatedAt: new Date(),
      });

      return { success: true, message: 'Sell order executed successfully' };
    } catch (error) {
      console.error('Error executing sell order:', error);
      return { success: false, message: 'Failed to execute sell order' };
    }
  }

  // Get transaction history
  async getTransactionHistory(accountId: string): Promise<(PaperTradingTransaction & { token: Token })[]> {
    return this.storage.getPaperTradingTransactions(accountId);
  }

  // Update account balance (for resetting)
  async updateAccountBalance(accountId: string, newBalance: number): Promise<boolean> {
    try {
      await this.storage.updatePaperTradingAccount(accountId, {
        currentBalance: newBalance.toString(),
        initialBalance: newBalance.toString(),
        totalValue: newBalance.toString(),
        totalPnL: '0',
        totalPnLPercent: '0',
        totalTrades: 0,
        winningTrades: 0,
        winRate: '0',
        updatedAt: new Date(),
      });

      // Clear all holdings for this account
      const holdings = await this.storage.getPaperTradingHoldings(accountId);
      for (const holding of holdings) {
        await this.storage.deletePaperTradingHolding(holding.id);
      }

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
    // Cap values to prevent database numeric field overflow
    const cappedCurrentValue = Math.min(Math.max(currentValue, -9999999999999), 9999999999999);
    const cappedUnrealizedPnL = Math.min(Math.max(unrealizedPnL, -9999999999999), 9999999999999);
    const cappedUnrealizedPnLPercent = Math.min(Math.max(unrealizedPnLPercent, -999.9999), 999.9999);
    
    await this.storage.updatePaperTradingHolding(holdingId, {
      currentValue: cappedCurrentValue.toFixed(2),
      unrealizedPnL: cappedUnrealizedPnL.toFixed(2),
      unrealizedPnLPercent: cappedUnrealizedPnLPercent.toFixed(4),
      updatedAt: new Date(),
    });
  }

  private async updateAccountTotals(
    accountId: string,
    totalValue: number,
    totalPnL: number,
    totalPnLPercent: number
  ): Promise<void> {
    // Cap values to prevent database numeric field overflow (precision 15,2)
    const cappedTotalValue = Math.min(Math.max(totalValue, -9999999999999), 9999999999999);
    const cappedTotalPnL = Math.min(Math.max(totalPnL, -9999999999999), 9999999999999);
    const cappedTotalPnLPercent = Math.min(Math.max(totalPnLPercent, -999.9999), 999.9999);
    
    await this.storage.updatePaperTradingAccount(accountId, {
      totalValue: cappedTotalValue.toFixed(2),
      totalPnL: cappedTotalPnL.toFixed(2),
      totalPnLPercent: cappedTotalPnLPercent.toFixed(4),
      updatedAt: new Date(),
    });
  }

  // 🧠 ML LEARNING: Learn from completed trades
  async learnFromTrade(
    tokenAddress: string,
    originalPrediction: any,
    originalFeatures: any,
    actualReturn: number,
    tradeDurationMinutes: number
  ): Promise<void> {
    const wasSuccessful = actualReturn > 0; // Positive return = successful trade
    
    console.log(`🧠 LEARNING FROM TRADE: ${tokenAddress}`);
    console.log(`   Return: ${(actualReturn * 100).toFixed(2)}% | Success: ${wasSuccessful}`);
    
    this.mlEngine.learnFromTrade(
      tokenAddress,
      originalPrediction,
      originalFeatures,
      actualReturn,
      tradeDurationMinutes,
      wasSuccessful
    );
  }

  // Enhanced position monitoring with ML feedback
  async monitorPositionsForLearning(): Promise<void> {
    try {
      const accounts = await this.storage.getUserPaperTradingAccounts('system-ai');
      
      for (const account of accounts) {
        const holdings = await this.storage.getPaperTradingHoldings(account.id);
        
        for (const holding of holdings) {
          const token = await this.storage.getToken(holding.tokenId);
          if (!token) continue;
          
          const currentReturn = parseFloat(holding.unrealizedPnLPercent) / 100; // Convert percentage to decimal
          const tradeDurationMinutes = Math.abs(new Date().getTime() - new Date(holding.createdAt).getTime()) / (1000 * 60);
          
          // Learn from positions that have been held for significant duration (>30 mins) and have meaningful movement
          if (tradeDurationMinutes > 30 && Math.abs(currentReturn) > 0.1) { // 10% movement threshold
            
            // Get original token metadata for ML features and prediction
            let metadata = null;
            try {
              metadata = token.metadata && typeof token.metadata === 'string' ? JSON.parse(token.metadata) : token.metadata;
            } catch (error) {
              console.warn(`⚠️ Failed to parse token metadata for ${token.symbol}:`, error);
              metadata = null;
            }
            if (metadata && metadata.analysis && metadata.analysis.mlAnalysis) {
              console.log(`🧠 LEARNING from active position: ${token.symbol} (${(currentReturn * 100).toFixed(1)}% return)`);
              
              await this.learnFromTrade(
                token.address,
                metadata.analysis.mlAnalysis,
                metadata.features || {}, // We need to store features in metadata
                currentReturn,
                tradeDurationMinutes
              );
            }
          }
        }
      }
    } catch (error) {
      console.error('❌ Error in ML position monitoring:', error);
    }
  }

  // Get all accounts (for admin/system access)
  async getAllAccounts(): Promise<PaperTradingAccount[]> {
    return this.storage.getAllPaperTradingAccounts();
  }

  // Get account with holdings (combined data)
  async getAccountWithHoldings(accountId: string): Promise<PortfolioSummary | null> {
    return this.getPortfolioSummary(accountId);
  }

  // Get recent trades for an account
  async getRecentTrades(accountId: string, limit: number = 50): Promise<(PaperTradingTransaction & { token: Token })[]> {
    const transactions = await this.storage.getPaperTradingTransactions(accountId);
    return transactions.slice(0, limit);
  }

  // Clear all trading transactions for an account
  async clearAllTrades(accountId: string): Promise<boolean> {
    try {
      await this.storage.clearPaperTradingTransactions(accountId);
      console.log(`✅ Cleared all trades for account: ${accountId}`);
      return true;
    } catch (error) {
      console.error('❌ Error clearing trades:', error);
      return false;
    }
  }

  // Get enhanced ML predictions for tokens
  getEnhancedPrediction(features: any): any {
    return this.mlEngine.getEnhancedPrediction(features);
  }
}

export const paperTradingService = new PaperTradingService(storage);