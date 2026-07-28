import { Router } from 'express';
import accountRoutes from './account.routes';
import transactionRoutes from './transaction.routes';
import authMiddleware from '../middleware/auth.middleware';

const router = Router();

// Health check endpoint (no auth required)
router.get('/health', (_req, res) => {
    res.status(200).json({
        success: true,
        data: {
            status: 'healthy',
            timestamp: new Date().toISOString(),
        },
    });
});

// Apply authentication middleware to all routes below
router.use(authMiddleware);

// Mount route modules. Trustline reads live under /accounts/:publicKey/trustlines
// and trustline writes are built via /transactions/trustline/build, so there is
// no separate /assets router to mount.
router.use('/accounts', accountRoutes);
router.use('/transactions', transactionRoutes);

export default router;
