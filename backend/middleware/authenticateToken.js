import { AppError } from '../utils/AppError.js';
import jwt from 'jsonwebtoken';
import { parsePostgresIntegerId } from '../utils/validators.js';
import { findUserById } from '../repositories/userRepository.js';

const createUnauthorizedError = () => {
    return new AppError('Authentication failed', 401);
};

export const authenticateToken = async (req, res, next) => {
    const authorizationHeader = req.headers.authorization;

    if (!authorizationHeader) {
        return next(createUnauthorizedError());
    }

    const [scheme, token] = authorizationHeader.trim().split(/\s+/);

    if (scheme.toLowerCase() !== 'bearer' || !token) {
        return next(createUnauthorizedError());
    }

    let payload;
    
    try {
        payload = jwt.verify(token, process.env.JWT_SECRET, {
            algorithms: ['HS256'],
        });
    } catch {
        return next(createUnauthorizedError());
    }

    const userId = parsePostgresIntegerId(payload?.sub);

    if (userId === null) {
        return next(createUnauthorizedError());
    }

    const user = await findUserById(userId);

    if (!user) {
        return next(createUnauthorizedError());
    }

    req.user = {
        id: user.id,
        role: user.role,
    };

    return next();
};