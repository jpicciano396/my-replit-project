import { sql } from "drizzle-orm";
import { pgTable, text, varchar, timestamp, decimal, integer, boolean, jsonb } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export const users = pgTable("users", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  username: text("username").notNull().unique(),
  password: text("password").notNull(),
});

// Token Status enum for progressive enhancement
export const tokenStatus = z.enum(['pending', 'verified', 'rejected']);
export type TokenStatus = z.infer<typeof tokenStatus>;

export const tokens = pgTable("tokens", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  address: text("address").notNull().unique(),
  name: text("name").notNull(),
  symbol: text("symbol").notNull(),
  network: text("network").notNull(), // 'ethereum' | 'bsc'
  dexAddress: text("dex_address").notNull(),
  
  // Progressive Enhancement: Status tracking
  status: text("status").notNull().default('pending'), // 'pending' | 'verified' | 'rejected'
  enrichmentAttempts: integer("enrichment_attempts").default(0),
  lastEnrichmentAttempt: timestamp("last_enrichment_attempt"),
  
  // These fields are nullable for pending tokens (before enrichment)
  initialPrice: decimal("initial_price", { precision: 30, scale: 18 }),
  currentPrice: decimal("current_price", { precision: 30, scale: 18 }),
  liquidityUSD: decimal("liquidity_usd", { precision: 30, scale: 15 }),
  marketCapUSD: decimal("market_cap_usd", { precision: 35, scale: 15 }),
  volume24hUSD: decimal("volume_24h_usd", { precision: 30, scale: 15 }),
  riskScore: integer("risk_score"), // 0-100, nullable for pending tokens
  potentialScore: integer("potential_score"), // 0-100, nullable for pending tokens
  
  // Optional fields remain optional
  holderCount: integer("holder_count"),
  contractVerified: boolean("contract_verified").default(false),
  isRugPull: boolean("is_rug_pull").default(false),
  priceChange24h: decimal("price_change_24h", { precision: 20, scale: 10 }),
  
  // Blockchain data - always available
  launchedAt: timestamp("launched_at").notNull(),
  discoveredAt: timestamp("discovered_at").defaultNow(),
  metadata: jsonb("metadata"), // Additional contract analysis data
});

export const alerts = pgTable("alerts", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  tokenId: text("token_id").references(() => tokens.id),
  type: text("type").notNull(), // 'high_potential' | 'security_warning' | 'rug_pull' | 'price_spike'
  severity: text("severity").notNull(), // 'low' | 'medium' | 'high' | 'critical'
  title: text("title").notNull(),
  message: text("message").notNull(),
  isRead: boolean("is_read").default(false),
  createdAt: timestamp("created_at").defaultNow(),
});

export const scannerStats = pgTable("scanner_stats", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  tokensScanned: integer("tokens_scanned").default(0),
  alertsTriggered: integer("alerts_triggered").default(0),
  profitableDetected: integer("profitable_detected").default(0),
  scansPerMinute: integer("scans_per_minute").default(0),
  avgResponseTimeMs: integer("avg_response_time_ms").default(0),
  successRate: decimal("success_rate", { precision: 5, scale: 2 }).default("0"),
  lastUpdated: timestamp("last_updated").defaultNow(),
});

// Auto-buy configuration and transactions
export const autoBuySettings = pgTable("auto_buy_settings", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: text("user_id").references(() => users.id),
  isEnabled: boolean("is_enabled").default(false),
  
  // Risk & Threshold Settings
  minPotentialScore: integer("min_potential_score").default(75), // Only buy tokens with 75%+ potential
  maxRiskScore: integer("max_risk_score").default(40), // Skip tokens with 40%+ risk
  minLiquidityUSD: decimal("min_liquidity_usd", { precision: 15, scale: 2 }).default("10000"), // $10k min liquidity
  maxSlippage: decimal("max_slippage", { precision: 5, scale: 2 }).default("5.00"), // 5% max slippage
  
  // Investment Settings
  investmentAmountETH: decimal("investment_amount_eth", { precision: 10, scale: 6 }).default("0.1"), // 0.1 ETH default
  investmentAmountBNB: decimal("investment_amount_bnb", { precision: 10, scale: 6 }).default("0.5"), // 0.5 BNB default
  maxDailyInvestment: decimal("max_daily_investment", { precision: 15, scale: 2 }).default("1000"), // $1000 daily limit
  
  // Stop Loss & Take Profit
  stopLossPercent: decimal("stop_loss_percent", { precision: 5, scale: 2 }).default("20.00"), // 20% stop loss
  takeProfitPercent: decimal("take_profit_percent", { precision: 15, scale: 2 }).default("100000000.00"), // 100M% take profit for massive pumps
  
  // Emergency Stops
  emergencyStopOnRugPull: boolean("emergency_stop_on_rug_pull").default(true),
  emergencyStopOnVolatilityDrop: boolean("emergency_stop_on_volatility_drop").default(true),
  volatilityThreshold: decimal("volatility_threshold", { precision: 5, scale: 2 }).default("10.00"), // Stop if volume drops 10x
  
  // Wallet Configuration
  walletAddress: text("wallet_address"),
  privateKeyEncrypted: text("private_key_encrypted"), // Encrypted private key
  
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const autoBuyTransactions = pgTable("auto_buy_transactions", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: text("user_id").references(() => users.id),
  tokenId: text("token_id").references(() => tokens.id),
  
  // Transaction Details
  network: text("network").notNull(), // 'ethereum' | 'bsc'
  txHash: text("tx_hash").notNull().unique(),
  status: text("status").notNull(), // 'pending' | 'confirmed' | 'failed'
  type: text("type").notNull(), // 'buy' | 'sell' | 'stop_loss' | 'take_profit'
  
  // Financial Data
  amountIn: decimal("amount_in", { precision: 20, scale: 10 }).notNull(), // Amount of ETH/BNB spent
  amountOut: decimal("amount_out", { precision: 20, scale: 10 }), // Amount of tokens received
  priceAtBuy: decimal("price_at_buy", { precision: 20, scale: 10 }).notNull(),
  currentPrice: decimal("current_price", { precision: 20, scale: 10 }),
  gasFeeETH: decimal("gas_fee_eth", { precision: 20, scale: 10 }),
  slippage: decimal("slippage", { precision: 5, scale: 2 }),
  
  // Performance Tracking
  profitLossUSD: decimal("profit_loss_usd", { precision: 15, scale: 2 }),
  profitLossPercent: decimal("profit_loss_percent", { precision: 15, scale: 4 }), // Support extreme memecoin gains (1M%+ and 1B%+)
  
  // Risk Analysis at Purchase
  riskScoreAtBuy: integer("risk_score_at_buy"),
  potentialScoreAtBuy: integer("potential_score_at_buy"),
  
  // Timestamps
  executedAt: timestamp("executed_at").defaultNow(),
  soldAt: timestamp("sold_at"),
});

// Paper Trading System
export const paperTradingAccounts = pgTable("paper_trading_accounts", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: text("user_id").references(() => users.id),
  name: text("name").notNull(), // Account name set by user
  
  // Account Balance
  initialBalance: decimal("initial_balance", { precision: 15, scale: 2 }).notNull(), // Starting balance in USD
  currentBalance: decimal("current_balance", { precision: 15, scale: 2 }).notNull(), // Current cash balance
  totalValue: decimal("total_value", { precision: 15, scale: 2 }).notNull(), // Total portfolio value including positions
  
  // Performance Metrics
  totalPnL: decimal("total_pnl", { precision: 15, scale: 2 }).default("0"), // Total profit/loss
  totalPnLPercent: decimal("total_pnl_percent", { precision: 15, scale: 4 }).default("0"), // Total P&L percentage - supports extreme memecoin gains
  winRate: decimal("win_rate", { precision: 5, scale: 2 }).default("0"), // Percentage of winning trades
  totalTrades: integer("total_trades").default(0),
  winningTrades: integer("winning_trades").default(0),
  
  // Settings
  isActive: boolean("is_active").default(true),
  
  // Timestamps
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const paperTradingTransactions = pgTable("paper_trading_transactions", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  accountId: text("account_id").references(() => paperTradingAccounts.id),
  tokenId: text("token_id").references(() => tokens.id),
  
  // Transaction Details
  type: text("type").notNull(), // 'buy' | 'sell'
  status: text("status").notNull().default("executed"), // Paper trades are always executed
  
  // Financial Data
  quantity: decimal("quantity", { precision: 20, scale: 10 }).notNull(), // Amount of tokens
  price: decimal("price", { precision: 20, scale: 10 }).notNull(), // Price per token at execution
  totalValue: decimal("total_value", { precision: 15, scale: 2 }).notNull(), // Total transaction value in USD
  
  // Market Data at Execution
  riskScoreAtExecution: integer("risk_score_at_execution"),
  potentialScoreAtExecution: integer("potential_score_at_execution"),
  liquidityAtExecution: decimal("liquidity_at_execution", { precision: 15, scale: 2 }),
  
  // Performance (for sells)
  buyPrice: decimal("buy_price", { precision: 20, scale: 10 }), // Original buy price (for sells)
  pnlUSD: decimal("pnl_usd", { precision: 15, scale: 2 }), // Profit/Loss in USD (for sells)
  pnlPercent: decimal("pnl_percent", { precision: 15, scale: 4 }), // Profit/Loss percentage (for sells) - supports extreme memecoin gains
  
  // Timestamps
  executedAt: timestamp("executed_at").defaultNow(),
});

export const paperTradingHoldings = pgTable("paper_trading_holdings", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  accountId: text("account_id").references(() => paperTradingAccounts.id),
  tokenId: text("token_id").references(() => tokens.id),
  
  // Position Data
  quantity: decimal("quantity", { precision: 20, scale: 10 }).notNull(), // Current quantity held
  averageBuyPrice: decimal("average_buy_price", { precision: 20, scale: 10 }).notNull(), // Average purchase price
  totalInvested: decimal("total_invested", { precision: 15, scale: 2 }).notNull(), // Total USD invested
  
  // Current Performance
  currentValue: decimal("current_value", { precision: 15, scale: 2 }), // Current position value
  unrealizedPnL: decimal("unrealized_pnl", { precision: 15, scale: 2 }), // Current unrealized P&L
  unrealizedPnLPercent: decimal("unrealized_pnl_percent", { precision: 15, scale: 4 }), // Current unrealized P&L % - supports extreme memecoin gains
  
  // Timestamps
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (table) => ({
  accountToken: sql`UNIQUE(${table.accountId}, ${table.tokenId})`,
}));

// Zod schemas
export const insertUserSchema = createInsertSchema(users).pick({
  username: true,
  password: true,
});

export const insertTokenSchema = createInsertSchema(tokens).omit({
  id: true,
  discoveredAt: true,
});

// Progressive Enhancement: TokenLite schema for pending tokens (blockchain data only)
export const insertTokenLiteSchema = insertTokenSchema.pick({
  address: true,
  name: true,
  symbol: true,
  network: true,
  dexAddress: true,
  launchedAt: true,
  status: true,
  enrichmentAttempts: true,
  lastEnrichmentAttempt: true,
  metadata: true,
}).extend({
  status: z.literal('pending'),
});

// Progressive Enhancement: Full token schema for verified/enriched tokens
export const insertTokenEnrichedSchema = insertTokenSchema.extend({
  status: z.enum(['verified', 'rejected']),
  initialPrice: z.string().min(1),
  currentPrice: z.string().min(1), 
  liquidityUSD: z.string().min(1),
  riskScore: z.number().min(0).max(100),
  potentialScore: z.number().min(0).max(100),
});

export const insertAlertSchema = createInsertSchema(alerts).omit({
  id: true,
  createdAt: true,
});

export const insertScannerStatsSchema = createInsertSchema(scannerStats).omit({
  id: true,
  lastUpdated: true,
});

export const insertAutoBuySettingsSchema = createInsertSchema(autoBuySettings).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertAutoBuyTransactionSchema = createInsertSchema(autoBuyTransactions).omit({
  id: true,
  executedAt: true,
});

export const insertPaperTradingAccountSchema = createInsertSchema(paperTradingAccounts).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertPaperTradingTransactionSchema = createInsertSchema(paperTradingTransactions).omit({
  id: true,
  executedAt: true,
});

export const insertPaperTradingHoldingSchema = createInsertSchema(paperTradingHoldings).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

// Types
export type InsertUser = z.infer<typeof insertUserSchema>;
export type User = typeof users.$inferSelect;
export type InsertToken = z.infer<typeof insertTokenSchema>;
export type Token = typeof tokens.$inferSelect;

// Progressive Enhancement Types
export type InsertTokenLite = z.infer<typeof insertTokenLiteSchema>;
export type InsertTokenEnriched = z.infer<typeof insertTokenEnrichedSchema>;
export type TokenLite = Pick<Token, 'id' | 'address' | 'name' | 'symbol' | 'network' | 'dexAddress' | 'status' | 'enrichmentAttempts' | 'lastEnrichmentAttempt' | 'launchedAt' | 'discoveredAt' | 'metadata'> & { status: 'pending' };
export type TokenEnriched = Token & { 
  status: 'verified' | 'rejected';
  initialPrice: string;
  currentPrice: string;
  liquidityUSD: string;
  riskScore: number;
  potentialScore: number;
};

export type InsertAlert = z.infer<typeof insertAlertSchema>;
export type Alert = typeof alerts.$inferSelect;
export type InsertScannerStats = z.infer<typeof insertScannerStatsSchema>;
export type ScannerStats = typeof scannerStats.$inferSelect;
export type InsertAutoBuySettings = z.infer<typeof insertAutoBuySettingsSchema>;
export type AutoBuySettings = typeof autoBuySettings.$inferSelect;
export type InsertAutoBuyTransaction = z.infer<typeof insertAutoBuyTransactionSchema>;
export type AutoBuyTransaction = typeof autoBuyTransactions.$inferSelect;
export type InsertPaperTradingAccount = z.infer<typeof insertPaperTradingAccountSchema>;
export type PaperTradingAccount = typeof paperTradingAccounts.$inferSelect;
export type InsertPaperTradingTransaction = z.infer<typeof insertPaperTradingTransactionSchema>;
export type PaperTradingTransaction = typeof paperTradingTransactions.$inferSelect;
export type InsertPaperTradingHolding = z.infer<typeof insertPaperTradingHoldingSchema>;
export type PaperTradingHolding = typeof paperTradingHoldings.$inferSelect;

// WebSocket message types
export interface WebSocketMessage {
  type: 'new_token' | 'token' | 'token_update' | 'price_update' | 'alert' | 'stats_update' | 'connection_status' | 'auto_buy_update' | 'transaction_update' | 'trading_alert' | 'ai_trade_executed' | 'enhanced_price_update' | 'flow_indicators_update' | 'token_metrics_update';
  data: any;
}

export interface AutoBuyUpdate {
  isEnabled: boolean;
  status: 'running' | 'stopped' | 'emergency_stop';
  reason?: string;
  lastTransactionId?: string;
}

export interface TransactionUpdate {
  transactionId: string;
  status: 'pending' | 'confirmed' | 'failed';
  txHash?: string;
  profitLossUSD?: string;
  profitLossPercent?: string;
}

export interface TokenUpdate {
  address: string;
  currentPrice: string;
  priceChange24h: string;
  liquidityUSD: string;
  volume24hUSD: string;
  marketCapUSD?: string;
  riskScore: number;
  potentialScore: number;
}

export interface NewTokenData extends Token {
  isNew: true;
}

// AI Sniper schemas and types
export const aiSettingsSchema = z.object({
  riskTolerance: z.enum(['conservative', 'moderate', 'aggressive']),
  maxInvestmentPerTrade: z.number().min(1).max(10000),
  minConfidenceLevel: z.number().min(0).max(100),
  maxRiskLevel: z.number().min(0).max(100),
  preferredStrategies: z.array(z.string()),
  autoTrading: z.object({
    enabled: z.boolean(),
    maxDailyTrades: z.number().min(1).max(1000),
    stopLossPercent: z.number().min(1).max(100),
    takeProfitPercent: z.number().min(1).max(1000)
  }),
  notifications: z.object({
    highConfidenceTrades: z.boolean(),
    patternAlerts: z.boolean(),
    performanceUpdates: z.boolean()
  })
});

export const analyzeTokenSchema = z.object({
  tokenAddress: z.string().regex(/^0x[a-fA-F0-9]{40}$/, "Invalid Ethereum address format")
});

export type AISettings = z.infer<typeof aiSettingsSchema>;
export type AnalyzeTokenRequest = z.infer<typeof analyzeTokenSchema>;

export interface ConnectionStatus {
  ethereum: {
    connected: boolean;
    latency: number;
  };
  bsc: {
    connected: boolean;
    latency: number;
  };
}

// Flow Indicators Types
export interface FlowIndicatorsUpdate {
  address: string;
  timestamp: number;
  
  // Whale activity indicators
  whaleNetFlow: number;           // Net whale buying/selling in USD
  whaleCount: number;             // Number of whale transactions
  smartMoneyFlow: number;         // Smart money activity
  retailVsWhaleRatio: number;     // Retail vs whale activity ratio
  
  // Pool depth indicators
  bidLiquidity5pct: number;       // Available liquidity 5% below price
  askLiquidity5pct: number;       // Available liquidity 5% above price
  depthImbalance: number;         // Bid/ask liquidity ratio
  supportResistanceScore: number; // Support/resistance strength
  
  // Price impact indicators
  priceImpact1k: number;          // Price impact for $1k trade
  priceImpact10k: number;         // Price impact for $10k trade
  optimalTradeSize: number;       // Optimal trade size
  
  // Liquidity flow indicators
  lpNetFlow: number;              // Net LP additions/removals
  poolHealthScore: number;        // Overall pool health
  liquidityConcentration: number; // How concentrated liquidity is
  
  // Arbitrage indicators
  crossDexSpread: number;         // Price spread across DEXs
  arbitragePressure: number;      // Arbitrage pressure level
  priceConvergenceTime: number;   // Expected convergence time
  
  // Mempool indicators
  pendingBuyVolume: number;       // Pending buy volume
  pendingSellVolume: number;      // Pending sell volume
  mevActivityScore: number;       // MEV bot activity level
  
  // Derived metrics (most important)
  flowMomentum: number;           // Overall flow momentum (-100 to 100)
  liquidityHealth: number;        // Overall liquidity health (0 to 100)
  manipulationRisk: number;       // Price manipulation risk (0 to 100)
  opportunityScore: number;       // Trading opportunity score (0 to 100)
  
  // Flow summary
  direction: 'bullish' | 'bearish' | 'neutral';
  strength: 'weak' | 'moderate' | 'strong';
  risk: 'low' | 'medium' | 'high';
  opportunity: 'poor' | 'fair' | 'good' | 'excellent';
  
  // Metadata
  dataQuality: 'real' | 'simulated' | 'error';
  analysisTime: number;           // Analysis time in milliseconds
}

// Two-Stage Alert Configuration Schemas
export const alertConfigurationSchema = z.object({
  // Threshold Settings
  thresholds: z.object({
    instantAlertLiquidityUSD: z.number().min(1000).max(10000000).default(50000), // $50k default
    delayedConfirmWindowMs: z.number().min(30000).max(600000).default(120000), // 2 minutes default
    massiveLiquidityUSD: z.number().min(100000).max(50000000).default(1000000), // $1M+
    largeLiquidityUSD: z.number().min(50000).max(10000000).default(500000), // $500k+
    mediumLiquidityUSD: z.number().min(10000).max(1000000).default(100000), // $100k+
    smallLiquidityUSD: z.number().min(1000).max(100000).default(10000), // $10k+
  }),
  
  // Alert Preferences
  preferences: z.object({
    enableInstantAlerts: z.boolean().default(true),
    enableDelayedConfirmations: z.boolean().default(true),
    soundNotifications: z.boolean().default(true),
    desktopNotifications: z.boolean().default(false),
    alertFrequencyLimit: z.number().min(1).max(100).default(10), // Max alerts per hour
    cooldownPeriodMs: z.number().min(5000).max(300000).default(30000), // 30s cooldown between similar alerts
  }),
  
  // Network Selection
  networks: z.object({
    ethereum: z.object({
      enabled: z.boolean().default(true),
      minLiquidityUSD: z.number().min(1000).max(10000000).default(10000),
      priority: z.number().min(1).max(10).default(5),
    }),
    bsc: z.object({
      enabled: z.boolean().default(true),
      minLiquidityUSD: z.number().min(1000).max(10000000).default(5000),
      priority: z.number().min(1).max(10).default(4),
    }),
    polygon: z.object({
      enabled: z.boolean().default(false),
      minLiquidityUSD: z.number().min(1000).max(10000000).default(1000),
      priority: z.number().min(1).max(10).default(3),
    }),
    arbitrum: z.object({
      enabled: z.boolean().default(false),
      minLiquidityUSD: z.number().min(1000).max(10000000).default(5000),
      priority: z.number().min(1).max(10).default(3),
    }),
  }),
  
  // Trading Integration
  tradingIntegration: z.object({
    enableAutotradingOnInstantAlerts: z.boolean().default(false),
    riskTolerance: z.enum(['conservative', 'moderate', 'aggressive']).default('moderate'),
    maxPositionSizeETH: z.number().min(0.01).max(100).default(1.0),
    maxPositionSizeBNB: z.number().min(0.1).max(1000).default(10.0),
    maxDailyTrades: z.number().min(1).max(100).default(10),
    stopLossPercent: z.number().min(1).max(50).default(20),
    takeProfitPercent: z.number().min(10).max(1000).default(100),
    slippageTolerancePercent: z.number().min(0.1).max(20).default(5),
  }),
  
  // Advanced Settings
  advanced: z.object({
    enableMassiveLiquidityInstantBuy: z.boolean().default(false), // Auto-buy on $1M+ instant alerts
    enableCrossChainArbitrage: z.boolean().default(false),
    enableMLPredictiveAlerts: z.boolean().default(true),
    alertSensitivity: z.enum(['low', 'medium', 'high', 'maximum']).default('high'),
    dataQualityThreshold: z.number().min(0.1).max(1.0).default(0.8), // 80% data quality minimum
    minVolume24hUSD: z.number().min(100).max(10000000).default(1000),
    maxTokenAgeHours: z.number().min(1).max(168).default(48), // 48 hours max age
  }),
  
  // Metadata
  userId: z.string().optional(),
  lastUpdated: z.number().default(() => Date.now()),
  version: z.string().default('1.0'),
});

// Alert Types enum that matches the monitoring system
export const alertTypeSchema = z.enum([
  'high_potential',
  'security_warning', 
  'rug_pull',
  'price_spike',
  'massive_launch',
  'large_launch',
  'medium_launch',
  'small_launch',
  'instant_alert',
  'delayed_confirmation',
  'liquidity_threshold',
  'volume_spike',
  'whale_activity',
  'smart_money_flow',
  'cross_dex_arbitrage',
  'token_classification_update'
]);

// Alert severity levels
export const alertSeveritySchema = z.enum(['low', 'medium', 'high', 'critical']);

// Quick alert preset configurations
export const alertPresetSchema = z.object({
  name: z.string().min(1).max(50),
  description: z.string().max(200),
  config: alertConfigurationSchema,
  isDefault: z.boolean().default(false),
  createdAt: z.number().default(() => Date.now()),
});

// Alert configuration update request
export const updateAlertConfigSchema = alertConfigurationSchema.partial();

// Alert configuration reset request
export const resetAlertConfigSchema = z.object({
  resetToPreset: z.string().optional(), // Preset name to reset to
  confirmReset: z.boolean().default(false),
});

// Alert test request schema
export const testAlertSchema = z.object({
  alertType: alertTypeSchema,
  severity: alertSeveritySchema,
  testMessage: z.string().max(500),
  includeSound: z.boolean().default(true),
  includeDesktop: z.boolean().default(false),
});

// Export types
export type AlertConfiguration = z.infer<typeof alertConfigurationSchema>;
export type AlertType = z.infer<typeof alertTypeSchema>;
export type AlertSeverity = z.infer<typeof alertSeveritySchema>;
export type AlertPreset = z.infer<typeof alertPresetSchema>;
export type UpdateAlertConfigRequest = z.infer<typeof updateAlertConfigSchema>;
export type ResetAlertConfigRequest = z.infer<typeof resetAlertConfigSchema>;
export type TestAlertRequest = z.infer<typeof testAlertSchema>;

// Default alert configuration
export const DEFAULT_ALERT_CONFIG: AlertConfiguration = {
  thresholds: {
    instantAlertLiquidityUSD: 50000,
    delayedConfirmWindowMs: 120000,
    massiveLiquidityUSD: 1000000,
    largeLiquidityUSD: 500000,
    mediumLiquidityUSD: 100000,
    smallLiquidityUSD: 10000,
  },
  preferences: {
    enableInstantAlerts: true,
    enableDelayedConfirmations: true,
    soundNotifications: true,
    desktopNotifications: false,
    alertFrequencyLimit: 10,
    cooldownPeriodMs: 30000,
  },
  networks: {
    ethereum: {
      enabled: true,
      minLiquidityUSD: 10000,
      priority: 5,
    },
    bsc: {
      enabled: true,
      minLiquidityUSD: 5000,
      priority: 4,
    },
    polygon: {
      enabled: false,
      minLiquidityUSD: 1000,
      priority: 3,
    },
    arbitrum: {
      enabled: false,
      minLiquidityUSD: 5000,
      priority: 3,
    },
  },
  tradingIntegration: {
    enableAutotradingOnInstantAlerts: false,
    riskTolerance: 'moderate' as const,
    maxPositionSizeETH: 1.0,
    maxPositionSizeBNB: 10.0,
    maxDailyTrades: 10,
    stopLossPercent: 20,
    takeProfitPercent: 100,
    slippageTolerancePercent: 5,
  },
  advanced: {
    enableMassiveLiquidityInstantBuy: false,
    enableCrossChainArbitrage: false,
    enableMLPredictiveAlerts: true,
    alertSensitivity: 'high' as const,
    dataQualityThreshold: 0.8,
    minVolume24hUSD: 1000,
    maxTokenAgeHours: 48,
  },
  userId: undefined,
  lastUpdated: Date.now(),
  version: '1.0',
};
