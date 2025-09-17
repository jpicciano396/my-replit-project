# TX Sniper Polling Speed Guide

## Current Configuration

### ✅ Updated Polling Intervals (3x Faster!)
- **Ethereum**: Now polls every **15 seconds** (was 45s)
- **BSC**: Now polls every **20 seconds** (was 60s)
- **Detection Speed**: New tokens detected in 15-20 seconds max

## Polling Speed Options

### 1️⃣ **Standard Mode** (Current - Safe for Public RPCs)
```bash
# No configuration needed - this is the default
npm run dev
```
- **Ethereum**: 15 seconds
- **BSC**: 20 seconds
- **Safety**: ✅ Works with all public RPCs
- **Detection Time**: 15-20 seconds

### 2️⃣ **Turbo Mode** (3-5x Faster - Requires Private RPC)
```bash
# Set your private RPC URLs first
export ETHEREUM_RPC_URL="https://eth-mainnet.g.alchemy.com/v2/YOUR_KEY"
export BSC_RPC_URL="https://bsc-mainnet.nodereal.io/v1/YOUR_KEY"
export POLLING_MODE="turbo"

npm run dev
```
- **Both Networks**: 3 seconds
- **Safety**: ⚠️ Only with private RPCs (Alchemy, Infura, QuickNode)
- **Detection Time**: 3-5 seconds
- **Cost**: $49-199/month for RPC service

### 3️⃣ **Ultra Mode** (15x Faster - Premium RPCs Only)
```bash
# Requires premium RPC endpoints
export ETHEREUM_RPC_URL="wss://your-premium-websocket-endpoint"
export BSC_RPC_URL="wss://your-premium-websocket-endpoint"
export POLLING_MODE="ultra"

npm run dev
```
- **Both Networks**: 1 second
- **Safety**: ❌ ONLY with premium/dedicated nodes
- **Detection Time**: 1-2 seconds
- **Cost**: $299-999/month for premium nodes

## Rate Limit Safety

### Public RPC Limits:
- **Ethereum Public RPCs**: ~10-50 requests/minute
- **BSC Public RPCs**: ~10-30 requests/minute
- **Our Usage** (Standard): 8 requests/minute ✅

### Private RPC Limits:
- **Alchemy Free**: 300M compute units/month
- **Infura Free**: 100k requests/day
- **QuickNode**: Based on plan

## How to Get Faster Detection

### Option 1: Free Optimization (Current)
Already implemented! We've optimized to maximum safe speed for public RPCs.

### Option 2: Private RPC ($49+/month)
1. Sign up for Alchemy/Infura/QuickNode
2. Get your API keys
3. Use Turbo Mode (3-second polling)

### Option 3: WebSocket Subscription (Fastest)
Instead of polling, use WebSocket subscriptions:
```javascript
// Future enhancement - instant notifications
const ws = new WebSocket('wss://eth-mainnet.ws.alchemyapi.io/v2/YOUR_KEY');
ws.on('message', (data) => {
  // Instant token detection!
});
```

## Current Performance

With the updated 15-20 second polling:
- **Average Detection Time**: 7.5-10 seconds
- **Worst Case**: 15-20 seconds
- **Best Case**: <1 second (if launch happens right before poll)

## Recommendations

### For Most Users:
✅ **Current setup is optimal** - 15-20 second polling is fast enough to catch new launches before major price movement

### For Professional Traders:
💰 **Get a private RPC** and use Turbo Mode for 3-second detection

### For HFT/Bots:
⚡ **Use WebSocket subscriptions** for instant (millisecond) detection

## Testing Faster Polling

To test if your RPC can handle faster polling:
```bash
# Temporarily set faster interval (use with caution!)
# Edit server/services/blockchain.ts and change:
# setTimeout(() => this.pollForEthereumEvents(), 5000); // 5 seconds

# Monitor for errors in console
# If you see "429 Too Many Requests", slow down!
```

## Summary

The system now polls **3x faster** than before:
- Safe for all public RPCs
- Detects new tokens in 15-20 seconds
- Can go even faster with paid RPCs
- Already optimized for best free performance!