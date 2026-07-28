import { Router } from 'express';
import { body, param } from 'express-validator';
import transactionController from '../controllers/transaction.controller';
import { validate } from '../middleware/validation.middleware';

const router = Router();

/**
 * Transaction Routes
 *
 * Write operations are build -> sign locally -> submit. The server never receives
 * a secret key: it returns unsigned XDR, and the client signs it before calling
 * POST /transactions/submit.
 */

// Build an unsigned payment transaction (XLM or custom asset)
router.post(
    '/payment/build',
    validate([
        body('sourcePublicKey')
            .isString()
            .isLength({ min: 56, max: 56 })
            .withMessage('sourcePublicKey must be a valid Stellar public key'),
        body('destinationPublicKey')
            .isString()
            .isLength({ min: 56, max: 56 })
            .withMessage('destinationPublicKey must be a valid Stellar public key'),
        body('amount')
            .isString()
            .notEmpty()
            .withMessage('Amount is required')
            .custom((value: string) => {
                if (!/^\d+(\.\d{1,7})?$/.test(value)) {
                    throw new Error('Amount must be a positive number with at most 7 decimal places');
                }
                if (parseFloat(value) <= 0) {
                    throw new Error('Amount must be greater than zero');
                }
                return true;
            }),
        body('assetCode')
            .optional()
            .isString()
            .matches(/^[a-zA-Z0-9]{1,12}$/)
            .withMessage('Asset code must be 1-12 alphanumeric characters'),
        body('assetIssuer')
            .optional()
            .isString()
            .isLength({ min: 56, max: 56 })
            .withMessage('Asset issuer must be a valid Stellar public key'),
        body('memo')
            .optional()
            .isString()
            .custom((value: string) => {
                // Stellar text memos are limited to 28 BYTES, not characters.
                if (Buffer.byteLength(value, 'utf8') > 28) {
                    throw new Error('Memo must be 28 bytes or less when UTF-8 encoded');
                }
                return true;
            }),
        // Asset code and issuer are only meaningful together.
        body('assetIssuer').custom((_value: unknown, { req }) => {
            const { assetCode, assetIssuer } = req.body;
            if (assetCode && !assetIssuer) {
                throw new Error('Asset issuer is required when asset code is provided');
            }
            if (assetIssuer && !assetCode) {
                throw new Error('Asset code is required when asset issuer is provided');
            }
            return true;
        }),
    ]),
    transactionController.buildPayment.bind(transactionController)
);

// Build an unsigned changeTrust transaction (limit '0' removes the trustline)
router.post(
    '/trustline/build',
    validate([
        body('publicKey')
            .isString()
            .isLength({ min: 56, max: 56 })
            .withMessage('publicKey must be a valid Stellar public key'),
        body('assetCode')
            .isString()
            .notEmpty()
            .withMessage('Asset code is required')
            .matches(/^[a-zA-Z0-9]{1,12}$/)
            .withMessage('Asset code must be 1-12 alphanumeric characters'),
        body('assetIssuer')
            .isString()
            .isLength({ min: 56, max: 56 })
            .withMessage('Asset issuer must be a valid Stellar public key'),
        body('limit')
            .optional()
            .isString()
            .custom((value: string) => {
                if (!/^\d+(\.\d{1,7})?$/.test(value)) {
                    throw new Error('Limit must be a non-negative number');
                }
                return true;
            }),
    ]),
    transactionController.buildTrustline.bind(transactionController)
);

// Submit a client-signed transaction envelope
router.post(
    '/submit',
    validate([
        body('xdr')
            .isString()
            .notEmpty()
            .withMessage('Signed transaction XDR is required'),
    ]),
    transactionController.submitTransaction.bind(transactionController)
);

// Get transaction details by hash
router.get(
    '/:hash',
    validate([
        param('hash')
            .isString()
            .matches(/^[0-9a-f]{64}$/)
            .withMessage('Transaction hash must be a 64-character lowercase hex string'),
    ]),
    transactionController.getTransaction.bind(transactionController)
);

export default router;
