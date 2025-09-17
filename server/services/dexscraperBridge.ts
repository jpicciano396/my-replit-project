// services/dexscraperBridge.ts - PROFESSIONAL PYTHON BRIDGE
import { spawn, ChildProcessWithoutNullStreams } from 'child_process';
import { EventEmitter } from 'events';
import { writeFileSync, existsSync, mkdirSync } from 'fs';
import { join } from 'path';

export interface DexscraperConfig {
  chains: string[];
  minLiquidityUsd: number;
  maxAgeHours: number;
  minVolumeUsd?: number;
  heartbeatIntervalMs: number;
  restartDelayMs: number;
  maxRestartAttempts: number;
}

export interface TokenDetectedEvent {
  type: 'token_detected';
  address: string;
  symbol: string;
  name: string;
  chain: string;
  dex: string;
  priceUsd: number;
  liquidityUsd: number;
  volume24h: number;
  marketCap: number;
  launchTimestamp: number;
  ageHours: number;
  trendingScore?: number;
  priceChange24h: number;
  socialLinks?: Record<string, string>;
  detectionMethod: string;
  detectedAt: number;
}

export class DexscraperBridge extends EventEmitter {
  private pythonProcess: ChildProcessWithoutNullStreams | null = null;
  private isRunning: boolean = false;
  private isStarting: boolean = false;
  private restartAttempts: number = 0;
  private lastHeartbeat: number = 0;
  private heartbeatTimer: NodeJS.Timeout | null = null;
  private restartTimer: NodeJS.Timeout | null = null;
  private outputBuffer: string = '';
  private scriptPath: string;

  constructor(
    private config: DexscraperConfig,
    private pythonScriptDir: string = './server/services'
  ) {
    super();
    this.scriptPath = join(this.pythonScriptDir, 'dexscraper_stream.py');
    this.createPythonScript();
  }

  async start(): Promise<void> {
    if (this.isRunning || this.isStarting) {
      console.log('🟡 DexscraperBridge already running or starting');
      return;
    }

    this.isStarting = true;
    console.log('🚀 Starting DexscraperBridge...');
    console.log('📊 Config:', {
      chains: this.config.chains,
      minLiquidity: `$${this.config.minLiquidityUsd.toLocaleString()}`,
      maxAge: `${this.config.maxAgeHours}h`,
      heartbeat: `${this.config.heartbeatIntervalMs / 1000}s`
    });

    try {
      await this.spawnPythonProcess();
      this.startHeartbeat();
      this.isStarting = false;
      console.log('✅ DexscraperBridge started successfully');
      this.emit('started');
    } catch (error: any) {
      this.isStarting = false;
      console.error('❌ Failed to start DexscraperBridge:', error.message);
      this.emit('error', error);
      throw error;
    }
  }

  private async spawnPythonProcess(): Promise<void> {
    return new Promise((resolve, reject) => {
      console.log('🐍 Spawning Python dexscraper process...');
      
      this.pythonProcess = spawn('python3', [this.scriptPath], {
        cwd: this.pythonScriptDir,
        env: { ...process.env, PYTHONUNBUFFERED: '1' }
      });

      let startupTimeout = setTimeout(() => {
        reject(new Error('Python process startup timeout'));
      }, 30000);

      // Handle process startup
      const onFirstMessage = (data: Buffer) => {
        const output = data.toString();
        if (output.includes('DEXSCRAPER_READY')) {
          clearTimeout(startupTimeout);
          this.pythonProcess!.stdout.removeListener('data', onFirstMessage);
          this.setupProcessHandlers();
          this.isRunning = true;
          this.restartAttempts = 0;
          this.lastHeartbeat = Date.now();
          resolve();
        }
      };

      this.pythonProcess.stdout.on('data', onFirstMessage);

      this.pythonProcess.on('error', (error) => {
        clearTimeout(startupTimeout);
        reject(error);
      });
    });
  }

  private setupProcessHandlers(): void {
    if (!this.pythonProcess) return;

    // Handle stdout data
    this.pythonProcess.stdout.on('data', (data: Buffer) => {
      this.handleStdoutData(data);
    });

    // Handle stderr data
    this.pythonProcess.stderr.on('data', (data: Buffer) => {
      const errorOutput = data.toString().trim();
      if (errorOutput) {
        console.error('🐍 Python stderr:', errorOutput);
        this.emit('pythonError', errorOutput);
      }
    });

    // Handle process exit
    this.pythonProcess.on('close', (code, signal) => {
      console.warn(`🐍 Python process exited: code=${code}, signal=${signal}`);
      this.handleProcessExit(code, signal);
    });

    // Handle process errors
    this.pythonProcess.on('error', (error) => {
      console.error('🐍 Python process error:', error.message);
      this.emit('error', error);
      this.handleProcessExit(-1, null);
    });
  }

  private handleStdoutData(data: Buffer): void {
    this.outputBuffer += data.toString();
    const lines = this.outputBuffer.split('\n');
    this.outputBuffer = lines.pop() || ''; // Keep incomplete line in buffer

    for (const line of lines) {
      this.processOutputLine(line.trim());
    }
  }

  private processOutputLine(line: string): void {
    if (!line) return;

    try {
      // Handle heartbeat responses
      if (line === 'HEARTBEAT_PONG') {
        this.lastHeartbeat = Date.now();
        return;
      }

      // Handle status messages
      if (line.startsWith('STATUS:')) {
        const status = line.substring(7);
        console.log('🐍 Python status:', status);
        this.emit('status', status);
        return;
      }

      // Handle error messages
      if (line.startsWith('ERROR:')) {
        const error = line.substring(6);
        console.error('🐍 Python error:', error);
        this.emit('pythonError', error);
        return;
      }

      // Parse JSON token data
      const tokenData = JSON.parse(line) as TokenDetectedEvent;
      
      // Import ChainFilter at runtime to avoid circular imports
      const { ChainFilter } = await import('../utils/chainFilter');
      
      // CRITICAL: Layer 1 Chain Filter - Bridge level safety net
      if (!ChainFilter.isAllowedToken(tokenData)) {
        console.log(`🚫 LAYER 1 BRIDGE: Dropped ${tokenData.symbol} from ${tokenData.chain}`);
        return;
      }
      
      if (this.isValidTokenData(tokenData)) {
        console.log(`🆕 Token detected: ${tokenData.symbol} on ${tokenData.chain} ($${tokenData.priceUsd})`);
        this.emit('tokenDetected', tokenData);
      } else {
        console.warn('⚠️ Invalid token data received:', tokenData);
      }

    } catch (error) {
      // Skip non-JSON lines or malformed data
      if (line.length > 10) { // Only warn for substantial lines
        console.warn('🐍 Failed to parse output line:', line.substring(0, 100));
      }
    }
  }

  private isValidTokenData(data: any): data is TokenDetectedEvent {
    return data &&
           typeof data.address === 'string' &&
           typeof data.symbol === 'string' &&
           typeof data.chain === 'string' &&
           typeof data.priceUsd === 'number' &&
           typeof data.liquidityUsd === 'number' &&
           data.address.length > 10;
  }

  private handleProcessExit(code: number | null, signal: string | null): void {
    this.isRunning = false;
    this.stopHeartbeat();
    this.pythonProcess = null;

    this.emit('processExit', { code, signal });

    // Attempt restart if within limits
    if (this.restartAttempts < this.config.maxRestartAttempts) {
      this.scheduleRestart();
    } else {
      console.error('❌ Max restart attempts reached, giving up');
      this.emit('maxRestartsReached');
    }
  }

  private scheduleRestart(): void {
    this.restartAttempts++;
    const delay = Math.min(
      this.config.restartDelayMs * Math.pow(2, this.restartAttempts - 1),
      300000 // Max 5 minutes
    );

    console.log(`🔄 Scheduling restart attempt ${this.restartAttempts}/${this.config.maxRestartAttempts} in ${delay / 1000}s`);

    this.restartTimer = setTimeout(async () => {
      try {
        await this.start();
      } catch (error: any) {
        console.error('❌ Restart failed:', error.message);
      }
    }, delay);
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    
    this.heartbeatTimer = setInterval(() => {
      this.sendHeartbeat();
    }, this.config.heartbeatIntervalMs);
  }

  private sendHeartbeat(): void {
    if (!this.isRunning || !this.pythonProcess) return;

    try {
      this.pythonProcess.stdin.write('HEARTBEAT_PING\n');
      
      // Check if heartbeat response is overdue
      const timeSinceLastHeartbeat = Date.now() - this.lastHeartbeat;
      if (timeSinceLastHeartbeat > this.config.heartbeatIntervalMs * 3) {
        console.warn('💔 Heartbeat timeout detected, restarting process');
        this.killProcess();
      }
    } catch (error: any) {
      console.error('💔 Failed to send heartbeat:', error.message);
    }
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private killProcess(): void {
    if (this.pythonProcess) {
      console.log('🔪 Killing Python process...');
      this.pythonProcess.kill('SIGTERM');
      
      // Force kill after 5 seconds
      setTimeout(() => {
        if (this.pythonProcess) {
          this.pythonProcess.kill('SIGKILL');
        }
      }, 5000);
    }
  }

  stop(): void {
    console.log('🛑 Stopping DexscraperBridge...');
    
    this.isRunning = false;
    this.stopHeartbeat();
    
    if (this.restartTimer) {
      clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }

    this.killProcess();
    this.emit('stopped');
    
    console.log('✅ DexscraperBridge stopped');
  }

  getStatus(): any {
    return {
      isRunning: this.isRunning,
      isStarting: this.isStarting,
      restartAttempts: this.restartAttempts,
      maxRestartAttempts: this.config.maxRestartAttempts,
      lastHeartbeat: this.lastHeartbeat,
      timeSinceLastHeartbeat: Date.now() - this.lastHeartbeat,
      processId: this.pythonProcess?.pid || null,
      config: this.config
    };
  }

  // Create the Python script that will be executed
  private createPythonScript(): void {
    const pythonScript = `#!/usr/bin/env python3
"""
DexScraper Stream - Real-time token detection using Vincent Koc's dexscraper
"""
import asyncio
import json
import sys
import signal
from datetime import datetime
from typing import Set

try:
    from dexscraper import DexScraper, ScrapingConfig, Chain
except ImportError:
    print("ERROR: dexscraper not installed. Run: pip install dexscraper", file=sys.stderr)
    sys.exit(1)

class DexscraperStream:
    def __init__(self):
        self.config = ScrapingConfig(
            chains=[getattr(Chain, chain.upper()) for chain in ${JSON.stringify(this.config.chains)}],
            min_liquidity_usd=${this.config.minLiquidityUsd},
            min_volume_usd=${this.config.minVolumeUsd || 1000}
        )
        
        self.scraper = DexScraper(config=self.config, debug=False)
        self.seen_tokens: Set[str] = set()
        self.running = True
        
        # Setup signal handlers
        signal.signal(signal.SIGTERM, self.signal_handler)
        signal.signal(signal.SIGINT, self.signal_handler)
    
    def signal_handler(self, signum, frame):
        print("STATUS: Received shutdown signal", flush=True)
        self.running = False
    
    async def stream_tokens(self):
        print("STATUS: Starting dexscraper stream", flush=True)
        print("DEXSCRAPER_READY", flush=True)
        
        try:
            async for batch in self.scraper.stream_pairs():
                if not self.running:
                    break
                    
                for pair in batch.pairs:
                    if not self.running:
                        break
                        
                    await self.process_pair(pair)
                        
        except Exception as e:
            print(f"ERROR: Stream error: {e}", file=sys.stderr, flush=True)
            raise
    
    async def process_pair(self, pair):
        try:
            # Check if pair has required data
            if not pair.base_token or not pair.base_token.address:
                return
                
            # Check age requirements
            age_hours = 0
            if pair.pair_created_at:
                age_hours = (datetime.now().timestamp() - pair.pair_created_at) / 3600
                if age_hours > ${this.config.maxAgeHours}:
                    return
            
            # Avoid duplicates
            token_key = f"{pair.chain}:{pair.base_token.address.lower()}"
            if token_key in self.seen_tokens:
                return
                
            self.seen_tokens.add(token_key)
            
            # Create token data
            token_data = {
                "type": "token_detected",
                "address": pair.base_token.address.lower(),
                "symbol": pair.base_token.symbol or "UNKNOWN",
                "name": pair.base_token.name or pair.base_token.symbol or "Unknown Token",
                "chain": pair.chain,
                "dex": pair.dex,
                "priceUsd": float(pair.price_data.usd) if pair.price_data else 0.0,
                "liquidityUsd": float(pair.liquidity.usd) if pair.liquidity else 0.0,
                "volume24h": float(pair.volume.h24) if pair.volume else 0.0,
                "marketCap": float(pair.fdv) if pair.fdv else 0.0,
                "launchTimestamp": int(pair.pair_created_at * 1000) if pair.pair_created_at else int(datetime.now().timestamp() * 1000),
                "ageHours": age_hours,
                "trendingScore": getattr(pair, 'trending_score', None),
                "priceChange24h": float(pair.price_data.change_24h) if pair.price_data else 0.0,
                "socialLinks": getattr(pair.token_profile, 'socials', {}) if hasattr(pair, 'token_profile') and pair.token_profile else {},
                "detectionMethod": "dexscraper_websocket",
                "detectedAt": int(datetime.now().timestamp() * 1000)
            }
            
            # Output JSON
            print(json.dumps(token_data), flush=True)
            
        except Exception as e:
            print(f"ERROR: Failed to process pair: {e}", file=sys.stderr, flush=True)
    
    async def handle_stdin(self):
        """Handle heartbeat and control messages"""
        try:
            loop = asyncio.get_event_loop()
            while self.running:
                # Non-blocking read from stdin
                try:
                    line = await loop.run_in_executor(None, sys.stdin.readline)
                    if line.strip() == "HEARTBEAT_PING":
                        print("HEARTBEAT_PONG", flush=True)
                except Exception:
                    await asyncio.sleep(0.1)
        except Exception as e:
            print(f"ERROR: Stdin handler error: {e}", file=sys.stderr, flush=True)
    
    async def run(self):
        print("STATUS: Initializing dexscraper", flush=True)
        
        # Run stream and stdin handler concurrently
        await asyncio.gather(
            self.stream_tokens(),
            self.handle_stdin(),
            return_exceptions=True
        )
        
        print("STATUS: Dexscraper stream ended", flush=True)

if __name__ == "__main__":
    stream = DexscraperStream()
    try:
        asyncio.run(stream.run())
    except KeyboardInterrupt:
        print("STATUS: Interrupted by user", flush=True)
    except Exception as e:
        print(f"ERROR: Fatal error: {e}", file=sys.stderr, flush=True)
        sys.exit(1)
`;

    // Ensure directory exists
    try {
      mkdirSync(this.pythonScriptDir, { recursive: true });
    } catch (error) {
      // Directory might already exist
    }

    // Write Python script
    writeFileSync(this.scriptPath, pythonScript, 'utf8');
    console.log(`📝 Created Python script: ${this.scriptPath}`);
  }
}

// Export configured instances for common use cases
export const createDexscraperBridge = (customConfig?: Partial<DexscraperConfig>): DexscraperBridge => {
  const defaultConfig: DexscraperConfig = {
    chains: ['ethereum', 'bsc'],
    minLiquidityUsd: 10000,
    maxAgeHours: 48,
    minVolumeUsd: 5000,
    heartbeatIntervalMs: 30000,
    restartDelayMs: 10000,
    maxRestartAttempts: 5
  };

  const config = { ...defaultConfig, ...customConfig };
  return new DexscraperBridge(config);
};

export default DexscraperBridge;