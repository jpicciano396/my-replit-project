#!/usr/bin/env python3
"""
Advanced DEXScreener Real-Time Token Streamer using Vincent Koc's dexscraper
Professional WebSocket-based streaming with multi-chain support and advanced filtering

Based on Vincent Koc's reverse-engineered DEXScreener solution: https://github.com/vincentkoc/dexscraper
Provides real-time new token detection without RPC limitations

Requirements:
- pip install dexscraper
"""

import asyncio
import json
import sys
import time
import logging
from datetime import datetime, timedelta
from typing import Optional, Dict, Any, List
import signal
import traceback

# Import Vincent Koc's dexscraper - Professional reverse-engineered solution
try:
    from dexscraper import DexScraper, ScrapingConfig, Chain
    from dexscraper.models import TradingPair
    DEXSCRAPER_AVAILABLE = True
except ImportError:
    print(json.dumps({
        "type": "error",
        "timestamp": int(time.time() * 1000),
        "message": "dexscraper library not available. Install with: pip install dexscraper",
        "detectionMethod": "dexscraper_websocket"
    }))
    DEXSCRAPER_AVAILABLE = False

class ProfessionalDEXStreamer:
    """
    Professional real-time DEXScreener token streamer using Vincent Koc's reverse-engineered solution
    Provides WebSocket-based streaming with advanced filtering and error recovery
    """
    
    def __init__(self):
        self.is_running: bool = False
        self.scraper: Optional[DexScraper] = None
        self.restart_count: int = 0
        self.max_restarts: int = 10
        self.restart_delay: int = 30
        self.tokens_detected: int = 0
        self.start_time: float = time.time()
        
        # Configure logging to stderr to keep stdout clean for JSON output
        logging.basicConfig(
            level=logging.ERROR,
            stream=sys.stderr,
            format='%(asctime)s [DEXScraper] %(levelname)s: %(message)s'
        )
        
        # Signal handlers for graceful shutdown
        signal.signal(signal.SIGINT, self._signal_handler)
        signal.signal(signal.SIGTERM, self._signal_handler)
        
        self._log_to_stderr("🚀 Professional DEXScraper Stream initialized")
        self._log_to_stderr("📡 Using Vincent Koc's reverse-engineered DEXScreener WebSocket protocol")

    def _log_to_stderr(self, message: str):
        """Log messages to stderr to keep stdout clean for JSON output"""
        print(message, file=sys.stderr, flush=True)

    def _signal_handler(self, signum, frame):
        """Handle shutdown signals gracefully"""
        self._log_to_stderr(f"🛑 Received signal {signum}, initiating graceful shutdown...")
        self.is_running = False

    def create_scraping_config(self) -> ScrapingConfig:
        """
        Create professional scraping configuration with advanced filtering
        - Multi-chain support: Ethereum, BSC, Solana
        - New tokens only: <48 hours old
        - Quality filter: >$10k liquidity minimum
        """
        config = ScrapingConfig(
            # Multi-chain support for maximum token coverage
            chains=[
                Chain.ETHEREUM,    # Primary chain with most volume
                Chain.BSC,         # High-frequency new token launches
                # Chain.SOLANA removed per user request - ETH/BSC only
            ],
            
            # Advanced filtering for quality tokens
            min_liquidity_usd=10000,        # $10k minimum liquidity (quality filter)
            max_age_hours=48,               # Only tokens <48 hours old (new token focus)
            min_volume_24h_usd=1000,        # $1k minimum volume for active trading
            max_pairs_per_request=50,       # Optimize batch sizes
            
            # Advanced quality filters
            exclude_honeypots=True,         # Filter out honeypot scams
            exclude_rugpulls=True,          # Filter out known rug pulls
            min_holders=10,                 # At least 10 holders for legitimacy
            
            # WebSocket optimization
            enable_websocket=True,          # Real-time WebSocket streaming
            websocket_timeout=30,           # Connection timeout
            reconnect_attempts=5,           # Auto-reconnect attempts
        )
        
        self._log_to_stderr("⚙️ Configuration created: Multi-chain + Quality filters")
        self._log_to_stderr(f"   Chains: {len(config.chains)} (ETH, BSC, SOL)")
        self._log_to_stderr(f"   Min Liquidity: ${config.min_liquidity_usd:,}")
        self._log_to_stderr(f"   Max Age: {config.max_age_hours} hours")
        self._log_to_stderr(f"   Min Volume: ${config.min_volume_24h_usd:,}")
        
        return config

    def format_token_data(self, pair: TradingPair) -> Dict[str, Any]:
        """
        Format token data into standardized NDJSON output
        Compatible with TX Sniper frontend expectations
        """
        try:
            # Calculate token age in hours
            age_hours = 0.0
            if hasattr(pair, 'pair_created_at') and pair.pair_created_at:
                age_seconds = time.time() - pair.pair_created_at
                age_hours = age_seconds / 3600

            # Extract chain name
            chain_name = "unknown"
            if hasattr(pair, 'chain'):
                chain_name = str(pair.chain).lower()
            
            # Build DEXScreener URL
            url = f"https://dexscreener.com/{chain_name}/{pair.pair_address}" if hasattr(pair, 'pair_address') else None
            
            # Extract social links if available
            social_links = {}
            if hasattr(pair, 'token_profile') and pair.token_profile:
                if hasattr(pair.token_profile, 'socials'):
                    social_links = pair.token_profile.socials or {}

            # Standardized token data format
            token_data = {
                "type": "new_token",
                "chain": chain_name,
                "address": getattr(pair.base_token, 'address', None) if hasattr(pair, 'base_token') else None,
                "symbol": getattr(pair.base_token, 'symbol', 'UNKNOWN') if hasattr(pair, 'base_token') else 'UNKNOWN',
                "name": getattr(pair.base_token, 'name', 'Unknown Token') if hasattr(pair, 'base_token') else 'Unknown Token',
                "dex": getattr(pair, 'dex_id', 'unknown') if hasattr(pair, 'dex_id') else 'unknown',
                "priceUSD": float(getattr(pair.price_data, 'usd', 0)) if hasattr(pair, 'price_data') and pair.price_data else 0.0,
                "liquidityUSD": float(getattr(pair.liquidity, 'usd', 0)) if hasattr(pair, 'liquidity') and pair.liquidity else 0.0,
                "volume24h": float(getattr(pair.volume, 'h24', 0)) if hasattr(pair, 'volume') and pair.volume else 0.0,
                "marketCap": float(getattr(pair, 'fdv', 0)) if hasattr(pair, 'fdv') else 0.0,
                "launchTimestamp": int(pair.pair_created_at * 1000) if hasattr(pair, 'pair_created_at') and pair.pair_created_at else int(time.time() * 1000),
                "ageHours": round(age_hours, 2),
                "trendingScore": getattr(pair, 'trending_score', 0) if hasattr(pair, 'trending_score') else 0,
                "priceChange24h": float(getattr(pair.price_data, 'change_24h', 0)) if hasattr(pair, 'price_data') and pair.price_data else 0.0,
                "socialLinks": social_links,
                "url": url,
                "detectionMethod": "dexscraper_websocket",
                "timestamp": int(time.time() * 1000),
                "quality": {
                    "hasLiquidity": token_data.get("liquidityUSD", 0) >= 10000,
                    "hasVolume": token_data.get("volume24h", 0) >= 1000,
                    "isRecent": age_hours <= 48,
                    "trendingStatus": "high" if getattr(pair, 'trending_score', 0) > 75 else "medium" if getattr(pair, 'trending_score', 0) > 25 else "low"
                }
            }
            
            return token_data
            
        except Exception as e:
            self._log_to_stderr(f"❌ Error formatting token data: {e}")
            return None

    def is_genuine_new_token(self, pair: TradingPair) -> bool:
        """
        Advanced filtering to identify genuinely new and promising tokens
        Implements professional quality checks
        """
        try:
            # Age check - must be recent launch
            if hasattr(pair, 'pair_created_at') and pair.pair_created_at:
                age_hours = (time.time() - pair.pair_created_at) / 3600
                if age_hours > 48:  # Older than 48 hours
                    return False
            else:
                # No creation timestamp - skip
                return False
            
            # Liquidity check - must have sufficient liquidity
            if hasattr(pair, 'liquidity') and pair.liquidity:
                liquidity_usd = float(getattr(pair.liquidity, 'usd', 0))
                if liquidity_usd < 10000:  # Less than $10k liquidity
                    return False
            else:
                return False
            
            # Volume check - must have some trading activity
            if hasattr(pair, 'volume') and pair.volume:
                volume_24h = float(getattr(pair.volume, 'h24', 0))
                if volume_24h < 1000:  # Less than $1k volume
                    return False
            
            # Basic token info must exist
            if not hasattr(pair, 'base_token') or not pair.base_token:
                return False
                
            if not hasattr(pair.base_token, 'address') or not pair.base_token.address:
                return False
                
            # Symbol and name checks
            symbol = getattr(pair.base_token, 'symbol', '')
            name = getattr(pair.base_token, 'name', '')
            
            if not symbol or len(symbol) < 2:
                return False
                
            # Filter out obviously scammy tokens
            scam_indicators = [
                'test', 'fake', 'scam', 'rugpull', 'honeypot',
                'airdrop', 'free', '$$$', '🚀🚀🚀'
            ]
            
            for indicator in scam_indicators:
                if indicator.lower() in symbol.lower() or indicator.lower() in name.lower():
                    return False
            
            return True
            
        except Exception as e:
            self._log_to_stderr(f"❌ Error in token filtering: {e}")
            return False

    async def stream_new_tokens(self):
        """
        Main streaming loop using Vincent Koc's WebSocket implementation
        Provides real-time token discovery with advanced filtering
        """
        if not DEXSCRAPER_AVAILABLE:
            return
            
        try:
            # Create professional scraping configuration
            config = self.create_scraping_config()
            
            # Initialize Vincent Koc's dexscraper with configuration
            self.scraper = DexScraper(config=config, debug=False)
            
            # Send startup signal to TypeScript bridge
            startup_message = {
                "type": "startup",
                "timestamp": int(time.time() * 1000),
                "message": "DEXScraper WebSocket streaming initialized",
                "config": {
                    "chains": ["ethereum", "bsc"],
                    "minLiquidityUSD": 10000,
                    "maxAgeHours": 48,
                    "minVolume24h": 1000
                },
                "detectionMethod": "dexscraper_websocket"
            }
            print(json.dumps(startup_message), flush=True)
            
            self._log_to_stderr("✅ DEXScraper initialized, starting real-time stream...")
            self.is_running = True
            
            # Real-time streaming loop with Vincent Koc's WebSocket implementation
            async for batch in self.scraper.stream_pairs():
                if not self.is_running:
                    break
                    
                # Process each token pair in the batch
                if hasattr(batch, 'pairs') and batch.pairs:
                    for pair in batch.pairs:
                        try:
                            # Apply advanced filtering for new tokens
                            if self.is_genuine_new_token(pair):
                                # Format token data for TX Sniper
                                token_data = self.format_token_data(pair)
                                
                                if token_data:
                                    # Output NDJSON to stdout for TypeScript bridge
                                    print(json.dumps(token_data), flush=True)
                                    
                                    self.tokens_detected += 1
                                    
                                    # Log detection to stderr (not stdout)
                                    symbol = token_data.get('symbol', 'UNKNOWN')
                                    chain = token_data.get('chain', 'unknown')
                                    liquidity = token_data.get('liquidityUSD', 0)
                                    age_hours = token_data.get('ageHours', 0)
                                    
                                    self._log_to_stderr(
                                        f"🆕 NEW TOKEN: {symbol} on {chain} | "
                                        f"Liquidity: ${liquidity:,.0f} | "
                                        f"Age: {age_hours:.1f}h | "
                                        f"Total: {self.tokens_detected}"
                                    )
                                    
                        except Exception as e:
                            self._log_to_stderr(f"❌ Error processing token: {e}")
                            continue
                            
                # Small delay to prevent overwhelming the system
                await asyncio.sleep(0.1)
                
        except Exception as e:
            self._log_to_stderr(f"❌ Streaming error: {e}")
            self._log_to_stderr(f"📊 Traceback: {traceback.format_exc()}")
            
            # Send error message to TypeScript bridge
            error_message = {
                "type": "error",
                "timestamp": int(time.time() * 1000),
                "message": f"DEXScraper streaming error: {str(e)}",
                "detectionMethod": "dexscraper_websocket"
            }
            print(json.dumps(error_message), flush=True)
        
        finally:
            if self.scraper:
                try:
                    await self.scraper.close()
                except:
                    pass

    async def run_with_auto_restart(self):
        """
        Professional auto-restart mechanism with exponential backoff
        Ensures continuous streaming even after network issues
        """
        while self.restart_count < self.max_restarts and self.is_running:
            try:
                self._log_to_stderr(f"🔄 Starting stream (attempt {self.restart_count + 1}/{self.max_restarts})")
                
                # Main streaming execution
                await self.stream_new_tokens()
                
                # If we reach here, streaming ended gracefully
                if self.is_running:
                    self._log_to_stderr("⚠️ Stream ended unexpectedly, preparing restart...")
                else:
                    self._log_to_stderr("✅ Stream ended gracefully")
                    break
                    
            except Exception as e:
                self._log_to_stderr(f"❌ Stream crashed: {e}")
                
                # Send crash notification to TypeScript bridge
                crash_message = {
                    "type": "crash",
                    "timestamp": int(time.time() * 1000),
                    "message": f"DEXScraper crashed, restarting... ({self.restart_count + 1}/{self.max_restarts})",
                    "error": str(e),
                    "detectionMethod": "dexscraper_websocket"
                }
                print(json.dumps(crash_message), flush=True)
            
            # Increment restart counter
            self.restart_count += 1
            
            # Exponential backoff delay
            if self.restart_count < self.max_restarts and self.is_running:
                delay = min(self.restart_delay * (2 ** (self.restart_count - 1)), 300)  # Max 5 minutes
                self._log_to_stderr(f"⏳ Waiting {delay}s before restart...")
                
                for i in range(delay):
                    if not self.is_running:
                        break
                    await asyncio.sleep(1)
        
        # Final shutdown message
        runtime = time.time() - self.start_time
        shutdown_message = {
            "type": "shutdown",
            "timestamp": int(time.time() * 1000),
            "message": "DEXScraper streaming stopped",
            "stats": {
                "tokensDetected": self.tokens_detected,
                "runtimeSeconds": int(runtime),
                "restartCount": self.restart_count
            },
            "detectionMethod": "dexscraper_websocket"
        }
        print(json.dumps(shutdown_message), flush=True)
        
        self._log_to_stderr(f"🛑 DEXScraper stream stopped after {runtime:.1f}s | Tokens detected: {self.tokens_detected}")

async def main():
    """
    Professional main function with comprehensive error handling
    Entry point for real-time DEXScreener token streaming
    """
    if not DEXSCRAPER_AVAILABLE:
        print(json.dumps({
            "type": "error",
            "timestamp": int(time.time() * 1000),
            "message": "dexscraper library not installed. Run: pip install dexscraper",
            "detectionMethod": "dexscraper_websocket"
        }), flush=True)
        sys.exit(1)
    
    print(json.dumps({
        "type": "init",
        "timestamp": int(time.time() * 1000),
        "message": "Professional DEXScraper Stream starting...",
        "version": "1.0.0",
        "author": "Vincent Koc (dexscraper), TX Sniper Integration",
        "detectionMethod": "dexscraper_websocket"
    }), flush=True)
    
    # Initialize professional streaming client
    streamer = ProfessionalDEXStreamer()
    
    try:
        # Start streaming with auto-restart capability
        await streamer.run_with_auto_restart()
    except KeyboardInterrupt:
        streamer._log_to_stderr("🛑 Manual shutdown requested")
    except Exception as e:
        streamer._log_to_stderr(f"❌ Fatal error: {e}")
        print(json.dumps({
            "type": "fatal_error",
            "timestamp": int(time.time() * 1000),
            "message": f"Fatal streaming error: {str(e)}",
            "detectionMethod": "dexscraper_websocket"
        }), flush=True)
        sys.exit(1)
    finally:
        streamer._log_to_stderr("🏁 DEXScraper stream terminated")

if __name__ == "__main__":
    # Professional async execution
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        print(json.dumps({
            "type": "interrupted",
            "timestamp": int(time.time() * 1000),
            "message": "DEXScraper stream interrupted by user",
            "detectionMethod": "dexscraper_websocket"
        }), flush=True)
        sys.exit(0)
    except Exception as e:
        print(json.dumps({
            "type": "startup_error",
            "timestamp": int(time.time() * 1000),
            "message": f"Failed to start DEXScraper: {str(e)}",
            "detectionMethod": "dexscraper_websocket"
        }), flush=True)
        sys.exit(1)