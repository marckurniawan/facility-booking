import express from 'express';
import request from 'supertest';
import { jest } from '@jest/globals';
import { requireAdmin } from '../middleware/requireAdmin.js';
import { errorHandlerMiddleware } from '../middleware/errorHandler.js';

let authenticatedUser;
let consoleErrorSpy;

// Fake authentication middleware
const fakeAuthenticateToken = (req, res, next) => {
    if (authenticatedUser !== undefined) {
        req.user = authenticatedUser;
    }

    next();
};

const app = express();

// Protected test route
app.get(
    '/admin',
    fakeAuthenticateToken,
    requireAdmin,
    (req, res) => {
        res.status(200).json({
            message: 'Admin access granted',
        });
    }
);

app.use(errorHandlerMiddleware);

describe('requireAdmin middleware', () => {
    beforeEach(() => {
        authenticatedUser = undefined;

        consoleErrorSpy = jest
            .spyOn(console, 'error')
            .mockImplementation(() => { });
    });

    afterEach(() => {
        consoleErrorSpy.mockRestore();
    });

    test('returns 403 when the authenticated user is not an admin', async () => {
        authenticatedUser = {
            id: 1,
            role: 'user',
        };

        const response = await request(app).get('/admin');

        expect(response.status).toBe(403);

        expect(response.body).toEqual({
            message: 'Forbidden',
        });
    });

    test.each([
        ['another non-admin role', { id: 2, role: 'manager' }],
        ['a user without a role property', { id: 3 }],
    ])('returns 403 for %s', async (_description, user) => {
        authenticatedUser = user;

        const response = await request(app).get('/admin');

        expect(response.status).toBe(403);

        expect(response.body).toEqual({
            message: 'Forbidden',
        });
    });

    test('returns 500 when req.user is not populated', async () => {
        const response = await request(app).get('/admin');

        expect(response.status).toBe(500);

        expect(response.body).toEqual({
            message: 'Internal server error',
        });

        expect(consoleErrorSpy).toHaveBeenCalledWith(
            expect.objectContaining({
                message: expect.stringContaining('authenticateToken'),
            })
        );
    });
});