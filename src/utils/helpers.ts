import { StrKey } from '@stellar/stellar-sdk';

/**
 * Validates if a string is a valid Stellar public key
 */
export function isValidPublicKey(publicKey: string): boolean {
    try {
        return StrKey.isValidEd25519PublicKey(publicKey);
    } catch {
        return false;
    }
}

/**
 * Validates if a string is a valid Stellar secret key
 */
export function isValidSecretKey(secretKey: string): boolean {
    try {
        return StrKey.isValidEd25519SecretSeed(secretKey);
    } catch {
        return false;
    }
}

/**
 * Formats a Stellar amount (removes trailing zeros)
 */
export function formatAmount(amount: string): string {
    const num = parseFloat(amount);
    return num.toFixed(7).replace(/\.?0+$/, '');
}

/**
 * Validates if a string is a valid amount (positive number)
 */
export function isValidAmount(amount: string): boolean {
    const num = parseFloat(amount);
    return !isNaN(num) && num > 0;
}

/**
 * Converts stroops to XLM (1 XLM = 10,000,000 stroops)
 */
export function stroopsToXlm(stroops: string | number): string {
    const stroopsNum = typeof stroops === 'string' ? parseInt(stroops, 10) : stroops;
    return (stroopsNum / 10000000).toFixed(7);
}

/**
 * Converts XLM to stroops
 */
export function xlmToStroops(xlm: string | number): number {
    const xlmNum = typeof xlm === 'string' ? parseFloat(xlm) : xlm;
    return Math.round(xlmNum * 10000000);
}

/**
 * Validates if a string is a valid Stellar asset code
 * Asset codes must be 1-12 alphanumeric characters
 */
export function isValidAssetCode(code: string): boolean {
    if (!code || typeof code !== 'string') {
        return false;
    }
    // Asset codes must be 1-12 alphanumeric characters
    return /^[a-zA-Z0-9]{1,12}$/.test(code);
}
