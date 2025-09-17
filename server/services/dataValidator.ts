// services/dataValidator.ts - COMPLETE OVERFLOW & VALIDATION FIX
import { Logger } from '../utils/logger';

export interface ValidatedTokenData {
  address: string;
  symbol: string;
  name: string;
  chain: string;
  priceUsd: number;
  liquidityUsd: number;
  volume24h: number;
  marketCap: number;
  dex: string;
  dataSource: string;
  fetchedAt: number;
  hasRealData: boolean;
  dataQuality: 'real' | 'placeholder' | 'error' | 'unknown';
}

export class DataValidator {
  private static readonly MAX_SAFE_DECIMAL = 999999999999.999999; // Safe for DECIMAL(15,6)
  private static readonly MIN_POSITIVE_VALUE = 0.000001;
  private static logger = new Logger('DataValidator');
  
  static validateAndFixToken(tokenData: any): ValidatedTokenData {
    this.logger.info(`🔍 Validating: ${tokenData.symbol || 'Unknown'}`);

    try {
      const fixed: ValidatedTokenData = {
        address: this.validateAddress(tokenData.address),
        symbol: this.validateSymbol(tokenData.symbol),
        name: this.validateName(tokenData.name),
        chain: this.validateChain(tokenData.chain),
        
        // Critical: Fix numeric overflow issues
        priceUsd: this.fixNumericOverflow(tokenData.priceUsd || tokenData.price, 'price'),
        liquidityUsd: this.fixNumericOverflow(tokenData.liquidityUsd || tokenData.liquidity, 'liquidity'),
        volume24h: this.fixNumericOverflow(tokenData.volume24h || tokenData.volume, 'volume'),
        marketCap: this.fixNumericOverflow(tokenData.marketCap || tokenData.fdv, 'marketCap'),
        
        // Metadata
        dex: tokenData.dex || 'unknown',
        dataSource: tokenData.dataSource || 'unknown',
        fetchedAt: Date.now(),
        
        // Data quality flags
        hasRealData: false, // Will be set below
        dataQuality: 'unknown'
      };

      // Assess data quality
      fixed.hasRealData = this.assessDataQuality(fixed);
      fixed.dataQuality = fixed.hasRealData ? 'real' : 'placeholder';

      if (fixed.hasRealData) {
        this.logger.success(`✅ ${fixed.symbol}: Valid real data`);
      } else {
        this.logger.warn(`⚠️ ${fixed.symbol}: Placeholder/zero data detected`);
      }

      return fixed;

    } catch (error) {
      this.logger.error(`❌ Validation failed for ${tokenData.symbol}:`, (error as Error).message);
      return this.createSafeEmptyToken(tokenData);
    }
  }

  private static fixNumericOverflow(value: any, fieldName: string): number {
    try {
      // Handle null/undefined
      if (value === null || value === undefined) {
        return 0;
      }

      // Handle string values (the main source of issues)
      if (typeof value === 'string') {
        // Remove any non-numeric characters except decimal point
        const cleaned = value.replace(/[^0-9.-]/g, '');
        
        // Check for problematic placeholder strings
        if (cleaned === '0.000000000000000' || 
            cleaned === '0.000000010000000000' ||
            cleaned.match(/^0\.0{10,}$/)) {
          this.logger.warn(`⚠️ ${fieldName}: Placeholder string detected: ${value}`);
          return 0;
        }

        // Parse cleaned string
        const parsed = parseFloat(cleaned);
        if (isNaN(parsed)) {
          this.logger.warn(`⚠️ ${fieldName}: Invalid string: ${value}`);
          return 0;
        }
        value = parsed;
      }

      // Handle numeric values
      if (typeof value === 'number') {
        // Check for invalid numbers
        if (!isFinite(value) || isNaN(value)) {
          this.logger.warn(`⚠️ ${fieldName}: Invalid number: ${value}`);
          return 0;
        }

        // Handle negative values
        if (value < 0) {
          this.logger.warn(`⚠️ ${fieldName}: Negative value fixed: ${value} -> 0`);
          return 0;
        }

        // CRITICAL: Prevent database overflow
        if (value > this.MAX_SAFE_DECIMAL) {
          this.logger.warn(`⚠️ ${fieldName}: Overflow prevented: ${value} -> ${this.MAX_SAFE_DECIMAL}`);
          return this.MAX_SAFE_DECIMAL;
        }

        // Handle extremely small values
        if (value > 0 && value < this.MIN_POSITIVE_VALUE && fieldName === 'price') {
          // Keep very small prices as-is for micro-cap tokens
          return value;
        }

        return value;
      }

      this.logger.warn(`⚠️ ${fieldName}: Unknown type ${typeof value}: ${value}`);
      return 0;

    } catch (error) {
      this.logger.error(`❌ Error fixing ${fieldName}:`, (error as Error).message);
      return 0;
    }
  }

  private static assessDataQuality(token: ValidatedTokenData): boolean {
    // Real data indicators
    if (token.liquidityUsd >= 1000 && token.priceUsd > 0.000001) return true;
    if (token.volume24h >= 100 && token.priceUsd > 0) return true;
    if (token.marketCap >= 10000) return true;
    
    // Has some real data
    if (token.liquidityUsd > 10 || token.volume24h > 10) return true;
    
    // Placeholder indicators
    if (token.liquidityUsd === 0 && token.priceUsd === 0 && token.volume24h === 0) return false;
    
    return token.priceUsd > 0 || token.liquidityUsd > 0;
  }

  // Database-safe preparation
  static prepareForDatabase(token: any): ValidatedTokenData {
    const validated = this.validateAndFixToken(token);
    
    return {
      ...validated,
      // Ensure precise decimal formatting for database
      priceUsd: this.formatForDatabase(validated.priceUsd, 10),
      liquidityUsd: this.formatForDatabase(validated.liquidityUsd, 2),
      volume24h: this.formatForDatabase(validated.volume24h, 2),
      marketCap: this.formatForDatabase(validated.marketCap, 2)
    };
  }

  private static formatForDatabase(value: number, decimals: number): number {
    if (value === 0) return 0;
    
    // Ensure value fits in database constraints
    if (value > this.MAX_SAFE_DECIMAL) {
      value = this.MAX_SAFE_DECIMAL;
    }
    
    // Format to specified decimal places
    return Number(value.toFixed(decimals));
  }

  private static validateAddress(address: any): string {
    if (typeof address === 'string' && address.length >= 20) {
      return address.toLowerCase();
    }
    return '0x0000000000000000000000000000000000000000';
  }

  private static validateSymbol(symbol: any): string {
    if (typeof symbol === 'string' && symbol.length > 0) {
      return symbol.substring(0, 20); // Limit symbol length
    }
    return 'UNKNOWN';
  }

  private static validateName(name: any): string {
    if (typeof name === 'string' && name.length > 0) {
      return name.substring(0, 100); // Limit name length
    }
    return 'Unknown Token';
  }

  private static validateChain(chain: any): string {
    const validChains = ['ethereum', 'bsc', 'polygon', 'arbitrum'];
    if (typeof chain === 'string' && validChains.includes(chain.toLowerCase())) {
      return chain.toLowerCase();
    }
    return 'ethereum';
  }

  private static createSafeEmptyToken(originalData: any): ValidatedTokenData {
    return {
      address: this.validateAddress(originalData.address),
      symbol: this.validateSymbol(originalData.symbol) || 'ERROR',
      name: 'Validation Error',
      chain: this.validateChain(originalData.chain),
      priceUsd: 0,
      liquidityUsd: 0,
      volume24h: 0,
      marketCap: 0,
      dex: 'unknown',
      hasRealData: false,
      dataQuality: 'error',
      dataSource: 'validation_error',
      fetchedAt: Date.now()
    };
  }

  // Utility method to check if data contains real information
  static hasRealData(tokenData: any): boolean {
    if (!tokenData) return false;
    
    const validated = this.validateAndFixToken(tokenData);
    return validated.hasRealData;
  }

  // Utility method to get data quality score
  static getDataQualityScore(tokenData: any): number {
    if (!tokenData) return 0;
    
    const validated = this.validateAndFixToken(tokenData);
    let score = 0;
    
    // Price data (30 points max)
    if (validated.priceUsd > 0.000001) score += 30;
    else if (validated.priceUsd > 0) score += 10;
    
    // Liquidity data (30 points max)
    if (validated.liquidityUsd >= 10000) score += 30;
    else if (validated.liquidityUsd >= 1000) score += 20;
    else if (validated.liquidityUsd > 0) score += 10;
    
    // Volume data (25 points max)
    if (validated.volume24h >= 1000) score += 25;
    else if (validated.volume24h >= 100) score += 15;
    else if (validated.volume24h > 0) score += 5;
    
    // Market cap data (15 points max)
    if (validated.marketCap >= 100000) score += 15;
    else if (validated.marketCap >= 10000) score += 10;
    else if (validated.marketCap > 0) score += 5;
    
    return Math.min(score, 100); // Cap at 100%
  }
}

// Create singleton instance for export
export const dataValidator = DataValidator;