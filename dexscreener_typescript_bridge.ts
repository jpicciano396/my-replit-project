// TypeScript Bridge for Python DexScreener Client
// Executes Python script and returns real DexScreener data
// Replaces failing API chain in metricsFetchQueue.ts

import { spawn } from 'child_process';
import { MetricsWithQuality } from './metricsFetchQueue';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface PythonDexScreenerResponse {
  success: boolean;
  data?: {
    price: string;
    liquidityUSD: string;
    volume24h: string;
    marketCap?: string;
    holderCount?: number;
    dataQuality: {
      quality: 'real' | 'stale' | 'unavailable';
      lastRealDataAt: number;
      source: string;
      confidence: number;
    };
    pairAddress?: string;
    chainId?: string;
    dexId?: string;
    baseToken?: {
      address: string;
      name: string;
      symbol: string;
    };
    quoteToken?: {
      address: string;
      name: string;
      symbol: string;
    };
  };
  error?: string;
}

export class PythonDexScreenerBridge {
  private pythonScriptPath: string;
  private isAvailable: boolean = true;
  private lastErrorTime: number = 0;
  private consecutiveErrors: number = 0;
  private maxConsecutiveErrors: number = 3;
  
  constructor() {
    this.pythonScriptPath = path.join(__dirname, 'dexScreenerPython.py');
    console.log('🐍 Python DexScreener Bridge initialized');
  }

  // 🌟 MAIN METHOD: Fetch token metrics via Python DexScreener
  async fetchTokenMetrics(
    tokenAddress: string, 
    network: 'ethereum' | 'bsc'
  ): Promise<MetricsWithQuality | null> {
    
    // Circuit breaker: skip if too many consecutive errors
    if (!this.isAvailable) {
      const timeSinceError = Date.now() - this.lastErrorTime;
      if (timeSinceError < 60000) { // 1 minute cooldown
        console.log(`🚫 Python bridge unavailable (cooldown: ${(60000 - timeSinceError) / 1000}s)`);
        return null;
      } else {
        this.isAvailable = true;
        this.consecutiveErrors = 0;
        console.log('🟢 Python bridge cooldown ended, retrying...');
      }
    }

    try {
      console.log(`🐍 Python Bridge: Fetching ${tokenAddress} on ${network}`);
      
      const result = await this.executePythonScript(tokenAddress, network);
      
      if (!result.success) {
        console.log(`❌ Python Bridge: ${result.error}`);
        this.handleError();
        return null;
      }

      if (!result.data) {
        console.log(`❌ Python Bridge: No data returned for ${tokenAddress}`);
        this.handleError();
        return null;
      }

      // Convert to MetricsWithQuality format
      const metrics: MetricsWithQuality = {
        price: result.data.price,
        liquidityUSD: result.data.liquidityUSD,
        volume24h: result.data.volume24h,
        marketCap: result.data.marketCap,
        holderCount: result.data.holderCount,
        dataQuality: result.data.dataQuality
      };

      console.log(`✅ Python Bridge: Real data for ${tokenAddress} - Price: $${metrics.price}, Liquidity: $${metrics.liquidityUSD}`);
      
      // Reset error tracking on success
      this.consecutiveErrors = 0;
      
      return metrics;

    } catch (error) {
      console.error(`💥 Python Bridge Error for ${tokenAddress}:`, error);
      this.handleError();
      return null;
    }
  }

  // Execute Python script and parse JSON output
  private async executePythonScript(
    tokenAddress: string, 
    network: string
  ): Promise<PythonDexScreenerResponse> {
    
    return new Promise((resolve, reject) => {
      // Spawn Python process with arguments
      const pythonProcess = spawn('python3', [
        this.pythonScriptPath,
        tokenAddress,
        network
      ], {
        stdio: ['pipe', 'pipe', 'pipe'],
        timeout: 30000 // 30 second timeout
      });

      let stdout = '';
      let stderr = '';

      pythonProcess.stdout.on('data', (data) => {
        stdout += data.toString();
      });

      pythonProcess.stderr.on('data', (data) => {
        stderr += data.toString();
      });

      pythonProcess.on('close', (code) => {
        if (code === 0) {
          try {
            // Parse JSON output from Python script (last valid JSON line)
            const lines = stdout.trim().split('\n');
            let jsonResult = null;
            
            // Find the last valid JSON line (should start with '{' and be parseable)
            for (let i = lines.length - 1; i >= 0; i--) {
              const line = lines[i].trim();
              if (line.startsWith('{')) {
                try {
                  jsonResult = JSON.parse(line);
                  break; // Found valid JSON, stop searching
                } catch (e) {
                  // Not valid JSON, continue searching
                  continue;
                }
              }
            }
            
            if (!jsonResult) {
              throw new Error('No valid JSON found in Python output');
            }
            
            resolve(jsonResult);
          } catch (parseError) {
            console.error('Python JSON parse error:', parseError);
            console.error('Python stdout:', stdout);
            console.error('Python stderr:', stderr);
            reject(new Error(`JSON parse error: ${parseError}`));
          }
        } else {
          console.error(`Python process exited with code ${code}`);
          console.error('Python stderr:', stderr);
          reject(new Error(`Python process failed with code ${code}`));
        }
      });

      pythonProcess.on('error', (error) => {
        console.error('Python process spawn error:', error);
        reject(error);
      });

      // Handle timeout
      setTimeout(() => {
        if (!pythonProcess.killed) {
          pythonProcess.kill();
          reject(new Error('Python script timeout'));
        }
      }, 30000);
    });
  }

  // Error handling with circuit breaker pattern
  private handleError(): void {
    this.consecutiveErrors++;
    this.lastErrorTime = Date.now();
    
    if (this.consecutiveErrors >= this.maxConsecutiveErrors) {
      this.isAvailable = false;
      console.log(`🚫 Python bridge disabled after ${this.maxConsecutiveErrors} consecutive errors`);
    }
  }

  // Get current status for monitoring
  getStatus(): { available: boolean; consecutiveErrors: number; lastErrorTime: number } {
    return {
      available: this.isAvailable,
      consecutiveErrors: this.consecutiveErrors,
      lastErrorTime: this.lastErrorTime
    };
  }

  // Test the Python bridge with a sample token
  async testConnection(): Promise<boolean> {
    try {
      console.log('🧪 Testing Python DexScreener bridge...');
      
      // Test with a known BSC token (WBNB)
      const testResult = await this.fetchTokenMetrics(
        '0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c', 
        'bsc'
      );
      
      if (testResult && testResult.price && parseFloat(testResult.price) > 0) {
        console.log('✅ Python bridge test successful');
        return true;
      } else {
        console.log('❌ Python bridge test failed - no valid data');
        return false;
      }
    } catch (error) {
      console.error('❌ Python bridge test error:', error);
      return false;
    }
  }
}

// 🌟 SINGLETON INSTANCE
export const pythonDexScreenerBridge = new PythonDexScreenerBridge();

console.log('🚀 Python DexScreener Bridge service loaded');