import express from 'express';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { afterEach, jest } from '@jest/globals';

import { authenticateToken } from '../middleware/authenticateToken.js';
import { errorHandlerMiddleware } from '../middleware/errorHandler.js';

import pool from '../db.js';
import { MAX_POSTGRES_INTEGER } from '../constants.js';

const app = express();

// Protected test route
app.get(
    '/protected',
    authenticateToken,
    (req, res) => {
        res.status(200).json({
            message: 'Access granted',
            user: req.user,
        });
    }
);

app.use(errorHandlerMiddleware);

// Helper 
const expectUnauthorizedResponse = (response) => {
    expect(response.status).toBe(401);

    expect(response.body).toEqual({
        message: 'Authentication failed',
    });
};

describe('authenticateToken middleware', () => {
    afterEach(() => {
        jest.restoreAllMocks();
    });

    describe('Authorization header', () => {
        test('rejects a request without an Authorization header', async () => {
            const response = await request(app)
                .get('/protected');

            expectUnauthorizedResponse(response);
        });

        test('rejects an Authorization header with a scheme other than Bearer', async () => {
            const validToken = jwt.sign(
                { sub: '1' },
                process.env.JWT_SECRET,
                {
                    algorithm: 'HS256',
                    expiresIn: '1h',
                }
            );

            const response = await request(app)
                .get('/protected')
                .set('Authorization', `Basic ${validToken}`);

            expectUnauthorizedResponse(response);
        });

        test('rejects an empty Bearer token', async () => {
            const response = await request(app)
                .get('/protected')
                .set('Authorization', 'Bearer ');

            expectUnauthorizedResponse(response);
        });

        test('accepts a lowercase bearer scheme', async () => {
            jest.spyOn(pool, 'query').mockResolvedValue({
                rows: [
                    {
                        id: 1,
                        role: 'admin',
                    },
                ],
            });

            const token = jwt.sign(
                { sub: '1' },
                process.env.JWT_SECRET,
                {
                    algorithm: 'HS256',
                    expiresIn: '1h',
                }
            );

            const response = await request(app)
                .get('/protected')
                .set('Authorization', `bearer ${token}`);

            expect(response.status).toBe(200);
        });
    });

    describe('JWT verification', () => {
        test('rejects a malformed JWT', async () => {
            const response = await request(app)
                .get('/protected')
                .set('Authorization', 'Bearer not-a-valid-jwt');

            expectUnauthorizedResponse(response);
        });

        test('rejects a token with an invalid signature', async () => {
            const token = jwt.sign(
                { sub: '1' },
                `${process.env.JWT_SECRET}-wrong`,
                {
                    algorithm: 'HS256',
                    expiresIn: '1h',
                }
            );

            const response = await request(app)
                .get('/protected')
                .set('Authorization', `Bearer ${token}`);

            expectUnauthorizedResponse(response);
        });

        test('rejects an expired token', async () => {
            const token = jwt.sign(
                {
                    sub: '1',
                    exp: Math.floor(Date.now() / 1000) - 60,
                },
                process.env.JWT_SECRET,
                {
                    algorithm: 'HS256',
                }
            );

            const response = await request(app)
                .get('/protected')
                .set('Authorization', `Bearer ${token}`);

            expectUnauthorizedResponse(response);
        });

        test('rejects a token that is not active yet', async () => {
            const token = jwt.sign(
                { sub: '1' },
                process.env.JWT_SECRET,
                {
                    algorithm: 'HS256',
                    notBefore: '1m',
                    expiresIn: '1h',
                }
            );

            const response = await request(app)
                .get('/protected')
                .set('Authorization', `Bearer ${token}`);

            expectUnauthorizedResponse(response);
        });

        test('rejects a token signed using HS384', async () => {
            const token = jwt.sign(
                { sub: '1' },
                process.env.JWT_SECRET,
                {
                    algorithm: 'HS384',
                    expiresIn: '1h',
                }
            );

            const response = await request(app)
                .get('/protected')
                .set('Authorization', `Bearer ${token}`);

            expectUnauthorizedResponse(response);
        });

        test('rejects a token signed using HS512', async () => {
            const token = jwt.sign(
                { sub: '1' },
                process.env.JWT_SECRET,
                {
                    algorithm: 'HS512',
                    expiresIn: '1h',
                }
            );

            const response = await request(app)
                .get('/protected')
                .set('Authorization', `Bearer ${token}`);

            expectUnauthorizedResponse(response);
        });

        test('rejects a token signed using the none algorithm', async () => {
            const token = jwt.sign(
                { sub: '1' },
                null,
                {
                    algorithm: 'none',
                    expiresIn: '1h',
                }
            );

            const decoded = jwt.decode(token, {
                complete: true,
            });

            expect(decoded.header.alg).toBe('none');
            expect(decoded.payload.sub).toBe('1');

            const response = await request(app)
                .get('/protected')
                .set('Authorization', `Bearer ${token}`);

            expectUnauthorizedResponse(response);
        });
    });

    describe('Subject validation', () => {
        let poolQuerySpy;

        beforeEach(() => {
            poolQuerySpy = jest
                .spyOn(pool, 'query')
                .mockResolvedValue({
                    rows: [
                        {
                            id: 1,
                            username: 'test_user',
                            email: 'test@example.com',
                            role: 'admin',
                        },
                    ],
                });
        });

        afterEach(() => {
            poolQuerySpy.mockRestore();
        });
        
        test('rejects a token without a sub claim', async () => {
            const token = jwt.sign(
                {},
                process.env.JWT_SECRET,
                {
                    algorithm: 'HS256',
                    expiresIn: '1h',
                }
            );

            const response = await request(app)
                .get('/protected')
                .set('Authorization', `Bearer ${token}`);

            expectUnauthorizedResponse(response);
        });

        test('rejects a sub claim that is not a string', async () => {
            const token = jwt.sign(
                { sub: 1 },
                process.env.JWT_SECRET,
                {
                    algorithm: 'HS256',
                    expiresIn: '1h',
                }
            );

            const response = await request(app)
                .get('/protected')
                .set('Authorization', `Bearer ${token}`);

            expectUnauthorizedResponse(response);
        });

        test.each([
            ['zero', '0'],
            ['negative number', '-1'],
            ['non-numeric text', 'abc'],
            ['scientific notation', '1e3'],
            ['hexadecimal notation', '0x10'],
            ['explicit plus sign', '+1'],
            ['decimal notation', '1.0'],
            ['leading zero', '01'],
        ])(
            'rejects a sub claim that is not a valid positive integer string (%s)',
            async (_description, sub) => {
                const token = jwt.sign(
                    { sub },
                    process.env.JWT_SECRET,
                    {
                        algorithm: 'HS256',
                        expiresIn: '1h',
                    }
                );

                const response = await request(app)
                    .get('/protected')
                    .set('Authorization', `Bearer ${token}`);

                expectUnauthorizedResponse(response);
            }
        );

        test('rejects a sub claim outside the database ID range', async () => {
            const token = jwt.sign(
                { sub: String(MAX_POSTGRES_INTEGER + 1) },
                process.env.JWT_SECRET,
                {
                    algorithm: 'HS256',
                    expiresIn: '1h',
                }
            );

            const response = await request(app)
                .get('/protected')
                .set('Authorization', `Bearer ${token}`);

            expectUnauthorizedResponse(response);
        });

        test('passes the converted numeric user ID to the database query', async () => {
            const poolQuerySpy = jest.spyOn(pool, 'query').mockResolvedValue({
                rows: [
                    {
                        id: 1,
                        username: 'test-user',
                        email: 'test@example.com',
                        password_hash: 'mock-password-hash',
                        role: 'user',
                    },
                ],
            });

            const token = jwt.sign(
                { sub: '1' },
                process.env.JWT_SECRET,
                {
                    algorithm: 'HS256',
                    expiresIn: '1h',
                }
            );

            const response = await request(app)
                .get('/protected')
                .set('Authorization', `Bearer ${token}`);

            expect(poolQuerySpy).toHaveBeenCalledWith(
                expect.any(String),
                [1]
            );
        });
        test('accepts a sub claim at the maximum database ID', async () => {
            const poolQuerySpy = jest.spyOn(pool, 'query').mockResolvedValue({
                rows: [
                    {
                        id: MAX_POSTGRES_INTEGER,
                        role: 'admin',
                    },
                ],
            });

            const token = jwt.sign(
                { sub: String(MAX_POSTGRES_INTEGER) },
                process.env.JWT_SECRET,
                {
                    algorithm: 'HS256',
                    expiresIn: '1h',
                }
            );

            const response = await request(app)
                .get('/protected')
                .set('Authorization', `Bearer ${token}`);

            expect(response.status).toBe(200);

            expect(poolQuerySpy).toHaveBeenCalledWith(
                expect.any(String),
                [MAX_POSTGRES_INTEGER]
            );
        });
    });

    describe('User lookup', () => {
        test('rejects a valid token when the user does not exist', async () => {
            const poolQuerySpy = jest.spyOn(pool, 'query').mockResolvedValue({
                rows: [],
            });

            const token = jwt.sign(
                { sub: '1' },
                process.env.JWT_SECRET,
                {
                    algorithm: 'HS256',
                    expiresIn: '1h',
                }
            );

            const response = await request(app)
                .get('/protected')
                .set('Authorization', `Bearer ${token}`);

            expect(poolQuerySpy).toHaveBeenCalledTimes(1);

            expect(poolQuerySpy).toHaveBeenCalledWith(
                expect.any(String),
                [1]
            );

            expectUnauthorizedResponse(response);
        });

        test('attaches database-backed user ID and role to req.user without exposing password_hash', async () => {
            jest.spyOn(pool, 'query').mockResolvedValue({
                rows: [
                    {
                        id: 1,
                        role: 'admin',
                        password_hash: 'sensitive-password-hash',
                    },
                ],
            });

            const token = jwt.sign(
                {
                    sub: '1',
                    role: 'user',
                },
                process.env.JWT_SECRET,
                {
                    algorithm: 'HS256',
                    expiresIn: '1h',
                }
            );

            const response = await request(app)
                .get('/protected')
                .set('Authorization', `Bearer ${token}`);

            expect(response.status).toBe(200);

            expect(response.body.user).toEqual({
                id: 1,
                role: 'admin',
            });
        });

        test('does not query the database when JWT verification fails', async () => {
            const poolQuerySpy = jest.spyOn(pool, 'query').mockResolvedValue({
                rows: [],
            });

            const token = jwt.sign(
                { sub: '1' },
                `${process.env.JWT_SECRET}-wrong`,
                {
                    algorithm: 'HS256',
                    expiresIn: '1h',
                }
            );

            const response = await request(app)
                .get('/protected')
                .set('Authorization', `Bearer ${token}`);

            expectUnauthorizedResponse(response);

            expect(poolQuerySpy).not.toHaveBeenCalled();
        });

        test('does not query the database when sub validation fails', async () => {
            const poolQuerySpy = jest.spyOn(pool, 'query').mockResolvedValue({
                rows: [],
            });

            const token = jwt.sign(
                { sub: '0' },
                process.env.JWT_SECRET,
                {
                    algorithm: 'HS256',
                    expiresIn: '1h',
                }
            );

            const response = await request(app)
                .get('/protected')
                .set('Authorization', `Bearer ${token}`);

            expectUnauthorizedResponse(response);

            expect(poolQuerySpy).not.toHaveBeenCalled();
        });

        test('propagates database lookup errors', async () => {
            const databaseError = new Error(
                'Database connection failed: db-primary.internal:5432'
            );

            const poolQuerySpy = jest.spyOn(pool, 'query')
                .mockRejectedValue(databaseError);

            const token = jwt.sign(
                { sub: '1' },
                process.env.JWT_SECRET,
                {
                    algorithm: 'HS256',
                    expiresIn: '1h',
                }
            );

            const response = await request(app)
                .get('/protected')
                .set('Authorization', `Bearer ${token}`);

            expect(poolQuerySpy).toHaveBeenCalledWith(
                expect.any(String),
                [1]
            );

            expect(response.status).toBe(500);

            expect(response.body).toEqual({
                message: 'Internal server error',
            });
        });
    });
});