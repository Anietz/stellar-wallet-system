import { Request, Response, NextFunction } from 'express';
import { AppError } from '../utils/errors';
import { ApiResponse, ErrorCode } from '../types';
import logger from '../services/logger.service';

/**
 * Detail keys that are safe to return to clients.
 *
 * `details` mixes client-authored validation feedback and useful Horizon
 * diagnostics with raw upstream payloads (Friendbot bodies, account state) that
 * should not leave the server. An allowlist keeps new error call sites safe by
 * default; anything unrecognized is logged but not returned.
 */
const SAFE_DETAIL_KEYS = new Set(['errors', 'resultCodes', 'field']);

function redactDetails(
    details: Record<string, unknown> | undefined
): Record<string, unknown> | undefined {
    if (!details) {
        return undefined;
    }

    const safe: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(details)) {
        if (SAFE_DETAIL_KEYS.has(key)) {
            safe[key] = value;
        }
    }

    return Object.keys(safe).length > 0 ? safe : undefined;
}

/**
 * Global error handling middleware
 */
export function errorMiddleware(
    error: Error,
    req: Request,
    res: Response,
    _next: NextFunction
): void {
    const isAppError = error instanceof AppError;

    // Log the full, unredacted error server-side so redaction costs no debuggability.
    logger.error('Error occurred', {
        error: error.message,
        stack: error.stack,
        path: req.path,
        method: req.method,
        ...(isAppError ? { code: error.code, details: error.details } : {}),
    });

    if (isAppError) {
        const response: ApiResponse<null> = {
            success: false,
            error: {
                code: error.code,
                message: error.message,
                details: redactDetails(error.details),
            },
        };

        res.status(error.statusCode).json(response);
        return;
    }

    // Unknown errors: return nothing about the internals.
    const response: ApiResponse<null> = {
        success: false,
        error: {
            code: ErrorCode.INTERNAL_ERROR,
            message: 'An unexpected error occurred',
        },
    };

    res.status(500).json(response);
}

export default errorMiddleware;
