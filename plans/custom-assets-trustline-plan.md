# Custom Assets & Trustline Support - Architecture Plan

> ## ⚠️ Superseded — historical design document
>
> This describes the **v1** trustline design, in which clients sent secret keys to the server and
> the server signed on their behalf. **That design was removed in v2.0.0.**
>
> `POST /assets/trust` and `DELETE /assets/trust` **no longer exist**. Trustlines are now built as
> unsigned XDR via `POST /transactions/trustline/build` (a `limit` of `"0"` removes the trustline),
> signed by the client locally, and relayed via `POST /transactions/submit`. Trustline reads live at
> `GET /accounts/:publicKey/trustlines`. No request body in the current API contains a `secretKey`.
>
> The Stellar background sections below (trustlines, asset codes, issuers, limits) remain accurate.
> The endpoint and type definitions do not. **Do not use it as API documentation or copy its
> patterns.** See [../README.MD](../README.MD) for the current API.

## Overview

This document outlines the implementation plan for adding custom asset (trustline) support to the Stellar Wallet API. Trustlines are a prerequisite for cross-chain swap functionality, as bridged/wrapped assets require accounts to establish trust before receiving them.

## Background: Stellar Trustlines

In Stellar, an account must explicitly trust an asset before it can hold that asset. This is done via the `changeTrust` operation. Key concepts:

- **Asset Code**: 1-12 character alphanumeric identifier (e.g., `USDC`, `BTC`)
- **Asset Issuer**: The public key of the account that issues the asset
- **Trustline Limit**: Maximum amount of the asset the account is willing to hold (optional, defaults to max)
- **Native Asset (XLM)**: Does not require a trustline

```mermaid
flowchart LR
    subgraph Account A
        A1[Balance: 100 XLM]
        A2[Trustline: USDC/Issuer]
        A3[Balance: 50 USDC]
    end
    
    subgraph Issuer Account
        I1[Issues USDC]
    end
    
    I1 -->|Must trust first| A2
    A2 -->|Can now receive| A3
```

---

## New API Endpoints

### Trustline Management

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | /assets/trust | Add a trustline for a custom asset |
| DELETE | /assets/trust | Remove a trustline for a custom asset |
| GET | /accounts/:publicKey/trustlines | Get all trustlines for an account |

### Enhanced Payment (Updated)

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | /transactions/send | Send payment (now supports custom assets) |

---

## Detailed Endpoint Specifications

### 1. Add Trustline

Establishes a trustline to hold a custom asset.

**Endpoint:** `POST /api/v1/assets/trust`

**Request Body:**

```json
{
  "secretKey": "SBXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX",
  "assetCode": "USDC",
  "assetIssuer": "GBXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX",
  "limit": "1000000"
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| secretKey | string | Yes | Secret key of the account adding the trustline |
| assetCode | string | Yes | Asset code (1-12 alphanumeric characters) |
| assetIssuer | string | Yes | Public key of the asset issuer |
| limit | string | No | Maximum amount to trust (defaults to max int64) |

**Response:**

```json
{
  "success": true,
  "data": {
    "transactionHash": "abc123...",
    "publicKey": "GBXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX",
    "asset": {
      "code": "USDC",
      "issuer": "GBXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX"
    },
    "limit": "1000000",
    "ledger": 12345678,
    "createdAt": "2026-03-05T22:00:00Z"
  }
}
```

### 2. Remove Trustline

Removes a trustline (balance must be zero).

**Endpoint:** `DELETE /api/v1/assets/trust`

**Request Body:**

```json
{
  "secretKey": "SBXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX",
  "assetCode": "USDC",
  "assetIssuer": "GBXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX"
}
```

**Response:**

```json
{
  "success": true,
  "data": {
    "transactionHash": "abc123...",
    "publicKey": "GBXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX",
    "asset": {
      "code": "USDC",
      "issuer": "GBXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX"
    },
    "removed": true,
    "ledger": 12345678,
    "createdAt": "2026-03-05T22:00:00Z"
  }
}
```

### 3. Get Trustlines

Retrieves all trustlines for an account.

**Endpoint:** `GET /api/v1/accounts/:publicKey/trustlines`

**Response:**

```json
{
  "success": true,
  "data": {
    "publicKey": "GBXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX",
    "trustlines": [
      {
        "assetCode": "USDC",
        "assetIssuer": "GBXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX",
        "balance": "50.0000000",
        "limit": "1000000.0000000",
        "isAuthorized": true,
        "lastModifiedLedger": 12345678
      },
      {
        "assetCode": "BTC",
        "assetIssuer": "GBXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX",
        "balance": "0.5000000",
        "limit": "922337203685.4775807",
        "isAuthorized": true,
        "lastModifiedLedger": 12345600
      }
    ],
    "network": "testnet"
  }
}
```

### 4. Enhanced Send Payment

Updated to support custom assets.

**Endpoint:** `POST /api/v1/transactions/send`

**Request Body (with custom asset):**

```json
{
  "sourceSecretKey": "SBXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX",
  "destinationPublicKey": "GBXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX",
  "amount": "100",
  "assetCode": "USDC",
  "assetIssuer": "GBXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX",
  "memo": "Payment in USDC"
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| sourceSecretKey | string | Yes | Secret key of the sender |
| destinationPublicKey | string | Yes | Public key of the recipient |
| amount | string | Yes | Amount to send |
| assetCode | string | No | Asset code (omit for native XLM) |
| assetIssuer | string | No | Asset issuer (required if assetCode provided) |
| memo | string | No | Transaction memo |

**Response:**

```json
{
  "success": true,
  "data": {
    "transactionHash": "abc123...",
    "sourceAccount": "GBXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX",
    "destinationAccount": "GBXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX",
    "amount": "100",
    "asset": {
      "code": "USDC",
      "issuer": "GBXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX"
    },
    "fee": "0.00001",
    "memo": "Payment in USDC",
    "ledger": 12345678,
    "createdAt": "2026-03-05T22:00:00Z"
  }
}
```

---

## Type Definitions

### New Types to Add

```typescript
// src/types/asset.types.ts

export interface AssetInfo {
  code: string;
  issuer: string;
}

export interface TrustlineInfo {
  assetCode: string;
  assetIssuer: string;
  balance: string;
  limit: string;
  isAuthorized: boolean;
  lastModifiedLedger: number;
}

export interface AddTrustlineRequest {
  secretKey: string;
  assetCode: string;
  assetIssuer: string;
  limit?: string;
}

export interface RemoveTrustlineRequest {
  secretKey: string;
  assetCode: string;
  assetIssuer: string;
}

export interface TrustlineResponse {
  transactionHash: string;
  publicKey: string;
  asset: AssetInfo;
  limit?: string;
  removed?: boolean;
  ledger: number;
  createdAt: string;
}

export interface TrustlinesResponse {
  publicKey: string;
  trustlines: TrustlineInfo[];
  network: string;
}
```

### Updated Types

```typescript
// src/types/transaction.types.ts (updates)

export interface SendPaymentRequest {
  sourceSecretKey: string;
  destinationPublicKey: string;
  amount: string;
  assetCode?: string;      // NEW: Optional for custom assets
  assetIssuer?: string;    // NEW: Required if assetCode provided
  memo?: string;
}

export interface SendPaymentResponse {
  transactionHash: string;
  sourceAccount: string;
  destinationAccount: string;
  amount: string;
  asset?: AssetInfo;       // NEW: Asset info for custom assets
  fee: string;
  memo?: string;
  ledger: number;
  createdAt: string;
}
```

---

## Service Layer Implementation

### StellarService New Methods

```mermaid
classDiagram
    class StellarService {
        +generateKeypair() KeypairResponse
        +createAccount() AccountCreationResponse
        +getBalance(publicKey) BalanceResponse
        +sendPayment(request) SendPaymentResponse
        +getTransaction(hash) TransactionDetails
        +getTransactionHistory(publicKey, params) TransactionHistoryResponse
        +addTrustline(request) TrustlineResponse
        +removeTrustline(request) TrustlineResponse
        +getTrustlines(publicKey) TrustlinesResponse
        -buildAsset(code, issuer) Asset
        -validateAssetCode(code) boolean
    }
```

### Implementation Flow: Add Trustline

```mermaid
sequenceDiagram
    participant C as Client
    participant A as API
    participant S as StellarService
    participant H as Horizon API

    C->>A: POST /assets/trust
    A->>A: Validate request
    A->>S: addTrustline(request)
    S->>S: Validate secret key
    S->>S: Validate asset code format
    S->>S: Validate issuer public key
    S->>H: Load source account
    H-->>S: Account data
    S->>S: Build changeTrust operation
    S->>S: Build transaction
    S->>S: Sign transaction
    S->>H: Submit transaction
    H-->>S: Transaction result
    S-->>A: TrustlineResponse
    A-->>C: Success response
```

---

## File Structure Changes

```
src/
├── types/
│   ├── index.ts              # Update exports
│   ├── asset.types.ts        # NEW: Asset and trustline types
│   ├── transaction.types.ts  # UPDATE: Add asset fields
│   └── ...
│
├── controllers/
│   ├── asset.controller.ts   # NEW: Asset/trustline controller
│   └── ...
│
├── routes/
│   ├── asset.routes.ts       # NEW: Asset/trustline routes
│   ├── index.ts              # UPDATE: Add asset routes
│   └── ...
│
├── services/
│   └── stellar.service.ts    # UPDATE: Add trustline methods
│
└── utils/
    └── helpers.ts            # UPDATE: Add asset validation helpers
```

---

## Validation Rules

### Asset Code Validation

- Length: 1-12 characters
- Characters: Alphanumeric only (A-Z, a-z, 0-9)
- Case-sensitive

```typescript
function isValidAssetCode(code: string): boolean {
  return /^[a-zA-Z0-9]{1,12}$/.test(code);
}
```

### Trustline Limit Validation

- Must be a positive number or zero (to remove)
- Maximum: 922337203685.4775807 (max int64 / 10^7)

---

## Error Handling

### New Error Codes

| Code | HTTP Status | Description |
|------|-------------|-------------|
| INVALID_ASSET_CODE | 400 | Asset code format is invalid |
| INVALID_ASSET_ISSUER | 400 | Asset issuer public key is invalid |
| TRUSTLINE_NOT_FOUND | 404 | Trustline does not exist |
| TRUSTLINE_BALANCE_NOT_ZERO | 400 | Cannot remove trustline with non-zero balance |
| ASSET_NOT_FOUND | 404 | Asset does not exist on the network |
| DESTINATION_NO_TRUSTLINE | 400 | Destination account has no trustline for asset |

---

## Testing Strategy

### Unit Tests

1. Asset code validation
2. Trustline request validation
3. Asset building logic

### Integration Tests

1. Add trustline for a test asset
2. Get trustlines for an account
3. Send custom asset payment
4. Remove trustline
5. Error cases:
   - Invalid asset code
   - Invalid issuer
   - Remove trustline with balance
   - Send to account without trustline

### Test Assets on Testnet

For testing, you can use well-known testnet assets or create your own:

```typescript
// Example test asset
const testAsset = {
  code: 'USDC',
  issuer: 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5' // Circle testnet issuer
};
```

---

## Implementation Order

1. **Types & Interfaces**
   - Create `asset.types.ts`
   - Update `transaction.types.ts`
   - Update `index.ts` exports

2. **Utility Functions**
   - Add `isValidAssetCode()` helper
   - Update validation helpers

3. **Service Layer**
   - Add `addTrustline()` method
   - Add `removeTrustline()` method
   - Add `getTrustlines()` method
   - Update `sendPayment()` for custom assets

4. **Controller Layer**
   - Create `asset.controller.ts`
   - Update `transaction.controller.ts`

5. **Routes**
   - Create `asset.routes.ts`
   - Update `index.ts` to include asset routes
   - Update `transaction.routes.ts` for custom asset validation

6. **Testing**
   - Add unit tests
   - Add integration tests

7. **Documentation**
   - Update README
   - Update API documentation

---

## Security Considerations

1. **Secret Key Handling**: Same as existing - never log, never store
2. **Trustline Limits**: Validate limits to prevent overflow
3. **Asset Verification**: Consider adding optional asset verification against known issuers
4. **Rate Limiting**: Trustline operations should be rate-limited

---

## Next Steps: Cross-Chain Swaps

Once trustline support is implemented, the following cross-chain swap options become available:

1. **Stellar DEX Integration**: Trade between assets on Stellar's built-in DEX
2. **Anchor Integration**: Use anchors to bridge fiat/crypto
3. **Bridge Protocol Integration**: Connect with Allbridge, Wormhole for cross-chain swaps

These will be covered in a separate plan document.

---

## Summary

This plan adds trustline management to the Stellar Wallet API, enabling:

- ✅ Add trustlines for custom assets (USDC, BTC, etc.)
- ✅ Remove trustlines when no longer needed
- ✅ Query existing trustlines
- ✅ Send/receive custom assets
- ✅ Foundation for cross-chain swap support
