import { Keypair } from '@stellar/stellar-sdk';
import {
    isValidPublicKey,
    isValidSecretKey,
    isValidAssetCode,
    formatAmount,
    isValidAmount,
    stroopsToXlm,
    xlmToStroops,
} from '../../src/utils/helpers';

// Real keys, generated offline. A hand-written 'GBXXX...' string is the right
// length but fails the StrKey checksum, so it cannot prove the valid case.
const keypair = Keypair.random();
const VALID_PUBLIC_KEY = keypair.publicKey();
const VALID_SECRET_KEY = keypair.secret();

describe('Helper Utilities', () => {
    describe('isValidPublicKey', () => {
        it('should return true for a valid public key', () => {
            expect(isValidPublicKey(VALID_PUBLIC_KEY)).toBe(true);
        });

        it('should return false for invalid public key', () => {
            expect(isValidPublicKey('')).toBe(false);
            expect(isValidPublicKey('invalid')).toBe(false);
            expect(isValidPublicKey('SBXXXXXX')).toBe(false); // Secret key prefix
            // Correct length and prefix, but the checksum does not verify.
            expect(
                isValidPublicKey('GBXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX')
            ).toBe(false);
            // A valid secret key is not a valid public key.
            expect(isValidPublicKey(VALID_SECRET_KEY)).toBe(false);
        });
    });

    describe('isValidSecretKey', () => {
        it('should return true for a valid secret key', () => {
            expect(isValidSecretKey(VALID_SECRET_KEY)).toBe(true);
        });

        it('should return false for invalid secret key', () => {
            expect(isValidSecretKey('')).toBe(false);
            expect(isValidSecretKey('invalid')).toBe(false);
            expect(isValidSecretKey('GBXXXXXX')).toBe(false); // Public key prefix
            // A valid public key is not a valid secret key.
            expect(isValidSecretKey(VALID_PUBLIC_KEY)).toBe(false);
        });
    });

    describe('isValidAssetCode', () => {
        it('should accept 1-12 alphanumeric codes', () => {
            expect(isValidAssetCode('USDC')).toBe(true);
            expect(isValidAssetCode('A')).toBe(true);
            expect(isValidAssetCode('ABCDEFGHIJKL')).toBe(true);
        });

        it('should reject empty, over-long, and non-alphanumeric codes', () => {
            expect(isValidAssetCode('')).toBe(false);
            expect(isValidAssetCode('ABCDEFGHIJKLM')).toBe(false);
            expect(isValidAssetCode('US DC')).toBe(false);
            expect(isValidAssetCode('USD-C')).toBe(false);
        });
    });

    describe('formatAmount', () => {
        it('should format amounts correctly', () => {
            expect(formatAmount('10.0000000')).toBe('10');
            expect(formatAmount('10.5000000')).toBe('10.5');
            expect(formatAmount('10.1234567')).toBe('10.1234567');
        });
    });

    describe('isValidAmount', () => {
        it('should return true for valid amounts', () => {
            expect(isValidAmount('10')).toBe(true);
            expect(isValidAmount('10.5')).toBe(true);
            expect(isValidAmount('0.0000001')).toBe(true);
        });

        it('should return false for invalid amounts', () => {
            expect(isValidAmount('')).toBe(false);
            expect(isValidAmount('abc')).toBe(false);
            expect(isValidAmount('-10')).toBe(false);
            expect(isValidAmount('0')).toBe(false);
        });
    });

    describe('stroopsToXlm', () => {
        it('should convert stroops to XLM correctly', () => {
            expect(stroopsToXlm(10000000)).toBe('1.0000000');
            expect(stroopsToXlm('10000000')).toBe('1.0000000');
            expect(stroopsToXlm(100)).toBe('0.0000100');
        });
    });

    describe('xlmToStroops', () => {
        it('should convert XLM to stroops correctly', () => {
            expect(xlmToStroops(1)).toBe(10000000);
            expect(xlmToStroops('1')).toBe(10000000);
            expect(xlmToStroops(0.0000001)).toBe(1);
        });
    });
});
