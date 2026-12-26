import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { insertUser, findUserByEmail } from '../repositories/userRepository.js';
import { AppError } from '../utils/AppError.js';
import { SALT_ROUNDS } from '../constants.js';

const DUMMY_PASSWORD_HASH = await bcrypt.hash(
    'dummy-password-for-timing-check',
    SALT_ROUNDS
);

export default DUMMY_PASSWORD_HASH;

const EMAIL_UNIQUE_CONSTRAINT = 'users_email_lower_unique';
const USERNAME_UNIQUE_CONSTRAINT = 'users_username_lower_unique';
const createInvalidCredentialsError = () => {
    return new AppError('Invalid email or password', 401);
};

export const register = async ({ username, email, password }) => {
    const normalizedEmail = email.trim().toLowerCase();
    const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
    const userData = {
        username,
        email: normalizedEmail,
        passwordHash
    };
    try {
        const user = await insertUser(userData);

        return user;
    } catch (err) {
        if (err.code !== '23505') {
            throw err;
        }

        if (err.constraint === EMAIL_UNIQUE_CONSTRAINT) {
            throw new AppError('Email already in use', 409);
        }

        if (err.constraint === USERNAME_UNIQUE_CONSTRAINT) {
            throw new AppError('Username already in use', 409);
        }

        throw err;
    }
};

export const login = async (email, password) => {
    const normalizedEmail = email.trim().toLowerCase();

    const user = await findUserByEmail(normalizedEmail);

    const hashToCompare = user
        ? user.password_hash
        : DUMMY_PASSWORD_HASH;

    const isPasswordValid = await bcrypt.compare(
        password,
        hashToCompare
    );

    if (!user || !isPasswordValid) {
        throw createInvalidCredentialsError();
    }

    const token = jwt.sign(
        {},
        process.env.JWT_SECRET,
        {
            subject: String(user.id),
            expiresIn: '1h',
            algorithm: 'HS256'
        }
    );

    return {
        token,
        user: {
            id: user.id,
            username: user.username,
            email: user.email
        }
    };
};