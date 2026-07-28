import { Router } from 'express';
import { body, param } from 'express-validator';
import accountController from '../controllers/account.controller';
import transactionController from '../controllers/transaction.controller';
import { validate } from '../middleware/validation.middleware';

const router = Router();

/**
 * Account Routes
 *
 * Read-only apart from the Friendbot faucet. No route here accepts a secret key.
 */

const publicKeyParam = param('publicKey')
    .isString()
    .isLength({ min: 56, max: 56 })
    .withMessage('publicKey must be a valid Stellar public key');

// Fund an existing account via Friendbot (testnet only)
router.post(
    '/fund',
    validate([
        body('publicKey')
            .isString()
            .isLength({ min: 56, max: 56 })
            .withMessage('publicKey must be a valid Stellar public key'),
    ]),
    accountController.fundAccount.bind(accountController)
);

// Get account balance
router.get(
    '/:publicKey/balance',
    validate([publicKeyParam]),
    accountController.getBalance.bind(accountController)
);

// Get all trustlines for an account
router.get(
    '/:publicKey/trustlines',
    validate([publicKeyParam]),
    accountController.getTrustlines.bind(accountController)
);

// Get transaction history for an account
router.get(
    '/:publicKey/transactions',
    validate([publicKeyParam]),
    transactionController.getTransactionHistory.bind(transactionController)
);

export default router;
