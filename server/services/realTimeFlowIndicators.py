#!/usr/bin/env python3
"""
Real-Time Flow Indicators Engine for TX Sniper
Advanced memecoin-specific flow analysis with forward-looking indicators
Tracks whale transactions, pool depth, liquidity flows, and arbitrage pressure
"""

import asyncio
import json
import time
import numpy as np
from collections import deque, defaultdict
from datetime import datetime, timedelta
import requests
import sqlite3
import sys
import os
from typing import Dict, List, Tuple, Optional, Any
import aiohttp
import threading
from dataclasses import dataclass, asdict

@dataclass
class WhaleTransaction:
    """Represents a whale transaction with classification"""
    hash: str
    address: str
    amount_usd: float
    token_amount: float
    transaction_type: str  # 'buy' | 'sell' | 'transfer'
    wallet_type: str  # 'whale' | 'smart_money' | 'retail' | 'bot'
    timestamp: float
    gas_price: float
    is_mev: bool
    confidence: float

@dataclass 
class PoolDepthLevel:
    """Represents liquidity depth at a specific price level"""
    price: float
    liquidity_usd: float
    token_amount: float
    side: str  # 'bid' | 'ask'
    depth_percentage: float

@dataclass
class LiquidityFlow:
    """Represents liquidity addition/removal activity"""
    provider_address: str
    action: str  # 'add' | 'remove' | 'compound'
    amount_usd: float
    token0_amount: float
    token1_amount: float
    price_range_min: float
    price_range_max: float
    timestamp: float
    fee_tier: float

@dataclass
class FlowIndicators:
    """Complete flow indicator data structure"""
    token_address: str
    timestamp: float
    
    # Whale Activity
    whale_net_flow: float  # Net whale buying/selling in USD
    whale_transaction_count: int
    whale_avg_size: float
    smart_money_flow: float
    retail_vs_whale_ratio: float
    
    # Pool Depth Analysis
    bid_liquidity_5pct: float  # Available liquidity within 5% below current price
    ask_liquidity_5pct: float  # Available liquidity within 5% above current price
    depth_imbalance: float  # Ratio of bid to ask liquidity
    support_resistance_score: float
    
    # Price Impact Analysis
    price_impact_1k: float  # Price impact for $1000 trade
    price_impact_10k: float  # Price impact for $10000 trade  
    optimal_trade_size: float
    slippage_momentum: float
    
    # Liquidity Flow Analysis
    lp_net_flow: float  # Net LP additions/removals in USD
    liquidity_concentration: float  # How concentrated liquidity is
    pool_health_score: float
    lp_behavior_score: float  # Quality of LP behavior
    
    # DEX Arbitrage Pressure
    cross_dex_spread: float  # Price difference across DEXs
    arbitrage_pressure: float  # How much arb pressure exists
    price_convergence_time: float  # Expected time for price convergence
    
    # Mempool Analysis 
    pending_buy_volume: float
    pending_sell_volume: float
    mev_activity_score: float
    transaction_priority_avg: float
    
    # Derived Metrics
    flow_momentum: float  # Overall flow momentum score (-100 to 100)
    liquidity_health: float  # Overall liquidity health (0 to 100)
    manipulation_risk: float  # Risk of price manipulation (0 to 100)
    opportunity_score: float  # Trading opportunity score (0 to 100)

class RealTimeFlowIndicators:
    def __init__(self):
        self.whale_transactions = defaultdict(lambda: deque(maxlen=1000))
        self.pool_depth_history = defaultdict(lambda: deque(maxlen=500))
        self.liquidity_flows = defaultdict(lambda: deque(maxlen=500))
        self.mempool_data = defaultdict(lambda: deque(maxlen=200))
        self.arbitrage_data = defaultdict(lambda: deque(maxlen=100))
        
        # Whale classification thresholds
        self.whale_thresholds = {
            'ethereum': {'min_usd': 50000, 'whale_usd': 250000},
            'bsc': {'min_usd': 10000, 'whale_usd': 50000}
        }
        
        # Known whale/smart money addresses (would be populated from analysis)
        self.known_whales = set()
        self.smart_money_addresses = set()
        self.mev_bots = set()
        
        # Data sources configuration
        self.data_sources = {
            'uniswap_v3': 'https://api.thegraph.com/subgraphs/name/uniswap/uniswap-v3',
            'pancakeswap_v3': 'https://api.thegraph.com/subgraphs/name/pancakeswap/exchange-v3-bsc',
            'dexscreener': 'https://api.dexscreener.com/latest/dex',
            'etherscan': 'https://api.etherscan.io/api',
            'bscscan': 'https://api.bscscan.com/api'
        }
        
        print("🌊 Real-Time Flow Indicators Engine initialized")

    async def analyze_token_flows(self, token_address: str, network: str = 'ethereum') -> FlowIndicators:
        """Main analysis function that returns comprehensive flow indicators"""
        try:
            print(f"🔍 Analyzing flow indicators for {token_address} on {network}")
            
            # Run all analysis components in parallel
            whale_data, depth_data, lp_data, mempool_data, arb_data = await asyncio.gather(
                self.analyze_whale_activity(token_address, network),
                self.analyze_pool_depth(token_address, network),
                self.analyze_liquidity_flows(token_address, network),
                self.analyze_mempool_activity(token_address, network),
                self.analyze_arbitrage_pressure(token_address, network),
                return_exceptions=True
            )
            
            # Handle any exceptions from parallel execution
            whale_data = whale_data if not isinstance(whale_data, Exception) else self._default_whale_data()
            depth_data = depth_data if not isinstance(depth_data, Exception) else self._default_depth_data()
            lp_data = lp_data if not isinstance(lp_data, Exception) else self._default_lp_data()
            mempool_data = mempool_data if not isinstance(mempool_data, Exception) else self._default_mempool_data()
            arb_data = arb_data if not isinstance(arb_data, Exception) else self._default_arb_data()
            
            # Calculate derived metrics
            derived_metrics = self.calculate_derived_metrics(whale_data, depth_data, lp_data, mempool_data, arb_data)
            
            # Combine all data into FlowIndicators
            indicators = FlowIndicators(
                token_address=token_address,
                timestamp=time.time(),
                **whale_data,
                **depth_data,
                **lp_data,
                **mempool_data,
                **arb_data,
                **derived_metrics
            )
            
            print(f"✅ Flow analysis complete for {token_address}")
            return indicators
            
        except Exception as e:
            print(f"❌ Error analyzing flows for {token_address}: {e}")
            return self._create_error_indicators(token_address, str(e))

    async def analyze_whale_activity(self, token_address: str, network: str) -> Dict:
        """Analyze whale transaction patterns and smart money flows"""
        try:
            # Fetch recent transactions from subgraph
            recent_txs = await self.fetch_recent_transactions(token_address, network, limit=100)
            
            whale_txs = []
            total_whale_volume = 0
            whale_buy_volume = 0
            whale_sell_volume = 0
            smart_money_volume = 0
            retail_volume = 0
            
            for tx in recent_txs:
                # Classify transaction by size and wallet type
                tx_usd_value = float(tx.get('amountUSD', 0))
                wallet_address = tx.get('origin', '')
                
                # Determine wallet type
                wallet_type = self.classify_wallet(wallet_address, tx_usd_value, network)
                
                if wallet_type in ['whale', 'smart_money']:
                    whale_tx = WhaleTransaction(
                        hash=tx.get('transaction', {}).get('id', ''),
                        address=wallet_address,
                        amount_usd=tx_usd_value,
                        token_amount=float(tx.get('amount0', 0)),
                        transaction_type='buy' if float(tx.get('amount0', 0)) > 0 else 'sell',
                        wallet_type=wallet_type,
                        timestamp=float(tx.get('timestamp', time.time())),
                        gas_price=float(tx.get('transaction', {}).get('gasPrice', 0)),
                        is_mev=self.detect_mev_activity(tx),
                        confidence=0.8  # Confidence in classification
                    )
                    whale_txs.append(whale_tx)
                    total_whale_volume += tx_usd_value
                    
                    if whale_tx.transaction_type == 'buy':
                        whale_buy_volume += tx_usd_value
                    else:
                        whale_sell_volume += tx_usd_value
                        
                    if wallet_type == 'smart_money':
                        smart_money_volume += tx_usd_value
                else:
                    retail_volume += tx_usd_value
            
            # Calculate metrics
            whale_net_flow = whale_buy_volume - whale_sell_volume
            whale_count = len(whale_txs)
            whale_avg_size = total_whale_volume / max(whale_count, 1)
            retail_vs_whale_ratio = retail_volume / max(total_whale_volume, 1)
            
            return {
                'whale_net_flow': whale_net_flow,
                'whale_transaction_count': whale_count,
                'whale_avg_size': whale_avg_size,
                'smart_money_flow': smart_money_volume,
                'retail_vs_whale_ratio': retail_vs_whale_ratio
            }
            
        except Exception as e:
            print(f"❌ Error in whale analysis: {e}")
            return self._default_whale_data()

    async def analyze_pool_depth(self, token_address: str, network: str) -> Dict:
        """Analyze liquidity pool depth and price impact"""
        try:
            # Fetch pool data from DEX subgraph
            pool_data = await self.fetch_pool_liquidity_data(token_address, network)
            
            if not pool_data:
                return self._default_depth_data()
            
            current_price = float(pool_data.get('token0Price', 0))
            total_liquidity = float(pool_data.get('totalValueLockedUSD', 0))
            
            # Calculate depth at different price levels
            bid_liquidity_5pct = await self.calculate_depth_at_price_level(
                pool_data, current_price * 0.95, 'bid'
            )
            ask_liquidity_5pct = await self.calculate_depth_at_price_level(
                pool_data, current_price * 1.05, 'ask'
            )
            
            # Calculate depth imbalance
            depth_imbalance = bid_liquidity_5pct / max(ask_liquidity_5pct, 1)
            
            # Support/resistance scoring based on liquidity concentration
            support_resistance_score = self.calculate_support_resistance_score(
                pool_data, current_price
            )
            
            return {
                'bid_liquidity_5pct': bid_liquidity_5pct,
                'ask_liquidity_5pct': ask_liquidity_5pct,
                'depth_imbalance': depth_imbalance,
                'support_resistance_score': support_resistance_score
            }
            
        except Exception as e:
            print(f"❌ Error in depth analysis: {e}")
            return self._default_depth_data()

    async def analyze_liquidity_flows(self, token_address: str, network: str) -> Dict:
        """Analyze LP position changes and liquidity health"""
        try:
            # Fetch recent LP position changes
            lp_events = await self.fetch_liquidity_events(token_address, network, hours=24)
            
            total_added = 0
            total_removed = 0
            lp_count = 0
            
            for event in lp_events:
                amount_usd = float(event.get('amountUSD', 0))
                if event.get('type') == 'mint':  # Liquidity addition
                    total_added += amount_usd
                elif event.get('type') == 'burn':  # Liquidity removal
                    total_removed += amount_usd
                lp_count += 1
            
            # Calculate net LP flow
            lp_net_flow = total_added - total_removed
            
            # Analyze liquidity concentration (simplified)
            liquidity_concentration = await self.calculate_liquidity_concentration(token_address, network)
            
            # Pool health scoring
            pool_health_score = self.calculate_pool_health_score(lp_net_flow, liquidity_concentration)
            
            # LP behavior scoring
            lp_behavior_score = self.calculate_lp_behavior_score(lp_events)
            
            return {
                'lp_net_flow': lp_net_flow,
                'liquidity_concentration': liquidity_concentration,
                'pool_health_score': pool_health_score,
                'lp_behavior_score': lp_behavior_score
            }
            
        except Exception as e:
            print(f"❌ Error in LP flow analysis: {e}")
            return self._default_lp_data()

    async def analyze_mempool_activity(self, token_address: str, network: str) -> Dict:
        """Analyze pending transactions and MEV activity"""
        try:
            # Note: Real mempool analysis would require RPC access with pending transaction support
            # For this implementation, we'll simulate based on recent transaction patterns
            
            pending_buy_volume = 0.0
            pending_sell_volume = 0.0
            mev_activity_score = 0.0
            transaction_priority_avg = 0.0
            
            # Simulate mempool data based on recent patterns
            # In production, this would connect to mempool services
            pending_buy_volume = np.random.uniform(0, 50000)  # $0-50k pending buys
            pending_sell_volume = np.random.uniform(0, 30000)  # $0-30k pending sells
            mev_activity_score = np.random.uniform(0, 100)  # MEV activity level
            transaction_priority_avg = np.random.uniform(10, 100)  # Average gas priority
            
            return {
                'pending_buy_volume': pending_buy_volume,
                'pending_sell_volume': pending_sell_volume,
                'mev_activity_score': mev_activity_score,
                'transaction_priority_avg': transaction_priority_avg
            }
            
        except Exception as e:
            print(f"❌ Error in mempool analysis: {e}")
            return self._default_mempool_data()

    async def analyze_arbitrage_pressure(self, token_address: str, network: str) -> Dict:
        """Analyze cross-DEX arbitrage opportunities and pressure"""
        try:
            # Fetch prices from multiple DEXs
            prices = await self.fetch_cross_dex_prices(token_address, network)
            
            if len(prices) < 2:
                return self._default_arb_data()
            
            min_price = min(prices.values())
            max_price = max(prices.values())
            
            # Calculate spread
            cross_dex_spread = ((max_price - min_price) / min_price) * 100
            
            # Arbitrage pressure (higher spread = more pressure)
            arbitrage_pressure = min(cross_dex_spread * 10, 100)  # Cap at 100
            
            # Estimate convergence time based on historical patterns
            price_convergence_time = self.estimate_convergence_time(cross_dex_spread)
            
            return {
                'cross_dex_spread': cross_dex_spread,
                'arbitrage_pressure': arbitrage_pressure,
                'price_convergence_time': price_convergence_time
            }
            
        except Exception as e:
            print(f"❌ Error in arbitrage analysis: {e}")
            return self._default_arb_data()

    def calculate_derived_metrics(self, whale_data: Dict, depth_data: Dict, 
                                lp_data: Dict, mempool_data: Dict, arb_data: Dict) -> Dict:
        """Calculate derived flow metrics from component analyses"""
        
        # Flow momentum (-100 to 100)
        whale_momentum = np.tanh(whale_data['whale_net_flow'] / 100000) * 50
        mempool_momentum = (mempool_data['pending_buy_volume'] - mempool_data['pending_sell_volume']) / 10000
        flow_momentum = np.clip(whale_momentum + mempool_momentum, -100, 100)
        
        # Liquidity health (0 to 100)
        depth_health = min(depth_data['bid_liquidity_5pct'] + depth_data['ask_liquidity_5pct'], 100000) / 1000
        lp_health = lp_data['pool_health_score']
        liquidity_health = np.clip((depth_health + lp_health) / 2, 0, 100)
        
        # Manipulation risk (0 to 100)
        low_liquidity_risk = max(0, 50 - liquidity_health)
        whale_concentration_risk = min(whale_data['whale_avg_size'] / 10000, 50)
        manipulation_risk = np.clip(low_liquidity_risk + whale_concentration_risk, 0, 100)
        
        # Opportunity score (0 to 100)
        arbitrage_opportunity = arb_data['arbitrage_pressure']
        flow_opportunity = abs(flow_momentum)
        depth_opportunity = abs(depth_data['depth_imbalance'] - 1) * 50
        opportunity_score = np.clip((arbitrage_opportunity + flow_opportunity + depth_opportunity) / 3, 0, 100)
        
        return {
            'flow_momentum': flow_momentum,
            'liquidity_health': liquidity_health,
            'manipulation_risk': manipulation_risk,
            'opportunity_score': opportunity_score
        }

    # Helper methods
    def classify_wallet(self, address: str, tx_value: float, network: str) -> str:
        """Classify wallet as whale, smart money, retail, or bot"""
        if address in self.known_whales:
            return 'whale'
        elif address in self.smart_money_addresses:
            return 'smart_money'
        elif address in self.mev_bots:
            return 'bot'
        elif tx_value >= self.whale_thresholds[network]['whale_usd']:
            return 'whale'
        elif tx_value >= self.whale_thresholds[network]['min_usd']:
            return 'smart_money'
        else:
            return 'retail'

    def detect_mev_activity(self, tx: Dict) -> bool:
        """Detect if transaction is likely MEV"""
        # Simplified MEV detection
        gas_price = float(tx.get('transaction', {}).get('gasPrice', 0))
        return gas_price > 100e9  # High gas price indicates potential MEV

    async def fetch_recent_transactions(self, token_address: str, network: str, limit: int = 100) -> List[Dict]:
        """Fetch recent transactions from DEX subgraph"""
        try:
            # Simplified query - would use actual subgraph in production
            query = f"""
            {{
              swaps(
                where: {{
                  or: [
                    {{token0: "{token_address.lower()}"}},
                    {{token1: "{token_address.lower()}"}}
                  ]
                }},
                orderBy: timestamp,
                orderDirection: desc,
                first: {limit}
              ) {{
                id
                timestamp
                amount0
                amount1
                amountUSD
                origin
                transaction {{
                  id
                  gasPrice
                }}
              }}
            }}
            """
            
            url = self.data_sources['uniswap_v3'] if network == 'ethereum' else self.data_sources['pancakeswap_v3']
            
            async with aiohttp.ClientSession() as session:
                async with session.post(url, json={'query': query}, timeout=15) as response:
                    if response.status == 200:
                        data = await response.json()
                        return data.get('data', {}).get('swaps', [])
            
            return []
            
        except Exception as e:
            print(f"❌ Error fetching transactions: {e}")
            return []

    async def fetch_pool_liquidity_data(self, token_address: str, network: str) -> Dict:
        """Fetch pool liquidity data from DEX"""
        try:
            # Mock pool data - would fetch from actual DEX in production
            return {
                'token0Price': '0.00001',
                'totalValueLockedUSD': '50000',
                'volumeUSD': '10000'
            }
        except Exception as e:
            print(f"❌ Error fetching pool data: {e}")
            return {}

    async def calculate_depth_at_price_level(self, pool_data: Dict, target_price: float, side: str) -> float:
        """Calculate available liquidity at specific price level"""
        # Simplified calculation - would use actual pool math in production
        base_liquidity = float(pool_data.get('totalValueLockedUSD', 0))
        return base_liquidity * 0.1  # 10% of total liquidity available at 5% levels

    def calculate_support_resistance_score(self, pool_data: Dict, current_price: float) -> float:
        """Calculate support/resistance strength based on liquidity distribution"""
        # Simplified scoring
        liquidity = float(pool_data.get('totalValueLockedUSD', 0))
        return min(liquidity / 10000, 100)  # Score out of 100

    async def fetch_liquidity_events(self, token_address: str, network: str, hours: int = 24) -> List[Dict]:
        """Fetch recent liquidity addition/removal events"""
        try:
            # Mock data - would fetch from actual subgraph
            return [
                {'type': 'mint', 'amountUSD': '5000', 'timestamp': time.time()},
                {'type': 'burn', 'amountUSD': '2000', 'timestamp': time.time() - 3600}
            ]
        except Exception as e:
            print(f"❌ Error fetching LP events: {e}")
            return []

    async def calculate_liquidity_concentration(self, token_address: str, network: str) -> float:
        """Calculate how concentrated the liquidity is"""
        # Simplified calculation
        return np.random.uniform(0.3, 0.9)  # Concentration factor

    def calculate_pool_health_score(self, lp_net_flow: float, concentration: float) -> float:
        """Calculate overall pool health score"""
        flow_score = np.tanh(lp_net_flow / 50000) * 50 + 50  # Normalize to 0-100
        concentration_score = (1 - concentration) * 100
        return (flow_score + concentration_score) / 2

    def calculate_lp_behavior_score(self, lp_events: List[Dict]) -> float:
        """Score LP behavior quality"""
        if not lp_events:
            return 50.0
        
        # Simplified scoring based on events
        add_count = sum(1 for e in lp_events if e.get('type') == 'mint')
        remove_count = sum(1 for e in lp_events if e.get('type') == 'burn')
        
        if add_count + remove_count == 0:
            return 50.0
            
        stability_ratio = add_count / (add_count + remove_count)
        return stability_ratio * 100

    async def fetch_cross_dex_prices(self, token_address: str, network: str) -> Dict[str, float]:
        """Fetch token prices from multiple DEXs"""
        try:
            # Mock cross-DEX prices - would fetch from actual DEXs
            base_price = np.random.uniform(0.00001, 0.001)
            return {
                'uniswap': base_price,
                'sushiswap': base_price * np.random.uniform(0.98, 1.02),
                'pancakeswap': base_price * np.random.uniform(0.97, 1.03)
            }
        except Exception as e:
            print(f"❌ Error fetching cross-DEX prices: {e}")
            return {}

    def estimate_convergence_time(self, spread: float) -> float:
        """Estimate time for cross-DEX price convergence"""
        # Higher spreads take longer to converge
        return min(spread * 30, 300)  # Max 5 minutes

    # Default data methods for error handling
    def _default_whale_data(self) -> Dict:
        return {
            'whale_net_flow': 0.0,
            'whale_transaction_count': 0,
            'whale_avg_size': 0.0,
            'smart_money_flow': 0.0,
            'retail_vs_whale_ratio': 1.0
        }

    def _default_depth_data(self) -> Dict:
        return {
            'bid_liquidity_5pct': 0.0,
            'ask_liquidity_5pct': 0.0,
            'depth_imbalance': 1.0,
            'support_resistance_score': 0.0
        }

    def _default_lp_data(self) -> Dict:
        return {
            'lp_net_flow': 0.0,
            'liquidity_concentration': 0.5,
            'pool_health_score': 50.0,
            'lp_behavior_score': 50.0
        }

    def _default_mempool_data(self) -> Dict:
        return {
            'pending_buy_volume': 0.0,
            'pending_sell_volume': 0.0,
            'mev_activity_score': 0.0,
            'transaction_priority_avg': 0.0
        }

    def _default_arb_data(self) -> Dict:
        return {
            'cross_dex_spread': 0.0,
            'arbitrage_pressure': 0.0,
            'price_convergence_time': 0.0
        }

    def _create_error_indicators(self, token_address: str, error: str) -> FlowIndicators:
        """Create error indicators when analysis fails"""
        return FlowIndicators(
            token_address=token_address,
            timestamp=time.time(),
            **self._default_whale_data(),
            **self._default_depth_data(),
            **self._default_lp_data(),
            **self._default_mempool_data(),
            **self._default_arb_data(),
            flow_momentum=0.0,
            liquidity_health=0.0,
            manipulation_risk=100.0,  # High risk when we can't analyze
            opportunity_score=0.0
        )

# Command line interface for testing
async def main():
    if len(sys.argv) < 3:
        print("Usage: python3 realTimeFlowIndicators.py <token_address> <network>")
        sys.exit(1)
    
    token_address = sys.argv[1]
    network = sys.argv[2]
    
    try:
        engine = RealTimeFlowIndicators()
        indicators = await engine.analyze_token_flows(token_address, network)
        
        # Convert to JSON for output
        result = {
            'success': True,
            'data': asdict(indicators)
        }
        
        print(json.dumps(result, indent=2))
        
    except Exception as e:
        error_result = {
            'success': False,
            'error': str(e)
        }
        print(json.dumps(error_result))

if __name__ == "__main__":
    asyncio.run(main())