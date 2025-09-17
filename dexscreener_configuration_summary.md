# DexScreener API Configuration Summary

## Connection Settings

### Base Configuration
- **API Base URL**: `https://api.dexscreener.com`
- **User-Agent**: `TX-Sniper/1.0 (Professional Trading Bot)`
- **Accept Header**: `application/json`
- **Request Timeout**: 15 seconds (Python) / 30 seconds (TypeScript bridge)

### Rate Limiting Strategy
- **Profile Endpoints**: 60 requests/minute
- **Pairs Endpoints**: 300 requests/minute
- **Batch Size**: 7 requests per batch (conservative approach)
- **Batch Interval**: 10 seconds between batches
- **Token Bucket**: 2 concurrent requests maximum
- **Refill Rate**: 1 token per 1333ms (45 requests/minute total)

### Caching System
- **Default TTL**: 300 seconds (5 minutes)
- **Live Data TTL**: 30-60 seconds
- **Success Cache**: 60 seconds
- **Failure Cache**: 15 seconds
- **Cache Pattern**: Cache-aside with automatic cleanup

### Error Handling
- **Circuit Breaker**: Disables after 3 consecutive errors
- **Cooldown Period**: 60 seconds after failures
- **Retry Strategy**: Exponential backoff (max 3 retries)
- **Backoff Multiplier**: 2x per retry (max 60 seconds)

## API Endpoints Used

### Primary Endpoint
```
GET https://api.dexscreener.com/latest/dex/tokens/{tokenAddress}
```

### Batch Endpoint
```
GET https://api.dexscreener.com/latest/dex/tokens/{address1,address2,address3}
```

### Pair Endpoint (when needed)
```
GET https://api.dexscreener.com/latest/dex/pairs/{chainId}/{pairId}
```

### Search Endpoint (fallback)
```
GET https://api.dexscreener.com/latest/dex/search/?q={query}
```

## Data Validation Rules

### Price Validation
- **Minimum Price**: 0.00000000000001 (prevents fake microscopic prices)
- **Invalid Patterns**: NaN, zero, negative values
- **Fake Pattern Detection**: Known fake price patterns like '1.389e-11'
- **Scientific Notation**: Allowed but validated for legitimacy

### Quality Indicators
- **Real Data**: Fresh from API with valid pricing
- **Stale Data**: Cached data older than TTL but still usable
- **Unavailable**: No valid data found after all attempts

## Network Mapping
- **Ethereum**: 'ethereum' chain ID
- **BSC**: 'bsc' chain ID
- **Auto-detection**: Based on token address patterns

## Performance Metrics Tracked
- Total requests processed
- Cache hit ratio
- Real data fetch success rate
- Rate limit encounters
- Queue depth and processing time
- Error rates by type

## Security Features
- Request deduplication (prevents duplicate calls within 60s)
- Rate limit respect (stays well under API limits)
- Graceful degradation (falls back to cached data)
- Circuit breaker pattern (prevents cascade failures)
- Timeout handling (prevents hanging requests)

## File Structure
1. **dexscreener_python_client.py** - Core Python API client
2. **dexscreener_typescript_bridge.ts** - TypeScript bridge layer
3. **dexscreener_queue_manager.ts** - Queue and rate limiting system

## Key Configuration Variables

```python
# Python Client
BASE_URL = "https://api.dexscreener.com"
TIMEOUT = 15  # seconds
CACHE_TTL = 300  # seconds
BATCH_SIZE = 30  # max tokens per batch
```

```typescript
// TypeScript Bridge
PROCESS_TIMEOUT = 30000  // 30 seconds
CIRCUIT_BREAKER_THRESHOLD = 3  // errors
COOLDOWN_PERIOD = 60000  // 1 minute
```

```typescript
// Queue Manager
BATCH_SIZE = 7  // requests per batch
BATCH_INTERVAL = 10000  // 10 seconds
CACHE_EXPIRY = 60000  // 60 seconds
MAX_CONCURRENT = 2  // simultaneous requests
```

This configuration ensures reliable, rate-limited access to DexScreener data while maintaining high performance and avoiding API abuse.