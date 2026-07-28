import { Request, Response, NextFunction } from 'express';
import stellarService from '../services/stellar.service';
import {
    ApiResponse,
    BuildTransactionResponse,
    SubmitTransactionResponse,
    TransactionDetails,
    TransactionHistoryResponse,
} from '../types';

/**
 * Transaction Controller
 *
 * Write operations follow build -> sign locally -> submit. No endpoint here ever
 * receives a secret key.
 */
export class TransactionController {
    /**
     * Build an unsigned payment transaction
     * POST /api/v1/transactions/payment/build
     */
    async buildPayment(
        req: Request,
        res: Response,
        next: NextFunction
    ): Promise<void> {
        try {
            const { sourcePublicKey, destinationPublicKey, amount, assetCode, assetIssuer, memo } = req.body;

            const result = await stellarService.buildPaymentTransaction({
                sourcePublicKey,
                destinationPublicKey,
                amount,
                assetCode,
                assetIssuer,
                memo,
            });

            const response: ApiResponse<BuildTransactionResponse> = {
                success: true,
                data: result,
            };

            res.status(200).json(response);
        } catch (error) {
            next(error);
        }
    }

    /**
     * Build an unsigned changeTrust transaction (limit '0' removes the trustline)
     * POST /api/v1/transactions/trustline/build
     */
    async buildTrustline(
        req: Request,
        res: Response,
        next: NextFunction
    ): Promise<void> {
        try {
            const { publicKey, assetCode, assetIssuer, limit } = req.body;

            const result = await stellarService.buildTrustlineTransaction({
                publicKey,
                assetCode,
                assetIssuer,
                limit,
            });

            const response: ApiResponse<BuildTransactionResponse> = {
                success: true,
                data: result,
            };

            res.status(200).json(response);
        } catch (error) {
            next(error);
        }
    }

    /**
     * Submit a client-signed transaction envelope
     * POST /api/v1/transactions/submit
     */
    async submitTransaction(
        req: Request,
        res: Response,
        next: NextFunction
    ): Promise<void> {
        try {
            const { xdr } = req.body;
            const result = await stellarService.submitSignedTransaction(xdr);

            const response: ApiResponse<SubmitTransactionResponse> = {
                success: true,
                data: result,
            };

            res.status(200).json(response);
        } catch (error) {
            next(error);
        }
    }

    /**
     * Get transaction details by hash
     * GET /api/v1/transactions/:hash
     */
    async getTransaction(
        req: Request,
        res: Response,
        next: NextFunction
    ): Promise<void> {
        try {
            const { hash } = req.params;
            const transaction = await stellarService.getTransaction(hash);

            const response: ApiResponse<TransactionDetails> = {
                success: true,
                data: transaction,
            };

            res.status(200).json(response);
        } catch (error) {
            next(error);
        }
    }

    /**
     * Get transaction history for an account
     * GET /api/v1/accounts/:publicKey/transactions
     */
    async getTransactionHistory(
        req: Request,
        res: Response,
        next: NextFunction
    ): Promise<void> {
        try {
            const { publicKey } = req.params;
            const { limit, order, cursor } = req.query;

            const parsedLimit = parseInt(limit as string, 10);

            const history = await stellarService.getTransactionHistory(publicKey, {
                // A non-numeric limit must fall back to the default rather than
                // sending NaN to Horizon.
                limit: Number.isFinite(parsedLimit) && parsedLimit > 0 ? parsedLimit : undefined,
                order: order === 'asc' ? 'asc' : order === 'desc' ? 'desc' : undefined,
                cursor: cursor as string | undefined,
            });

            const response: ApiResponse<TransactionHistoryResponse> = {
                success: true,
                data: history,
            };

            res.status(200).json(response);
        } catch (error) {
            next(error);
        }
    }
}

export const transactionController = new TransactionController();
export default transactionController;
