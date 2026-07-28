import { AssetInfo } from './asset.types';

export interface TransactionOperation {
    type: string;
    from?: string;
    to?: string;
    amount?: string;
    assetType?: string;
    assetCode?: string;
    assetIssuer?: string;
}

export interface TransactionDetails {
    hash: string;
    ledger: number;
    sourceAccount: string;
    fee: string;
    operationCount: number;
    memo?: string;
    memoType?: string;
    successful: boolean;
    createdAt: string;
    operations?: TransactionOperation[];
}

export interface TransactionSummary {
    hash: string;
    ledger: number;
    sourceAccount: string;
    fee: string;
    successful: boolean;
    createdAt: string;
    operationCount: number;
}

/**
 * Request to build an unsigned payment transaction.
 *
 * Takes the source PUBLIC key only. The client signs the returned XDR locally
 * and submits it via POST /transactions/submit.
 */
export interface BuildPaymentRequest {
    sourcePublicKey: string;
    destinationPublicKey: string;
    amount: string;
    assetCode?: string;
    assetIssuer?: string;
    memo?: string;
}

/**
 * Request to build an unsigned changeTrust transaction.
 *
 * A limit of '0' removes the trustline; omitting limit uses the maximum.
 */
export interface BuildTrustlineRequest {
    publicKey: string;
    assetCode: string;
    assetIssuer: string;
    limit?: string;
}

/**
 * Summary of an operation inside a built transaction, so the client can verify
 * what it is about to sign without having to decode the XDR itself.
 */
export interface BuiltOperationSummary {
    type: string;
    destination?: string;
    amount?: string;
    asset?: string;
    limit?: string;
}

/**
 * An unsigned transaction envelope awaiting client-side signature.
 */
export interface BuildTransactionResponse {
    xdr: string;
    networkPassphrase: string;
    network: string;
    sourceAccount: string;
    sequence: string;
    fee: string;
    validUntil: string;
    operations: BuiltOperationSummary[];
}

/**
 * Request to submit a client-signed transaction envelope.
 */
export interface SubmitTransactionRequest {
    xdr: string;
}

export interface SubmitTransactionResponse {
    transactionHash: string;
    sourceAccount: string;
    ledger: number;
    fee: string;
    successful: boolean;
    createdAt: string;
    operations: BuiltOperationSummary[];
    asset?: AssetInfo;
}

export interface TransactionHistoryResponse {
    publicKey: string;
    transactions: TransactionSummary[];
    pagination: {
        next?: string;
        prev?: string;
    };
}

export interface TransactionHistoryParams {
    limit?: number;
    order?: 'asc' | 'desc';
    cursor?: string;
}
