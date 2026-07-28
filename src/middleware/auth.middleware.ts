import { Request, Response, NextFunction } from 'express';
import { createHash, timingSafeEqual } from 'crypto';
import config from '../config';
import { AuthenticationError } from '../utils/errors';
import logger from '../services/logger.service';

/**
 * Hash to a fixed 32 bytes before comparing, so timingSafeEqual cannot throw on
 * a length mismatch and the key's length does not leak through it.
 */
function digest(value: string): Buffer {
    return createHash('sha256').update(value, 'utf8').digest();
}

/**
 * API Key authentication middleware
 * Validates the X-API-Key header against the configured API key
 */
export function authMiddleware(
    req: Request,
    _res: Response,
    next: NextFunction
): void {
    const apiKey = req.header('X-API-Key');

    if (!apiKey) {
        logger.warn('Missing API key', { ip: req.ip, path: req.path });
        throw new AuthenticationError('API key is required');
    }

    if (!timingSafeEqual(digest(apiKey), digest(config.apiKey))) {
        logger.warn('Invalid API key', { ip: req.ip, path: req.path });
        throw new AuthenticationError('Invalid API key');
    }

    next();
}

export default authMiddleware;
