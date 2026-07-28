import request from 'supertest';
import { Application } from 'express';
import {
    Account,
    Asset,
    Keypair,
    Networks,
    Operation,
    TransactionBuilder,
} from '@stellar/stellar-sdk';
import { createApp } from '../../src/app';

/**
 * Tests that reach the live Stellar testnet are opt-in: run them with
 * `npm run test:network`. The default suite is hermetic so CI does not depend on
 * Horizon or Friendbot uptime.
 */
const describeLive = process.env.RUN_LIVE_TESTS ? describe : describe.skip;

describe('API Integration Tests', () => {
    let app: Application;
    const API_KEY = process.env.API_KEY as string;

    beforeAll(() => {
        app = createApp();
    });

    describe('Health Check', () => {
        it('should return healthy status without authentication', async () => {
            const response = await request(app)
                .get('/api/v1/health')
                .expect(200);

            expect(response.body.success).toBe(true);
            expect(response.body.data.status).toBe('healthy');
        });
    });

    describe('Authentication', () => {
        it('should reject requests without API key', async () => {
            const response = await request(app)
                .post('/api/v1/accounts/fund')
                .expect(401);

            expect(response.body.success).toBe(false);
            expect(response.body.error.code).toBe('INVALID_API_KEY');
        });

        it('should reject requests with invalid API key', async () => {
            const response = await request(app)
                .post('/api/v1/accounts/fund')
                .set('X-API-Key', 'wrong-key')
                .expect(401);

            expect(response.body.success).toBe(false);
            expect(response.body.error.code).toBe('INVALID_API_KEY');
        });

        it('should reject an API key that shares a prefix with the real one', async () => {
            const response = await request(app)
                .post('/api/v1/accounts/fund')
                .set('X-API-Key', API_KEY.slice(0, -1))
                .expect(401);

            expect(response.body.error.code).toBe('INVALID_API_KEY');
        });
    });

    describe('Validation', () => {
        // This is the regression test for the async-throw bug: an invalid body
        // previously produced an unhandled rejection that killed the process
        // instead of a 400 response.
        it('should return 400 for an empty payment build request', async () => {
            const response = await request(app)
                .post('/api/v1/transactions/payment/build')
                .set('X-API-Key', API_KEY)
                .send({})
                .expect(400);

            expect(response.body.success).toBe(false);
            expect(response.body.error.code).toBe('VALIDATION_ERROR');
            expect(response.body.error.details.errors.length).toBeGreaterThan(0);
        });

        it('should keep serving requests after a validation failure', async () => {
            await request(app)
                .post('/api/v1/transactions/payment/build')
                .set('X-API-Key', API_KEY)
                .send({})
                .expect(400);

            await request(app).get('/api/v1/health').expect(200);
        });

        it('should reject a malformed transaction hash without calling Horizon', async () => {
            const response = await request(app)
                .get('/api/v1/transactions/abc123def456')
                .set('X-API-Key', API_KEY)
                .expect(400);

            expect(response.body.error.code).toBe('VALIDATION_ERROR');
        });

        it('should reject an over-long memo measured in bytes', async () => {
            const response = await request(app)
                .post('/api/v1/transactions/payment/build')
                .set('X-API-Key', API_KEY)
                .send({
                    sourcePublicKey: Keypair.random().publicKey(),
                    destinationPublicKey: Keypair.random().publicKey(),
                    amount: '1',
                    // 20 two-byte characters = 40 bytes: under the 28-character
                    // count but over the real 28-byte limit.
                    memo: 'é'.repeat(20),
                })
                .expect(400);

            expect(response.body.error.code).toBe('VALIDATION_ERROR');
        });

        it('should reject an asset code without an issuer', async () => {
            const response = await request(app)
                .post('/api/v1/transactions/payment/build')
                .set('X-API-Key', API_KEY)
                .send({
                    sourcePublicKey: Keypair.random().publicKey(),
                    destinationPublicKey: Keypair.random().publicKey(),
                    amount: '1',
                    assetCode: 'USDC',
                })
                .expect(400);

            expect(response.body.error.code).toBe('VALIDATION_ERROR');
        });

        it('should reject a non-numeric amount', async () => {
            const response = await request(app)
                .post('/api/v1/transactions/payment/build')
                .set('X-API-Key', API_KEY)
                .send({
                    sourcePublicKey: Keypair.random().publicKey(),
                    destinationPublicKey: Keypair.random().publicKey(),
                    amount: 'not-a-number',
                })
                .expect(400);

            expect(response.body.error.code).toBe('VALIDATION_ERROR');
        });
    });

    describe('Submit endpoint hardening', () => {
        it('should reject malformed XDR with a 400, not a 500', async () => {
            const response = await request(app)
                .post('/api/v1/transactions/submit')
                .set('X-API-Key', API_KEY)
                .send({ xdr: 'this-is-not-valid-xdr' })
                .expect(400);

            expect(response.body.error.code).toBe('INVALID_XDR');
        });

        it('should reject an unsigned transaction envelope', async () => {
            // Build a valid but unsigned envelope entirely offline.
            const source = Keypair.random();
            const account = new Account(source.publicKey(), '1');

            const tx = new TransactionBuilder(account, {
                fee: '100',
                networkPassphrase: Networks.TESTNET,
            })
                .addOperation(
                    Operation.payment({
                        destination: Keypair.random().publicKey(),
                        asset: Asset.native(),
                        amount: '1',
                    })
                )
                .setTimeout(300)
                .build();

            const response = await request(app)
                .post('/api/v1/transactions/submit')
                .set('X-API-Key', API_KEY)
                .send({ xdr: tx.toXDR() })
                .expect(400);

            expect(response.body.error.code).toBe('UNSIGNED_TRANSACTION');
        });

        it('should reject a signed transaction containing an unsupported operation', async () => {
            const source = Keypair.random();
            const account = new Account(source.publicKey(), '1');

            const tx = new TransactionBuilder(account, {
                fee: '100',
                networkPassphrase: Networks.TESTNET,
            })
                .addOperation(Operation.setOptions({ homeDomain: 'example.com' }))
                .setTimeout(300)
                .build();

            tx.sign(source);

            const response = await request(app)
                .post('/api/v1/transactions/submit')
                .set('X-API-Key', API_KEY)
                .send({ xdr: tx.toXDR() })
                .expect(400);

            expect(response.body.error.code).toBe('UNSUPPORTED_OPERATION');
        });
    });

    describe('Secret key surface', () => {
        it('should not expose a keypair generation endpoint', async () => {
            await request(app)
                .post('/api/v1/accounts/keypair')
                .set('X-API-Key', API_KEY)
                .expect(404);
        });

        it('should not expose the old signing payment endpoint', async () => {
            await request(app)
                .post('/api/v1/transactions/send')
                .set('X-API-Key', API_KEY)
                .send({})
                .expect(404);
        });

        it('should not expose the old trustline write endpoints', async () => {
            await request(app)
                .post('/api/v1/assets/trust')
                .set('X-API-Key', API_KEY)
                .send({})
                .expect(404);
        });
    });

    describe('404 Handler', () => {
        it('should return 404 for unknown routes', async () => {
            const response = await request(app)
                .get('/api/v1/unknown-route')
                .set('X-API-Key', API_KEY)
                .expect(404);

            expect(response.body.success).toBe(false);
            expect(response.body.error.code).toBe('NOT_FOUND');
        });
    });

    describeLive('Live network', () => {
        it('should fund a freshly generated account via Friendbot', async () => {
            const publicKey = Keypair.random().publicKey();

            const response = await request(app)
                .post('/api/v1/accounts/fund')
                .set('X-API-Key', API_KEY)
                .send({ publicKey })
                .expect(200);

            expect(response.body.success).toBe(true);
            expect(response.body.data.publicKey).toBe(publicKey);
            expect(response.body.data.funded).toBe(true);
            // The server must never hand back a secret.
            expect(response.body.data.secretKey).toBeUndefined();
        }, 30000);

        it('should return 404 for an unfunded account balance', async () => {
            // A freshly generated key has no account on the network. A hardcoded
            // key would be unreliable: anyone can fund it, and testnet resets.
            const unfundedKey = Keypair.random().publicKey();

            const response = await request(app)
                .get(`/api/v1/accounts/${unfundedKey}/balance`)
                .set('X-API-Key', API_KEY)
                .expect(404);

            expect(response.body.success).toBe(false);
            expect(response.body.error.code).toBe('ACCOUNT_NOT_FOUND');
        }, 30000);

        it('should return 404 for a well-formed but non-existent transaction hash', async () => {
            const absentHash = '0'.repeat(64);

            const response = await request(app)
                .get(`/api/v1/transactions/${absentHash}`)
                .set('X-API-Key', API_KEY)
                .expect(404);

            expect(response.body.success).toBe(false);
            expect(response.body.error.code).toBe('TRANSACTION_NOT_FOUND');
        }, 30000);

        // Regression test: the SDK's TransactionRecord renames Horizon's numeric
        // `ledger` to `ledger_attr` and rebinds `ledger` to a link-following
        // function, which JSON.stringify drops. Both read paths silently returned
        // no ledger until this was mapped explicitly.
        it('should return a numeric ledger for a real transaction', async () => {
            const source = Keypair.random();
            const destination = Keypair.random();

            for (const keypair of [source, destination]) {
                await request(app)
                    .post('/api/v1/accounts/fund')
                    .set('X-API-Key', API_KEY)
                    .send({ publicKey: keypair.publicKey() })
                    .expect(200);
            }

            const build = await request(app)
                .post('/api/v1/transactions/payment/build')
                .set('X-API-Key', API_KEY)
                .send({
                    sourcePublicKey: source.publicKey(),
                    destinationPublicKey: destination.publicKey(),
                    amount: '1',
                })
                .expect(200);

            const transaction = TransactionBuilder.fromXDR(
                build.body.data.xdr,
                build.body.data.networkPassphrase
            );
            transaction.sign(source);

            const submitted = await request(app)
                .post('/api/v1/transactions/submit')
                .set('X-API-Key', API_KEY)
                .send({ xdr: transaction.toXDR() })
                .expect(200);

            const hash = submitted.body.data.transactionHash;
            expect(typeof submitted.body.data.ledger).toBe('number');
            expect(submitted.body.data.ledger).toBeGreaterThan(0);

            const details = await request(app)
                .get(`/api/v1/transactions/${hash}`)
                .set('X-API-Key', API_KEY)
                .expect(200);

            expect(typeof details.body.data.ledger).toBe('number');
            expect(details.body.data.ledger).toBe(submitted.body.data.ledger);

            const history = await request(app)
                .get(`/api/v1/accounts/${source.publicKey()}/transactions`)
                .set('X-API-Key', API_KEY)
                .expect(200);

            const record = history.body.data.transactions.find(
                (t: { hash: string }) => t.hash === hash
            );
            expect(record).toBeDefined();
            expect(typeof record.ledger).toBe('number');
            expect(record.ledger).toBe(submitted.body.data.ledger);
        }, 90000);

        it('should build a signable payment transaction for a funded account', async () => {
            const source = Keypair.random();

            await request(app)
                .post('/api/v1/accounts/fund')
                .set('X-API-Key', API_KEY)
                .send({ publicKey: source.publicKey() })
                .expect(200);

            const response = await request(app)
                .post('/api/v1/transactions/payment/build')
                .set('X-API-Key', API_KEY)
                .send({
                    sourcePublicKey: source.publicKey(),
                    destinationPublicKey: Keypair.random().publicKey(),
                    amount: '1.5',
                })
                .expect(200);

            const { xdr, networkPassphrase, sourceAccount } = response.body.data;
            expect(sourceAccount).toBe(source.publicKey());
            expect(networkPassphrase).toBe(Networks.TESTNET);

            // The returned XDR must be a decodable, unsigned envelope the client
            // can sign locally.
            const rehydrated = TransactionBuilder.fromXDR(xdr, networkPassphrase);
            expect(rehydrated.signatures.length).toBe(0);
        }, 60000);
    });
});
