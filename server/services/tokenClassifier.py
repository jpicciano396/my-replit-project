#!/usr/bin/env python3
"""
Advanced Token Classifier for TX Sniper
Intelligently determines if tokens are established vs new launches
Based on DexScreener API data, age, market metrics, and multiple criteria
"""

import requests
import time
import json
import sys
from datetime import datetime, timedelta
from typing import Dict, List, Optional, Tuple
import logging

class TokenClassifier:
    def __init__(self):
        self.dex_screener_base = "https://api.dexscreener.com"
        self.established_tokens_cache = {}
        self.token_metadata_cache = {}
        self.session = requests.Session()
        self.session.headers.update({
            'User-Agent': 'TX-Sniper/1.0 (Professional Trading Bot)',
            'Accept': 'application/json'
        })
        
        # Thresholds for determining established tokens
        self.MIN_AGE_DAYS = 30  # Token must be older than 30 days
        self.MIN_MARKET_CAP = 50_000     # $50K minimum market cap
        self.MIN_VOLUME_24H = 10_000     # $10K minimum 24h volume
        self.MIN_LIQUIDITY = 25_000      # $25K minimum liquidity
        self.MIN_HOLDER_COUNT = 300      # Minimum number of holders
        
        # Known established tokens (major tokens that should never be flagged as new)
        self.established_token_whitelist = {
            # Ethereum mainnet
            "0x4a752529e73b92be0cc53fb4936e78d4c5f35050": "DAO Maker",
            "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48": "USDC",
            "0xdac17f958d2ee523a2206206994597c13d831ec7": "USDT", 
            "0x2260fac5e5542a773aa44fbcfedf7c193bc2c599": "WBTC",
            "0x514910771af9ca656af840dff83e8264ecf986ca": "LINK",
            "0x1f9840a85d5af5bf1d1762f925bdaddc4201f984": "UNI",
            "0x7d1afa7b718fb893db30a3abc0cfc608aacfebb0": "MATIC",
            "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2": "WETH",
            # BSC tokens
            "0xe9e7cea3dedca5984780bafc599bd69add087d56": "BUSD",
            "0x55d398326f99059ff775485246999027b3197955": "USDT",
            "0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d": "USDC",
            "0x1af3f329e8be154074d8769d1ffa4ee058b1dbc3": "DAI",
            "0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c": "WBNB",
            "0x2170ed0880ac9a755fd29b2688956bd959f933f8": "ETH",
            # Add more established tokens as needed
        }
        
        # Setup logging
        logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(name)s - %(levelname)s - %(message)s')
        self.logger = logging.getLogger(__name__)

    def get_token_metadata(self, token_address: str, chain_id: str = "ethereum") -> Optional[Dict]:
        """Fetch comprehensive token metadata from DexScreener"""
        cache_key = f"{chain_id}_{token_address.lower()}"
        
        # Check cache first
        if cache_key in self.token_metadata_cache:
            cached_data, timestamp = self.token_metadata_cache[cache_key]
            if time.time() - timestamp < 3600:  # 1 hour cache
                return cached_data
        
        try:
            # Get token data from DexScreener
            url = f"{self.dex_screener_base}/latest/dex/tokens/{token_address}"
            response = self.session.get(url, timeout=10)
            
            if response.status_code == 200:
                data = response.json()
                self.token_metadata_cache[cache_key] = (data, time.time())
                return data
            else:
                self.logger.warning(f"Failed to fetch metadata for {token_address}: {response.status_code}")
                return None
                
        except Exception as e:
            self.logger.error(f"Error fetching token metadata: {e}")
            return None

    def calculate_token_age_days(self, token_data: Dict) -> Optional[int]:
        """Calculate token age in days from DexScreener data"""
        try:
            pairs = token_data.get('pairs', [])
            if not pairs:
                return None
            
            # Find the oldest pair creation date
            oldest_date = None
            for pair in pairs:
                created_at = pair.get('pairCreatedAt')
                if created_at:
                    pair_date = datetime.fromtimestamp(created_at / 1000)
                    if oldest_date is None or pair_date < oldest_date:
                        oldest_date = pair_date
            
            if oldest_date:
                age_days = (datetime.now() - oldest_date).days
                return age_days
            
            return None
            
        except Exception as e:
            self.logger.error(f"Error calculating token age: {e}")
            return None

    def get_token_metrics(self, token_data: Dict) -> Dict:
        """Extract key metrics from token data"""
        try:
            pairs = token_data.get('pairs', [])
            if not pairs:
                return {}
            
            # Get the main pair (usually highest volume)
            main_pair = max(pairs, key=lambda x: float(x.get('volume', {}).get('h24', 0) or 0))
            
            metrics = {
                'market_cap': float(main_pair.get('marketCap', 0) or 0),
                'volume_24h': float(main_pair.get('volume', {}).get('h24', 0) or 0),
                'liquidity_usd': float(main_pair.get('liquidity', {}).get('usd', 0) or 0),
                'price_usd': float(main_pair.get('priceUsd', 0) or 0),
                'holders': main_pair.get('info', {}).get('holders', 0) or 0,
                'transactions_24h': (main_pair.get('txns', {}).get('h24', {}).get('buys', 0) or 0) + 
                                   (main_pair.get('txns', {}).get('h24', {}).get('sells', 0) or 0)
            }
            
            return metrics
            
        except Exception as e:
            self.logger.error(f"Error extracting token metrics: {e}")
            return {}

    def is_established_token(self, token_address: str, chain_id: str = "ethereum") -> Tuple[bool, str]:
        """
        Determine if a token is established based on multiple criteria
        Returns (is_established, reason)
        """
        token_address_lower = token_address.lower()
        
        # Check whitelist first
        if token_address_lower in self.established_token_whitelist:
            token_name = self.established_token_whitelist[token_address_lower]
            return True, f"Whitelisted established token: {token_name}"
        
        # Get token metadata
        token_data = self.get_token_metadata(token_address, chain_id)
        if not token_data:
            return False, "Unable to fetch token metadata"
        
        # Calculate token age
        age_days = self.calculate_token_age_days(token_data)
        if age_days is None:
            return False, "Unable to determine token age"
        
        # Get token metrics
        metrics = self.get_token_metrics(token_data)
        if not metrics:
            return False, "Unable to extract token metrics"
        
        # Apply multiple criteria for established token classification
        criteria_met = []
        criteria_failed = []
        
        # Age criterion
        if age_days >= self.MIN_AGE_DAYS:
            criteria_met.append(f"Age: {age_days} days (≥{self.MIN_AGE_DAYS})")
        else:
            criteria_failed.append(f"Too young: {age_days} days (<{self.MIN_AGE_DAYS})")
        
        # Market cap criterion
        market_cap = metrics.get('market_cap', 0)
        if market_cap >= self.MIN_MARKET_CAP:
            criteria_met.append(f"Market Cap: ${market_cap:,.0f} (≥${self.MIN_MARKET_CAP:,.0f})")
        else:
            criteria_failed.append(f"Low market cap: ${market_cap:,.0f} (<${self.MIN_MARKET_CAP:,.0f})")
        
        # Volume criterion
        volume_24h = metrics.get('volume_24h', 0)
        if volume_24h >= self.MIN_VOLUME_24H:
            criteria_met.append(f"24h Volume: ${volume_24h:,.0f} (≥${self.MIN_VOLUME_24H:,.0f})")
        else:
            criteria_failed.append(f"Low volume: ${volume_24h:,.0f} (<${self.MIN_VOLUME_24H:,.0f})")
        
        # Liquidity criterion
        liquidity = metrics.get('liquidity_usd', 0)
        if liquidity >= self.MIN_LIQUIDITY:
            criteria_met.append(f"Liquidity: ${liquidity:,.0f} (≥${self.MIN_LIQUIDITY:,.0f})")
        else:
            criteria_failed.append(f"Low liquidity: ${liquidity:,.0f} (<${self.MIN_LIQUIDITY:,.0f})")
        
        # Determine if established (need at least age + 2 other criteria)
        is_established = (age_days >= self.MIN_AGE_DAYS and 
                         len(criteria_met) >= 3)  # Age + at least 2 other criteria
        
        if is_established:
            reason = f"Established token - {'; '.join(criteria_met)}"
        else:
            reason = f"New/unestablished token - {'; '.join(criteria_failed)}"
        
        return is_established, reason

    def filter_new_launches(self, detected_tokens: List[str], chain_id: str = "ethereum") -> Dict:
        """
        Filter a list of detected tokens to identify true new launches
        Returns dict with 'new_launches' and 'established_tokens'
        """
        new_launches = []
        established_tokens = []
        classification_details = {}
        
        for token_address in detected_tokens:
            is_established, reason = self.is_established_token(token_address, chain_id)
            
            classification_details[token_address] = {
                'is_established': is_established,
                'reason': reason,
                'timestamp': datetime.now().isoformat()
            }
            
            if is_established:
                established_tokens.append(token_address)
                self.logger.info(f"FILTERED OUT - {token_address}: {reason}")
            else:
                new_launches.append(token_address)
                self.logger.info(f"NEW LAUNCH - {token_address}: {reason}")
        
        return {
            'new_launches': new_launches,
            'established_tokens': established_tokens,
            'classification_details': classification_details
        }

# CLI interface for TypeScript bridge
def main():
    if len(sys.argv) < 3:
        result = {
            'success': False,
            'error': 'Usage: python3 tokenClassifier.py <token_address> <chain_id>'
        }
        print(json.dumps(result))
        sys.exit(1)
    
    token_address = sys.argv[1]
    chain_id = sys.argv[2]
    
    try:
        classifier = TokenClassifier()
        is_established, reason = classifier.is_established_token(token_address, chain_id)
        
        result = {
            'success': True,
            'data': {
                'token_address': token_address,
                'chain_id': chain_id,
                'is_established': is_established,
                'reason': reason,
                'timestamp': datetime.now().isoformat()
            }
        }
        
        print(json.dumps(result))
        
    except Exception as e:
        result = {
            'success': False,
            'error': str(e)
        }
        print(json.dumps(result))
        sys.exit(1)

if __name__ == "__main__":
    main()