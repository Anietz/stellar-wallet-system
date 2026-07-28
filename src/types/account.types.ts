/**
 * Account Type Definitions
 *
 * Note: no type here carries a secret key. The server never receives or returns
 * one — clients generate keypairs locally and sign locally.
 */

/**
 * Request to fund an existing account via Friendbot (testnet only)
 */
export interface FundAccountRequest {
    publicKey: string;
}

/**
 * Response after funding an account
 */
export interface FundAccountResponse {
    publicKey: string;
    funded: boolean;
    network: string;
}
