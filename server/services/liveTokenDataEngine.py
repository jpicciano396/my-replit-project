#!/usr/bin/env python3

import asyncio
import aiohttp
import numpy as np
from collections import defaultdict, deque
import time
import json
import sys
from datetime import datetime, timedelta
from typing import Dict, List, Optional

class LiveTokenDataEngine:
    def __init__(self):
        self.token_data = {}
        self.price_history = defaultdict(lambda: deque(maxlen=100))
        self.liquidity_history = defaultdict(lambda: deque(maxlen=50))
        self.volume_history = defaultdict(lambda: deque(maxlen=50))
        
        # Data sources with fallbacks
        self.data_sources = [
            self.fetch_dexscreener_data,
            self.fetch_moralis_data,
            self.fetch_alchemy_data,
            self.fetch_direct_chain_data
        ]
        
        print("🔥 Live Token Data Engine initialized - FIXING ZEROS!", file=sys.stderr)

    async def get_single_token_data(self, token_address: str) -> Dict:
        """Get complete data for a single token - main entry point"""
        try:
            print(f"🔍 Fetching enhanced data for {token_address}", file=sys.stderr)
            
            # Get complete token data
            result = await self.get_complete_token_data(token_address)
            
            if result.get('success'):
                # Update internal tracking
                await self.update_token_data(token_address, result['data'])
                
                # Calculate enhanced metrics
                await self.calculate_enhanced_metrics(token_address)
                
                # Return the enhanced data
                enhanced_data = self.token_data.get(token_address, result['data'])
                
                print(f"✅ Enhanced data for {enhanced_data.get('symbol', 'UNKNOWN')}: "
                      f"${enhanced_data.get('price', 0)} | "
                      f"Vol: {enhanced_data.get('volatility_1h', 0):.1f}% | "
                      f"Trend: {enhanced_data.get('volatility_trend', 'neutral')}", file=sys.stderr)
                
                return {
                    'success': True,
                    'data': enhanced_data,
                    'timestamp': time.time()
                }
            else:
                print(f"❌ Failed to fetch data for {token_address}: {result.get('error', 'Unknown error')}", file=sys.stderr)
                return {
                    'success': False,
                    'error': result.get('error', 'No data available'),
                    'timestamp': time.time()
                }
                
        except Exception as e:
            print(f"❌ Error in get_single_token_data: {e}", file=sys.stderr)
            return {
                'success': False,
                'error': f'Exception: {str(e)}',
                'timestamp': time.time()
            }

    async def get_complete_token_data(self, token_address: str) -> Dict:
        """Get complete token data with multiple fallbacks"""
        for source_func in self.data_sources:
            try:
                data = await source_func(token_address)
                if data and data.get('price', 0) > 0:
                    return {'success': True, 'data': data, 'source': source_func.__name__}
            except Exception as e:
                print(f"⚠️ {source_func.__name__} failed for {token_address}: {e}", file=sys.stderr)
                continue
        
        return {'success': False, 'error': 'All data sources failed'}

    async def fetch_dexscreener_data(self, token_address: str) -> Optional[Dict]:
        """Fetch from DexScreener with enhanced parsing"""
        try:
            url = f"https://api.dexscreener.com/latest/dex/tokens/{token_address}"
            
            async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(5)) as session:
                async with session.get(url) as response:
                    if response.status != 200:
                        return None
                    
                    data = await response.json()
                    pairs = data.get('pairs', [])
                    
                    if not pairs:
                        return None
                    
                    # Get the best pair (highest liquidity)
                    best_pair = max(pairs, key=lambda x: float(x.get('liquidity', {}).get('usd', 0) or 0))
                    
                    # Extract all relevant data
                    token_data = {
                        'address': token_address,
                        'symbol': best_pair.get('baseToken', {}).get('symbol', 'UNKNOWN'),
                        'name': best_pair.get('baseToken', {}).get('name', 'Unknown Token'),
                        'price': float(best_pair.get('priceUsd', 0) or 0),
                        'price_change_1h': float(best_pair.get('priceChange', {}).get('h1', 0) or 0),
                        'price_change_24h': float(best_pair.get('priceChange', {}).get('h24', 0) or 0),
                        'liquidity': float(best_pair.get('liquidity', {}).get('usd', 0) or 0),
                        'volume_1h': float(best_pair.get('volume', {}).get('h1', 0) or 0),
                        'volume_24h': float(best_pair.get('volume', {}).get('h24', 0) or 0),
                        'market_cap': float(best_pair.get('marketCap', 0) or 0),
                        'pair_created_at': best_pair.get('pairCreatedAt', 0),
                        'dex': best_pair.get('dexId', 'unknown'),
                        'chain': best_pair.get('chainId', 'unknown'),
                        'pair_address': best_pair.get('pairAddress', ''),
                        'transactions_1h': (best_pair.get('txns', {}).get('h1', {}).get('buys', 0) or 0) + 
                                          (best_pair.get('txns', {}).get('h1', {}).get('sells', 0) or 0),
                        'transactions_24h': (best_pair.get('txns', {}).get('h24', {}).get('buys', 0) or 0) + 
                                           (best_pair.get('txns', {}).get('h24', {}).get('sells', 0) or 0),
                        'timestamp': time.time(),
                        'data_source': 'dexscreener'
                    }
                    
                    return token_data
                    
        except Exception as e:
            print(f"DexScreener fetch error: {e}", file=sys.stderr)
            return None

    async def fetch_moralis_data(self, token_address: str) -> Optional[Dict]:
        """Fetch from Moralis API as fallback"""
        try:
            # This would use Moralis API
            # For now, return None to fall through to next source
            return None
        except Exception:
            return None

    async def fetch_alchemy_data(self, token_address: str) -> Optional[Dict]:
        """Fetch from Alchemy API as fallback"""
        try:
            # This would use Alchemy API
            # For now, return None to fall through to next source
            return None
        except Exception:
            return None

    async def fetch_direct_chain_data(self, token_address: str) -> Optional[Dict]:
        """Fetch directly from blockchain as final fallback"""
        try:
            # This would query blockchain directly via Web3
            # For now, return None
            return None
        except Exception:
            return None

    async def update_token_data(self, token_address: str, data: Dict):
        """Update token data and calculate derived metrics"""
        try:
            # Store raw data
            self.token_data[token_address] = data
            
            # Add price point for volatility calculation
            price = data.get('price', 0)
            if price > 0:
                self.price_history[token_address].append({
                    'price': price,
                    'timestamp': time.time()
                })
            
            # Add liquidity point for trend analysis
            liquidity = data.get('liquidity', 0)
            if liquidity > 0:
                self.liquidity_history[token_address].append({
                    'liquidity': liquidity,
                    'timestamp': time.time()
                })
            
            # Add volume point
            volume = data.get('volume_1h', 0)
            self.volume_history[token_address].append({
                'volume': volume,
                'timestamp': time.time()
            })
            
        except Exception as e:
            print(f"Error updating token data: {e}", file=sys.stderr)

    async def calculate_enhanced_metrics(self, token_address: str):
        """Calculate volatility and additional metrics"""
        try:
            data = self.token_data.get(token_address, {})
            
            # Calculate real volatility
            volatility_metrics = self.calculate_real_volatility(token_address)
            data.update(volatility_metrics)
            
            # Calculate liquidity trend
            liquidity_trend = self.calculate_liquidity_trend(token_address)
            data.update(liquidity_trend)
            
            # Calculate momentum indicators
            momentum = self.calculate_momentum_indicators(token_address)
            data.update(momentum)
            
            # Calculate activity score
            activity_score = self.calculate_activity_score(token_address)
            data['activity_score'] = activity_score
            
            # Store updated data
            self.token_data[token_address] = data
            
        except Exception as e:
            print(f"Error calculating enhanced metrics: {e}", file=sys.stderr)

    def calculate_real_volatility(self, token_address: str) -> Dict:
        """Calculate REAL volatility from price history"""
        try:
            price_history = list(self.price_history[token_address])
            
            if len(price_history) < 3:
                return {
                    'volatility_1m': 0.0,
                    'volatility_5m': 0.0,
                    'volatility_1h': 0.0,
                    'volatility_trend': 'insufficient_data'
                }
            
            # Get prices from different time windows
            current_time = time.time()
            prices_1m = [p['price'] for p in price_history if current_time - p['timestamp'] <= 60]
            prices_5m = [p['price'] for p in price_history if current_time - p['timestamp'] <= 300]
            prices_1h = [p['price'] for p in price_history if current_time - p['timestamp'] <= 3600]
            
            # Calculate volatility for each timeframe
            vol_1m = self.calculate_volatility_from_prices(prices_1m) if len(prices_1m) >= 3 else 0.0
            vol_5m = self.calculate_volatility_from_prices(prices_5m) if len(prices_5m) >= 5 else 0.0
            vol_1h = self.calculate_volatility_from_prices(prices_1h) if len(prices_1h) >= 10 else 0.0
            
            # Determine trend
            if vol_1m > vol_5m > vol_1h:
                trend = 'increasing'
            elif vol_1m < vol_5m < vol_1h:
                trend = 'decreasing'
            else:
                trend = 'stable'
            
            return {
                'volatility_1m': round(vol_1m, 2),
                'volatility_5m': round(vol_5m, 2), 
                'volatility_1h': round(vol_1h, 2),
                'volatility_trend': trend
            }
            
        except Exception as e:
            print(f"Error calculating volatility: {e}", file=sys.stderr)
            return {'volatility_1h': 0.0, 'volatility_trend': 'error'}

    def calculate_volatility_from_prices(self, prices: List[float]) -> float:
        """Calculate volatility from price list"""
        if len(prices) < 2:
            return 0.0
        
        try:
            # Calculate returns
            returns = []
            for i in range(1, len(prices)):
                if prices[i-1] > 0:
                    ret = (prices[i] - prices[i-1]) / prices[i-1]
                    returns.append(ret)
            
            if not returns:
                return 0.0
            
            # Calculate standard deviation of returns (volatility)
            mean_return = np.mean(returns)
            variance = np.mean([(r - mean_return) ** 2 for r in returns])
            volatility = np.sqrt(variance) * 100  # Convert to percentage
            
            return float(volatility)
            
        except Exception:
            return 0.0

    def calculate_liquidity_trend(self, token_address: str) -> Dict:
        """Calculate liquidity trend and health"""
        try:
            liquidity_history = list(self.liquidity_history[token_address])
            
            if len(liquidity_history) < 2:
                return {
                    'liquidity_trend': 'insufficient_data',
                    'liquidity_change_1h': 0.0,
                    'liquidity_health': 'unknown'
                }
            
            # Get recent and older liquidity values
            current_time = time.time()
            recent_liquidity = [l['liquidity'] for l in liquidity_history if current_time - l['timestamp'] <= 300]  # Last 5 minutes
            older_liquidity = [l['liquidity'] for l in liquidity_history if 300 < current_time - l['timestamp'] <= 3600]  # 5min - 1hr ago
            
            if recent_liquidity and older_liquidity:
                current_avg = np.mean(recent_liquidity)
                older_avg = np.mean(older_liquidity)
                
                change_pct = ((current_avg - older_avg) / older_avg) * 100 if older_avg > 0 else 0
                
                # Determine trend
                if change_pct > 5:
                    trend = 'increasing'
                elif change_pct < -5:
                    trend = 'decreasing'
                else:
                    trend = 'stable'
                
                # Determine health
                if current_avg > 100000:
                    health = 'healthy'
                elif current_avg > 50000:
                    health = 'moderate'
                elif current_avg > 10000:
                    health = 'low'
                else:
                    health = 'critical'
                
                return {
                    'liquidity_trend': trend,
                    'liquidity_change_1h': round(change_pct, 2),
                    'liquidity_health': health
                }
            
            return {
                'liquidity_trend': 'stable',
                'liquidity_change_1h': 0.0,
                'liquidity_health': 'unknown'
            }
            
        except Exception as e:
            print(f"Error calculating liquidity trend: {e}", file=sys.stderr)
            return {'liquidity_trend': 'error', 'liquidity_change_1h': 0.0}

    def calculate_momentum_indicators(self, token_address: str) -> Dict:
        """Calculate momentum and trend indicators"""
        try:
            price_history = list(self.price_history[token_address])
            
            if len(price_history) < 5:
                return {'momentum': 'neutral', 'trend_strength': 0.0}
            
            # Get recent prices
            recent_prices = [p['price'] for p in price_history[-10:]]
            
            # Calculate momentum
            if len(recent_prices) >= 2:
                price_change = (recent_prices[-1] - recent_prices[0]) / recent_prices[0] * 100
                
                if price_change > 5:
                    momentum = 'bullish'
                elif price_change < -5:
                    momentum = 'bearish'
                else:
                    momentum = 'neutral'
                
                trend_strength = abs(price_change)
            else:
                momentum = 'neutral'
                trend_strength = 0.0
            
            return {
                'momentum': momentum,
                'trend_strength': round(trend_strength, 2)
            }
            
        except Exception:
            return {'momentum': 'neutral', 'trend_strength': 0.0}

    def calculate_activity_score(self, token_address: str) -> float:
        """Calculate overall activity score (0-100)"""
        try:
            data = self.token_data.get(token_address, {})
            
            score = 0.0
            
            # Volume component (0-30 points)
            volume_1h = data.get('volume_1h', 0)
            if volume_1h > 100000:
                score += 30
            elif volume_1h > 50000:
                score += 25
            elif volume_1h > 10000:
                score += 20
            elif volume_1h > 1000:
                score += 10
            
            # Liquidity component (0-25 points)
            liquidity = data.get('liquidity', 0)
            if liquidity > 500000:
                score += 25
            elif liquidity > 100000:
                score += 20
            elif liquidity > 50000:
                score += 15
            elif liquidity > 10000:
                score += 10
            
            # Volatility component (0-20 points)
            volatility = data.get('volatility_1h', 0)
            if 5 <= volatility <= 50:  # Sweet spot for memecoin volatility
                score += 20
            elif 2 <= volatility <= 80:
                score += 15
            elif volatility > 0:
                score += 5
            
            # Transaction activity (0-15 points)
            transactions = data.get('transactions_1h', 0)
            if transactions > 100:
                score += 15
            elif transactions > 50:
                score += 12
            elif transactions > 20:
                score += 8
            elif transactions > 5:
                score += 4
            
            # Age bonus (0-10 points) - newer tokens get bonus
            pair_created = data.get('pair_created_at', 0)
            if pair_created:
                age_hours = (time.time() * 1000 - pair_created) / (1000 * 3600)
                if age_hours < 24:
                    score += 10
                elif age_hours < 72:
                    score += 5
            
            return min(100.0, score)
            
        except Exception:
            return 0.0

# Main execution for bridge calls
async def main():
    if len(sys.argv) < 2:
        print(json.dumps({'success': False, 'error': 'Token address required'}))
        return
    
    token_address = sys.argv[1]
    
    try:
        engine = LiveTokenDataEngine()
        result = await engine.get_single_token_data(token_address)
        print(json.dumps(result))
        
    except Exception as e:
        print(json.dumps({
            'success': False,
            'error': f'Engine error: {str(e)}',
            'timestamp': time.time()
        }))

if __name__ == "__main__":
    asyncio.run(main())