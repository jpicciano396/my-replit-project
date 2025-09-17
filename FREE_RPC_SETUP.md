# 🚀 Free RPC Setup Guide for TX Sniper

## Recommended: Alchemy (Best Free Option)

### Why Alchemy?
- ✅ **300M compute units/month FREE** (way more than you need)
- ✅ **No credit card required**
- ✅ **3-second polling supported** (20x faster detection)
- ✅ **99.9% uptime**
- ✅ **Both Ethereum & BSC supported**

### 📋 Quick Setup (5 minutes)

#### Step 1: Sign Up
1. Go to https://www.alchemy.com/
2. Click "Get started for free"
3. Create account (just email needed)

#### Step 2: Create Apps
1. Dashboard → "Create new app"
2. Create "TX-Sniper-ETH" → Chain: Ethereum → Network: Mainnet
3. Create "TX-Sniper-BSC" → Chain: BNB Smart Chain → Network: Mainnet

#### Step 3: Get Your URLs
1. Click on your ETH app → "API Key" → Copy HTTPS URL
2. Click on your BSC app → "API Key" → Copy HTTPS URL

#### Step 4: Configure TX Sniper
```bash
# Copy the example file
cp .env.example .env

# Edit .env and paste your URLs:
ETHEREUM_RPC_URL=https://eth-mainnet.g.alchemy.com/v2/YOUR_KEY_HERE
BSC_RPC_URL=https://bnb-mainnet.g.alchemy.com/v2/YOUR_KEY_HERE
POLLING_MODE=turbo
```

#### Step 5: Restart
```bash
# Kill current process
pkill -f "npm run dev"

# Start with new config
npm run dev
```

## 🎯 Your Free Tier Usage

With Alchemy free tier and 3-second polling:
- **You use**: ~1.7M requests/month
- **You get**: 12.5M requests/month
- **Usage**: Only 14% of free tier!

## 🚄 Alternative Free Options

### Option 2: Ankr (No Signup)
```bash
# In .env file:
ETHEREUM_RPC_URL=https://rpc.ankr.com/eth
BSC_RPC_URL=https://rpc.ankr.com/bsc
POLLING_MODE=standard  # Use standard mode for public endpoints
```
- ✅ No signup needed
- ✅ 1M requests/day
- ⚠️ Stick to 15-second polling

### Option 3: PublicNode
```bash
# In .env file:
ETHEREUM_RPC_URL=https://ethereum-rpc.publicnode.com
BSC_RPC_URL=https://bsc-rpc.publicnode.com
POLLING_MODE=standard
```
- ✅ No signup
- ⚠️ Lower rate limits
- ⚠️ 15-20 second polling only

## 📊 Polling Speed Comparison

| Provider | Polling Speed | Detection Time | Monthly Cost |
|----------|--------------|----------------|--------------|
| Public RPCs | 15-20 sec | 15-20 sec | FREE |
| Alchemy Free | 3 sec | 3-5 sec | FREE |
| Alchemy Growth | 1 sec | 1-2 sec | $49 |
| Premium WSS | Instant | <1 sec | $299+ |

## ✅ Verification

After setup, you'll see in console:
```
🔗 Ethereum RPC: Alchemy
🔗 BSC RPC: Alchemy
🚀 TURBO MODE: 3-second polling enabled
```

## 🔥 Result

With Alchemy free tier:
- **6x faster** token detection (3 sec vs 20 sec)
- **Still 86% unused** quota
- **Professional-grade** reliability
- **Zero cost**

Perfect for catching those subpico memecoins before they moon! 🚀