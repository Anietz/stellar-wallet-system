/**
 * Asset and Trustline Type Definitions
 */

/**
 * Represents a Stellar asset (code + issuer)
 */
export interface AssetInfo {
    code: string;
    issuer: string;
}

/**
 * Information about a trustline
 */
export interface TrustlineInfo {
    assetCode: string;
    assetIssuer: string;
    balance: string;
    limit: string;
    isAuthorized: boolean;
    lastModifiedLedger: number;
}

/**
 * Response containing all trustlines for an account
 */
export interface TrustlinesResponse {
    publicKey: string;
    trustlines: TrustlineInfo[];
    network: string;
}
