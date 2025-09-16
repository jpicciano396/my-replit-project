# TX Sniper - Memecoin Trading Platform

## Overview

This is a full-stack memecoin sniper application designed to monitor and analyze newly launched cryptocurrency tokens in real-time. The application focuses on detecting profitable memecoin opportunities while avoiding rug pulls by monitoring blockchain events directly from DEXs (decentralized exchanges) like Uniswap and PancakeSwap. It provides real-time alerts, security analysis, and potential scoring for newly launched tokens across Ethereum and BSC networks.

## User Preferences

Preferred communication style: Simple, everyday language.

## System Architecture

### Frontend Architecture
The client is built using **React 18** with **TypeScript** and **Vite** as the build tool. The UI leverages **shadcn/ui** components with **Radix UI** primitives for a consistent design system. **TailwindCSS** provides styling with a dark theme optimized for trading interfaces. The frontend uses **Wouter** for lightweight routing and **TanStack Query** for server state management and caching.

**Real-time Communication**: WebSocket connection handles live token updates, alerts, and connection status. The `useWebSocket` hook manages connection state with automatic reconnection logic.

**State Management**: Custom hooks like `useTokenScanner` combine REST API calls with WebSocket updates to provide unified data access patterns for tokens, alerts, and scanner statistics.

### Backend Architecture
The server is built on **Express.js** with **TypeScript** in ESM format. It implements a REST API alongside WebSocket support for real-time features.

**Blockchain Monitoring**: The `BlockchainMonitor` service connects directly to Ethereum and BSC RPC endpoints to monitor `PairCreated` events from major DEX factories (Uniswap V2/V3, PancakeSwap). This ensures detection of genuinely new token launches rather than relying on existing token databases.

**Token Analysis**: The `TokenAnalyzer` service performs comprehensive security and potential analysis including:
- Contract verification status
- Rug pull indicator detection
- Liquidity analysis
- Holder distribution assessment
- Risk scoring (0-100)
- Potential scoring (0-100)

**WebSocket Broadcasting**: Real-time updates are broadcast to all connected clients when new tokens are detected, alerts are triggered, or scanner stats are updated.

### Data Storage Solutions
The application uses **Drizzle ORM** with **PostgreSQL** for data persistence. The database schema includes:
- `tokens` table storing comprehensive token data including prices, liquidity, risk scores
- `alerts` table for system-generated notifications with severity levels
- `scanner_stats` table tracking system performance metrics
- `users` table for potential authentication features

**Neon Database**: Configured to use Neon's serverless PostgreSQL with connection pooling via `@neondatabase/serverless`.

**Fallback Storage**: In-memory storage implementation (`MemStorage`) provides development and testing capabilities without database dependencies.

### Authentication and Authorization
Basic user schema exists with username/password fields, but authentication middleware is not currently implemented. The system is designed to add session-based or JWT authentication as needed.

### External Dependencies

**Blockchain Infrastructure**:
- Ethereum RPC via Infura or Alchemy for mainnet access
- BSC RPC endpoints for Binance Smart Chain monitoring
- Direct connection to DEX factory contracts for event monitoring

**Real-time Data**:
- WebSocket server for client-server communication
- Blockchain event monitoring for new token detection

**Database**:
- Neon PostgreSQL for production data storage
- Drizzle Kit for database migrations and schema management

**UI Components**:
- shadcn/ui component library with Radix UI primitives
- TailwindCSS for styling and theming
- FontAwesome icons for UI elements

**Development Tools**:
- Vite for frontend development and building
- TSX for TypeScript execution in development
- ESBuild for server bundling in production