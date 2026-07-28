# Stellar (XLM) Testnet Wallet API

A RESTful API for interacting with the Stellar blockchain testnet. It provides read access to
accounts, balances, trustlines and transaction history, and it builds unsigned transactions that
clients sign locally.

> **The server never sees your secret key.** Write operations follow a
> **build → sign locally → submit** flow: the API returns unsigned transaction XDR, your client
> signs it with a key that never leaves your machine, and a separate endpoint relays the signed
> envelope to the network. See [Build, sign, submit](#build-sign-submit).

## Features

- 🔑 **No custody of secrets**: the API builds and relays transactions; it never signs
- 💧 **Friendbot funding**: fund any existing testnet account by public key
- 💰 **Balance and trustline queries**: read directly from the blockchain
- 💸 **Payments**: build XLM and custom-asset payments for local signing
- 🔗 **Trustlines**: build `changeTrust` operations to add or remove a trustline
- 📜 **Transaction history**: retrieve transaction details and paginated history
- 🔐 **API key authentication**: constant-time comparison, mandatory, no default
- 🚦 **Rate limiting**: configurable per-window request cap
- 📝 **Structured logging**: Winston-based logging with configurable levels

## Prerequisites

- Node.js >= 18.0.0
- npm

## Installation

1. Clone the repository:

   ```bash
   git clone https://github.com/Anietz/stellar-wallet-system.git
   cd stellar-wallet-system
   ```

2. Install dependencies:

   ```bash
   npm install
   ```

3. Create your environment file:

   ```bash
   cp .env.example .env
   ```

4. Generate an API key and put it in `.env`:

   ```bash
   openssl rand -hex 32
   ```

   `API_KEY` is **mandatory and has no default**. The server refuses to start without one, or with
   one shorter than 32 characters. See [Configuration](#configuration) for the full list of
   variables.

## Running the API

### Development mode

```bash
npm run dev
```

### Production mode

```bash
npm run build
npm start
```

### Tests

```bash
npm test           # hermetic suite; no network access required
npm run test:network   # also runs tests that hit live testnet Horizon and Friendbot
npm run test:coverage
```

The default suite makes no network calls, so it is safe to run in CI. Tests that depend on Horizon
or Friendbot uptime are opt-in via `RUN_LIVE_TESTS=1`, which `npm run test:network` sets for you.

### End-to-end walkthrough

`npm run e2e` runs a full custom-asset lifecycle against testnet: it creates two keypairs locally,
funds them, builds and signs a trustline, issues a payment of a custom asset, and reads the balance
back. It requires the server to be running and `API_KEY` to be exported in your shell.

```bash
export API_KEY=$(grep '^API_KEY=' .env | cut -d= -f2-)
npm start &
npm run e2e
```

## Configuration

| Variable | Required | Default | Description |
|---|---|---|---|
| `API_KEY` | **Yes** | *none* | Shared secret for the `X-API-Key` header. Minimum 32 characters. |
| `PORT` | No | `3000` | HTTP port. |
| `NODE_ENV` | No | `development` | `development`, `production`, or `test`. |
| `STELLAR_NETWORK` | No | `testnet` | One of `public`/`mainnet`, `testnet`, `futurenet`, `sandbox`, `standalone`. |
| `STELLAR_HORIZON_URL` | No | `https://horizon-testnet.stellar.org` | Horizon endpoint. Cross-checked against `STELLAR_NETWORK` at startup. |
| `STELLAR_FRIENDBOT_URL` | No | `https://friendbot.stellar.org` | Friendbot faucet (testnet only). |
| `STELLAR_TX_TIMEOUT_SECONDS` | No | `300` | Time bound on built transactions. Must leave room for a human to sign. |
| `CORS_ORIGINS` | No | *disabled* | Comma-separated allowlist. Cross-origin access is **off** by default. |
| `RATE_LIMIT_WINDOW_MS` | No | `60000` | Rate limit window. |
| `RATE_LIMIT_MAX` | No | `100` | Max requests per window per IP. |
| `LOG_LEVEL` | No | `info` | Winston log level. |

CORS defaults to disabled on purpose: this API authenticates with a static shared secret, which a
browser cannot hold safely, so there is no legitimate browser client to allow by default.

## Build, sign, submit

The server holds no keys and performs no signing. Every state-changing operation takes three steps.

```
┌──────────┐   1. POST /transactions/payment/build    ┌──────────┐
│          │ ───────────────────────────────────────► │          │
│  client  │        unsigned XDR + passphrase         │   API    │
│          │ ◄─────────────────────────────────────── │          │
│  (holds  │                                          │  (holds  │
│  secret) │   2. sign XDR locally, offline           │ no keys) │
│          │                                          │          │
│          │   3. POST /transactions/submit           │          │
│          │ ───────────────────────────────────────► │          │
└──────────┘        transaction hash + result         └──────────┘
                                                            │
                                                            ▼
                                                      Stellar network
```

### Generating a keypair

Keypairs are generated **locally**, never by the API. Use the bundled script:

```bash
node scripts/generate-keypair.mjs
```

Or in your own code:

```js
import { Keypair } from '@stellar/stellar-sdk';

const keypair = Keypair.random();
console.log(keypair.publicKey()); // G... — safe to share
console.log(keypair.secret());    // S... — never send this anywhere
```

### Signing a built transaction

```js
import { Keypair, TransactionBuilder } from '@stellar/stellar-sdk';

// `xdr` and `networkPassphrase` both come from the build response.
const transaction = TransactionBuilder.fromXDR(xdr, networkPassphrase);
transaction.sign(Keypair.fromSecret(process.env.STELLAR_SECRET_KEY));

const signedXdr = transaction.toXDR();
// POST { xdr: signedXdr } to /api/v1/transactions/submit
```

Inspect `transaction.operations` before signing, or compare the build response's `operations`
summary against what you intended. Never sign XDR you have not verified.

### Two failure modes this flow introduces

- **Stale sequence numbers.** The sequence number is read at build time and baked into the
  envelope. If you build twice for the same account, or wait while other transactions land, the
  submit fails with `STALE_SEQUENCE_NUMBER`. Rebuild, re-sign, resubmit — do not retry the same
  XDR.
- **Expired time bounds.** Built transactions are valid until `validUntil`
  (`STELLAR_TX_TIMEOUT_SECONDS`, 300s by default). Signing after that returns
  `TRANSACTION_FAILED` with `tx_too_late`. Rebuild.

### What `/transactions/submit` will not relay

The submit endpoint accepts XDR built anywhere, so it validates before forwarding. It rejects
undecodable XDR, envelopes with no signatures, fee-bump transactions, and any transaction
containing an operation other than `payment` or `changeTrust`.

## API documentation

### Base URL

```
http://localhost:3000/api/v1
```

### Authentication

All endpoints except the health check require an API key in the `X-API-Key` header:

```
X-API-Key: your-api-key
```

### Endpoint summary

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/health` | Liveness check (no auth) |
| `POST` | `/accounts/fund` | Fund an existing account via Friendbot |
| `GET` | `/accounts/:publicKey/balance` | Read balances |
| `GET` | `/accounts/:publicKey/trustlines` | Read trustlines |
| `GET` | `/accounts/:publicKey/transactions` | Read transaction history |
| `POST` | `/transactions/payment/build` | Build unsigned payment XDR |
| `POST` | `/transactions/trustline/build` | Build unsigned `changeTrust` XDR |
| `POST` | `/transactions/submit` | Submit client-signed XDR |
| `GET` | `/transactions/:hash` | Read transaction details |

---

### Endpoints

#### Health Check

Check if the API is running.

```http
GET /api/v1/health
```

**Response:**

```json
{
  "success": true,
  "data": {
    "status": "healthy",
    "timestamp": "2026-07-29T21:30:00.000Z"
  }
}
```

---

#### Fund Account

Fund an existing account via Friendbot (testnet only). Generate the keypair locally first — see
[Generating a keypair](#generating-a-keypair). Friendbot only ever needed the public key.

```http
POST /api/v1/accounts/fund
```

**Headers:**

```
X-API-Key: your-api-key
Content-Type: application/json
```

**Request Body:**

```json
{
  "publicKey": "GBXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX"
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| publicKey | string | Yes | Public key of the account to fund |

**Response:**

```json
{
  "success": true,
  "data": {
    "publicKey": "GBXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX",
    "funded": true,
    "network": "testnet"
  }
}
```

Re-funding an account that already exists returns `ACCOUNT_ALREADY_FUNDED`.

---

#### Get Balance

Get the balance of a Stellar account.

```http
GET /api/v1/accounts/:publicKey/balance
```

**Headers:**

```
X-API-Key: your-api-key
```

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
        "assetType": "native",
        "balance": "10000.0000000"
      }
    ],
    "network": "testnet"
  }
}
```

---

#### Build Payment Transaction

Build an **unsigned** payment transaction for XLM or a custom asset. Sign the returned `xdr`
locally, then submit it via [Submit Transaction](#submit-transaction).

```http
POST /api/v1/transactions/payment/build
```

**Headers:**

```
X-API-Key: your-api-key
Content-Type: application/json
```

**Request Body (XLM payment):**

```json
{
  "sourcePublicKey": "GBXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX",
  "destinationPublicKey": "GBYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYY",
  "amount": "10.5",
  "memo": "Payment for services"
}
```

**Request Body (custom asset payment):**

```json
{
  "sourcePublicKey": "GBXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX",
  "destinationPublicKey": "GBYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYY",
  "amount": "100",
  "assetCode": "USDC",
  "assetIssuer": "GBZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZ",
  "memo": "USDC payment"
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| sourcePublicKey | string | Yes | **Public** key of the sender. No secret key is accepted. |
| destinationPublicKey | string | Yes | Public key of the recipient |
| amount | string | Yes | Positive amount, max 7 decimal places |
| assetCode | string | No | Asset code (omit for native XLM) |
| assetIssuer | string | No | Asset issuer (required if `assetCode` is provided) |
| memo | string | No | Text memo, max **28 bytes** when UTF-8 encoded |

**Response:**

```json
{
  "success": true,
  "data": {
    "xdr": "AAAAAgAAAAA...",
    "networkPassphrase": "Test SDF Network ; September 2015",
    "network": "testnet",
    "sourceAccount": "GBXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX",
    "sequence": "123456789",
    "fee": "100",
    "validUntil": "2026-07-29T21:35:00.000Z",
    "operations": [
      {
        "type": "payment",
        "destination": "GBYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYY",
        "amount": "10.5",
        "asset": "native"
      }
    ]
  }
}
```

`fee` is in stroops. `operations` lets you verify what you are about to sign without decoding the
XDR yourself.

**Example — build, sign, submit:**

```bash
BUILD=$(curl -s -X POST "$BASE_URL/transactions/payment/build" \
  -H "X-API-Key: $API_KEY" -H 'Content-Type: application/json' \
  -d '{"sourcePublicKey":"'"$SOURCE_PUBLIC"'","destinationPublicKey":"'"$DEST_PUBLIC"'","amount":"10.5"}')

# Sign locally — the secret key never touches the API.
SIGNED=$(node -e '
  const { Keypair, TransactionBuilder } = require("@stellar/stellar-sdk");
  const { xdr, networkPassphrase } = JSON.parse(process.argv[1]).data;
  const tx = TransactionBuilder.fromXDR(xdr, networkPassphrase);
  tx.sign(Keypair.fromSecret(process.env.STELLAR_SECRET_KEY));
  console.log(tx.toXDR());
' "$BUILD")

curl -s -X POST "$BASE_URL/transactions/submit" \
  -H "X-API-Key: $API_KEY" -H 'Content-Type: application/json' \
  -d "{\"xdr\": \"$SIGNED\"}"
```

---

#### Build Trustline Transaction

Build an **unsigned** `changeTrust` transaction. A trustline is required before an account can
receive a custom asset. Passing `"limit": "0"` **removes** the trustline; removal requires a zero
balance, which is checked at build time.

```http
POST /api/v1/transactions/trustline/build
```

**Headers:**

```
X-API-Key: your-api-key
Content-Type: application/json
```

**Request Body:**

```json
{
  "publicKey": "GBXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX",
  "assetCode": "USDC",
  "assetIssuer": "GBZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZ",
  "limit": "1000000"
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| publicKey | string | Yes | **Public** key of the account. No secret key is accepted. |
| assetCode | string | Yes | Asset code (1-12 alphanumeric characters) |
| assetIssuer | string | Yes | Public key of the asset issuer |
| limit | string | No | Maximum amount to trust. Omit for the maximum; `"0"` removes the trustline. |

**Response:**

```json
{
  "success": true,
  "data": {
    "xdr": "AAAAAgAAAAA...",
    "networkPassphrase": "Test SDF Network ; September 2015",
    "network": "testnet",
    "sourceAccount": "GBXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX",
    "sequence": "123456790",
    "fee": "100",
    "validUntil": "2026-07-29T21:35:00.000Z",
    "operations": [
      {
        "type": "changeTrust",
        "asset": "USDC:GBZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZ",
        "limit": "1000000"
      }
    ]
  }
}
```

---

#### Submit Transaction

Submit a transaction you have signed locally.

```http
POST /api/v1/transactions/submit
```

**Headers:**

```
X-API-Key: your-api-key
Content-Type: application/json
```

**Request Body:**

```json
{
  "xdr": "AAAAAgAAAAA...signed envelope..."
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| xdr | string | Yes | Base64 transaction envelope with at least one signature |

**Response:**

```json
{
  "success": true,
  "data": {
    "transactionHash": "abc123...",
    "sourceAccount": "GBXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX",
    "ledger": 12345678,
    "fee": "0.00001",
    "successful": true,
    "createdAt": "2026-07-29T21:30:00Z",
    "operations": [
      {
        "type": "payment",
        "destination": "GBYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYY",
        "amount": "10.5",
        "asset": "native"
      }
    ]
  }
}
```

`fee` here is the fee actually charged, in XLM.

---

#### Get Trustlines

Get all trustlines for an account.

```http
GET /api/v1/accounts/:publicKey/trustlines
```

**Headers:**

```
X-API-Key: your-api-key
```

**Parameters:**

- `publicKey` (path) - The Stellar public key

**Response:**

```json
{
  "success": true,
  "data": {
    "publicKey": "GBXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX",
    "trustlines": [
      {
        "assetCode": "USDC",
        "assetIssuer": "GBZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZ",
        "balance": "50.0000000",
        "limit": "1000000.0000000",
        "isAuthorized": true,
        "lastModifiedLedger": 12345678
      }
    ],
    "network": "testnet"
  }
}
```

---

#### Get Transaction

Get details of a specific transaction.

```http
GET /api/v1/transactions/:hash
```

**Headers:**

```
X-API-Key: your-api-key
```

**Parameters:**

- `hash` (path) - The transaction hash: 64 lowercase hex characters

**Response:**

```json
{
  "success": true,
  "data": {
    "hash": "abc123...",
    "ledger": 12345678,
    "sourceAccount": "GBXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX",
    "fee": "0.00001",
    "operationCount": 1,
    "memo": "Payment for services",
    "memoType": "text",
    "successful": true,
    "createdAt": "2026-07-29T21:30:00Z",
    "operations": [
      {
        "type": "payment",
        "from": "GBXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX",
        "to": "GBYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYY",
        "amount": "10.5",
        "assetType": "native"
      }
    ]
  }
}
```

---

#### Get Transaction History

Get transaction history for an account.

```http
GET /api/v1/accounts/:publicKey/transactions
```

**Headers:**

```
X-API-Key: your-api-key
```

**Parameters:**

- `publicKey` (path) - The Stellar public key
- `limit` (query, optional) - Number of transactions (default: 10, max: 100)
- `order` (query, optional) - Sort order: `asc` or `desc` (default: `desc`)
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
        "fee": "0.00001",
        "successful": true,
        "createdAt": "2026-07-29T21:30:00Z",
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

### Error Responses

All errors follow this format:

```json
{
  "success": false,
  "error": {
    "code": "ERROR_CODE",
    "message": "Human-readable error message",
    "details": {}
  }
}
```

`details` is filtered by an allowlist before it leaves the server: only validation `errors`, Horizon
`resultCodes`, and `field` are returned. Everything else is logged server-side but withheld, so raw
upstream payloads and account state cannot leak to clients.

#### Error Codes

| Code | HTTP Status | Description |
|------|-------------|-------------|
| `INVALID_API_KEY` | 401 | Invalid or missing API key |
| `RATE_LIMIT_EXCEEDED` | 429 | Too many requests in the rate limit window |
| `VALIDATION_ERROR` | 400 | Request validation failed |
| `INVALID_PUBLIC_KEY` | 400 | Invalid Stellar public key format |
| `ACCOUNT_NOT_FOUND` | 404 | Account does not exist on the network |
| `ACCOUNT_ALREADY_FUNDED` | 400 | Account already exists; Friendbot will not re-fund it |
| `FRIENDBOT_ERROR` | 400 | Failed to fund account via Friendbot |
| `INVALID_XDR` | 400 | Transaction XDR could not be decoded for this network |
| `UNSIGNED_TRANSACTION` | 400 | Envelope has no signatures; sign it locally first |
| `UNSUPPORTED_OPERATION` | 400 | Fee bump, or an operation other than `payment`/`changeTrust` |
| `STALE_SEQUENCE_NUMBER` | 400 | Sequence number is stale; rebuild, re-sign, resubmit |
| `TRANSACTION_FAILED` | 400 | Submission rejected by the network (expired, bad signature, …) |
| `INSUFFICIENT_BALANCE` | 400 | Source account has insufficient balance |
| `DESTINATION_NO_TRUSTLINE` | 400 | Destination has no trustline for the asset |
| `INVALID_TRANSACTION_HASH` | 400 | Hash is not a 64-character lowercase hex SHA-256 |
| `TRANSACTION_NOT_FOUND` | 404 | Transaction not found |
| `INVALID_ASSET_CODE` | 400 | Asset code format is invalid |
| `INVALID_ASSET_ISSUER` | 400 | Asset issuer public key is invalid |
| `TRUSTLINE_NOT_FOUND` | 404 | Trustline does not exist |
| `TRUSTLINE_BALANCE_NOT_ZERO` | 400 | Cannot remove a trustline with a non-zero balance |
| `NOT_FOUND` | 404 | Unknown route |
| `NETWORK_ERROR` | 503 | Unable to connect to the Stellar network |
| `INTERNAL_ERROR` | 500 | Internal server error |

---

## Project Structure

```
stellar-wallet-system/
├── src/
│   ├── config/           # Configuration and validation
│   ├── controllers/      # Request handlers
│   ├── middleware/       # Auth, validation, error handling
│   ├── routes/           # API route definitions
│   ├── services/         # Stellar and logging services
│   ├── types/            # TypeScript type definitions
│   ├── utils/            # Errors and helpers
│   ├── app.ts            # Express app setup
│   └── server.ts         # Server entry point
├── tests/
│   ├── unit/             # Unit tests
│   ├── integration/      # Integration tests (live tests opt-in)
│   └── setup.ts          # Test environment
├── scripts/
│   ├── generate-keypair.mjs  # Local keypair generation
│   └── e2e-trustline.mjs     # End-to-end testnet walkthrough
├── plans/                # Architecture documentation
├── .env.example          # Environment template
├── package.json
├── tsconfig.json
└── README.MD
```

## Security

- **No key custody.** No endpoint accepts or returns a Stellar secret key. The server builds
  unsigned transactions and relays signed ones; signing happens on the client.
- **API key.** Mandatory, minimum 32 characters, no default. Compared in constant time against a
  SHA-256 digest so neither content nor length leaks through response timing. Generate one with
  `openssl rand -hex 32`.
- **CORS off by default.** Opt specific origins in via `CORS_ORIGINS`.
- **Rate limiting** is enabled by default (100 requests/minute/IP) because the entire API sits
  behind one static secret.
- **Error details are allowlisted** so upstream payloads and account state are not echoed to
  clients.
- **Submit is not an open relay:** unsigned, undecodable, fee-bump and non-allowlisted operations
  are rejected before reaching Horizon.
- **HTTPS.** Deploy behind TLS. The API key is a bearer credential in a header.
- **Testnet scope.** See [SECURITY.md](SECURITY.md) before pointing this at mainnet.

## Testnet Notes

- The Stellar testnet resets periodically, which clears test accounts and their history
- Friendbot is rate-limited and occasionally unavailable; there is no retry logic, so a failed
  funding call should be retried by the caller
- All amounts are in XLM with 7 decimal precision
- The base transaction fee is 100 stroops (0.00001 XLM) per operation
- Built transactions expire after `STELLAR_TX_TIMEOUT_SECONDS` (default 300s)

## License

[MIT](LICENSE)
