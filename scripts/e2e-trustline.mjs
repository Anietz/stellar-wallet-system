#!/usr/bin/env node
/**
 * End-to-end walkthrough of the custom-asset lifecycle against Stellar testnet.
 *
 * Exercises the full build -> sign locally -> submit flow:
 *   1. generate an issuer and a receiver keypair locally
 *   2. fund both via Friendbot
 *   3. build a trustline for the receiver, sign it as the receiver, submit
 *   4. build a custom-asset payment from the issuer, sign it as the issuer, submit
 *   5. read the receiver's balance back
 *
 * This replaces the old shell script, which could not work under this design:
 * bash cannot sign XDR, and the flow now requires local signing.
 *
 * Usage — the server must already be running:
 *
 *   export API_KEY=...            # same key the server was started with
 *   npm run e2e
 *
 * Optional: BASE_URL (default http://localhost:3000/api/v1)
 *
 * Secret keys stay in memory. Nothing here prints one.
 */
import { Keypair, TransactionBuilder } from '@stellar/stellar-sdk';

const API_KEY = process.env.API_KEY;
const BASE_URL = process.env.BASE_URL || 'http://localhost:3000/api/v1';
const ASSET_CODE = process.env.ASSET_CODE || 'MYTOKEN';

if (!API_KEY) {
    console.error('API_KEY is not set. Export the same key the server is using:');
    console.error("  export API_KEY=$(grep '^API_KEY=' .env | cut -d= -f2-)");
    process.exit(1);
}

let step = 0;

function heading(title) {
    step += 1;
    console.log(`\n=== Step ${step}: ${title} ===`);
}

async function api(method, path, body) {
    const response = await fetch(`${BASE_URL}${path}`, {
        method,
        headers: {
            'X-API-Key': API_KEY,
            ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
    });

    const payload = await response.json().catch(() => null);

    if (!response.ok || !payload?.success) {
        const detail = payload?.error
            ? `${payload.error.code}: ${payload.error.message}`
            : `HTTP ${response.status}`;
        throw new Error(`${method} ${path} failed — ${detail}`);
    }

    return payload.data;
}

/**
 * Sign a built transaction locally and submit the signed envelope. The secret
 * key never leaves this process.
 */
async function signAndSubmit(built, signer) {
    const transaction = TransactionBuilder.fromXDR(built.xdr, built.networkPassphrase);

    // Verify what we are about to sign rather than trusting the server blindly.
    if (transaction.source !== signer.publicKey()) {
        throw new Error(
            `Built transaction source ${transaction.source} does not match the signing key`
        );
    }

    transaction.sign(signer);

    return api('POST', '/transactions/submit', { xdr: transaction.toXDR() });
}

async function main() {
    const health = await api('GET', '/health');
    console.log(`Server is ${health.status} at ${BASE_URL}`);

    heading('Generate keypairs locally');
    const issuer = Keypair.random();
    const receiver = Keypair.random();
    console.log(`Issuer:   ${issuer.publicKey()}`);
    console.log(`Receiver: ${receiver.publicKey()}`);
    console.log('(secret keys stay in this process and are never printed or sent)');

    heading('Fund both accounts via Friendbot');
    for (const [label, keypair] of [['issuer', issuer], ['receiver', receiver]]) {
        const funded = await api('POST', '/accounts/fund', { publicKey: keypair.publicKey() });
        console.log(`Funded ${label} on ${funded.network}`);
    }

    heading(`Build a ${ASSET_CODE} trustline for the receiver`);
    const trustlineBuild = await api('POST', '/transactions/trustline/build', {
        publicKey: receiver.publicKey(),
        assetCode: ASSET_CODE,
        assetIssuer: issuer.publicKey(),
        limit: '1000000',
    });
    console.log(`Unsigned XDR received (${trustlineBuild.xdr.length} chars)`);
    console.log(`Operations: ${JSON.stringify(trustlineBuild.operations)}`);
    console.log(`Valid until: ${trustlineBuild.validUntil}`);

    heading('Sign the trustline as the receiver and submit');
    const trustlineResult = await signAndSubmit(trustlineBuild, receiver);
    console.log(`Trustline created in ledger ${trustlineResult.ledger}`);
    console.log(`Transaction hash: ${trustlineResult.transactionHash}`);

    heading('Verify the trustline exists');
    const trustlines = await api('GET', `/accounts/${receiver.publicKey()}/trustlines`);
    const found = trustlines.trustlines.find(
        (t) => t.assetCode === ASSET_CODE && t.assetIssuer === issuer.publicKey()
    );
    if (!found) {
        throw new Error(`Trustline for ${ASSET_CODE} not found after submission`);
    }
    console.log(`Found trustline: limit ${found.limit}, balance ${found.balance}`);

    heading(`Build a payment of 100 ${ASSET_CODE} from issuer to receiver`);
    const paymentBuild = await api('POST', '/transactions/payment/build', {
        sourcePublicKey: issuer.publicKey(),
        destinationPublicKey: receiver.publicKey(),
        amount: '100',
        assetCode: ASSET_CODE,
        assetIssuer: issuer.publicKey(),
        memo: 'e2e token transfer',
    });
    console.log(`Operations: ${JSON.stringify(paymentBuild.operations)}`);

    heading('Sign the payment as the issuer and submit');
    const paymentResult = await signAndSubmit(paymentBuild, issuer);
    console.log(`Payment succeeded in ledger ${paymentResult.ledger}`);
    console.log(`Transaction hash: ${paymentResult.transactionHash}`);

    heading('Read the receiver balance back');
    const balance = await api('GET', `/accounts/${receiver.publicKey()}/balance`);
    for (const line of balance.balances) {
        const label = line.assetType === 'native' ? 'XLM' : `${line.assetCode}`;
        console.log(`  ${label}: ${line.balance}`);
    }

    const tokenBalance = balance.balances.find((b) => b.assetCode === ASSET_CODE);
    if (!tokenBalance || parseFloat(tokenBalance.balance) !== 100) {
        throw new Error(
            `Expected a ${ASSET_CODE} balance of 100, got ${tokenBalance?.balance ?? 'none'}`
        );
    }

    heading('Read the transaction back by hash');
    const details = await api('GET', `/transactions/${paymentResult.transactionHash}`);
    console.log(`Ledger ${details.ledger}, ${details.operationCount} operation(s), memo "${details.memo}"`);

    console.log('\n=== End-to-end flow completed successfully ===');
    console.log('No secret key was sent to the API at any point.');
}

main().catch((error) => {
    console.error(`\nFAILED: ${error.message}`);
    process.exit(1);
});
