// DatabaseStorage implementation using Drizzle ORM
// This file was created using the javascript_database blueprint

import { 
  users, tokens, alerts, scannerStats, autoBuySettings, autoBuyTransactions,
  paperTradingAccounts, paperTradingTransactions, paperTradingHoldings,
  type User, type InsertUser,
  type Token, type InsertToken,
  type Alert, type InsertAlert,
  type ScannerStats,
  type AutoBuySettings, type InsertAutoBuySettings,
  type AutoBuyTransaction, type InsertAutoBuyTransaction,
  type PaperTradingAccount, type InsertPaperTradingAccount,
  type PaperTradingTransaction, type InsertPaperTradingTransaction,
  type PaperTradingHolding, type InsertPaperTradingHolding
} from "@shared/schema";
import { db } from "./db";
import { eq, desc, and, or, ilike, sql } from "drizzle-orm";
import { randomUUID } from "crypto";
import type { IStorage } from "./storage";

export class DatabaseStorage implements IStorage {
  // User methods
  async getUser(id: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.id, id));
    return user || undefined;
  }

  async getUserByUsername(username: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.username, username));
    return user || undefined;
  }

  async createUser(user: InsertUser): Promise<User> {
    const [newUser] = await db.insert(users).values(user).returning();
    return newUser;
  }

  // Token methods
  async getToken(id: string): Promise<Token | undefined> {
    const [token] = await db.select().from(tokens).where(eq(tokens.id, id));
    return token || undefined;
  }

  async getTokenByAddress(address: string): Promise<Token | undefined> {
    const [token] = await db.select().from(tokens).where(eq(tokens.address, address));
    return token || undefined;
  }

  async getAllTokens(limit: number = 100): Promise<Token[]> {
    return await db.select().from(tokens).orderBy(desc(tokens.discoveredAt)).limit(limit);
  }

  async getRecentTokens(hours: number = 24): Promise<Token[]> {
    const hoursAgo = new Date(Date.now() - hours * 60 * 60 * 1000);
    return await db.select().from(tokens)
      .where(sql`${tokens.discoveredAt} >= ${hoursAgo}`)
      .orderBy(desc(tokens.discoveredAt));
  }

  async searchTokens(query: string, limit: number = 50): Promise<Token[]> {
    return await db.select().from(tokens)
      .where(or(
        ilike(tokens.name, `%${query}%`),
        ilike(tokens.symbol, `%${query}%`),
        ilike(tokens.address, `%${query}%`)
      ))
      .orderBy(desc(tokens.discoveredAt))
      .limit(limit);
  }

  async createToken(tokenData: InsertToken): Promise<Token> {
    try {
      // Convert large numbers with overflow protection
      const safeTokenData = this.sanitizeNumericFields(tokenData);
      
      const [newToken] = await db.insert(tokens).values(safeTokenData).returning();
      
      console.log(`✅ DATABASE SAVE SUCCESS: ${newToken.symbol} - Price: ${newToken.currentPrice}`);
      return newToken;

    } catch (error: any) {
      if (error.code === '23505') {
        // Unique constraint - token exists, update instead
        return this.updateTokenByAddress(tokenData.address, tokenData);
      } else if (error.message.includes('numeric field overflow')) {
        // Handle overflow by capping values
        const safeSymbol = this.getSafeSymbol(tokenData);
        console.warn(`⚠️ Numeric overflow for ${safeSymbol}, using capped values`);
        return this.createTokenWithCappedValues(tokenData);
      } else {
        const safeSymbol = this.getSafeSymbol(tokenData);
        console.error(`❌ Failed to create token ${safeSymbol}:`, error);
        throw error;
      }
    }
  }

  async updateToken(id: string, updates: Partial<Token>): Promise<Token | undefined> {
    try {
      const safeUpdates = this.sanitizeNumericFields(updates);
      
      const [updatedToken] = await db.update(tokens)
        .set(safeUpdates)
        .where(eq(tokens.id, id))
        .returning();
      
      if (updatedToken) {
        console.log(`🔄 TOKEN UPDATED: ${updatedToken.symbol} - Price: ${updatedToken.currentPrice}`);
      }
      return updatedToken || undefined;

    } catch (error: any) {
      if (error.message.includes('numeric field overflow')) {
        console.warn(`⚠️ Update overflow for token ${id}, using capped values`);
        return this.updateTokenWithCappedValues(id, updates);
      } else {
        console.error(`❌ Failed to update token ${id}:`, error);
        throw error;
      }
    }
  }

  async updateTokenByAddress(address: string, updates: Partial<InsertToken>): Promise<Token> {
    try {
      const safeUpdates = this.sanitizeNumericFields(updates);
      
      const [updatedToken] = await db.update(tokens)
        .set(safeUpdates)
        .where(eq(tokens.address, address))
        .returning();
      
      if (updatedToken) {
        console.log(`🔄 TOKEN UPDATED BY ADDRESS: ${updatedToken.symbol} - Price: ${updatedToken.currentPrice}`);
        return updatedToken;
      } else {
        // Token doesn't exist, create it
        return this.createToken(updates as InsertToken);
      }

    } catch (error: any) {
      if (error.message.includes('numeric field overflow')) {
        console.warn(`⚠️ Update overflow for ${address}, using capped values`);
        return this.createTokenWithCappedValues(updates);
      } else {
        console.error(`❌ Failed to update token by address ${address}:`, error);
        throw error;
      }
    }
  }

  private getSafeSymbol(tokenData: any): string {
    return tokenData.symbol || 
           tokenData.name || 
           `TOKEN_${tokenData.address?.slice(0, 6)}` || 
           'UNKNOWN_TOKEN';
  }

  private sanitizeNumericFields(tokenData: any): any {
    const sanitized = { ...tokenData };
    const safeSymbol = this.getSafeSymbol(tokenData);
    
    // Convert timestamp fields from ISO strings to Date objects
    const timestampFields = ['createdAt', 'discoveredAt', 'launchedAt'];
    timestampFields.forEach(field => {
      if (sanitized[field]) {
        if (typeof sanitized[field] === 'string') {
          sanitized[field] = new Date(sanitized[field]);
        } else if (!(sanitized[field] instanceof Date)) {
          sanitized[field] = new Date();
        }
      }
    });
    
    // Convert to string and handle potential overflows
    const numericFields = ['initialPrice', 'currentPrice', 'liquidityUSD', 'marketCapUSD', 'volume24hUSD', 'priceChange24h'];
    
    numericFields.forEach(field => {
      if (sanitized[field] !== undefined && sanitized[field] !== null) {
        try {
          // Handle very large numbers that might overflow
          let value = sanitized[field];
          
          // Cap extremely large values to prevent overflow
          if (field === 'priceChange24h' && Math.abs(value) > 999999) {
            value = Math.sign(value) * 999999; // Cap at ±999,999%
            console.warn(`⚠️ Capped ${field} to ${value} for ${safeSymbol}`);
          }
          
          // Convert to string for decimal storage
          sanitized[field] = value.toString();
          
        } catch (error) {
          console.warn(`⚠️ Invalid ${field} value for ${safeSymbol}, using 0`);
          sanitized[field] = "0";
        }
      }
    });
    
    return sanitized;
  }

  private async createTokenWithCappedValues(tokenData: any): Promise<Token> {
    // Fallback: Create token with safe, capped values
    const cappedData = {
      ...tokenData,
      initialPrice: Math.min(tokenData.initialPrice || 0, 1000000).toString(), // Cap at $1M
      currentPrice: Math.min(tokenData.currentPrice || 0, 1000000).toString(), // Cap at $1M
      liquidityUSD: Math.min(tokenData.liquidityUSD || 0, 100000000).toString(), // Cap at $100M
      marketCapUSD: Math.min(tokenData.marketCapUSD || 0, 1000000000).toString(), // Cap at $1B
      volume24hUSD: Math.min(tokenData.volume24hUSD || 0, 50000000).toString(), // Cap at $50M
      priceChange24h: Math.min(Math.max(tokenData.priceChange24h || 0, -99), 999999).toString() // Cap between -99% and +999,999%
    };
    
    const [newToken] = await db.insert(tokens).values(this.sanitizeNumericFields(cappedData)).returning();
    console.log(`✅ CAPPED TOKEN CREATED: ${newToken.symbol} - Price: ${newToken.currentPrice}`);
    return newToken;
  }

  private async updateTokenWithCappedValues(id: string, updates: any): Promise<Token> {
    // Fallback: Update token with safe, capped values
    const cappedUpdates = {
      ...updates,
      currentPrice: Math.min(updates.currentPrice || 0, 1000000).toString(),
      liquidityUSD: Math.min(updates.liquidityUSD || 0, 100000000).toString(),
      marketCapUSD: Math.min(updates.marketCapUSD || 0, 1000000000).toString(),
      volume24hUSD: Math.min(updates.volume24hUSD || 0, 50000000).toString(),
      priceChange24h: Math.min(Math.max(updates.priceChange24h || 0, -99), 999999).toString()
    };
    
    const [updatedToken] = await db.update(tokens)
      .set(this.sanitizeNumericFields(cappedUpdates))
      .where(eq(tokens.id, id))
      .returning();
    
    console.log(`✅ CAPPED TOKEN UPDATED: ${updatedToken?.symbol} - Price: ${updatedToken?.currentPrice}`);
    return updatedToken!;
  }

  // Alert methods
  async getAlerts(limit: number = 50): Promise<Alert[]> {
    return await db.select().from(alerts)
      .orderBy(desc(alerts.createdAt))
      .limit(limit);
  }

  async getUnreadAlerts(): Promise<Alert[]> {
    return await db.select().from(alerts)
      .where(eq(alerts.isRead, false))
      .orderBy(desc(alerts.createdAt));
  }

  async createAlert(alert: InsertAlert): Promise<Alert> {
    const [newAlert] = await db.insert(alerts).values(alert).returning();
    return newAlert;
  }

  async markAlertRead(id: string): Promise<void> {
    await db.update(alerts)
      .set({ isRead: true })
      .where(eq(alerts.id, id));
  }

  // Scanner stats methods
  async getScannerStats(): Promise<ScannerStats | undefined> {
    const [stats] = await db.select().from(scannerStats)
      .orderBy(desc(scannerStats.lastUpdated))
      .limit(1);
    return stats || undefined;
  }

  async updateScannerStats(statsUpdates: Partial<ScannerStats>): Promise<ScannerStats> {
    // Get existing stats or create default
    const existing = await this.getScannerStats();
    
    if (existing) {
      const [updated] = await db.update(scannerStats)
        .set({ ...statsUpdates, lastUpdated: new Date() })
        .where(eq(scannerStats.id, existing.id))
        .returning();
      return updated;
    } else {
      const defaultStats = {
        id: randomUUID(),
        tokensScanned: 0,
        alertsTriggered: 0,
        profitableDetected: 0,
        scansPerMinute: 0,
        avgResponseTimeMs: 0,
        successRate: "0",
        lastUpdated: new Date(),
        ...statsUpdates
      };
      const [newStats] = await db.insert(scannerStats).values(defaultStats).returning();
      return newStats;
    }
  }

  // Auto-buy methods
  async getAutoBuySettings(userId: string): Promise<AutoBuySettings | undefined> {
    const [settings] = await db.select().from(autoBuySettings)
      .where(eq(autoBuySettings.userId, userId));
    return settings || undefined;
  }

  async getAllAutoBuySettings(): Promise<AutoBuySettings[]> {
    return await db.select().from(autoBuySettings);
  }

  async createAutoBuySettings(settings: InsertAutoBuySettings): Promise<AutoBuySettings> {
    const [newSettings] = await db.insert(autoBuySettings).values(settings).returning();
    return newSettings;
  }

  async updateAutoBuySettings(userId: string, updates: Partial<AutoBuySettings>): Promise<AutoBuySettings | undefined> {
    const [updated] = await db.update(autoBuySettings)
      .set(updates)
      .where(eq(autoBuySettings.userId, userId))
      .returning();
    return updated || undefined;
  }

  async getAutoBuyTransactions(userId?: string, limit: number = 100): Promise<AutoBuyTransaction[]> {
    const query = db.select().from(autoBuyTransactions)
      .orderBy(desc(autoBuyTransactions.executedAt))
      .limit(limit);
    
    if (userId) {
      return await query.where(eq(autoBuyTransactions.userId, userId));
    }
    return await query;
  }

  async createAutoBuyTransaction(transaction: InsertAutoBuyTransaction): Promise<AutoBuyTransaction> {
    const [newTransaction] = await db.insert(autoBuyTransactions).values(transaction).returning();
    return newTransaction;
  }

  async updateAutoBuyTransaction(id: string, updates: Partial<AutoBuyTransaction>): Promise<AutoBuyTransaction | undefined> {
    const [updated] = await db.update(autoBuyTransactions)
      .set(updates)
      .where(eq(autoBuyTransactions.id, id))
      .returning();
    return updated || undefined;
  }

  // Saved coins methods
  async getSavedCoins(): Promise<Token[]> {
    // Note: This would need a saved_tokens table or a flag in tokens table
    // For now, returning empty array as the schema doesn't have this implemented
    return [];
  }

  async saveToken(tokenAddress: string): Promise<Token | undefined> {
    // Note: This would need a saved_tokens table or a flag in tokens table
    // For now, returning the token without actually saving
    return await this.getTokenByAddress(tokenAddress);
  }

  async unsaveToken(tokenAddress: string): Promise<void> {
    // Note: This would need a saved_tokens table or a flag in tokens table
    // For now, this is a no-op
  }

  async isTokenSaved(tokenAddress: string): Promise<boolean> {
    // Note: This would need a saved_tokens table or a flag in tokens table
    // For now, returning false
    return false;
  }

  // Paper trading methods
  async createPaperTradingAccount(account: InsertPaperTradingAccount): Promise<PaperTradingAccount> {
    const [newAccount] = await db.insert(paperTradingAccounts).values(account).returning();
    return newAccount;
  }

  async getPaperTradingAccount(accountId: string): Promise<PaperTradingAccount | undefined> {
    const [account] = await db.select().from(paperTradingAccounts)
      .where(eq(paperTradingAccounts.id, accountId));
    return account || undefined;
  }

  async getUserPaperTradingAccounts(userId: string): Promise<PaperTradingAccount[]> {
    return await db.select().from(paperTradingAccounts)
      .where(eq(paperTradingAccounts.userId, userId))
      .orderBy(desc(paperTradingAccounts.createdAt));
  }

  async getAllPaperTradingAccounts(): Promise<PaperTradingAccount[]> {
    return await db.select().from(paperTradingAccounts)
      .orderBy(desc(paperTradingAccounts.createdAt));
  }

  async updatePaperTradingAccount(accountId: string, updates: Partial<PaperTradingAccount>): Promise<PaperTradingAccount | undefined> {
    const [updated] = await db.update(paperTradingAccounts)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(paperTradingAccounts.id, accountId))
      .returning();
    return updated || undefined;
  }

  async createPaperTradingTransaction(transaction: InsertPaperTradingTransaction): Promise<PaperTradingTransaction> {
    const [newTransaction] = await db.insert(paperTradingTransactions).values(transaction).returning();
    return newTransaction;
  }

  async getPaperTradingTransactions(accountId: string): Promise<(PaperTradingTransaction & { token: Token })[]> {
    const results = await db.select({
      transaction: paperTradingTransactions,
      token: tokens
    })
    .from(paperTradingTransactions)
    .leftJoin(tokens, eq(paperTradingTransactions.tokenId, tokens.id))
    .where(eq(paperTradingTransactions.accountId, accountId))
    .orderBy(desc(paperTradingTransactions.executedAt));

    return results.map(row => ({
      ...row.transaction,
      token: row.token!
    }));
  }

  async clearPaperTradingTransactions(accountId?: string): Promise<void> {
    if (accountId) {
      await db.delete(paperTradingTransactions)
        .where(eq(paperTradingTransactions.accountId, accountId));
    } else {
      await db.delete(paperTradingTransactions);
    }
  }

  async createPaperTradingHolding(holding: InsertPaperTradingHolding): Promise<PaperTradingHolding> {
    const [newHolding] = await db.insert(paperTradingHoldings).values(holding).returning();
    return newHolding;
  }

  async getPaperTradingHolding(accountId: string, tokenId: string): Promise<PaperTradingHolding | undefined> {
    const [holding] = await db.select().from(paperTradingHoldings)
      .where(and(
        eq(paperTradingHoldings.accountId, accountId),
        eq(paperTradingHoldings.tokenId, tokenId)
      ));
    return holding || undefined;
  }

  async getPaperTradingHoldings(accountId: string): Promise<(PaperTradingHolding & { token: Token })[]> {
    const results = await db.select({
      holding: paperTradingHoldings,
      token: tokens
    })
    .from(paperTradingHoldings)
    .leftJoin(tokens, eq(paperTradingHoldings.tokenId, tokens.id))
    .where(eq(paperTradingHoldings.accountId, accountId))
    .orderBy(desc(paperTradingHoldings.updatedAt));

    return results.map(row => ({
      ...row.holding,
      token: row.token!
    }));
  }

  async updatePaperTradingHolding(holdingId: string, updates: Partial<PaperTradingHolding>): Promise<PaperTradingHolding | undefined> {
    // 🚨 CRITICAL DATABASE OVERFLOW FIX - Sanitize ALL numeric values before database save
    const sanitizedUpdates = { ...updates };
    
    // Helper function for safe number clamping
    const clampSafeNumber = (value: any, min: number, max: number, decimals: number = 4): string => {
      const num = parseFloat(value);
      if (!isFinite(num) || isNaN(num) || value === null || value === undefined) {
        return min.toString();
      }
      return Math.min(Math.max(num, min), max).toFixed(decimals);
    };

    // Sanitize currentValue
    if (updates.currentValue !== undefined && updates.currentValue !== null) {
      sanitizedUpdates.currentValue = clampSafeNumber(updates.currentValue, 0, 999999, 8);
    }
    
    // Sanitize averageBuyPrice
    if (updates.averageBuyPrice !== undefined && updates.averageBuyPrice !== null) {
      sanitizedUpdates.averageBuyPrice = clampSafeNumber(updates.averageBuyPrice, 0, 999999, 8);
    }
    
    // 🔥 CRITICAL FIX: Sanitize unrealizedPnLPercent (LINE 466 OVERFLOW SOURCE)
    if (updates.unrealizedPnLPercent !== undefined && updates.unrealizedPnLPercent !== null) {
      // Cap at ±99,999.9999% to prevent database numeric field overflow (precision 10,4)
      sanitizedUpdates.unrealizedPnLPercent = clampSafeNumber(updates.unrealizedPnLPercent, -99999.9999, 99999.9999, 4);
      console.log(`⚠️ Update overflow for token ${holdingId}, using capped values`);
    }
    
    // Sanitize unrealizedPnL
    if (updates.unrealizedPnL !== undefined && updates.unrealizedPnL !== null) {
      sanitizedUpdates.unrealizedPnL = clampSafeNumber(updates.unrealizedPnL, -999999, 999999, 2);
    }
    
    // Sanitize totalInvested
    if (updates.totalInvested !== undefined && updates.totalInvested !== null) {
      sanitizedUpdates.totalInvested = clampSafeNumber(updates.totalInvested, 0, 999999, 2);
    }
    
    // Sanitize quantity
    if (updates.quantity !== undefined && updates.quantity !== null) {
      sanitizedUpdates.quantity = clampSafeNumber(updates.quantity, 0, 999999999, 0);
    }

    try {
      const [updated] = await db.update(paperTradingHoldings)
        .set({ ...sanitizedUpdates, updatedAt: new Date() })
        .where(eq(paperTradingHoldings.id, holdingId))
        .returning();
      return updated || undefined;
    } catch (error) {
      const err = error as any;
      if (err.code === '22003' || err.message?.includes('overflow')) {
        console.error(`🚨 EMERGENCY: Database overflow prevented for holding ${holdingId}:`, err.message);
        
        // Emergency fallback with ultra-safe values
        const emergencyUpdates = {
          currentValue: '0',
          unrealizedPnLPercent: '0',
          unrealizedPnL: '0',
          updatedAt: new Date()
        };
        
        const [emergencyUpdated] = await db.update(paperTradingHoldings)
          .set(emergencyUpdates)
          .where(eq(paperTradingHoldings.id, holdingId))
          .returning();
        return emergencyUpdated || undefined;
      }
      throw error;
    }
  }

  async deletePaperTradingHolding(holdingId: string): Promise<void> {
    await db.delete(paperTradingHoldings)
      .where(eq(paperTradingHoldings.id, holdingId));
  }
}