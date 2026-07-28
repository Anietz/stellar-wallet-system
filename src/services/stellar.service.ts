import {
    Horizon,
    TransactionBuilder,
    Transaction,
    FeeBumpTransaction,
    Operation,
    Asset,
    Memo,
    BASE_FEE,
} from '@stellar/stellar-sdk';
import config, { getNetworkPassphrase } from '../config';
import logger from './logger.service';
import {
    FundAccountResponse,
    BalanceResponse,
    BalanceInfo,
    BuildPaymentRequest,
    BuildTrustlineRequest,
    BuildTransactionResponse,
    BuiltOperationSummary,
    SubmitTransactionResponse,
    TransactionDetails,
    TransactionOperation,
    TransactionHistoryResponse,
    TransactionHistoryParams,
    TransactionSummary,
    ErrorCode,
    TrustlinesResponse,
    TrustlineInfo,
} from '../types';
import { StellarError, NotFoundError, NetworkError } from '../utils/errors';
import { isValidPublicKey, stroopsToXlm, isValidAssetCode } from '../utils/helpers';

// Type for balance line with asset info
interface BalanceLineAsset {
    asset_type: string;
    asset_code?: string;
    asset_issuer?: string;
    balance: string;
}

// Type for transaction record.
//
// The SDK's TransactionRecord renames Horizon's numeric `ledger` to `ledger_attr`
// and rebinds `ledger` to a link-following function, which JSON.stringify drops.
// Read ledger_attr first, and fall back only when `ledger` is actually a number.
interface TransactionRecord {
    hash: string;
    ledger_attr?: number;
    ledger?: number | (() => unknown);
    source_account: string;
    fee_charged: string;
    operation_count: number;
    successful: boolean;
    created_at: string;
    memo_type: string;
    memo?: string;
    paging_token: string;
}

function ledgerOf(record: TransactionRecord): number {
    if (typeof record.ledger_attr === 'number') {
        return record.ledger_attr;
    }
    return typeof record.ledger === 'number' ? record.ledger : 0;
}

// Type for operation record
interface OperationRecord {
    type: string;
    from?: string;
    to?: string;
    amount?: string;
    asset_type?: string;
    asset_code?: string;
    asset_issuer?: string;
    funder?: string;
    account?: string;
    starting_balance?: string;
}

/**
 * Operations this API is willing to relay. /transactions/submit accepts XDR
 * built elsewhere, so without an allowlist it would be an open relay for any
 * operation the Stellar protocol supports.
 */
const ALLOWED_OPERATION_TYPES = new Set(['payment', 'changeTrust']);

class StellarService {
    private server: Horizon.Server;
    private networkPassphrase: string;

    constructor() {
        this.server = new Horizon.Server(config.stellar.horizonUrl);
        this.networkPassphrase = getNetworkPassphrase();
        logger.info('Stellar service initialized', {
            network: config.stellar.network,
            horizonUrl: config.stellar.horizonUrl,
        });
    }

    /**
     * The passphrase clients must use when signing. Part of the signed payload,
     * so it is returned alongside every built transaction.
     */
    getNetworkPassphrase(): string {
        return this.networkPassphrase;
    }

    /**
     * Fund an existing account via Friendbot (testnet only).
     *
     * Takes a public key: Friendbot never needed a secret, so there is no reason
     * for this server to generate or hold one.
     */
    async fundAccount(publicKey: string): Promise<FundAccountResponse> {
        if (!isValidPublicKey(publicKey)) {
            throw new StellarError(ErrorCode.INVALID_PUBLIC_KEY, 'Invalid Stellar public key format');
        }

        logger.info('Funding account via Friendbot', { publicKey });

        let response: Response;
        try {
            const friendbotUrl = `${config.stellar.friendbotUrl}?addr=${encodeURIComponent(publicKey)}`;
            response = await fetch(friendbotUrl);
        } catch (error) {
            logger.error('Error connecting to Friendbot', { publicKey, error });
            throw new NetworkError('Failed to connect to Friendbot');
        }

        if (!response.ok) {
            // Read the body for server-side diagnostics only; it is not returned
            // to the client (see the details allowlist in error.middleware).
            const errorText = await response.text().catch(() => '');
            logger.error('Friendbot funding failed', {
                publicKey,
                status: response.status,
                error: errorText,
            });

            // Re-funding an existing account is the most common testnet action,
            // so give it a distinct code rather than a generic failure.
            if (errorText.includes('createAccountAlreadyExist') || errorText.includes('op_already_exists')) {
                throw new StellarError(
                    ErrorCode.ACCOUNT_ALREADY_FUNDED,
                    'Account has already been funded on this network'
                );
            }

            throw new StellarError(
                ErrorCode.FRIENDBOT_ERROR,
                'Failed to fund account via Friendbot'
            );
        }

        logger.info('Account funded successfully', { publicKey });

        return {
            publicKey,
            funded: true,
            network: config.stellar.network,
        };
    }

    /**
     * Get account balance
     */
    async getBalance(publicKey: string): Promise<BalanceResponse> {
        if (!isValidPublicKey(publicKey)) {
            throw new StellarError(ErrorCode.INVALID_PUBLIC_KEY, 'Invalid Stellar public key format');
        }

        logger.info('Fetching balance', { publicKey });

        try {
            const account = await this.server.loadAccount(publicKey);

            const balances: BalanceInfo[] = account.balances.map((balance: BalanceLineAsset) => {
                if (balance.asset_type === 'native') {
                    return {
                        assetType: 'native',
                        balance: balance.balance,
                    };
                }
                return {
                    assetType: balance.asset_type,
                    assetCode: balance.asset_code,
                    assetIssuer: balance.asset_issuer,
                    balance: balance.balance,
                };
            });

            logger.info('Balance fetched successfully', { publicKey, balanceCount: balances.length });

            return {
                publicKey,
                balances,
                network: config.stellar.network,
            };
        } catch (error) {
            const err = error as { response?: { status?: number } };
            if (err?.response?.status === 404) {
                throw new NotFoundError(ErrorCode.ACCOUNT_NOT_FOUND, 'Account not found on the network');
            }
            logger.error('Error fetching balance', { publicKey, error });
            throw new NetworkError('Failed to fetch account balance');
        }
    }

    /**
     * Build an unsigned payment transaction.
     *
     * Returns XDR for the client to sign locally. The sequence number is read at
     * build time and baked into the envelope, so a stale build fails with
     * tx_bad_seq on submit.
     */
    async buildPaymentTransaction(request: BuildPaymentRequest): Promise<BuildTransactionResponse> {
        const { sourcePublicKey, destinationPublicKey, amount, assetCode, assetIssuer, memo } = request;

        if (!isValidPublicKey(sourcePublicKey)) {
            throw new StellarError(ErrorCode.INVALID_PUBLIC_KEY, 'Invalid source public key format');
        }

        if (!isValidPublicKey(destinationPublicKey)) {
            throw new StellarError(ErrorCode.INVALID_PUBLIC_KEY, 'Invalid destination public key format');
        }

        if (assetCode && !assetIssuer) {
            throw new StellarError(ErrorCode.INVALID_ASSET_ISSUER, 'Asset issuer is required when asset code is provided');
        }

        if (assetIssuer && !assetCode) {
            throw new StellarError(ErrorCode.INVALID_ASSET_CODE, 'Asset code is required when asset issuer is provided');
        }

        if (assetCode && !isValidAssetCode(assetCode)) {
            throw new StellarError(ErrorCode.INVALID_ASSET_CODE, 'Invalid asset code format (must be 1-12 alphanumeric characters)');
        }

        if (assetIssuer && !isValidPublicKey(assetIssuer)) {
            throw new StellarError(ErrorCode.INVALID_ASSET_ISSUER, 'Invalid asset issuer public key format');
        }

        const asset = assetCode && assetIssuer
            ? new Asset(assetCode, assetIssuer)
            : Asset.native();

        logger.info('Building payment transaction', {
            from: sourcePublicKey,
            to: destinationPublicKey,
            amount,
            asset: assetCode ? `${assetCode}:${assetIssuer}` : 'XLM',
        });

        const sourceAccount = await this.loadAccountOrThrow(sourcePublicKey, 'Source account not found');

        const builder = new TransactionBuilder(sourceAccount, {
            fee: BASE_FEE,
            networkPassphrase: this.networkPassphrase,
        });

        builder.addOperation(
            Operation.payment({
                destination: destinationPublicKey,
                asset,
                amount,
            })
        );

        if (memo) {
            // Memo.text limits to 28 BYTES, not characters; reject multi-byte
            // overflow here rather than letting the SDK throw mid-build.
            if (Buffer.byteLength(memo, 'utf8') > 28) {
                throw new StellarError(
                    ErrorCode.VALIDATION_ERROR,
                    'Memo must be 28 bytes or less when UTF-8 encoded'
                );
            }
            builder.addMemo(Memo.text(memo));
        }

        const transaction = builder.setTimeout(config.stellar.txTimeoutSeconds).build();

        const operations: BuiltOperationSummary[] = [{
            type: 'payment',
            destination: destinationPublicKey,
            amount,
            asset: assetCode && assetIssuer ? `${assetCode}:${assetIssuer}` : 'native',
        }];

        return this.toBuildResponse(transaction, operations);
    }

    /**
     * Build an unsigned changeTrust transaction.
     *
     * A limit of '0' removes the trustline. Removal requires a zero balance, so
     * that is checked here at build time rather than failing at submit.
     */
    async buildTrustlineTransaction(request: BuildTrustlineRequest): Promise<BuildTransactionResponse> {
        const { publicKey, assetCode, assetIssuer, limit } = request;

        if (!isValidPublicKey(publicKey)) {
            throw new StellarError(ErrorCode.INVALID_PUBLIC_KEY, 'Invalid public key format');
        }

        if (!isValidAssetCode(assetCode)) {
            throw new StellarError(ErrorCode.INVALID_ASSET_CODE, 'Invalid asset code format (must be 1-12 alphanumeric characters)');
        }

        if (!isValidPublicKey(assetIssuer)) {
            throw new StellarError(ErrorCode.INVALID_ASSET_ISSUER, 'Invalid asset issuer public key format');
        }

        const isRemoval = limit === '0';

        logger.info('Building trustline transaction', {
            publicKey,
            assetCode,
            assetIssuer,
            limit: limit ?? 'max',
            isRemoval,
        });

        const account = await this.loadAccountOrThrow(publicKey, 'Account not found');

        if (isRemoval) {
            const trustline = account.balances.find((b: BalanceLineAsset) =>
                b.asset_code === assetCode && b.asset_issuer === assetIssuer
            );

            if (!trustline) {
                throw new NotFoundError(ErrorCode.TRUSTLINE_NOT_FOUND, 'Trustline not found for this asset');
            }

            if (parseFloat(trustline.balance) > 0) {
                throw new StellarError(
                    ErrorCode.TRUSTLINE_BALANCE_NOT_ZERO,
                    'Cannot remove trustline with non-zero balance',
                    { balance: trustline.balance }
                );
            }
        }

        const asset = new Asset(assetCode, assetIssuer);

        const builder = new TransactionBuilder(account, {
            fee: BASE_FEE,
            networkPassphrase: this.networkPassphrase,
        });

        const changeTrustOp: { asset: Asset; limit?: string } = { asset };
        if (limit !== undefined) {
            changeTrustOp.limit = limit;
        }
        builder.addOperation(Operation.changeTrust(changeTrustOp));

        const transaction = builder.setTimeout(config.stellar.txTimeoutSeconds).build();

        const operations: BuiltOperationSummary[] = [{
            type: 'changeTrust',
            asset: `${assetCode}:${assetIssuer}`,
            limit: limit ?? 'max',
        }];

        return this.toBuildResponse(transaction, operations);
    }

    /**
     * Submit a client-signed transaction envelope.
     *
     * Validates the envelope before relaying: this endpoint accepts XDR built
     * anywhere, so it must not forward arbitrary operations to Horizon.
     */
    async submitSignedTransaction(xdr: string): Promise<SubmitTransactionResponse> {
        let parsed: Transaction | FeeBumpTransaction;

        try {
            parsed = TransactionBuilder.fromXDR(xdr, this.networkPassphrase);
        } catch (error) {
            logger.warn('Rejected malformed XDR', {
                error: error instanceof Error ? error.message : String(error),
            });
            throw new StellarError(
                ErrorCode.INVALID_XDR,
                'Could not decode transaction XDR for this network'
            );
        }

        if (parsed instanceof FeeBumpTransaction) {
            throw new StellarError(
                ErrorCode.UNSUPPORTED_OPERATION,
                'Fee bump transactions are not supported by this API'
            );
        }

        const transaction = parsed;

        if (transaction.signatures.length === 0) {
            throw new StellarError(
                ErrorCode.UNSIGNED_TRANSACTION,
                'Transaction has no signatures; sign it locally before submitting'
            );
        }

        const disallowed = transaction.operations
            .map((op) => op.type)
            .filter((type) => !ALLOWED_OPERATION_TYPES.has(type));

        if (disallowed.length > 0) {
            logger.warn('Rejected transaction with unsupported operations', { disallowed });
            throw new StellarError(
                ErrorCode.UNSUPPORTED_OPERATION,
                `This API only submits ${[...ALLOWED_OPERATION_TYPES].join(' and ')} operations`
            );
        }

        logger.info('Submitting signed transaction', {
            sourceAccount: transaction.source,
            operationCount: transaction.operations.length,
        });

        try {
            const result = await this.server.submitTransaction(transaction);

            const txResult = result as unknown as {
                hash: string;
                ledger: number;
                fee_charged?: string;
                created_at?: string;
                successful?: boolean;
            };

            logger.info('Transaction submitted successfully', {
                hash: txResult.hash,
                ledger: txResult.ledger,
            });

            return {
                transactionHash: txResult.hash,
                sourceAccount: transaction.source,
                ledger: txResult.ledger,
                fee: stroopsToXlm(txResult.fee_charged || BASE_FEE),
                successful: txResult.successful !== false,
                createdAt: txResult.created_at || new Date().toISOString(),
                operations: this.summarizeOperations(transaction),
            };
        } catch (error) {
            throw this.mapSubmissionError(error);
        }
    }

    /**
     * Get transaction details by hash
     */
    async getTransaction(hash: string): Promise<TransactionDetails> {
        logger.info('Fetching transaction', { hash });

        try {
            const txResponse = await this.server.transactions().transaction(hash).call();
            const transaction = txResponse as unknown as TransactionRecord;

            // Fetch operations for this transaction
            const operationsResponse = await this.server
                .operations()
                .forTransaction(hash)
                .call();

            const operations: TransactionOperation[] = operationsResponse.records.map((op: OperationRecord) => {
                const operation: TransactionOperation = {
                    type: op.type,
                };

                if (op.type === 'payment') {
                    operation.from = op.from;
                    operation.to = op.to;
                    operation.amount = op.amount;
                    operation.assetType = op.asset_type;
                    if (op.asset_type !== 'native') {
                        operation.assetCode = op.asset_code;
                        operation.assetIssuer = op.asset_issuer;
                    }
                } else if (op.type === 'create_account') {
                    operation.from = op.funder;
                    operation.to = op.account;
                    operation.amount = op.starting_balance;
                }

                return operation;
            });

            const result: TransactionDetails = {
                hash: transaction.hash,
                ledger: ledgerOf(transaction),
                sourceAccount: transaction.source_account,
                fee: stroopsToXlm(transaction.fee_charged),
                operationCount: transaction.operation_count,
                successful: transaction.successful,
                createdAt: transaction.created_at,
                operations,
            };

            if (transaction.memo_type !== 'none' && transaction.memo) {
                result.memo = transaction.memo;
                result.memoType = transaction.memo_type;
            }

            logger.info('Transaction fetched successfully', { hash });

            return result;
        } catch (error) {
            const err = error as { response?: { status?: number } };
            if (err?.response?.status === 404) {
                throw new NotFoundError(ErrorCode.TRANSACTION_NOT_FOUND, 'Transaction not found');
            }
            // Horizon returns 400 for a syntactically invalid hash, which is a
            // client error rather than a network failure.
            if (err?.response?.status === 400) {
                throw new StellarError(
                    ErrorCode.INVALID_TRANSACTION_HASH,
                    'Transaction hash must be a 64-character lowercase hex SHA-256 hash'
                );
            }
            logger.error('Error fetching transaction', { hash, error });
            throw new NetworkError('Failed to fetch transaction');
        }
    }

    /**
     * Get transaction history for an account
     */
    async getTransactionHistory(
        publicKey: string,
        params: TransactionHistoryParams = {}
    ): Promise<TransactionHistoryResponse> {
        if (!isValidPublicKey(publicKey)) {
            throw new StellarError(ErrorCode.INVALID_PUBLIC_KEY, 'Invalid Stellar public key format');
        }

        const { limit = 10, order = 'desc', cursor } = params;

        logger.info('Fetching transaction history', { publicKey, limit, order, cursor });

        try {
            // First verify the account exists
            await this.server.loadAccount(publicKey);

            // Build query
            let query = this.server
                .transactions()
                .forAccount(publicKey)
                .limit(Math.min(limit, 100))
                .order(order);

            if (cursor) {
                query = query.cursor(cursor);
            }

            const response = await query.call();

            const transactions: TransactionSummary[] = response.records.map((record) => {
                const tx = record as unknown as TransactionRecord;
                return {
                    hash: tx.hash,
                    ledger: ledgerOf(tx),
                    sourceAccount: tx.source_account,
                    fee: stroopsToXlm(tx.fee_charged),
                    successful: tx.successful,
                    createdAt: tx.created_at,
                    operationCount: tx.operation_count,
                };
            });

            // Extract pagination cursors
            const pagination: { next?: string; prev?: string } = {};

            if (response.records.length > 0) {
                const firstRecord = response.records[0] as unknown as TransactionRecord;
                const lastRecord = response.records[response.records.length - 1] as unknown as TransactionRecord;
                pagination.next = lastRecord.paging_token;
                pagination.prev = firstRecord.paging_token;
            }

            logger.info('Transaction history fetched successfully', {
                publicKey,
                count: transactions.length,
            });

            return {
                publicKey,
                transactions,
                pagination,
            };
        } catch (error) {
            if (error instanceof NotFoundError) {
                throw error;
            }
            const err = error as { response?: { status?: number } };
            if (err?.response?.status === 404) {
                throw new NotFoundError(ErrorCode.ACCOUNT_NOT_FOUND, 'Account not found on the network');
            }
            logger.error('Error fetching transaction history', { publicKey, error });
            throw new NetworkError('Failed to fetch transaction history');
        }
    }

    /**
     * Get all trustlines for an account
     */
    async getTrustlines(publicKey: string): Promise<TrustlinesResponse> {
        if (!isValidPublicKey(publicKey)) {
            throw new StellarError(ErrorCode.INVALID_PUBLIC_KEY, 'Invalid Stellar public key format');
        }

        logger.info('Fetching trustlines', { publicKey });

        try {
            const account = await this.server.loadAccount(publicKey);

            // Filter out native asset and map to TrustlineInfo
            const trustlines: TrustlineInfo[] = account.balances
                .filter((b: BalanceLineAsset) => b.asset_type !== 'native')
                .map((b: BalanceLineAsset) => ({
                    assetCode: b.asset_code || '',
                    assetIssuer: b.asset_issuer || '',
                    balance: b.balance,
                    limit: (b as BalanceLineAsset & { limit?: string }).limit || '0',
                    isAuthorized: (b as BalanceLineAsset & { is_authorized?: boolean }).is_authorized !== false,
                    lastModifiedLedger: (b as BalanceLineAsset & { last_modified_ledger?: number }).last_modified_ledger || 0,
                }));

            logger.info('Trustlines fetched successfully', {
                publicKey,
                count: trustlines.length,
            });

            return {
                publicKey,
                trustlines,
                network: config.stellar.network,
            };
        } catch (error) {
            const err = error as { response?: { status?: number } };
            if (err?.response?.status === 404) {
                throw new NotFoundError(ErrorCode.ACCOUNT_NOT_FOUND, 'Account not found on the network');
            }
            logger.error('Error fetching trustlines', { publicKey, error });
            throw new NetworkError('Failed to fetch trustlines');
        }
    }

    private async loadAccountOrThrow(
        publicKey: string,
        notFoundMessage: string
    ): Promise<Horizon.AccountResponse> {
        try {
            return await this.server.loadAccount(publicKey);
        } catch (error) {
            const err = error as { response?: { status?: number } };
            if (err?.response?.status === 404) {
                throw new NotFoundError(ErrorCode.ACCOUNT_NOT_FOUND, notFoundMessage);
            }
            logger.error('Error loading account', { publicKey, error });
            throw new NetworkError('Failed to load account from the Stellar network');
        }
    }

    private toBuildResponse(
        transaction: Transaction,
        operations: BuiltOperationSummary[]
    ): BuildTransactionResponse {
        const validUntil = transaction.timeBounds?.maxTime
            ? new Date(Number(transaction.timeBounds.maxTime) * 1000).toISOString()
            : new Date(Date.now() + config.stellar.txTimeoutSeconds * 1000).toISOString();

        return {
            xdr: transaction.toXDR(),
            networkPassphrase: this.networkPassphrase,
            network: config.stellar.network,
            sourceAccount: transaction.source,
            sequence: transaction.sequence,
            fee: transaction.fee,
            validUntil,
            operations,
        };
    }

    private summarizeOperations(transaction: Transaction): BuiltOperationSummary[] {
        return transaction.operations.map((op) => {
            if (op.type === 'payment') {
                const asset = op.asset as Asset;
                return {
                    type: op.type,
                    destination: op.destination,
                    amount: op.amount,
                    asset: asset.isNative() ? 'native' : `${asset.getCode()}:${asset.getIssuer()}`,
                };
            }
            if (op.type === 'changeTrust') {
                const line = op.line as Asset;
                return {
                    type: op.type,
                    asset: `${line.getCode()}:${line.getIssuer()}`,
                    limit: op.limit,
                };
            }
            return { type: op.type };
        });
    }

    /**
     * Map a Horizon submission failure onto our error hierarchy. Shared by every
     * write path, so result-code handling lives in exactly one place.
     */
    private mapSubmissionError(error: unknown): Error {
        const stellarError = error as {
            response?: { data?: { extras?: { result_codes?: unknown } }; status?: number };
        };

        const resultCodes = stellarError?.response?.data?.extras?.result_codes;

        if (resultCodes) {
            logger.error('Transaction submission failed', { resultCodes });

            const codes = resultCodes as { transaction?: string; operations?: string[] };

            if (codes.transaction === 'tx_bad_seq') {
                return new StellarError(
                    ErrorCode.STALE_SEQUENCE_NUMBER,
                    'Transaction sequence number is stale; rebuild the transaction and sign it again',
                    { resultCodes }
                );
            }

            if (codes.transaction === 'tx_too_late') {
                return new StellarError(
                    ErrorCode.TRANSACTION_FAILED,
                    'Transaction time bound expired before submission; rebuild and sign again',
                    { resultCodes }
                );
            }

            if (codes.transaction === 'tx_bad_auth' || codes.transaction === 'tx_bad_auth_extra') {
                return new StellarError(
                    ErrorCode.TRANSACTION_FAILED,
                    'Transaction signature is invalid for this network or account',
                    { resultCodes }
                );
            }

            if (codes.operations?.includes('op_no_trust')) {
                return new StellarError(
                    ErrorCode.DESTINATION_NO_TRUSTLINE,
                    'Destination account does not have a trustline for this asset',
                    { resultCodes }
                );
            }

            if (codes.operations?.includes('op_underfunded')) {
                return new StellarError(
                    ErrorCode.INSUFFICIENT_BALANCE,
                    'Source account has insufficient balance for this operation',
                    { resultCodes }
                );
            }

            return new StellarError(
                ErrorCode.TRANSACTION_FAILED,
                'Transaction failed',
                { resultCodes }
            );
        }

        if (stellarError?.response?.status === 404) {
            return new NotFoundError(ErrorCode.ACCOUNT_NOT_FOUND, 'Source account not found');
        }

        logger.error('Error submitting transaction', { error });
        return new NetworkError('Failed to submit transaction');
    }
}

// Export singleton instance
export const stellarService = new StellarService();
export default stellarService;
