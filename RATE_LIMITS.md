# TX Sniper Rate Limiting Configuration

## Overview
All external API calls and blockchain RPC requests are now properly rate-limited to prevent bans and ensure reliable operation.

## Rate Limits by Service

### 1. DexScreener API
- **Rate Limit**: 1 request every 2 seconds (0.5 req/sec)
- **Max Per Minute**: 20 requests
- **Delay Between**: 2000ms
- **Status**: ✅ CONSERVATIVE (won't get banned)

### 2. CoinGecko API (Free Tier)
- **Rate Limit**: 5 requests per second
- **Max Per Minute**: 50 requests
- **Delay Between**: 200ms
- **Status**: ✅ WITHIN FREE TIER LIMITS

### 3. Blockchain RPC (Public Endpoints)
- **Rate Limit**: 1 request every 3 seconds
- **Max Per Minute**: 10 requests
- **Delay Between**: 3000ms
- **Status**: ✅ VERY CONSERVATIVE (public RPCs are strict)

### 4. The Graph Protocol (Uniswap/PancakeSwap)
- **Rate Limit**: 1 request per second
- **Max Per Minute**: 60 requests
- **Delay Between**: 1000ms
- **Status**: ✅ STANDARD LIMITS

### 5. Price Updates
- **Update Interval**: Every 5 seconds (was 500ms)
- **Token Delay**: 200ms between tokens
- **Max Tokens/Second**: 5
- **Status**: ✅ BALANCED FOR REAL-TIME

## Implementation Details

### Rate Limiter Class
Located in `/server/utils/rateLimiter.ts`
- Queue-based execution
- Automatic retry on rate limit
- Per-second and per-minute limits
- Configurable delays

### Protected Endpoints
1. **DexScreener**
   - `/api/dexscreener/tokens/{address}`
   - `/api/dexscreener/search`

2. **CoinGecko**
   - `/api/coingecko/search`
   - `/api/coingecko/markets`

3. **Blockchain Calls**
   - `provider.getBlockNumber()`
   - `provider.getLogs()`
   - `contract.name()`
   - `contract.symbol()`

4. **Graph Protocol**
   - Uniswap V3 Subgraph
   - PancakeSwap V2 Subgraph

## Monitoring & Debugging

### Check Rate Limit Status
Look for console logs:
```
Rate limit reached, waiting Xms...
```

### Performance Impact
- Search: +2s max delay (DexScreener)
- Price Updates: 5s intervals (acceptable for tracking)
- Token Info: +3s max delay (blockchain calls)

## Recommendations

1. **For Production**: Consider paid API tiers for:
   - DexScreener Pro (higher limits)
   - CoinGecko Pro (10x more requests)
   - Private RPC endpoints (Alchemy/Infura)

2. **Optimization**: Cache frequently accessed data:
   - Token names/symbols
   - Static contract data
   - Historical prices

3. **Monitoring**: Add metrics for:
   - API call counts
   - Rate limit hits
   - Response times

## Testing Rate Limits

To test rate limiting is working:
```bash
# Watch the logs
npm run dev

# In another terminal, trigger multiple searches rapidly
# You should see rate limiting messages in the logs
```

## Emergency Overrides

If you need to temporarily increase limits (use with caution):
```typescript
// In rateLimiter.ts, adjust these values:
export const dexScreenerLimiter = new RateLimiter(
  1,    // Increase to 2-3 for faster queries
  30,   // Increase to 60 for more per minute
  1000  // Decrease to 500ms for faster
);
```

⚠️ **WARNING**: Exceeding documented API limits may result in IP bans!