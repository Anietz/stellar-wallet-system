# Security Policy

## Scope

This project is a **Stellar testnet** API. It is intended for development, learning, and
integration testing. It has not been audited, and it is not hardened for custody of real value.

## Reporting a vulnerability

Please report security issues privately rather than opening a public issue.

- Open a [GitHub security advisory](https://github.com/Anietz/stellar-wallet-system/security/advisories/new)
  on this repository, or
- Email the maintainer at <anietzreuben@gmail.com>.

Please include the affected endpoint or file, the steps to reproduce, and the impact you believe it
has. You can expect an acknowledgement within about a week. This is a personal project without a
paid bounty program.

Please do not test against anyone else's deployment of this code without their permission.

## Design decisions relevant to security

- **The server never handles secret keys.** No endpoint accepts, generates, or returns a Stellar
  secret key. Write operations are `build → sign locally → submit`: the API returns unsigned
  transaction XDR, the client signs it, and `POST /api/v1/transactions/submit` relays the signed
  envelope. A compromise of this server cannot move funds, because it holds no signing material.
- **`/transactions/submit` is not an open relay.** It rejects undecodable XDR, envelopes with no
  signatures, fee-bump transactions, and any transaction containing an operation other than
  `payment` or `changeTrust`.
- **The API key is mandatory.** There is no default value and no fallback. Startup fails if
  `API_KEY` is unset or shorter than 32 characters. It is compared in constant time against a
  SHA-256 digest, so neither its content nor its length leaks through response timing.
- **CORS is disabled by default.** The API authenticates with a static shared secret that a browser
  cannot hold safely, so no browser origin is allowed unless you explicitly set `CORS_ORIGINS`.
- **Error details are filtered by allowlist** before leaving the server, so raw upstream payloads
  and account state are logged but not returned to clients.
- **Rate limiting is on by default** (100 requests per minute per IP) because the whole API sits
  behind a single static credential.

## Before pointing this at mainnet

The build-sign-submit design means this server never holds keys, which removes the single largest
risk of running it against real value. The remaining gaps are on the operator, not the key material:

1. **Authentication.** A single static shared API key has no per-client identity, no rotation, no
   revocation, and no audit trail. Replace it with per-client credentials or mTLS.
2. **Authorization.** Any holder of the API key can build a transaction for *any* account and
   relay any signed `payment`/`changeTrust` envelope. There is no per-account or per-amount policy.
3. **Transport.** Terminate TLS in front of the service. The API key is a bearer credential sent in
   a plaintext header.
4. **Rate limiting is per-process and in-memory.** It does not survive a restart and does not
   coordinate across replicas. Use a shared store or an upstream limiter.
5. **Fees are fixed at the network base fee.** During congestion, transactions will fail rather
   than adapt. Add dynamic fee handling before relying on timely inclusion.
6. **Client-side key handling is out of scope here.** The safety of this design depends on how your
   client stores and uses secret keys — that needs its own review.
7. **Set `STELLAR_NETWORK` and `STELLAR_HORIZON_URL` deliberately.** Startup cross-checks them
   against each other, but the defaults are testnet.

## Supported versions

Only the latest release on `main` receives security fixes.
