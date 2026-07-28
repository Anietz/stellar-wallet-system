import { Server } from 'http';
import { createApp } from './app';
import config, { validateConfig } from './config';
import logger from './services/logger.service';

let server: Server | undefined;

/**
 * Start the server
 */
async function startServer(): Promise<void> {
    try {
        // Validate configuration before binding a port, so misconfiguration
        // (missing/weak API key, unknown network) fails immediately.
        validateConfig();

        const app = createApp();

        server = app.listen(config.port, () => {
            logger.info('Server started', {
                port: config.port,
                environment: config.nodeEnv,
                network: config.stellar.network,
            });
            logger.info(`API available at http://localhost:${config.port}/api/v1`);
            logger.info(`Health check at http://localhost:${config.port}/api/v1/health`);
        });
    } catch (error) {
        logger.error('Failed to start server', {
            error: error instanceof Error ? error.message : String(error),
        });
        process.exit(1);
    }
}

/**
 * Stop accepting connections, then exit. Without this, an in-flight request is
 * cut off mid-response on deploy or Ctrl-C.
 */
function shutdown(signal: string): void {
    logger.info('Shutting down', { signal });

    if (!server) {
        process.exit(0);
    }

    server.close(() => {
        logger.info('Server closed');
        process.exit(0);
    });

    // Don't wait forever on lingering keep-alive connections.
    setTimeout(() => {
        logger.warn('Forcing shutdown after timeout');
        process.exit(1);
    }, 10_000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

// An uncaught exception leaves the process in an unknown state, so exiting is
// the safe response.
process.on('uncaughtException', (error) => {
    logger.error('Uncaught exception', { error: error.message, stack: error.stack });
    process.exit(1);
});

// Log unhandled rejections but stay up. Killing the process here turns any
// single stray promise into an availability outage; request-scoped errors are
// already handled by the Express error middleware.
process.on('unhandledRejection', (reason) => {
    logger.error('Unhandled rejection', {
        reason: reason instanceof Error ? reason.message : String(reason),
        stack: reason instanceof Error ? reason.stack : undefined,
    });
});

// Start the server
startServer();
