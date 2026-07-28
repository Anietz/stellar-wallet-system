import { Request, Response, NextFunction } from 'express';
import { validationResult, ValidationChain } from 'express-validator';
import { ValidationError } from '../utils/errors';

/**
 * Middleware to handle validation results from express-validator
 */
export function validate(validations: ValidationChain[]) {
    return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
        // Run all validations
        await Promise.all(validations.map((validation) => validation.run(req)));

        // Check for errors
        const errors = validationResult(req);

        if (errors.isEmpty()) {
            next();
            return;
        }

        // Format validation errors
        const formattedErrors = errors.array().map((error) => ({
            field: 'path' in error ? error.path : 'unknown',
            message: error.msg,
        }));

        // Must use next(), not throw: Express 4 does not catch rejections from async
        // middleware, and the unhandledRejection handler in server.ts exits the process.
        next(new ValidationError('Validation failed', { errors: formattedErrors }));
    };
}

export default validate;
