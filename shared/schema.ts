import { sql } from "drizzle-orm";
import { pgTable, text, varchar, timestamp, decimal, integer, boolean, jsonb } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export const users = pgTable("users", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  username: text("username").notNull().unique(),
  password: text("password").notNull(),
});

export const tokens = pgTable("tokens", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  address: text("address").notNull().unique(),
  name: text("name").notNull(),
  symbol: text("symbol").notNull(),
  network: text("network").notNull(), // 'ethereum' | 'bsc'
  dexAddress: text("dex_address").notNull(),
  initialPrice: decimal("initial_price", { precision: 20, scale: 10 }).notNull(),
  currentPrice: decimal("current_price", { precision: 20, scale: 10 }).notNull(),
  liquidityUSD: decimal("liquidity_usd", { precision: 15, scale: 2 }).notNull(),
  marketCapUSD: decimal("market_cap_usd", { precision: 15, scale: 2 }),
  volume24hUSD: decimal("volume_24h_usd", { precision: 15, scale: 2 }),
  riskScore: integer("risk_score").notNull(), // 0-100
  potentialScore: integer("potential_score").notNull(), // 0-100
  holderCount: integer("holder_count"),
  contractVerified: boolean("contract_verified").default(false),
  isRugPull: boolean("is_rug_pull").default(false),
  priceChange24h: decimal("price_change_24h", { precision: 10, scale: 4 }),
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
  takeProfitPercent: decimal("take_profit_percent", { precision: 5, scale: 2 }).default("100.00"), // 100% take profit
  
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
  profitLossPercent: decimal("profit_loss_percent", { precision: 10, scale: 4 }),
  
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
  totalPnLPercent: decimal("total_pnl_percent", { precision: 10, scale: 4 }).default("0"), // Total P&L percentage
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
  pnlPercent: decimal("pnl_percent", { precision: 10, scale: 4 }), // Profit/Loss percentage (for sells)
  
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
  unrealizedPnLPercent: decimal("unrealized_pnl_percent", { precision: 10, scale: 4 }), // Current unrealized P&L %
  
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
  type: 'new_token' | 'price_update' | 'alert' | 'stats_update' | 'connection_status' | 'auto_buy_update' | 'transaction_update';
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
