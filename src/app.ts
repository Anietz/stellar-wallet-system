import express, { Application } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import config from './config';
import routes from './routes';
import errorMiddleware from './middleware/error.middleware';
import logger from './services/logger.service';

/**
 * Create and configure Express application
 */
export function createApp(): Application {
    const app = express();

    // Security middleware
    app.use(helmet());

    // CORS is disabled by default: this API authenticates with a static shared
    // secret that a browser cannot hold safely, so there is no legitimate
    // browser client. Set CORS_ORIGINS to opt specific origins in.
    app.use(cors({
        origin: config.corsOrigins,
        methods: ['GET', 'POST', 'OPTIONS'],
        allowedHeaders: ['Content-Type', 'X-API-Key'],
    }));

    // Body parsing middleware, with an explicit size cap
    app.use(express.json({ limit: '100kb' }));
    app.use(express.urlencoded({ extended: true, limit: '100kb' }));

    // Rate limiting: the API sits behind a single static key, so throttle
    // requests to blunt brute-force attempts against it.
    app.use(rateLimit({
        windowMs: config.rateLimit.windowMs,
        max: config.rateLimit.max,
        standardHeaders: true,
        legacyHeaders: false,
        message: {
            success: false,
            error: {
                code: 'RATE_LIMIT_EXCEEDED',
                message: 'Too many requests; please retry later',
            },
        },
    }));

    // Request logging middleware
    app.use((req, _res, next) => {
        logger.info('Incoming request', {
            method: req.method,
            path: req.path,
            ip: req.ip,
        });
        next();
    });

    // API routes
    app.use('/api/v1', routes);

    // 404 handler
    app.use((_req, res) => {
        res.status(404).json({
            success: false,
            error: {
                code: 'NOT_FOUND',
                message: 'The requested resource was not found',
            },
        });
    });

    // Global error handler
    app.use(errorMiddleware);

    return app;
}

export default createApp;
