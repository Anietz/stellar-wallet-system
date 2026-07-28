import { Request, Response, NextFunction } from 'express';
import stellarService from '../services/stellar.service';
import { ApiResponse, FundAccountResponse, BalanceResponse, TrustlinesResponse } from '../types';

/**
 * Account Controller
 * Handles account-related API endpoints
 */
export class AccountController {
    /**
     * Fund an existing account via Friendbot (testnet only)
     * POST /api/v1/accounts/fund
     */
    async fundAccount(
        req: Request,
        res: Response,
        next: NextFunction
    ): Promise<void> {
        try {
            const { publicKey } = req.body;
            const account = await stellarService.fundAccount(publicKey);

            const response: ApiResponse<FundAccountResponse> = {
                success: true,
                data: account,
            };

            res.status(200).json(response);
        } catch (error) {
            next(error);
        }
    }

    /**
     * Get account balance
     * GET /api/v1/accounts/:publicKey/balance
     */
    async getBalance(
        req: Request,
        res: Response,
        next: NextFunction
    ): Promise<void> {
        try {
            const { publicKey } = req.params;
            const balance = await stellarService.getBalance(publicKey);

            const response: ApiResponse<BalanceResponse> = {
                success: true,
                data: balance,
            };

            res.status(200).json(response);
        } catch (error) {
            next(error);
        }
    }

    /**
     * Get all trustlines for an account
     * GET /api/v1/accounts/:publicKey/trustlines
     */
    async getTrustlines(
        req: Request,
        res: Response,
        next: NextFunction
    ): Promise<void> {
        try {
            const { publicKey } = req.params;
            const trustlines = await stellarService.getTrustlines(publicKey);

            const response: ApiResponse<TrustlinesResponse> = {
                success: true,
                data: trustlines,
            };

            res.status(200).json(response);
        } catch (error) {
            next(error);
        }
    }
}

export const accountController = new AccountController();
export default accountController;
