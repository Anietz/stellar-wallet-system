#!/usr/bin/env node
/**
 * Generate a Stellar keypair locally.
 *
 * The API deliberately has no keypair endpoint: a secret key should never travel
 * over a network or be minted by a server you do not control. Run this instead.
 *
 *   node scripts/generate-keypair.mjs
 *
 * Fund the resulting account on testnet with:
 *
 *   curl -X POST http://localhost:3000/api/v1/accounts/fund \
 *     -H "X-API-Key: $API_KEY" -H 'Content-Type: application/json' \
 *     -d '{"publicKey":"<public key>"}'
 */
import { Keypair } from '@stellar/stellar-sdk';

const keypair = Keypair.random();

console.log('Public key (safe to share):');
console.log(`  ${keypair.publicKey()}`);
console.log();
console.log('Secret key (KEEP PRIVATE — never send this to any server):');
console.log(`  ${keypair.secret()}`);
console.log();
console.log('Store the secret key in a password manager or your own secrets store.');
console.log('Anyone who has it controls the account.');
