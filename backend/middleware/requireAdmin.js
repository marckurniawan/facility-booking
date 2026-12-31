import { AppError } from '../utils/AppError.js';

export function requireAdmin(req, res, next) {
    if (!req.user) {
        return next(
            new Error('requireAdmin must follow authenticateToken')
        );
    }

    if (req.user.role !== 'admin') {
        return next(new AppError('Forbidden', 403));
    }

    next();
}

