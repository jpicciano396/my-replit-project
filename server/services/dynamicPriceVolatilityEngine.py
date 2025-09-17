#!/usr/bin/env python3
"""
Dynamic Price Volatility Engine for TX Sniper
Advanced real-time price tracking with volatility calculations and risk scoring
Integrates with TypeScript backend via JSON communication
"""

import asyncio
import json
import time
import numpy as np
from collections import deque, defaultdict
from datetime import datetime, timedelta
import requests
from typing import Dict, List, Tuple, Optional
import threading
import sqlite3
import sys
import os

class DynamicPriceVolatilityEngine:
    def __init__(self):
        self.price_history = defaultdict(lambda: deque(maxlen=750))  # Store last 750 price points for accurate 1h volatility
        self.volatility_cache = {}
        self.last_prices = {}
        self.running = True
        
        # Database for persistent storage
        self.init_database()
        
        # Price sources configuration
        self.price_sources = {
            'dexscreener': 'https://api.dexscreener.com/latest/dex/tokens',
            'moralis': 'https://deep-index.moralis.io/api/v2',
            'coingecko': 'https://api.coingecko.com/api/v3'
        }
        
        # Volatility calculation parameters
        self.volatility_windows = {
            '1m': 12,    # 12 data points for 1-minute volatility
            '5m': 60,    # 60 data points for 5-minute volatility  
            '1h': 720    # 720 data points for 1-hour volatility
        }
        
        print("🚀 DynamicPriceVolatilityEngine initialized")
        
    def init_database(self):
        """Initialize SQLite database for price history"""
        try:
            # Create database in server directory
            db_path = os.path.join(os.path.dirname(__file__), '..', 'price_volatility_data.db')
            self.conn = sqlite3.connect(db_path, check_same_thread=False)
            self.conn.execute('''
                CREATE TABLE IF NOT EXISTS price_history (
                    token_address TEXT,
                    timestamp REAL,
                    price REAL,
                    volume_24h REAL,
                    market_cap REAL,
                    liquidity REAL,
                    source TEXT,
                    PRIMARY KEY (token_address, timestamp)
                )
            ''')
            self.conn.commit()
            print("📊 Price volatility database initialized")
        except Exception as e:
            print(f"❌ Database initialization error: {e}")

    async def fetch_real_time_price(self, token_address: str, chain_id: str = 'ethereum') -> Dict:
        """Fetch real-time price from multiple sources with fallback"""
        price_data = {}
        
        try:
            # Primary source: DexScreener
            dex_data = await self.get_dexscreener_price(token_address)
            if dex_data:
                price_data.update(dex_data)
            
            # Fallback: Direct DEX price feeds
            if not price_data.get('price'):
                uniswap_data = await self.get_uniswap_price(token_address)
                if uniswap_data:
                    price_data.update(uniswap_data)
            
            # Store in database if we have valid data
            if price_data.get('price') and price_data.get('price') > 0:
                self.store_price_data(token_address, price_data)
            
            return price_data
            
        except Exception as e:
            print(f"❌ Error fetching price for {token_address}: {e}")
            return {}

    async def get_dexscreener_price(self, token_address: str) -> Dict:
        """Get price data from DexScreener API"""
        try:
            url = f"https://api.dexscreener.com/latest/dex/tokens/{token_address}"
            response = requests.get(url, timeout=10)
            
            if response.status_code == 200:
                data = response.json()
                pairs = data.get('pairs', [])
                
                if pairs:
                    # Get the pair with highest liquidity
                    main_pair = max(pairs, key=lambda x: float(x.get('liquidity', {}).get('usd', 0)))
                    
                    return {
                        'price': float(main_pair.get('priceUsd', 0)),
                        'volume_24h': float(main_pair.get('volume', {}).get('h24', 0) or 0),
                        'market_cap': float(main_pair.get('marketCap', 0) or 0),
                        'liquidity': float(main_pair.get('liquidity', {}).get('usd', 0) or 0),
                        'price_change_24h': float(main_pair.get('priceChange', {}).get('h24', 0) or 0),
                        'timestamp': time.time(),
                        'source': 'dexscreener'
                    }
            
            return {}
            
        except Exception as e:
            print(f"❌ DexScreener API error: {e}")
            return {}

    async def get_uniswap_price(self, token_address: str) -> Dict:
        """Get price data directly from Uniswap V3 subgraph"""
        try:
            query = """
            {
                token(id: "%s") {
                    derivedETH
                    totalLiquidity
                    volume
                    volumeUSD
                    txCount
                }
                bundle(id: "1") {
                    ethPriceUSD
                }
            }
            """ % token_address.lower()
            
            url = "https://api.thegraph.com/subgraphs/name/uniswap/uniswap-v3"
            response = requests.post(url, json={'query': query}, timeout=10)
            
            if response.status_code == 200:
                data = response.json()
                token_data = data.get('data', {}).get('token')
                bundle_data = data.get('data', {}).get('bundle')
                
                if token_data and bundle_data:
                    eth_price = float(bundle_data.get('ethPriceUSD', 0))
                    token_eth_price = float(token_data.get('derivedETH', 0))
                    token_usd_price = token_eth_price * eth_price
                    
                    return {
                        'price': token_usd_price,
                        'volume_24h': float(token_data.get('volumeUSD', 0)),
                        'liquidity': float(token_data.get('totalLiquidity', 0)) * token_usd_price,
                        'timestamp': time.time(),
                        'source': 'uniswap'
                    }
            
            return {}
            
        except Exception as e:
            print(f"❌ Uniswap API error: {e}")
            return {}

    def store_price_data(self, token_address: str, price_data: Dict):
        """Store price data in database and memory"""
        try:
            # Store in database
            self.conn.execute('''
                INSERT OR REPLACE INTO price_history 
                (token_address, timestamp, price, volume_24h, market_cap, liquidity, source)
                VALUES (?, ?, ?, ?, ?, ?, ?)
            ''', (
                token_address,
                price_data.get('timestamp', time.time()),
                price_data.get('price', 0),
                price_data.get('volume_24h', 0),
                price_data.get('market_cap', 0),
                price_data.get('liquidity', 0),
                price_data.get('source', 'unknown')
            ))
            self.conn.commit()
            
            # Store in memory for volatility calculations
            price = price_data.get('price', 0)
            if price > 0:
                self.price_history[token_address].append({
                    'price': price,
                    'timestamp': time.time(),
                    'volume': price_data.get('volume_24h', 0)
                })
                self.last_prices[token_address] = price_data
                
        except Exception as e:
            print(f"❌ Error storing price data: {e}")

    def calculate_volatility(self, token_address: str, window: str = '1h') -> Dict:
        """Calculate dynamic volatility metrics"""
        if token_address not in self.price_history:
            return {'volatility': 0, 'trend': 'neutral', 'data_points': 0}
        
        price_data = list(self.price_history[token_address])
        window_size = self.volatility_windows.get(window, 60)
        
        if len(price_data) < 2:
            return {'volatility': 0, 'trend': 'neutral', 'data_points': len(price_data)}
        
        # Use last N data points based on window
        recent_data = price_data[-window_size:]
        prices = [float(d['price']) for d in recent_data if d['price'] > 0]
        
        if len(prices) < 2:
            return {'volatility': 0, 'trend': 'neutral', 'data_points': len(prices)}
        
        # Calculate returns
        returns = [(prices[i] - prices[i-1]) / prices[i-1] for i in range(1, len(prices))]
        
        # Calculate volatility (standard deviation of returns)
        volatility = np.std(returns) * 100 if returns else 0
        
        # Calculate trend
        price_change = (prices[-1] - prices[0]) / prices[0] * 100 if prices[0] > 0 else 0
        
        trend = 'bullish' if price_change > 2 else 'bearish' if price_change < -2 else 'neutral'
        
        # Additional metrics
        max_price = max(prices)
        min_price = min(prices)
        price_range = (max_price - min_price) / min_price * 100 if min_price > 0 else 0
        
        volatility_data = {
            'volatility': round(volatility, 2),
            'trend': trend,
            'price_change_pct': round(price_change, 2),
            'price_range_pct': round(price_range, 2),
            'data_points': len(prices),
            'window': window,
            'timestamp': time.time()
        }
        
        # Cache the result
        self.volatility_cache[f"{token_address}_{window}"] = volatility_data
        
        return volatility_data

    def get_risk_score(self, token_address: str) -> Dict:
        """Calculate dynamic risk score based on volatility and other factors"""
        volatility_1h = self.volatility_cache.get(f"{token_address}_1h", {})
        last_price_data = self.last_prices.get(token_address, {})
        
        risk_factors = {
            'volatility': volatility_1h.get('volatility', 0),
            'liquidity': last_price_data.get('liquidity', 0),
            'volume': last_price_data.get('volume_24h', 0),
            'market_cap': last_price_data.get('market_cap', 0)
        }
        
        # Calculate risk score (0-100)
        risk_score = 0
        
        # Volatility risk (0-40 points)
        vol = risk_factors['volatility']
        if vol > 50:
            risk_score += 40
        elif vol > 20:
            risk_score += 30
        elif vol > 10:
            risk_score += 20
        elif vol > 5:
            risk_score += 10
        
        # Liquidity risk (0-25 points)
        liquidity = risk_factors['liquidity']
        if liquidity < 50000:
            risk_score += 25
        elif liquidity < 100000:
            risk_score += 20
        elif liquidity < 500000:
            risk_score += 15
        elif liquidity < 1000000:
            risk_score += 10
        elif liquidity < 5000000:
            risk_score += 5
        
        # Volume risk (0-20 points)
        volume = risk_factors['volume']
        if volume < 10000:
            risk_score += 20
        elif volume < 50000:
            risk_score += 15
        elif volume < 100000:
            risk_score += 10
        elif volume < 500000:
            risk_score += 5
        
        # Market cap risk (0-15 points)
        market_cap = risk_factors['market_cap']
        if market_cap < 100000:
            risk_score += 15
        elif market_cap < 500000:
            risk_score += 12
        elif market_cap < 1000000:
            risk_score += 9
        elif market_cap < 5000000:
            risk_score += 6
        elif market_cap < 10000000:
            risk_score += 3
        
        # Determine risk level
        if risk_score >= 70:
            risk_level = 'High'
            risk_color = '#ff4444'
        elif risk_score >= 40:
            risk_level = 'Med'
            risk_color = '#ffaa00'
        else:
            risk_level = 'Low'
            risk_color = '#44ff44'
        
        return {
            'score': min(risk_score, 100),
            'level': risk_level,
            'color': risk_color,
            'factors': risk_factors
        }

    def get_token_data_enhanced(self, token_address: str, chain_id: str = 'ethereum') -> Dict:
        """Get enhanced token data with volatility and risk metrics"""
        try:
            # Get basic price data
            price_data = self.last_prices.get(token_address, {})
            
            if not price_data:
                # If no cached data, try to fetch fresh data synchronously
                try:
                    # Use requests directly for synchronous data fetching
                    import requests
                    import json
                    
                    # Try DexScreener first
                    dex_url = f"https://api.dexscreener.com/latest/dex/tokens/{token_address}"
                    response = requests.get(dex_url, timeout=10)
                    
                    if response.status_code == 200:
                        data = response.json()
                        pairs = data.get('pairs', [])
                        
                        if pairs:
                            # Get the pair with highest liquidity
                            main_pair = max(pairs, key=lambda x: float(x.get('liquidity', {}).get('usd', 0)))
                            
                            price_data = {
                                'price': float(main_pair.get('priceUsd', 0)),
                                'volume_24h': float(main_pair.get('volume', {}).get('h24', 0) or 0),
                                'market_cap': float(main_pair.get('marketCap', 0) or 0),
                                'liquidity': float(main_pair.get('liquidity', {}).get('usd', 0) or 0),
                                'price_change_24h': float(main_pair.get('priceChange', {}).get('h24', 0) or 0),
                                'timestamp': time.time(),
                                'source': 'dexscreener'
                            }
                            
                            # Store the fetched data
                            self.store_price_data(token_address, price_data)
                            print(f"✅ Fetched fresh data for {token_address}: ${price_data['price']}")
                
                except Exception as fetch_error:
                    print(f"⚠️ Could not fetch fresh data for {token_address}: {fetch_error}")
            
            # Calculate volatility for multiple windows
            volatility_1m = self.calculate_volatility(token_address, '1m')
            volatility_5m = self.calculate_volatility(token_address, '5m')
            volatility_1h = self.calculate_volatility(token_address, '1h')
            
            # Get risk score
            risk_data = self.get_risk_score(token_address)
            
            # Combine all data
            enhanced_data = {
                'token_address': token_address,
                'price': price_data.get('price', 0),
                'price_change_24h': price_data.get('price_change_24h', 0),
                'volume_24h': price_data.get('volume_24h', 0),
                'market_cap': price_data.get('market_cap', 0),
                'liquidity': price_data.get('liquidity', 0),
                'volatility': {
                    '1m': volatility_1m,
                    '5m': volatility_5m,
                    '1h': volatility_1h
                },
                'risk': risk_data,
                'timestamp': time.time(),
                'source': price_data.get('source', 'unknown'),
                'data_quality': 'real' if price_data.get('price', 0) > 0 else 'unavailable'
            }
            
            return enhanced_data
            
        except Exception as e:
            print(f"❌ Error getting enhanced token data: {e}")
            return {
                'token_address': token_address,
                'price': 0,
                'data_quality': 'error',
                'error': str(e)
            }

# Command-line interface for TypeScript bridge
async def main():
    """Main entry point for command-line execution"""
    if len(sys.argv) < 3:
        print(json.dumps({"success": False, "error": "Usage: python dynamicPriceVolatilityEngine.py <token_address> <network>"}))
        return
    
    token_address = sys.argv[1]
    network = sys.argv[2] if len(sys.argv) > 2 else 'ethereum'
    
    try:
        engine = DynamicPriceVolatilityEngine()
        enhanced_data = engine.get_token_data_enhanced(token_address, network)
        
        # Output JSON result for TypeScript bridge
        result = {
            "success": True,
            "data": enhanced_data
        }
        print(json.dumps(result))
        
    except Exception as e:
        error_result = {
            "success": False,
            "error": str(e)
        }
        print(json.dumps(error_result))

if __name__ == "__main__":
    asyncio.run(main())