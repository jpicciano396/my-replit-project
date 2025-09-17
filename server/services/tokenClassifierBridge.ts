// TypeScript Bridge for Python TokenClassifier Service
// Executes Python script for intelligent token classification
// Replaces hardcoded established token lists with intelligent analysis

import { spawn } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface TokenClassificationResponse {
  success: boolean;
  data?: {
    token_address: string;
    chain_id: string;
    is_established: boolean;
    reason: string;
    timestamp: string;
  };
  error?: string;
}

export class TokenClassifierBridge {
  private pythonScriptPath: string;
  private isAvailable: boolean = true;
  private lastErrorTime: number = 0;
  private consecutiveErrors: number = 0;
  private maxConsecutiveErrors: number = 3;
  private classificationCache: Map<string, { result: boolean; reason: string; timestamp: number }> = new Map();
  private cacheTimeout: number = 300000; // 5 minutes cache
  
  constructor() {
    this.pythonScriptPath = path.join(__dirname, 'tokenClassifier.py');
    console.log('🧠 Token Classifier Bridge initialized');
  }

  // 🌟 MAIN METHOD: Check if token is established using Python classifier
  async isEstablishedToken(
    tokenAddress: string, 
    network: 'ethereum' | 'bsc'
  ): Promise<{ isEstablished: boolean; reason: string }> {
    
    const cacheKey = `${network}_${tokenAddress.toLowerCase()}`;
    const currentTime = Date.now();
    
    // Check cache first
    const cached = this.classificationCache.get(cacheKey);
    if (cached && (currentTime - cached.timestamp) < this.cacheTimeout) {
      console.log(`💾 Classification cache hit: ${tokenAddress} - ${cached.result ? 'ESTABLISHED' : 'NEW'}`);
      return { 
        isEstablished: cached.result, 
        reason: cached.reason 
      };
    }

    // Circuit breaker: skip if too many consecutive errors
    if (!this.isAvailable) {
      const timeSinceError = currentTime - this.lastErrorTime;
      if (timeSinceError < 60000) { // 1 minute cooldown
        console.log(`🚫 TokenClassifier unavailable (cooldown: ${(60000 - timeSinceError) / 1000}s) - Defaulting to NEW`);
        return { 
          isEstablished: false, 
          reason: 'TokenClassifier service temporarily unavailable' 
        };
      } else {
        this.isAvailable = true;
        this.consecutiveErrors = 0;
        console.log('🟢 TokenClassifier cooldown ended, retrying...');
      }
    }

    try {
      console.log(`🧠 TokenClassifier: Analyzing ${tokenAddress} on ${network}`);
      
      const result = await this.executePythonClassifier(tokenAddress, network);
      
      if (!result.success) {
        console.log(`❌ TokenClassifier Error: ${result.error}`);
        this.handleError();
        // Default to new token on error
        return { 
          isEstablished: false, 
          reason: `Classification failed: ${result.error}` 
        };
      }

      if (!result.data) {
        console.log(`❌ TokenClassifier: No data returned for ${tokenAddress}`);
        this.handleError();
        return { 
          isEstablished: false, 
          reason: 'No classification data returned' 
        };
      }

      const isEstablished = result.data.is_established;
      const reason = result.data.reason;

      // Cache the result
      this.classificationCache.set(cacheKey, {
        result: isEstablished,
        reason: reason,
        timestamp: currentTime
      });

      console.log(`✅ TokenClassifier: ${tokenAddress} - ${isEstablished ? '🏛️ ESTABLISHED' : '🚀 NEW LAUNCH'}`);
      console.log(`   Reason: ${reason}`);
      
      // Reset error tracking on success
      this.consecutiveErrors = 0;
      
      return { isEstablished, reason };

    } catch (error) {
      console.error(`💥 TokenClassifier Bridge Error for ${tokenAddress}:`, error);
      this.handleError();
      // Default to new token on error - better to show a false positive than miss a real launch
      return { 
        isEstablished: false, 
        reason: `Classification error: ${error}` 
      };
    }
  }

  // Batch classification for multiple tokens (useful for initial filtering)
  async classifyTokenBatch(
    tokenAddresses: string[], 
    network: 'ethereum' | 'bsc'
  ): Promise<Map<string, { isEstablished: boolean; reason: string }>> {
    
    const results = new Map<string, { isEstablished: boolean; reason: string }>();
    
    // For now, process sequentially to avoid overwhelming the API
    // Could be optimized with parallel processing if needed
    for (const tokenAddress of tokenAddresses) {
      const result = await this.isEstablishedToken(tokenAddress, network);
      results.set(tokenAddress, result);
    }
    
    return results;
  }

  // Execute Python script and parse JSON output
  private async executePythonClassifier(
    tokenAddress: string, 
    network: string
  ): Promise<TokenClassificationResponse> {
    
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
      console.log(`🚫 TokenClassifier disabled after ${this.maxConsecutiveErrors} consecutive errors`);
    }
  }

  // Get current status for monitoring
  getStatus(): { 
    available: boolean; 
    consecutiveErrors: number; 
    lastErrorTime: number;
    cacheSize: number;
  } {
    return {
      available: this.isAvailable,
      consecutiveErrors: this.consecutiveErrors,
      lastErrorTime: this.lastErrorTime,
      cacheSize: this.classificationCache.size
    };
  }

  // Clear cache (for testing or maintenance)
  clearCache(): void {
    this.classificationCache.clear();
    console.log('🧹 TokenClassifier cache cleared');
  }

  // Test the classifier with a known established token
  async testClassifier(): Promise<boolean> {
    try {
      console.log('🧪 Testing TokenClassifier with known established token...');
      
      // Test with USDC on Ethereum (should be established)
      const testResult = await this.isEstablishedToken(
        '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48', 
        'ethereum'
      );
      
      if (testResult.isEstablished) {
        console.log('✅ TokenClassifier test successful - USDC correctly identified as established');
        console.log(`   Reason: ${testResult.reason}`);
        return true;
      } else {
        console.log('❌ TokenClassifier test failed - USDC should be established');
        console.log(`   Reason: ${testResult.reason}`);
        return false;
      }
    } catch (error) {
      console.error('❌ TokenClassifier test error:', error);
      return false;
    }
  }
}

// 🌟 SINGLETON INSTANCE
export const tokenClassifierBridge = new TokenClassifierBridge();

console.log('🚀 Token Classifier Bridge service loaded');