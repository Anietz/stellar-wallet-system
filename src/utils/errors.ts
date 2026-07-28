import { ErrorCode } from '../types';

export class AppError extends Error {
    public readonly code: ErrorCode;
    public readonly statusCode: number;
    public readonly details?: Record<string, unknown>;

    constructor(
        code: ErrorCode,
        message: string,
        statusCode: number = 500,
        details?: Record<string, unknown>
    ) {
        super(message);
        this.code = code;
        this.statusCode = statusCode;
        this.details = details;
        this.name = 'AppError';

        // Maintains proper stack trace for where our error was thrown
        Error.captureStackTrace(this, this.constructor);
    }
}

export class ValidationError extends AppError {
    constructor(message: string, details?: Record<string, unknown>) {
        super(ErrorCode.VALIDATION_ERROR, message, 400, details);
        this.name = 'ValidationError';
    }
}

export class AuthenticationError extends AppError {
    constructor(message: string = 'Invalid or missing API key') {
        super(ErrorCode.INVALID_API_KEY, message, 401);
        this.name = 'AuthenticationError';
    }
}

export class NotFoundError extends AppError {
    constructor(code: ErrorCode, message: string) {
        super(code, message, 404);
        this.name = 'NotFoundError';
    }
}

export class StellarError extends AppError {
    constructor(code: ErrorCode, message: string, details?: Record<string, unknown>) {
        super(code, message, 400, details);
        this.name = 'StellarError';
    }
}

export class NetworkError extends AppError {
    constructor(message: string = 'Unable to connect to Stellar network') {
        super(ErrorCode.NETWORK_ERROR, message, 503);
        this.name = 'NetworkError';
    }
}
