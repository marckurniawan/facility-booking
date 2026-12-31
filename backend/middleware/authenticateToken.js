import { AppError } from '../utils/AppError.js';
import jwt from 'jsonwebtoken';
import { MAX_USER_ID } from '../constants.js';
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

    if (
        typeof payload?.sub !== 'string' ||
        !/^[1-9]\d*$/.test(payload.sub) ||
        BigInt(payload.sub) > BigInt(MAX_USER_ID)
    ) {
        return next(createUnauthorizedError());
    }

    const userId = Number(payload.sub);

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