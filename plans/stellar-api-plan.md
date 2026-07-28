# Stellar (XLM) Testnet API - Architecture Plan

> ## ⚠️ Superseded — historical design document
>
> This describes the **v1** design, in which clients sent secret keys to the server and the server
> signed transactions on their behalf. **That design was removed in v2.0.0.**
>
> The current API never accepts, generates, or returns a secret key. Write operations follow
> **build → sign locally → submit**. The endpoints described below — `POST /accounts/keypair`,
> `POST /transactions/send`, `POST /assets/trust` — **no longer exist**, and the request bodies
> containing `secretKey` / `sourceSecretKey` are **not** how this API works.
>
> Kept for design history only. **Do not use it as API documentation or copy its patterns.**
> See [../README.MD](../README.MD) for the current API and [../SECURITY.md](../SECURITY.md) for the
> reasoning behind the change.

## Overview

This document outlines the architecture and implementation plan for a Stellar (XLM) cryptocurrency backend API. The API will support testnet operations including account creation, address generation, payments, balance checking, and transaction history retrieval.

## Requirements Summary

| Requirement | Decision |
|-------------|----------|
| Network | Stellar Testnet |
| Account Funding | Friendbot (testnet faucet) |
| Authentication | Simple API Key |
| Data Storage | Stateless (read from blockchain) |
| Error Handling | Basic with structured logging |
| Framework | Node.js + Express + TypeScript |

---

## System Architecture

```mermaid
flowchart TB
    subgraph Client
        A[API Consumer]
    end
    
    subgraph API Layer
        B[Express Server]
        C[API Key Auth Middleware]
        D[Request Validation]
        E[Error Handler]
    end
    
    subgraph Controllers
        F[Account Controller]
        G[Transaction Controller]
        H[Balance Controller]
    end
    
    subgraph Services
        I[Stellar Service]
        J[Logger Service]
    end
    
    subgraph External
        K[Stellar Testnet Horizon API]
        L[Friendbot Faucet]
    end
    
    A --> B
    B --> C
    C --> D
    D --> F
    D --> G
    D --> H
    F --> I
    G --> I
    H --> I
    I --> K
    I --> L
    B --> E
    E --> J
```

---

## Project Structure

```
crypto_wallet/
├── src/
│   ├── config/
│   │   ├── index.ts              # Configuration loader
│   │   └── stellar.config.ts     # Stellar network configuration
│   │
│   ├── controllers/
│   │   ├── account.controller.ts # Account-related endpoints
│   │   ├── balance.controller.ts # Balance checking endpoints
│   │   └── transaction.controller.ts # Transaction endpoints
│   │
│   ├── middleware/
│   │   ├── auth.middleware.ts    # API key authentication
│   │   ├── error.middleware.ts   # Global error handler
│   │   └── validation.middleware.ts # Request validation
│   │
│   ├── routes/
│   │   ├── index.ts              # Route aggregator
│   │   ├── account.routes.ts     # Account routes
│   │   ├── balance.routes.ts     # Balance routes
│   │   └── transaction.routes.ts # Transaction routes
│   │
│   ├── services/
│   │   ├── stellar.service.ts    # Stellar blockchain interactions
│   │   └── logger.service.ts     # Structured logging
│   │
│   ├── types/
│   │   ├── index.ts              # Type exports
│   │   ├── account.types.ts      # Account-related types
│   │   ├── transaction.types.ts  # Transaction-related types
│   │   └── api.types.ts          # API request/response types
│   │
│   ├── utils/
│   │   ├── errors.ts             # Custom error classes
│   │   └── helpers.ts            # Utility functions
│   │
│   ├── app.ts                    # Express app setup
│   └── server.ts                 # Server entry point
│
├── tests/
│   ├── unit/
│   │   └── services/
│   │       └── stellar.service.test.ts
│   └── integration/
│       └── api/
│           └── account.test.ts
│
├── .env.example                  # Environment variables template
├── .gitignore
├── package.json
├── tsconfig.json
├── jest.config.js
└── README.md
```

---

## API Endpoints

### Authentication

All endpoints require an API key passed in the `X-API-Key` header.

### Base URL

```
http://localhost:3000/api/v1
```

### Endpoints Overview

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | /accounts | Create a new account with Friendbot funding |
| POST | /accounts/keypair | Generate a new keypair without funding |
| GET | /accounts/:publicKey/balance | Get account balance |
| POST | /transactions/send | Send XLM payment |
| GET | /transactions/:hash | Get transaction details |
| GET | /accounts/:publicKey/transactions | Get transaction history |

---

## Detailed Endpoint Specifications

### 1. Create Account

Creates a new Stellar account and funds it using Friendbot.

**Endpoint:** `POST /api/v1/accounts`

**Request Body:** None required

**Response:**

```json
{
  "success": true,
  "data": {
    "publicKey": "GBXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX",
    "secretKey": "SBXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX",
    "funded": true,
    "network": "testnet"
  }
}
```

### 2. Generate Keypair

Generates a new keypair without funding.

**Endpoint:** `POST /api/v1/accounts/keypair`

**Request Body:** None required

**Response:**

```json
{
  "success": true,
  "data": {
    "publicKey": "GBXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX",
    "secretKey": "SBXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX",
    "funded": false,
    "network": "testnet"
  }
}
```

### 3. Get Balance

Retrieves the balance for a Stellar account.

**Endpoint:** `GET /api/v1/accounts/:publicKey/balance`

**Parameters:**

- `publicKey` (path) - The Stellar public key

**Response:**

```json
{
  "success": true,
  "data": {
    "publicKey": "GBXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX",
    "balances": [
      {
        "asset_type": "native",
        "balance": "10000.0000000"
      }
    ],
    "network": "testnet"
  }
}
```

### 4. Send Payment

Sends XLM from one account to another.

**Endpoint:** `POST /api/v1/transactions/send`

**Request Body:**

```json
{
  "sourceSecretKey": "SBXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX",
  "destinationPublicKey": "GBXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX",
  "amount": "10.5",
  "memo": "Payment for services"
}
```

**Response:**

```json
{
  "success": true,
  "data": {
    "transactionHash": "abc123...",
    "sourceAccount": "GBXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX",
    "destinationAccount": "GBXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX",
    "amount": "10.5",
    "fee": "0.00001",
    "memo": "Payment for services",
    "ledger": 12345678,
    "createdAt": "2026-03-05T21:30:00Z"
  }
}
```

### 5. Get Transaction

Retrieves details of a specific transaction.

**Endpoint:** `GET /api/v1/transactions/:hash`

**Parameters:**

- `hash` (path) - The transaction hash

**Response:**

```json
{
  "success": true,
  "data": {
    "hash": "abc123...",
    "ledger": 12345678,
    "sourceAccount": "GBXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX",
    "fee": "100",
    "operationCount": 1,
    "memo": "Payment for services",
    "memoType": "text",
    "successful": true,
    "createdAt": "2026-03-05T21:30:00Z",
    "operations": [
      {
        "type": "payment",
        "from": "GBXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX",
        "to": "GBXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX",
        "amount": "10.5",
        "asset_type": "native"
      }
    ]
  }
}
```

### 6. Get Transaction History

Retrieves transaction history for an account.

**Endpoint:** `GET /api/v1/accounts/:publicKey/transactions`

**Parameters:**

- `publicKey` (path) - The Stellar public key
- `limit` (query, optional) - Number of transactions to return (default: 10, max: 100)
- `order` (query, optional) - Sort order: asc or desc (default: desc)
- `cursor` (query, optional) - Pagination cursor

**Response:**

```json
{
  "success": true,
  "data": {
    "publicKey": "GBXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX",
    "transactions": [
      {
        "hash": "abc123...",
        "ledger": 12345678,
        "sourceAccount": "GBXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX",
        "fee": "100",
        "successful": true,
        "createdAt": "2026-03-05T21:30:00Z",
        "operationCount": 1
      }
    ],
    "pagination": {
      "next": "cursor_value",
      "prev": "cursor_value"
    }
  }
}
```

---

## Error Handling

### Error Response Format

```json
{
  "success": false,
  "error": {
    "code": "ACCOUNT_NOT_FOUND",
    "message": "The specified account does not exist on the network",
    "details": {}
  }
}
```

### Error Codes

| Code | HTTP Status | Description |
|------|-------------|-------------|
| INVALID_API_KEY | 401 | Invalid or missing API key |
| INVALID_PUBLIC_KEY | 400 | Invalid Stellar public key format |
| INVALID_SECRET_KEY | 400 | Invalid Stellar secret key format |
| ACCOUNT_NOT_FOUND | 404 | Account does not exist on the network |
| TRANSACTION_NOT_FOUND | 404 | Transaction not found |
| INSUFFICIENT_BALANCE | 400 | Insufficient balance for transaction |
| TRANSACTION_FAILED | 400 | Transaction submission failed |
| NETWORK_ERROR | 503 | Unable to connect to Stellar network |
| INTERNAL_ERROR | 500 | Internal server error |

---

## Dependencies

### Production Dependencies

```json
{
  "express": "^4.18.x",
  "@stellar/stellar-sdk": "^11.x.x",
  "dotenv": "^16.x.x",
  "helmet": "^7.x.x",
  "cors": "^2.8.x",
  "winston": "^3.x.x",
  "express-validator": "^7.x.x",
  "uuid": "^9.x.x"
}
```

### Development Dependencies

```json
{
  "typescript": "^5.x.x",
  "@types/express": "^4.x.x",
  "@types/node": "^20.x.x",
  "@types/cors": "^2.x.x",
  "@types/uuid": "^9.x.x",
  "ts-node": "^10.x.x",
  "ts-node-dev": "^2.x.x",
  "jest": "^29.x.x",
  "@types/jest": "^29.x.x",
  "ts-jest": "^29.x.x",
  "supertest": "^6.x.x",
  "@types/supertest": "^6.x.x",
  "eslint": "^8.x.x",
  "@typescript-eslint/eslint-plugin": "^6.x.x",
  "@typescript-eslint/parser": "^6.x.x"
}
```

---

## Configuration

### Environment Variables

```env
# Server Configuration
PORT=3000
NODE_ENV=development

# API Authentication
API_KEY=your-secure-api-key-here

# Stellar Configuration
STELLAR_NETWORK=testnet
STELLAR_HORIZON_URL=https://horizon-testnet.stellar.org
STELLAR_FRIENDBOT_URL=https://friendbot.stellar.org

# Logging
LOG_LEVEL=info
```

---

## Stellar Service Implementation Flow

```mermaid
sequenceDiagram
    participant C as Client
    participant A as API
    participant S as Stellar Service
    participant H as Horizon API
    participant F as Friendbot

    Note over C,F: Create Account Flow
    C->>A: POST /accounts
    A->>S: createAccount
    S->>S: Generate Keypair
    S->>F: Fund via Friendbot
    F-->>S: Funding Response
    S->>H: Verify Account
    H-->>S: Account Details
    S-->>A: Account Created
    A-->>C: Response with Keys

    Note over C,F: Send Payment Flow
    C->>A: POST /transactions/send
    A->>S: sendPayment
    S->>H: Load Source Account
    H-->>S: Account Data
    S->>S: Build Transaction
    S->>S: Sign Transaction
    S->>H: Submit Transaction
    H-->>S: Transaction Result
    S-->>A: Transaction Details
    A-->>C: Response with Hash
```

---

## Security Considerations

1. **API Key Authentication**: Simple API key validation via middleware
2. **Secret Key Handling**:
   - Secret keys are only accepted in request bodies, never logged
   - Secret keys are not stored anywhere
   - Responses never include secret keys except during account creation
3. **Input Validation**: All inputs validated using express-validator
4. **Rate Limiting**: Consider adding rate limiting for production
5. **HTTPS**: Should be deployed behind HTTPS in production
6. **Helmet**: Security headers via helmet middleware

---

## Implementation Order

1. **Project Setup**
   - Initialize npm project
   - Install dependencies
   - Configure TypeScript
   - Set up ESLint

2. **Core Infrastructure**
   - Configuration management
   - Logger service
   - Error handling utilities
   - Custom error classes

3. **Stellar Service**
   - Initialize Stellar SDK
   - Implement keypair generation
   - Implement Friendbot funding
   - Implement balance retrieval
   - Implement payment sending
   - Implement transaction queries

4. **API Layer**
   - Express app setup
   - Authentication middleware
   - Validation middleware
   - Route definitions
   - Controllers

5. **Testing**
   - Unit tests for Stellar service
   - Integration tests for API endpoints

6. **Documentation**
   - API documentation
   - README with setup instructions

---

## Testing Strategy

### Unit Tests

- Stellar service methods
- Validation helpers
- Error handling

### Integration Tests

- API endpoint responses
- Authentication flow
- Error scenarios

### Manual Testing

- Postman collection for API testing
- Test with actual testnet transactions

---

## Future Enhancements (Out of Scope)

- Multi-asset support (custom tokens)
- Mainnet support
- Database caching for performance
- WebSocket for real-time updates
- Rate limiting
- API versioning strategy
- Docker containerization
- CI/CD pipeline

---

## Notes

- The Stellar testnet resets periodically, so test accounts may be cleared
- Friendbot has rate limits; implement retry logic
- All amounts are in XLM (native asset) with 7 decimal precision
- Transaction fees on testnet are minimal (0.00001 XLM base fee)
