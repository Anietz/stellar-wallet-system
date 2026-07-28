export interface ApiResponse<T> {
    success: boolean;
    data?: T;
    error?: ApiError;
}

export interface ApiError {
    code: string;
    message: string;
    details?: Record<string, unknown>;
}

export interface BalanceInfo {
    assetType: string;
    assetCode?: string;
    assetIssuer?: string;
    balance: string;
}

export interface BalanceResponse {
    publicKey: string;
    balances: BalanceInfo[];
    network: string;
}

// Error codes
export enum ErrorCode {
    INVALID_API_KEY = 'INVALID_API_KEY',
    INVALID_PUBLIC_KEY = 'INVALID_PUBLIC_KEY',
    INVALID_SECRET_KEY = 'INVALID_SECRET_KEY',
    ACCOUNT_NOT_FOUND = 'ACCOUNT_NOT_FOUND',
    TRANSACTION_NOT_FOUND = 'TRANSACTION_NOT_FOUND',
    INSUFFICIENT_BALANCE = 'INSUFFICIENT_BALANCE',
    TRANSACTION_FAILED = 'TRANSACTION_FAILED',
    NETWORK_ERROR = 'NETWORK_ERROR',
    INTERNAL_ERROR = 'INTERNAL_ERROR',
    VALIDATION_ERROR = 'VALIDATION_ERROR',
    FRIENDBOT_ERROR = 'FRIENDBOT_ERROR',
    // Asset/Trustline error codes
    INVALID_ASSET_CODE = 'INVALID_ASSET_CODE',
    INVALID_ASSET_ISSUER = 'INVALID_ASSET_ISSUER',
    TRUSTLINE_NOT_FOUND = 'TRUSTLINE_NOT_FOUND',
    TRUSTLINE_BALANCE_NOT_ZERO = 'TRUSTLINE_BALANCE_NOT_ZERO',
    ASSET_NOT_FOUND = 'ASSET_NOT_FOUND',
    DESTINATION_NO_TRUSTLINE = 'DESTINATION_NO_TRUSTLINE',
    // Build/sign/submit flow error codes
    INVALID_XDR = 'INVALID_XDR',
    UNSIGNED_TRANSACTION = 'UNSIGNED_TRANSACTION',
    UNSUPPORTED_OPERATION = 'UNSUPPORTED_OPERATION',
    STALE_SEQUENCE_NUMBER = 'STALE_SEQUENCE_NUMBER',
    INVALID_TRANSACTION_HASH = 'INVALID_TRANSACTION_HASH',
    ACCOUNT_ALREADY_FUNDED = 'ACCOUNT_ALREADY_FUNDED',
    CONFIGURATION_ERROR = 'CONFIGURATION_ERROR',
}
