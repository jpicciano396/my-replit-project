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
  
  // Progressive Enhancement methods
  upsertToken(token: InsertToken): Promise<Token>; // Create or update token
  upsertTokenLite(tokenLite: InsertTokenLite): Promise<TokenLite>; // Create pending token
  enrichToken(address: string, enrichData: Partial<InsertTokenEnriched>): Promise<TokenEnriched | undefined>; // Enrich pending token
  getPendingTokens(limit?: number): Promise<TokenLite[]>; // Get tokens awaiting enrichment
  getTokensForEnrichment(maxAttempts?: number): Promise<TokenLite[]>; // Get tokens ready for enrichment retry
  incrementEnrichmentAttempts(address: string): Promise<void>; // Track enrichment attempts
  rejectToken(address: string, reason?: string): Promise<void>; // Mark token as rejected
  
  // Alert methods
  getAlerts(limit?: number): Promise<Alert[]>;
  getRecentAlerts(limit?: number): Promise<Alert[]>;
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
  
  // Paper trading methods
  createPaperTradingAccount(account: InsertPaperTradingAccount): Promise<PaperTradingAccount>;
  getPaperTradingAccount(accountId: string): Promise<PaperTradingAccount | undefined>;
  getUserPaperTradingAccounts(userId: string): Promise<PaperTradingAccount[]>;
  getAllPaperTradingAccounts(): Promise<PaperTradingAccount[]>;
  updatePaperTradingAccount(accountId: string, updates: Partial<PaperTradingAccount>): Promise<PaperTradingAccount | undefined>;
  
  createPaperTradingTransaction(transaction: InsertPaperTradingTransaction): Promise<PaperTradingTransaction>;
  getPaperTradingTransactions(accountId: string): Promise<(PaperTradingTransaction & { token: Token })[]>;
  clearPaperTradingTransactions(accountId?: string): Promise<void>;
  
  createPaperTradingHolding(holding: InsertPaperTradingHolding): Promise<PaperTradingHolding>;
  getPaperTradingHolding(accountId: string, tokenId: string): Promise<PaperTradingHolding | undefined>;
  getPaperTradingHoldings(accountId: string): Promise<(PaperTradingHolding & { token: Token })[]>;
  updatePaperTradingHolding(holdingId: string, updates: Partial<PaperTradingHolding>): Promise<PaperTradingHolding | undefined>;
  deletePaperTradingHolding(holdingId: string): Promise<void>;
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
  private paperTradingAccounts: Map<string, PaperTradingAccount>;
  private paperTradingTransactions: Map<string, PaperTradingTransaction>;
  private paperTradingHoldings: Map<string, PaperTradingHolding>;

  constructor() {
    this.users = new Map();
    this.tokens = new Map();
    this.tokensByAddress = new Map();
    this.alerts = new Map();
    this.autoBuySettings = new Map();
    this.autoBuyTransactions = new Map();
    this.savedTokens = new Set();
    this.paperTradingAccounts = new Map();
    this.paperTradingTransactions = new Map();
    this.paperTradingHoldings = new Map();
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
      discoveredAt: new Date(),
      // Ensure undefined values become null for proper schema compliance
      marketCapUSD: insertToken.marketCapUSD ?? null,
      volume24hUSD: insertToken.volume24hUSD ?? null,
      holderCount: insertToken.holderCount ?? null,
      contractVerified: insertToken.contractVerified ?? null,
      isRugPull: insertToken.isRugPull ?? null,
      priceChange24h: insertToken.priceChange24h ?? null,
      metadata: insertToken.metadata ?? null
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

  // Progressive Enhancement methods
  async upsertToken(insertToken: InsertToken): Promise<Token> {
    const existingToken = this.tokensByAddress.get(insertToken.address.toLowerCase());
    
    if (existingToken) {
      // Update existing token
      const updatedToken = { 
        ...existingToken, 
        ...insertToken,
        // Preserve original ID and discoveredAt
        id: existingToken.id,
        discoveredAt: existingToken.discoveredAt
      };
      this.tokens.set(existingToken.id, updatedToken);
      this.tokensByAddress.set(insertToken.address.toLowerCase(), updatedToken);
      return updatedToken;
    } else {
      // Create new token
      return this.createToken(insertToken);
    }
  }

  async upsertTokenLite(tokenLite: InsertTokenLite): Promise<TokenLite> {
    const existingToken = this.tokensByAddress.get(tokenLite.address.toLowerCase());
    
    if (existingToken) {
      // Update existing token to pending status if needed
      const updatedToken = { 
        ...existingToken, 
        ...tokenLite,
        // Preserve original ID and discoveredAt
        id: existingToken.id,
        discoveredAt: existingToken.discoveredAt,
        status: 'pending',
        enrichmentAttempts: tokenLite.enrichmentAttempts || 0,
        lastEnrichmentAttempt: tokenLite.lastEnrichmentAttempt || null
      };
      this.tokens.set(existingToken.id, updatedToken);
      this.tokensByAddress.set(tokenLite.address.toLowerCase(), updatedToken);
      
      // Return as TokenLite
      return {
        id: updatedToken.id,
        address: updatedToken.address,
        name: updatedToken.name,
        symbol: updatedToken.symbol,
        network: updatedToken.network,
        dexAddress: updatedToken.dexAddress,
        status: 'pending',
        enrichmentAttempts: updatedToken.enrichmentAttempts,
        lastEnrichmentAttempt: updatedToken.lastEnrichmentAttempt,
        launchedAt: updatedToken.launchedAt,
        discoveredAt: updatedToken.discoveredAt!,
        metadata: updatedToken.metadata
      } as TokenLite;
    } else {
      // Create new pending token
      const id = randomUUID();
      const token: Token = { 
        id,
        ...tokenLite,
        discoveredAt: new Date(),
        status: 'pending',
        enrichmentAttempts: 0,
        lastEnrichmentAttempt: null,
        // Initialize optional fields as null
        initialPrice: null,
        currentPrice: null,
        liquidityUSD: null,
        marketCapUSD: null,
        volume24hUSD: null,
        riskScore: null,
        potentialScore: null,
        holderCount: null,
        contractVerified: false,
        isRugPull: false,
        priceChange24h: null,
        metadata: tokenLite.metadata ?? null
      };
      
      this.tokens.set(id, token);
      this.tokensByAddress.set(tokenLite.address.toLowerCase(), token);
      
      console.log(`💡 PENDING TOKEN CREATED: ${tokenLite.symbol} (${tokenLite.address})`);
      
      // Return as TokenLite
      return {
        id: token.id,
        address: token.address,
        name: token.name,
        symbol: token.symbol,
        network: token.network,
        dexAddress: token.dexAddress,
        status: 'pending',
        enrichmentAttempts: token.enrichmentAttempts,
        lastEnrichmentAttempt: token.lastEnrichmentAttempt,
        launchedAt: token.launchedAt,
        discoveredAt: token.discoveredAt!,
        metadata: token.metadata
      } as TokenLite;
    }
  }

  async enrichToken(address: string, enrichData: Partial<InsertTokenEnriched>): Promise<TokenEnriched | undefined> {
    const token = this.tokensByAddress.get(address.toLowerCase());
    if (!token) return undefined;
    
    const enrichedToken = { 
      ...token, 
      ...enrichData,
      status: enrichData.status || 'verified',
      lastEnrichmentAttempt: new Date()
    };
    
    this.tokens.set(token.id, enrichedToken);
    this.tokensByAddress.set(address.toLowerCase(), enrichedToken);
    
    console.log(`✨ TOKEN ENRICHED: ${token.symbol} (${address}) -> ${enrichData.status || 'verified'}`);
    
    return enrichedToken as TokenEnriched;
  }

  async getPendingTokens(limit: number = 50): Promise<TokenLite[]> {
    const pendingTokens = Array.from(this.tokens.values())
      .filter(token => token.status === 'pending')
      .sort((a, b) => new Date(b.discoveredAt!).getTime() - new Date(a.discoveredAt!).getTime())
      .slice(0, limit);
    
    return pendingTokens.map(token => ({
      id: token.id,
      address: token.address,
      name: token.name,
      symbol: token.symbol,
      network: token.network,
      dexAddress: token.dexAddress,
      status: 'pending',
      enrichmentAttempts: token.enrichmentAttempts,
      lastEnrichmentAttempt: token.lastEnrichmentAttempt,
      launchedAt: token.launchedAt,
      discoveredAt: token.discoveredAt!,
      metadata: token.metadata
    } as TokenLite));
  }

  async getTokensForEnrichment(maxAttempts: number = 3): Promise<TokenLite[]> {
    const now = Date.now();
    const retryDelays = [30000, 90000, 180000]; // 30s, 90s, 180s
    
    const tokensForEnrichment = Array.from(this.tokens.values())
      .filter(token => {
        if (token.status !== 'pending') return false;
        if ((token.enrichmentAttempts || 0) >= maxAttempts) return false;
        
        // If never attempted, ready for enrichment
        if (!token.lastEnrichmentAttempt) return true;
        
        // Check if enough time has passed for retry
        const lastAttemptTime = new Date(token.lastEnrichmentAttempt).getTime();
        const attemptCount = token.enrichmentAttempts || 0;
        const requiredDelay = retryDelays[Math.min(attemptCount, retryDelays.length - 1)];
        
        return (now - lastAttemptTime) >= requiredDelay;
      })
      .sort((a, b) => {
        // Prioritize tokens with fewer attempts
        const attemptsA = a.enrichmentAttempts || 0;
        const attemptsB = b.enrichmentAttempts || 0;
        if (attemptsA !== attemptsB) return attemptsA - attemptsB;
        
        // Then by discovery time (newer first)
        return new Date(b.discoveredAt!).getTime() - new Date(a.discoveredAt!).getTime();
      });
    
    return tokensForEnrichment.map(token => ({
      id: token.id,
      address: token.address,
      name: token.name,
      symbol: token.symbol,
      network: token.network,
      dexAddress: token.dexAddress,
      status: 'pending',
      enrichmentAttempts: token.enrichmentAttempts,
      lastEnrichmentAttempt: token.lastEnrichmentAttempt,
      launchedAt: token.launchedAt,
      discoveredAt: token.discoveredAt!,
      metadata: token.metadata
    } as TokenLite));
  }

  async incrementEnrichmentAttempts(address: string): Promise<void> {
    const token = this.tokensByAddress.get(address.toLowerCase());
    if (!token || token.status !== 'pending') return;
    
    const updatedToken = { 
      ...token, 
      enrichmentAttempts: (token.enrichmentAttempts || 0) + 1,
      lastEnrichmentAttempt: new Date()
    };
    
    this.tokens.set(token.id, updatedToken);
    this.tokensByAddress.set(address.toLowerCase(), updatedToken);
    
    console.log(`🔄 ENRICHMENT ATTEMPT ${updatedToken.enrichmentAttempts}: ${token.symbol} (${address})`);
  }

  async rejectToken(address: string, reason?: string): Promise<void> {
    const token = this.tokensByAddress.get(address.toLowerCase());
    if (!token) return;
    
    const rejectedToken = { 
      ...token, 
      status: 'rejected',
      lastEnrichmentAttempt: new Date(),
      metadata: {
        ...token.metadata,
        rejectionReason: reason
      }
    };
    
    this.tokens.set(token.id, rejectedToken);
    this.tokensByAddress.set(address.toLowerCase(), rejectedToken);
    
    console.log(`❌ TOKEN REJECTED: ${token.symbol} (${address})${reason ? ` - ${reason}` : ''}`);
  }

  // Alert methods
  async getAlerts(limit: number = 20): Promise<Alert[]> {
    const alerts = Array.from(this.alerts.values())
      .sort((a, b) => new Date(b.createdAt!).getTime() - new Date(a.createdAt!).getTime());
    return alerts.slice(0, limit);
  }

  async getRecentAlerts(limit: number = 50): Promise<Alert[]> {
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
      createdAt: new Date(),
      // Ensure undefined values become null for proper schema compliance
      tokenId: insertAlert.tokenId ?? null,
      isRead: insertAlert.isRead ?? null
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
      updatedAt: new Date(),
      // Ensure undefined values become null for proper schema compliance
      userId: insertSettings.userId ?? null,
      isEnabled: insertSettings.isEnabled ?? null,
      minPotentialScore: insertSettings.minPotentialScore ?? null,
      maxRiskScore: insertSettings.maxRiskScore ?? null,
      minLiquidityUSD: insertSettings.minLiquidityUSD ?? null,
      maxSlippage: insertSettings.maxSlippage ?? null,
      investmentAmountETH: insertSettings.investmentAmountETH ?? null,
      investmentAmountBNB: insertSettings.investmentAmountBNB ?? null,
      maxDailyInvestment: insertSettings.maxDailyInvestment ?? null,
      stopLossPercent: insertSettings.stopLossPercent ?? null,
      takeProfitPercent: insertSettings.takeProfitPercent ?? null,
      emergencyStopOnRugPull: insertSettings.emergencyStopOnRugPull ?? null,
      emergencyStopOnVolatilityDrop: insertSettings.emergencyStopOnVolatilityDrop ?? null,
      volatilityThreshold: insertSettings.volatilityThreshold ?? null,
      walletAddress: insertSettings.walletAddress ?? null,
      privateKeyEncrypted: insertSettings.privateKeyEncrypted ?? null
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
      executedAt: new Date(),
      // Ensure undefined values become null for proper schema compliance
      userId: insertTransaction.userId ?? null,
      tokenId: insertTransaction.tokenId ?? null,
      amountOut: insertTransaction.amountOut ?? null,
      currentPrice: insertTransaction.currentPrice ?? null,
      gasFeeETH: insertTransaction.gasFeeETH ?? null,
      slippage: insertTransaction.slippage ?? null,
      profitLossUSD: insertTransaction.profitLossUSD ?? null,
      profitLossPercent: insertTransaction.profitLossPercent ?? null,
      riskScoreAtBuy: insertTransaction.riskScoreAtBuy ?? null,
      potentialScoreAtBuy: insertTransaction.potentialScoreAtBuy ?? null,
      soldAt: insertTransaction.soldAt ?? null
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

  // Paper trading methods implementation
  async createPaperTradingAccount(insertAccount: InsertPaperTradingAccount): Promise<PaperTradingAccount> {
    const id = randomUUID();
    const account: PaperTradingAccount = { 
      ...insertAccount, 
      id,
      currentBalance: insertAccount.initialBalance,
      totalValue: insertAccount.initialBalance,
      totalPnL: "0",
      totalPnLPercent: "0",
      winRate: "0",
      totalTrades: 0,
      winningTrades: 0,
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
      // Ensure undefined values become null for proper schema compliance
      userId: insertAccount.userId ?? null
    };
    this.paperTradingAccounts.set(id, account);
    return account;
  }

  async getPaperTradingAccount(accountId: string): Promise<PaperTradingAccount | undefined> {
    return this.paperTradingAccounts.get(accountId);
  }

  async getUserPaperTradingAccounts(userId: string): Promise<PaperTradingAccount[]> {
    return Array.from(this.paperTradingAccounts.values())
      .filter(account => account.userId === userId)
      .sort((a, b) => new Date(b.createdAt!).getTime() - new Date(a.createdAt!).getTime());
  }

  async getAllPaperTradingAccounts(): Promise<PaperTradingAccount[]> {
    return Array.from(this.paperTradingAccounts.values())
      .sort((a, b) => new Date(b.createdAt!).getTime() - new Date(a.createdAt!).getTime());
  }

  async updatePaperTradingAccount(accountId: string, updates: Partial<PaperTradingAccount>): Promise<PaperTradingAccount | undefined> {
    const existing = this.paperTradingAccounts.get(accountId);
    if (!existing) return undefined;

    const updated: PaperTradingAccount = { 
      ...existing, 
      ...updates, 
      updatedAt: new Date() 
    };
    this.paperTradingAccounts.set(accountId, updated);
    return updated;
  }

  async createPaperTradingTransaction(insertTransaction: InsertPaperTradingTransaction): Promise<PaperTradingTransaction> {
    const id = randomUUID();
    const transaction: PaperTradingTransaction = { 
      ...insertTransaction, 
      id,
      status: "executed",
      executedAt: new Date(),
      // Ensure undefined values become null for proper schema compliance
      accountId: insertTransaction.accountId ?? null,
      tokenId: insertTransaction.tokenId ?? null,
      riskScoreAtExecution: insertTransaction.riskScoreAtExecution ?? null,
      potentialScoreAtExecution: insertTransaction.potentialScoreAtExecution ?? null,
      liquidityAtExecution: insertTransaction.liquidityAtExecution ?? null,
      buyPrice: insertTransaction.buyPrice ?? null,
      pnlUSD: insertTransaction.pnlUSD ?? null,
      pnlPercent: insertTransaction.pnlPercent ?? null
    };
    this.paperTradingTransactions.set(id, transaction);
    return transaction;
  }

  async getPaperTradingTransactions(accountId: string): Promise<(PaperTradingTransaction & { token: Token })[]> {
    const transactions = Array.from(this.paperTradingTransactions.values())
      .filter(tx => tx.accountId === accountId)
      .sort((a, b) => new Date(b.executedAt!).getTime() - new Date(a.executedAt!).getTime());

    const result: (PaperTradingTransaction & { token: Token })[] = [];
    for (const transaction of transactions) {
      // Add null check before calling get
      if (transaction.tokenId) {
        const token = this.tokens.get(transaction.tokenId);
        if (token) {
          result.push({ ...transaction, token });
        }
      }
    }
    return result;
  }

  async clearPaperTradingTransactions(accountId?: string): Promise<void> {
    if (accountId) {
      // Clear transactions for specific account
      const transactionIds = Array.from(this.paperTradingTransactions.keys());
      for (const id of transactionIds) {
        const transaction = this.paperTradingTransactions.get(id);
        if (transaction && transaction.accountId === accountId) {
          this.paperTradingTransactions.delete(id);
        }
      }
      console.log(`🗑️ Cleared all paper trading transactions for account: ${accountId}`);
    } else {
      // Clear all transactions
      this.paperTradingTransactions.clear();
      console.log('🗑️ Cleared all paper trading transactions');
    }
  }

  async createPaperTradingHolding(insertHolding: InsertPaperTradingHolding): Promise<PaperTradingHolding> {
    const id = randomUUID();
    const holding: PaperTradingHolding = { 
      ...insertHolding, 
      id,
      currentValue: "0",
      unrealizedPnL: "0",
      unrealizedPnLPercent: "0",
      createdAt: new Date(),
      updatedAt: new Date(),
      // Ensure undefined values become null for proper schema compliance
      accountId: insertHolding.accountId ?? null,
      tokenId: insertHolding.tokenId ?? null
    };
    this.paperTradingHoldings.set(id, holding);
    return holding;
  }

  async getPaperTradingHolding(accountId: string, tokenId: string): Promise<PaperTradingHolding | undefined> {
    return Array.from(this.paperTradingHoldings.values())
      .find(holding => holding.accountId === accountId && holding.tokenId === tokenId);
  }

  async getPaperTradingHoldings(accountId: string): Promise<(PaperTradingHolding & { token: Token })[]> {
    const holdings = Array.from(this.paperTradingHoldings.values())
      .filter(holding => holding.accountId === accountId);

    const result: (PaperTradingHolding & { token: Token })[] = [];
    for (const holding of holdings) {
      // Add null check before calling get
      if (holding.tokenId) {
        const token = this.tokens.get(holding.tokenId);
        if (token) {
          result.push({ ...holding, token });
        }
      }
    }
    return result;
  }

  async updatePaperTradingHolding(holdingId: string, updates: Partial<PaperTradingHolding>): Promise<PaperTradingHolding | undefined> {
    const existing = this.paperTradingHoldings.get(holdingId);
    if (!existing) return undefined;

    const updated: PaperTradingHolding = { 
      ...existing, 
      ...updates, 
      updatedAt: new Date() 
    };
    this.paperTradingHoldings.set(holdingId, updated);
    return updated;
  }

  async deletePaperTradingHolding(holdingId: string): Promise<void> {
    this.paperTradingHoldings.delete(holdingId);
  }
}

// import { DatabaseStorage } from "./storage-db";

// Use in-memory storage for progressive enhancement testing
// TODO: Update DatabaseStorage to implement progressive enhancement methods
export const storage = new MemStorage();