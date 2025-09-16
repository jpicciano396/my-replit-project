import { type User, type InsertUser, type Token, type InsertToken, type Alert, type InsertAlert, type ScannerStats, type InsertScannerStats, type AutoBuySettings, type InsertAutoBuySettings, type AutoBuyTransaction, type InsertAutoBuyTransaction } from "@shared/schema";
import { randomUUID } from "crypto";

export interface IStorage {
  // User methods
  getUser(id: string): Promise<User | undefined>;
  getUserByUsername(username: string): Promise<User | undefined>;
  createUser(user: InsertUser): Promise<User>;
  
  // Token methods
  getToken(id: string): Promise<Token | undefined>;
  getTokenByAddress(address: string): Promise<Token | undefined>;
  getAllTokens(limit?: number): Promise<Token[]>;
  getRecentTokens(hours?: number): Promise<Token[]>;
  searchTokens(query: string, limit?: number): Promise<Token[]>;
  createToken(token: InsertToken): Promise<Token>;
  updateToken(id: string, updates: Partial<Token>): Promise<Token | undefined>;
  
  // Alert methods
  getAlerts(limit?: number): Promise<Alert[]>;
  getUnreadAlerts(): Promise<Alert[]>;
  createAlert(alert: InsertAlert): Promise<Alert>;
  markAlertRead(id: string): Promise<void>;
  
  // Scanner stats methods
  getScannerStats(): Promise<ScannerStats | undefined>;
  updateScannerStats(stats: Partial<ScannerStats>): Promise<ScannerStats>;
  
  // Auto-buy methods
  getAutoBuySettings(userId: string): Promise<AutoBuySettings | undefined>;
  getAllAutoBuySettings(): Promise<AutoBuySettings[]>;
  createAutoBuySettings(settings: InsertAutoBuySettings): Promise<AutoBuySettings>;
  updateAutoBuySettings(userId: string, updates: Partial<AutoBuySettings>): Promise<AutoBuySettings | undefined>;
  
  getAutoBuyTransactions(userId?: string, limit?: number): Promise<AutoBuyTransaction[]>;
  createAutoBuyTransaction(transaction: InsertAutoBuyTransaction): Promise<AutoBuyTransaction>;
  updateAutoBuyTransaction(id: string, updates: Partial<AutoBuyTransaction>): Promise<AutoBuyTransaction | undefined>;
  
  // Saved coins methods
  getSavedCoins(): Promise<Token[]>;
  saveToken(tokenAddress: string): Promise<Token | undefined>;
  unsaveToken(tokenAddress: string): Promise<void>;
  isTokenSaved(tokenAddress: string): Promise<boolean>;
}

export class MemStorage implements IStorage {
  private users: Map<string, User>;
  private tokens: Map<string, Token>;
  private tokensByAddress: Map<string, Token>;
  private alerts: Map<string, Alert>;
  private scannerStats: ScannerStats | undefined;
  private autoBuySettings: Map<string, AutoBuySettings>;
  private autoBuyTransactions: Map<string, AutoBuyTransaction>;
  private savedTokens: Set<string>; // Set of token addresses

  constructor() {
    this.users = new Map();
    this.tokens = new Map();
    this.tokensByAddress = new Map();
    this.alerts = new Map();
    this.autoBuySettings = new Map();
    this.autoBuyTransactions = new Map();
    this.savedTokens = new Set();
    this.scannerStats = {
      id: randomUUID(),
      tokensScanned: 0,
      alertsTriggered: 0,
      profitableDetected: 0,
      scansPerMinute: 0,
      avgResponseTimeMs: 0,
      successRate: "99.7",
      lastUpdated: new Date(),
    };
  }

  // User methods
  async getUser(id: string): Promise<User | undefined> {
    return this.users.get(id);
  }

  async getUserByUsername(username: string): Promise<User | undefined> {
    return Array.from(this.users.values()).find(
      (user) => user.username === username,
    );
  }

  async createUser(insertUser: InsertUser): Promise<User> {
    const id = randomUUID();
    const user: User = { ...insertUser, id };
    this.users.set(id, user);
    return user;
  }

  // Token methods
  async getToken(id: string): Promise<Token | undefined> {
    return this.tokens.get(id);
  }

  async getTokenByAddress(address: string): Promise<Token | undefined> {
    return this.tokensByAddress.get(address.toLowerCase());
  }

  async getAllTokens(limit: number = 50): Promise<Token[]> {
    const tokens = Array.from(this.tokens.values())
      .sort((a, b) => new Date(b.discoveredAt!).getTime() - new Date(a.discoveredAt!).getTime());
    return tokens.slice(0, limit);
  }

  async getRecentTokens(hours: number = 24): Promise<Token[]> {
    const cutoff = new Date(Date.now() - hours * 60 * 60 * 1000);
    return Array.from(this.tokens.values())
      .filter(token => new Date(token.discoveredAt!) > cutoff)
      .sort((a, b) => new Date(b.discoveredAt!).getTime() - new Date(a.discoveredAt!).getTime());
  }

  async createToken(insertToken: InsertToken): Promise<Token> {
    const id = randomUUID();
    const token: Token = { 
      ...insertToken, 
      id, 
      discoveredAt: new Date() 
    };
    this.tokens.set(id, token);
    this.tokensByAddress.set(insertToken.address.toLowerCase(), token);
    return token;
  }

  async searchTokens(query: string, limit: number = 20): Promise<Token[]> {
    if (!query.trim()) return [];
    
    const searchTerm = query.toLowerCase().trim();
    
    // Check if it's a contract address (0x + 40 hex chars)
    const isContractAddress = /^0x[a-fA-F0-9]{40}$/.test(query);
    
    const allTokens = Array.from(this.tokens.values());
    
    let filteredTokens: Token[];
    
    if (isContractAddress) {
      // If searching by contract address, find exact match
      const exactMatch = this.tokensByAddress.get(searchTerm);
      filteredTokens = exactMatch ? [exactMatch] : [];
    } else {
      // If searching by name/symbol, find partial matches
      filteredTokens = allTokens.filter(token => 
        token.name.toLowerCase().includes(searchTerm) ||
        token.symbol.toLowerCase().includes(searchTerm) ||
        token.address.toLowerCase().includes(searchTerm)
      );
    }
    
    // Sort by most recent first, then by relevance
    filteredTokens.sort((a, b) => {
      // First by discovery time (newest first)
      const timeCompare = new Date(b.discoveredAt!).getTime() - new Date(a.discoveredAt!).getTime();
      if (timeCompare !== 0) return timeCompare;
      
      // Then by potential score (highest first)
      return (b.potentialScore || 0) - (a.potentialScore || 0);
    });
    
    return filteredTokens.slice(0, limit);
  }

  async updateToken(id: string, updates: Partial<Token>): Promise<Token | undefined> {
    const token = this.tokens.get(id);
    if (!token) return undefined;
    
    const updatedToken = { ...token, ...updates };
    this.tokens.set(id, updatedToken);
    this.tokensByAddress.set(updatedToken.address.toLowerCase(), updatedToken);
    return updatedToken;
  }

  async clearAllTokens(): Promise<void> {
    this.tokens.clear();
    this.tokensByAddress.clear();
    console.log('🗑️ All tokens cleared from memory storage');
  }

  // Alert methods
  async getAlerts(limit: number = 20): Promise<Alert[]> {
    const alerts = Array.from(this.alerts.values())
      .sort((a, b) => new Date(b.createdAt!).getTime() - new Date(a.createdAt!).getTime());
    return alerts.slice(0, limit);
  }

  async getUnreadAlerts(): Promise<Alert[]> {
    return Array.from(this.alerts.values())
      .filter(alert => !alert.isRead)
      .sort((a, b) => new Date(b.createdAt!).getTime() - new Date(a.createdAt!).getTime());
  }

  async createAlert(insertAlert: InsertAlert): Promise<Alert> {
    const id = randomUUID();
    const alert: Alert = { 
      ...insertAlert, 
      id, 
      createdAt: new Date() 
    };
    this.alerts.set(id, alert);
    return alert;
  }

  async markAlertRead(id: string): Promise<void> {
    const alert = this.alerts.get(id);
    if (alert) {
      this.alerts.set(id, { ...alert, isRead: true });
    }
  }

  // Scanner stats methods
  async getScannerStats(): Promise<ScannerStats | undefined> {
    return this.scannerStats;
  }

  async updateScannerStats(updates: Partial<ScannerStats>): Promise<ScannerStats> {
    this.scannerStats = { 
      ...this.scannerStats!, 
      ...updates, 
      lastUpdated: new Date() 
    };
    return this.scannerStats;
  }

  // Auto-buy methods
  async getAutoBuySettings(userId: string): Promise<AutoBuySettings | undefined> {
    return Array.from(this.autoBuySettings.values()).find(
      settings => settings.userId === userId
    );
  }

  async getAllAutoBuySettings(): Promise<AutoBuySettings[]> {
    return Array.from(this.autoBuySettings.values()).filter(
      settings => settings.isEnabled
    );
  }

  async createAutoBuySettings(insertSettings: InsertAutoBuySettings): Promise<AutoBuySettings> {
    const id = randomUUID();
    const settings: AutoBuySettings = { 
      ...insertSettings, 
      id,
      createdAt: new Date(),
      updatedAt: new Date()
    };
    this.autoBuySettings.set(id, settings);
    return settings;
  }

  async updateAutoBuySettings(userId: string, updates: Partial<AutoBuySettings>): Promise<AutoBuySettings | undefined> {
    const existing = await this.getAutoBuySettings(userId);
    if (!existing) return undefined;

    const updated: AutoBuySettings = { 
      ...existing, 
      ...updates, 
      updatedAt: new Date() 
    };
    this.autoBuySettings.set(existing.id, updated);
    return updated;
  }

  async getAutoBuyTransactions(userId?: string, limit: number = 50): Promise<AutoBuyTransaction[]> {
    let transactions = Array.from(this.autoBuyTransactions.values());
    
    if (userId) {
      transactions = transactions.filter(tx => tx.userId === userId);
    }
    
    return transactions
      .sort((a, b) => new Date(b.executedAt!).getTime() - new Date(a.executedAt!).getTime())
      .slice(0, limit);
  }

  async createAutoBuyTransaction(insertTransaction: InsertAutoBuyTransaction): Promise<AutoBuyTransaction> {
    const id = randomUUID();
    const transaction: AutoBuyTransaction = { 
      ...insertTransaction, 
      id,
      executedAt: new Date()
    };
    this.autoBuyTransactions.set(id, transaction);
    return transaction;
  }

  async updateAutoBuyTransaction(id: string, updates: Partial<AutoBuyTransaction>): Promise<AutoBuyTransaction | undefined> {
    const existing = this.autoBuyTransactions.get(id);
    if (!existing) return undefined;

    const updated: AutoBuyTransaction = { ...existing, ...updates };
    this.autoBuyTransactions.set(id, updated);
    return updated;
  }

  // Saved coins methods
  async getSavedCoins(): Promise<Token[]> {
    const savedTokens: Token[] = [];
    for (const tokenAddress of Array.from(this.savedTokens)) {
      const token = this.tokensByAddress.get(tokenAddress);
      if (token) {
        savedTokens.push(token);
      }
    }
    return savedTokens;
  }

  async saveToken(tokenAddress: string, tokenData?: Token): Promise<Token | undefined> {
    // Normalize address for consistent storage
    const normalizedAddress = tokenAddress.toLowerCase();
    
    // First try to find existing token
    let token = this.tokensByAddress.get(normalizedAddress);
    
    // If not found but we have token data, store it
    if (!token && tokenData) {
      // Create a complete token object with required fields
      token = {
        ...tokenData,
        address: normalizedAddress, // Ensure address is normalized
        discoveredAt: tokenData.discoveredAt || new Date()
      };
      
      // Store in tokensByAddress map for retrieval
      this.tokensByAddress.set(normalizedAddress, token);
      
      // Only add to main tokens map if it has an ID (real detected tokens)
      if (token.id) {
        this.tokens.set(token.id, token);
      }
    }
    
    if (token) {
      this.savedTokens.add(normalizedAddress);
      console.log(`✅ Token saved: ${token.symbol} (${normalizedAddress})`);
      return token;
    }
    
    console.log(`❌ Failed to save token: ${tokenAddress}`);
    return undefined;
  }

  async unsaveToken(tokenAddress: string): Promise<void> {
    this.savedTokens.delete(tokenAddress);
  }

  async isTokenSaved(tokenAddress: string): Promise<boolean> {
    return this.savedTokens.has(tokenAddress);
  }
}

export const storage = new MemStorage();
