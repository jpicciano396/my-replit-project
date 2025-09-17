#!/usr/bin/env python3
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
            chains=[getattr(Chain, chain.upper()) for chain in ["ethereum","bsc"]],
            min_liquidity_usd=10000,
            min_volume_usd=1000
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
                if age_hours > 48:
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
