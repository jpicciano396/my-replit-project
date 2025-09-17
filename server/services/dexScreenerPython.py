#!/usr/bin/env python3
"""
Advanced DexScreener API Client with Batch Processing and Smart Rate Limiting
Based on user-provided advanced implementation with improvements for TX Sniper
"""

import requests
import time
import json
import threading
from collections import defaultdict
from datetime import datetime, timedelta
import sys

class AdvancedDexScreenerClient:
    def __init__(self):
        self.base_url = "https://api.dexscreener.com"
        self.session = requests.Session()
        self.session.headers.update({
            'User-Agent': 'TX-Sniper/1.0 (Professional Trading Bot)',
            'Accept': 'application/json'
        })
        
        # Conservative rate limiting tracking - 80% capacity utilization
        self.rate_limits = {
            'pairs': 240,     # Use 240/300 limit (80% capacity) - More conservative
            'profiles': 48,   # Use 48/60 limit (80% capacity) - More conservative
        }
        self.calls_60 = []  # For profile/boost endpoints
        self.calls_300 = []  # For pairs endpoints
        self.lock = threading.Lock()
        
        # Caching system
        self.cache = {}
        self.cache_ttl = {}
        self.default_ttl = 300  # 5 minutes default cache
        
        # Enhanced batch processing
        self.batch_queue = []
        self.batch_size = 15  # Increased from 7 to 15 for better throughput
        
        print("🚀 Advanced DexScreener Client initialized with batch processing")

    def _clean_old_calls(self, calls_list, time_window=60):
        """Remove API calls older than time window"""
        current_time = time.time()
        return [call for call in calls_list if current_time - call < time_window]

    def _wait_if_needed(self, endpoint_type='300'):
        """Intelligent rate limiting with minimal delays"""
        with self.lock:
            current_time = time.time()
            
            if endpoint_type == '60':
                self.calls_60 = self._clean_old_calls(self.calls_60)
                if len(self.calls_60) >= self.rate_limits['profiles']:  # Use 55/60 limit
                    sleep_time = 61 - (current_time - self.calls_60[0])
                    if sleep_time > 0:
                        print(f"⏳ Rate limit wait (48/min): {sleep_time:.1f}s")
                        time.sleep(sleep_time)
                        self.calls_60 = self._clean_old_calls(self.calls_60)
                self.calls_60.append(current_time)
                
            else:  # Conservative 240/300 requests/minute (80% utilization)
                self.calls_300 = self._clean_old_calls(self.calls_300)
                if len(self.calls_300) >= self.rate_limits['pairs']:  # Use 280/300 limit
                    sleep_time = 61 - (current_time - self.calls_300[0])
                    if sleep_time > 0:
                        print(f"⏳ Rate limit wait (240/min): {sleep_time:.1f}s")
                        time.sleep(sleep_time)
                        self.calls_300 = self._clean_old_calls(self.calls_300)
                self.calls_300.append(current_time)

    def _get_cached_or_fetch(self, cache_key, fetch_func, ttl=None):
        """Cache-aside pattern implementation"""
        ttl = ttl or self.default_ttl
        current_time = time.time()
        
        # Check if cached and not expired
        if (cache_key in self.cache and 
            cache_key in self.cache_ttl and 
            current_time < self.cache_ttl[cache_key]):
            print(f"💾 Cache hit: {cache_key}")
            return self.cache[cache_key]
        
        # Fetch fresh data
        data = fetch_func()
        
        # Cache the result
        self.cache[cache_key] = data
        self.cache_ttl[cache_key] = current_time + ttl
        
        return data

    def get_token_pairs_batch(self, token_addresses, cache_ttl=300):
        """Enhanced batch processing with comma-separated addresses"""
        if len(token_addresses) > 30:
            # Split into chunks of 30 (API limit)
            results = []
            for i in range(0, len(token_addresses), 30):
                chunk = token_addresses[i:i+30]
                results.extend(self.get_token_pairs_batch(chunk, cache_ttl))
            return results
        
        cache_key = f"batch_{'_'.join(sorted(token_addresses))}"
        
        def fetch_batch():
            self._wait_if_needed('300')
            # Enhanced endpoint strategy with comma-separated addresses
            addresses_str = ','.join(token_addresses)
            url = f"{self.base_url}/latest/dex/tokens/{addresses_str}"
            
            print(f"🔗 Enhanced batch fetching {len(token_addresses)} tokens from DexScreener")
            
            response = self.session.get(url, timeout=12)  # Reduced from 15s
            response.raise_for_status()
            return response.json()
        
        return self._get_cached_or_fetch(cache_key, fetch_batch, cache_ttl)

    def get_single_token_data(self, token_address, network='ethereum', cache_ttl=60):
        """Get single token data with smart caching for individual requests"""
        cache_key = f"single_{network}_{token_address}"
        
        def fetch_single():
            self._wait_if_needed('300')
            
            # Map network names to chain IDs for DexScreener
            chain_mapping = {
                'ethereum': 'ethereum',
                'bsc': 'bsc'
            }
            
            chain_id = chain_mapping.get(network, network)
            
            # Try token-specific endpoint first
            url = f"{self.base_url}/latest/dex/tokens/{token_address}"
            
            print(f"🔗 Fetching {token_address} on {network} from DexScreener")
            
            response = self.session.get(url, timeout=15)
            response.raise_for_status()
            
            return response.json()
        
        return self._get_cached_or_fetch(cache_key, fetch_single, cache_ttl)

    def get_pair_data(self, chain_id, pair_id, cache_ttl=60):
        """Get specific pair data with short-term caching"""
        cache_key = f"pair_{chain_id}_{pair_id}"
        
        def fetch_pair():
            self._wait_if_needed('300')
            url = f"{self.base_url}/latest/dex/pairs/{chain_id}/{pair_id}"
            response = self.session.get(url, timeout=10)
            response.raise_for_status()
            return response.json()
        
        return self._get_cached_or_fetch(cache_key, fetch_pair, cache_ttl)

    def search_pairs_with_retry(self, query, max_retries=5, backoff_factor=1.5):
        """Enhanced search with improved retry mechanism"""
        for attempt in range(max_retries):
            try:
                self._wait_if_needed('300')
                url = f"{self.base_url}/latest/dex/search/?q={query}"
                response = self.session.get(url, timeout=10)
                
                if response.status_code == 429:  # Rate limited
                    # Don't count rate limits as errors - wait for reset
                    wait_time = backoff_factor ** attempt
                    print(f"⏳ Rate limited (not an error), backing off {wait_time:.1f}s")
                    time.sleep(wait_time)
                    continue
                    
                response.raise_for_status()
                return response.json()
                
            except requests.exceptions.RequestException as e:
                if attempt == max_retries - 1:
                    raise e
                wait_time = backoff_factor ** attempt
                print(f"⚠️ Request failed, retrying in {wait_time:.1f}s")
                time.sleep(wait_time)
        
        raise Exception("Max retries exceeded")

# Initialize the client
client = AdvancedDexScreenerClient()

def get_token_metrics(token_address: str, network: str = 'ethereum') -> dict:
    """Main function called by TypeScript bridge"""
    try:
        print(f"🔍 Getting metrics for {token_address} on {network}")
        
        # Use single token fetch with caching
        result = client.get_single_token_data(token_address, network, cache_ttl=30)
        
        if not result or 'pairs' not in result or not result['pairs']:
            print(f"⚠️ No pairs found for {token_address}")
            return {
                'success': False,
                'error': 'No pairs found'
            }
        
        # Find the best pair (highest liquidity)
        best_pair = max(result['pairs'], key=lambda p: float(p.get('liquidity', {}).get('usd', 0)))
        
        # Extract metrics
        price_usd = best_pair.get('priceUsd', '0')
        liquidity_usd = best_pair.get('liquidity', {}).get('usd', '0')
        volume_24h = best_pair.get('volume', {}).get('h24', '0')
        market_cap = best_pair.get('marketCap', '0')
        
        # Get additional info
        pair_address = best_pair.get('pairAddress', '')
        chain_id = best_pair.get('chainId', '')
        dex_id = best_pair.get('dexId', '')
        
        base_token = best_pair.get('baseToken', {})
        quote_token = best_pair.get('quoteToken', {})
        
        response_data = {
            'price': str(price_usd),
            'liquidityUSD': str(liquidity_usd),
            'volume24h': str(volume_24h),
            'marketCap': str(market_cap) if market_cap else '0',
            'holderCount': None,  # Not available in DexScreener
            'dataQuality': {
                'quality': 'real',
                'lastRealDataAt': int(time.time()),
                'source': f'DexScreener-{dex_id}',
                'confidence': 1.0
            },
            'pairAddress': pair_address,
            'chainId': chain_id,
            'dexId': dex_id,
            'baseToken': {
                'address': base_token.get('address', ''),
                'name': base_token.get('name', ''),
                'symbol': base_token.get('symbol', '')
            },
            'quoteToken': {
                'address': quote_token.get('address', ''),
                'name': quote_token.get('name', ''),
                'symbol': quote_token.get('symbol', '')
            }
        }
        
        print(f"✅ Retrieved metrics for {token_address}: ${price_usd}, ${liquidity_usd} liquidity")
        
        return {
            'success': True,
            'data': response_data
        }
        
    except requests.exceptions.Timeout:
        print(f"⏰ Timeout fetching {token_address}")
        return {
            'success': False,
            'error': 'Request timeout'
        }
    except requests.exceptions.HTTPError as e:
        if e.response and e.response.status_code == 429:
            print(f"🚫 Rate limited on {token_address}")
            return {
                'success': False,
                'error': 'Rate limited'
            }
        print(f"❌ HTTP error for {token_address}: {e}")
        return {
            'success': False,
            'error': f'HTTP error: {e}'
        }
    except Exception as e:
        print(f"❌ Error fetching {token_address}: {e}")
        return {
            'success': False,
            'error': str(e)
        }

if __name__ == "__main__":
    if len(sys.argv) != 3:
        print(json.dumps({
            'success': False,
            'error': 'Usage: python script.py <token_address> <network>'
        }))
        sys.exit(1)
    
    token_address = sys.argv[1]
    network = sys.argv[2]
    
    result = get_token_metrics(token_address, network)
    print(json.dumps(result))