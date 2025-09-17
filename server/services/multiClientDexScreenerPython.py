#!/usr/bin/env python3
"""
Enhanced Multi-Client DexScreener Load Balancer
Implements round-robin distribution across multiple DexScreener methods
Eliminates rate limiting by distributing 300 req/min across ALL available clients
"""

import requests
import time
import json
import threading
import sys
import random
from collections import defaultdict, deque
from datetime import datetime, timedelta
from typing import Dict, List, Optional, Union, Any
from dataclasses import dataclass
from enum import Enum

class ClientType(Enum):
    """Available DexScreener client types"""
    DIRECT_API = "direct_api"
    DEXSCREENER_WRAPPER = "dexscreener_wrapper"
    DEXSCRAPER_STREAMING = "dexscraper_streaming"
    ADVANCED_CLIENT = "advanced_client"

@dataclass
class ClientHealth:
    """Health tracking for each client"""
    success_count: int = 0
    failure_count: int = 0
    last_success: float = 0
    last_failure: float = 0
    consecutive_failures: int = 0
    avg_response_time: float = 0
    total_requests: int = 0
    is_available: bool = True
    rate_limit_budget: int = 75  # Per-client rate limit (300/4 clients)

@dataclass
class RequestResult:
    """Result from a client request"""
    success: bool
    data: Optional[Dict] = None
    error: Optional[str] = None
    response_time_ms: int = 0
    client_type: Optional[ClientType] = None

class LoadBalancedDexScreenerClient:
    """
    Multi-Client Load Balancer for DexScreener API
    Distributes requests across multiple clients using round-robin
    """
    
    def __init__(self):
        self.base_url = "https://api.dexscreener.com"
        
        # Initialize HTTP sessions for different client types
        self.sessions = {}
        for client_type in ClientType:
            session = requests.Session()
            session.headers.update({
                'User-Agent': f'TX-Sniper-MultiClient/{client_type.value}/1.0',
                'Accept': 'application/json',
                'Cache-Control': 'no-cache'
            })
            self.sessions[client_type] = session
        
        # Client health tracking
        self.client_health = {client_type: ClientHealth() for client_type in ClientType}
        
        # Round-robin state
        self.client_rotation = deque(list(ClientType))
        self.rotation_lock = threading.Lock()
        
        # Rate limiting per client (75 req/min each)
        self.rate_limits = {}
        for client_type in ClientType:
            self.rate_limits[client_type] = {
                'calls': deque(),  # Timestamp queue
                'max_per_minute': 75,  # 300 / 4 clients
                'window_size': 60  # seconds
            }
        
        # Global caching system (shared across all clients)
        self.cache = {}
        self.cache_ttl = {}
        self.cache_lock = threading.Lock()
        
        # Performance tracking
        self.stats = {
            'total_requests': 0,
            'successful_requests': 0,
            'cache_hits': 0,
            'rate_limit_hits': 0,
            'client_failures': defaultdict(int),
            'avg_response_time': 0
        }
        
        print("🚀 Multi-Client DexScreener Load Balancer initialized")
        print(f"📊 Clients available: {len(ClientType)} (75 req/min each)")
        print(f"⚡ Total capacity: {len(ClientType) * 75} req/min")

    def _get_next_client(self) -> ClientType:
        """Round-robin client selection with health checking"""
        with self.rotation_lock:
            attempts = 0
            max_attempts = len(ClientType) * 2  # Allow 2 full rotations
            
            while attempts < max_attempts:
                # Get next client in rotation
                client_type = self.client_rotation.popleft()
                self.client_rotation.append(client_type)  # Move to end
                
                health = self.client_health[client_type]
                
                # Skip unhealthy clients (>5 consecutive failures)
                if health.is_available and health.consecutive_failures < 5:
                    print(f"🎯 Selected client: {client_type.value} (health: {health.success_count}/{health.total_requests})")
                    return client_type
                
                attempts += 1
            
            # If all clients are unhealthy, reset and use the first available
            print("⚠️ All clients unhealthy, resetting health status")
            for health in self.client_health.values():
                health.consecutive_failures = 0
                health.is_available = True
            
            return self.client_rotation[0]

    def _check_rate_limit(self, client_type: ClientType) -> bool:
        """Check if client is within rate limit"""
        rate_limit = self.rate_limits[client_type]
        current_time = time.time()
        
        # Remove calls older than window
        while rate_limit['calls'] and current_time - rate_limit['calls'][0] > rate_limit['window_size']:
            rate_limit['calls'].popleft()
        
        # Check if under limit
        if len(rate_limit['calls']) < rate_limit['max_per_minute']:
            rate_limit['calls'].append(current_time)
            return True
        
        return False

    def _update_client_health(self, client_type: ClientType, success: bool, response_time_ms: int):
        """Update health metrics for a client"""
        health = self.client_health[client_type]
        current_time = time.time()
        
        health.total_requests += 1
        
        if success:
            health.success_count += 1
            health.last_success = current_time
            health.consecutive_failures = 0
            
            # Update average response time
            if health.avg_response_time == 0:
                health.avg_response_time = response_time_ms
            else:
                health.avg_response_time = (health.avg_response_time * 0.8) + (response_time_ms * 0.2)
        else:
            health.failure_count += 1
            health.last_failure = current_time
            health.consecutive_failures += 1
            
            # Disable client after 5 consecutive failures
            if health.consecutive_failures >= 5:
                health.is_available = False
                print(f"🚫 Client {client_type.value} disabled due to consecutive failures")

    def _fetch_via_direct_api(self, token_address: str, network: str) -> RequestResult:
        """Fetch using direct DexScreener API"""
        start_time = time.time()
        session = self.sessions[ClientType.DIRECT_API]
        
        try:
            url = f"{self.base_url}/latest/dex/tokens/{token_address}"
            response = session.get(url, timeout=10)
            
            response_time = int((time.time() - start_time) * 1000)
            
            if response.status_code == 429:
                return RequestResult(False, None, "Rate limited", response_time, ClientType.DIRECT_API)
            
            response.raise_for_status()
            data = response.json()
            
            return RequestResult(True, data, None, response_time, ClientType.DIRECT_API)
            
        except Exception as e:
            response_time = int((time.time() - start_time) * 1000)
            return RequestResult(False, None, str(e), response_time, ClientType.DIRECT_API)

    def _fetch_via_dexscreener_wrapper(self, token_address: str, network: str) -> RequestResult:
        """Fetch using DexScreener REST wrapper approach"""
        start_time = time.time()
        session = self.sessions[ClientType.DEXSCREENER_WRAPPER]
        
        try:
            # ETH/BSC only - determine chain and use per-chain endpoint
            chain = 'ethereum' if token_address.startswith('0x') else 'bsc'
            url = f"{self.base_url}/latest/dex/pairs/{chain}"
            response = session.get(url, timeout=12)
            
            response_time = int((time.time() - start_time) * 1000)
            
            if response.status_code == 429:
                return RequestResult(False, None, "Rate limited", response_time, ClientType.DEXSCREENER_WRAPPER)
            
            response.raise_for_status()
            data = response.json()
            
            # Convert search result to token format
            if data and 'pairs' in data and data['pairs']:
                # Find pair matching our token
                for pair in data['pairs']:
                    base_token = pair.get('baseToken', {})
                    if base_token.get('address', '').lower() == token_address.lower():
                        # Convert to expected format
                        converted_data = {
                            'pairs': [pair]
                        }
                        return RequestResult(True, converted_data, None, response_time, ClientType.DEXSCREENER_WRAPPER)
            
            return RequestResult(False, None, "Token not found in search", response_time, ClientType.DEXSCREENER_WRAPPER)
            
        except Exception as e:
            response_time = int((time.time() - start_time) * 1000)
            return RequestResult(False, None, str(e), response_time, ClientType.DEXSCREENER_WRAPPER)

    def _fetch_via_dexscraper_streaming(self, token_address: str, network: str) -> RequestResult:
        """Fetch using DexScraper-style streaming approach"""
        start_time = time.time()
        session = self.sessions[ClientType.DEXSCRAPER_STREAMING]
        
        try:
            # Use pair endpoint with chain-specific approach
            chain_mapping = {
                'ethereum': 'ethereum',
                'bsc': 'bsc',
                'polygon': 'polygon'
            }
            
            chain_id = chain_mapping.get(network, network)
            
            # Try to find pairs for this token using different endpoint
            url = f"{self.base_url}/latest/dex/tokens/{token_address}"
            headers = {
                **session.headers,
                'X-Request-Source': 'streaming-client'
            }
            
            response = session.get(url, headers=headers, timeout=15)
            response_time = int((time.time() - start_time) * 1000)
            
            if response.status_code == 429:
                return RequestResult(False, None, "Rate limited", response_time, ClientType.DEXSCRAPER_STREAMING)
            
            response.raise_for_status()
            data = response.json()
            
            return RequestResult(True, data, None, response_time, ClientType.DEXSCRAPER_STREAMING)
            
        except Exception as e:
            response_time = int((time.time() - start_time) * 1000)
            return RequestResult(False, None, str(e), response_time, ClientType.DEXSCRAPER_STREAMING)

    def _fetch_via_advanced_client(self, token_address: str, network: str) -> RequestResult:
        """Fetch using advanced client with enhanced headers"""
        start_time = time.time()
        session = self.sessions[ClientType.ADVANCED_CLIENT]
        
        try:
            # Enhanced request with different user agent and approach
            url = f"{self.base_url}/latest/dex/tokens/{token_address}"
            
            # Add advanced headers
            headers = {
                **session.headers,
                'X-Requested-With': 'XMLHttpRequest',
                'Referer': 'https://dexscreener.com/',
                'Accept-Language': 'en-US,en;q=0.9',
                'Connection': 'keep-alive'
            }
            
            response = session.get(url, headers=headers, timeout=12)
            response_time = int((time.time() - start_time) * 1000)
            
            if response.status_code == 429:
                return RequestResult(False, None, "Rate limited", response_time, ClientType.ADVANCED_CLIENT)
            
            response.raise_for_status()
            data = response.json()
            
            return RequestResult(True, data, None, response_time, ClientType.ADVANCED_CLIENT)
            
        except Exception as e:
            response_time = int((time.time() - start_time) * 1000)
            return RequestResult(False, None, str(e), response_time, ClientType.ADVANCED_CLIENT)

    def _get_from_cache(self, cache_key: str) -> Optional[Dict]:
        """Get data from cache if not expired"""
        with self.cache_lock:
            if cache_key in self.cache and cache_key in self.cache_ttl:
                if time.time() < self.cache_ttl[cache_key]:
                    self.stats['cache_hits'] += 1
                    return self.cache[cache_key]
                else:
                    # Remove expired cache
                    del self.cache[cache_key]
                    del self.cache_ttl[cache_key]
            return None

    def _set_cache(self, cache_key: str, data: Dict, ttl_seconds: int = 60):
        """Set data in cache with TTL"""
        with self.cache_lock:
            self.cache[cache_key] = data
            self.cache_ttl[cache_key] = time.time() + ttl_seconds

    def get_token_metrics(self, token_address: str, network: str = 'ethereum') -> Dict:
        """
        Main method: Get token metrics using load-balanced multi-client approach
        """
        self.stats['total_requests'] += 1
        cache_key = f"{network}:{token_address}"
        
        print(f"🔍 Load-balanced request: {token_address} on {network}")
        
        # Check cache first
        cached_data = self._get_from_cache(cache_key)
        if cached_data:
            print(f"💾 Cache hit: {token_address}")
            return {
                'success': True,
                'data': cached_data,
                'source': 'cache'
            }
        
        # Try up to 3 different clients using round-robin
        max_attempts = min(3, len([c for c in self.client_health.values() if c.is_available]))
        
        for attempt in range(max_attempts):
            # Select next client using round-robin
            client_type = self._get_next_client()
            
            # Check rate limit for selected client
            if not self._check_rate_limit(client_type):
                print(f"⏳ Client {client_type.value} rate limited, trying next")
                self.stats['rate_limit_hits'] += 1
                continue
            
            # Execute request based on client type
            result = None
            if client_type == ClientType.DIRECT_API:
                result = self._fetch_via_direct_api(token_address, network)
            elif client_type == ClientType.DEXSCREENER_WRAPPER:
                result = self._fetch_via_dexscreener_wrapper(token_address, network)
            elif client_type == ClientType.DEXSCRAPER_STREAMING:
                result = self._fetch_via_dexscraper_streaming(token_address, network)
            elif client_type == ClientType.ADVANCED_CLIENT:
                result = self._fetch_via_advanced_client(token_address, network)
            
            # Update client health if result exists
            if result:
                self._update_client_health(client_type, result.success, result.response_time_ms)
                
                if result.success and result.data:
                    self.stats['successful_requests'] += 1
                    
                    # Process and format the data
                    processed_data = self._process_token_data(result.data, token_address)
                    
                    # Cache successful result
                    self._set_cache(cache_key, processed_data, 60)
                    
                    print(f"✅ Success via {client_type.value}: {token_address} ({result.response_time_ms}ms)")
                    
                    return {
                        'success': True,
                        'data': processed_data,
                        'source': client_type.value,
                        'response_time_ms': result.response_time_ms
                    }
                else:
                    print(f"❌ Failed via {client_type.value}: {result.error}")
                    self.stats['client_failures'][client_type.value] += 1
            else:
                print(f"❌ No result from {client_type.value}")
                self.stats['client_failures'][client_type.value] += 1
        
        # All clients failed
        print(f"💥 All clients failed for {token_address}")
        return {
            'success': False,
            'error': 'All clients failed',
            'stats': self.get_stats()
        }

    def _process_token_data(self, raw_data: Dict, token_address: str) -> Dict:
        """Process raw DexScreener data into standardized format"""
        try:
            if not raw_data or 'pairs' not in raw_data or not raw_data['pairs']:
                return {
                    'price': '0',
                    'liquidityUSD': '0',
                    'volume24h': '0',
                    'marketCap': '0',
                    'error': 'No pairs found'
                }
            
            # Find the best pair (highest liquidity)
            best_pair = max(raw_data['pairs'], key=lambda p: float(p.get('liquidity', {}).get('usd', 0)))
            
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
            
            return {
                'price': str(price_usd),
                'liquidityUSD': str(liquidity_usd),
                'volume24h': str(volume_24h),
                'marketCap': str(market_cap) if market_cap else '0',
                'holderCount': None,  # Not available in DexScreener
                'dataQuality': {
                    'quality': 'real',
                    'lastRealDataAt': int(time.time()),
                    'source': 'MultiClient-DexScreener',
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
            
        except Exception as e:
            print(f"❌ Data processing error: {e}")
            return {
                'price': '0',
                'liquidityUSD': '0',
                'volume24h': '0',
                'marketCap': '0',
                'error': f'Processing error: {e}'
            }

    def get_stats(self) -> Dict:
        """Get performance statistics"""
        total_requests = self.stats['total_requests']
        successful_requests = self.stats['successful_requests']
        
        success_rate = (successful_requests / total_requests * 100) if total_requests > 0 else 0
        
        # Client health summary
        client_health_summary = {}
        for client_type, health in self.client_health.items():
            client_health_summary[client_type.value] = {
                'success_rate': (health.success_count / health.total_requests * 100) if health.total_requests > 0 else 0,
                'avg_response_time': health.avg_response_time,
                'consecutive_failures': health.consecutive_failures,
                'is_available': health.is_available,
                'total_requests': health.total_requests
            }
        
        return {
            'total_requests': total_requests,
            'successful_requests': successful_requests,
            'success_rate': success_rate,
            'cache_hits': self.stats['cache_hits'],
            'rate_limit_hits': self.stats['rate_limit_hits'],
            'client_health': client_health_summary,
            'client_failures': dict(self.stats['client_failures'])
        }

    def reset_client_health(self):
        """Reset all client health metrics"""
        for health in self.client_health.values():
            health.consecutive_failures = 0
            health.is_available = True
        print("🔄 All client health metrics reset")

# Initialize the load balancer
load_balancer = LoadBalancedDexScreenerClient()

def get_token_metrics(token_address: str, network: str = 'ethereum') -> dict:
    """Main function called by TypeScript bridge"""
    try:
        result = load_balancer.get_token_metrics(token_address, network)
        return result
        
    except Exception as e:
        print(f"❌ Load balancer error for {token_address}: {e}")
        return {
            'success': False,
            'error': str(e)
        }

if __name__ == "__main__":
    if len(sys.argv) == 2 and sys.argv[1] == '--stats':
        # Print statistics
        stats = load_balancer.get_stats()
        print(json.dumps(stats, indent=2))
        sys.exit(0)
    
    if len(sys.argv) != 3:
        print(json.dumps({
            'success': False,
            'error': 'Usage: python script.py <token_address> <network> OR python script.py --stats'
        }))
        sys.exit(1)
    
    token_address = sys.argv[1]
    network = sys.argv[2]
    
    result = get_token_metrics(token_address, network)
    print(json.dumps(result))