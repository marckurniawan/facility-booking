
import jwt from 'jsonwebtoken';
import request from 'supertest';
import app from '../app.js';
import pool from '../db.js';
import { SALT_ROUNDS } from '../constants.js';
import { jest } from '@jest/globals';
import bcrypt from 'bcrypt';

const userData = {
    username: 'username',
    email: 'username@example.com',
    password: 'Password123!'
};
const unknownEmail = 'missing.login@example.com';

const cleanupTestUser = async () => {
    await pool.query(
        'DELETE FROM users WHERE email = $1 OR username = $2',
        [userData.email, userData.username]
    );
};

beforeEach(async () => {
    await cleanupTestUser();
});

afterEach(async () => {
    await cleanupTestUser();
});

describe('POST /login', () => {
    test('returns a token and safe user data when credentials are valid', async () => {
        const registerResponse = await request(app)
            .post('/register')
            .send(userData);

        expect(registerResponse.status).toBe(201);

        const loginResponse = await request(app)
            .post('/login')
            .send({
                email: userData.email,
                password: userData.password
            });

        expect(loginResponse.status).toBe(200);

        expect(loginResponse.body).toEqual({
            token: expect.any(String),
            user: {
                id: expect.any(Number),
                username: userData.username,
                email: userData.email
            }
        });

        const payload = jwt.verify(
            loginResponse.body.token,
            process.env.JWT_SECRET,
            {
                algorithms: ['HS256']
            }
        );

        expect(payload).toEqual(
            expect.objectContaining({
                sub: String(loginResponse.body.user.id),
                iat: expect.any(Number),
                exp: expect.any(Number)
            })
        );

        expect(payload).not.toHaveProperty('role');

        expect(payload.exp - payload.iat).toBe(3600);
    });

    test('returns identical 401 status and complete response body for an unknown email and an incorrect password', async () => {
        const registerResponse = await request(app)
            .post('/register')
            .send(userData);

        expect(registerResponse.status).toBe(201);

        const wrongPasswordResponse = await request(app)
            .post('/login')
            .send({
                email: userData.email,
                password: 'WrongPassword123!'
            });

        const unknownEmailResponse = await request(app)
            .post('/login')
            .send({
                email: 'unknown@example.com',
                password: userData.password
            });

        expect(wrongPasswordResponse.status).toBe(401);
        expect(unknownEmailResponse.status).toBe(401);

        expect(unknownEmailResponse.body).toEqual(
            wrongPasswordResponse.body
        );

        expect(wrongPasswordResponse.body).toEqual({
            message: 'Invalid email or password'
        });
    });

    test('rejects an unknown user even when dummy comparison returns true', async () => {
        const compareSpy = jest
            .spyOn(bcrypt, 'compare')
            .mockResolvedValueOnce(true); //get rid of dependence on dummyPasswordHash so whatever dummyPasswordHash value is, it'll be set to be true

        try {
            const response = await request(app)
                .post('/login')
                .send({
                    email: unknownEmail,
                    password: 'any-password'
                });

            expect(compareSpy).toHaveBeenCalledTimes(1);

            expect(response.status).toBe(401);

            expect(response.body).toEqual({
                message: 'Invalid email or password'
            });

        } finally {
            compareSpy.mockRestore();
        }
    });
    test.each([
        {
            description: 'email is missing',
            loginData: {
                password: userData.password
            }
        },
        {
            description: 'password is missing',
            loginData: {
                email: userData.email
            }
        },
        {
            description: 'email is not a string',
            loginData: {
                email: 5,
                password: userData.password
            }
        },
        {
            description: 'password is not a string',
            loginData: {
                email: userData.email,
                password: []
            }
        }
    ])('returns 400 when $description', async ({ loginData }) => {
        const registerResponse = await request(app)
            .post('/register')
            .send(userData);

        expect(registerResponse.status).toBe(201);

        const loginResponse = await request(app)
            .post('/login')
            .send(loginData);

        expect(loginResponse.status).toBe(400);
    });

    test('allows login when the password contains leading and trailing spaces and matches exactly', async () => {
        const passwordWithSpaces = '  Password123!  ';

        const registerResponse = await request(app)
            .post('/register')
            .send({
                ...userData,
                password: passwordWithSpaces
            });

        expect(registerResponse.status).toBe(201);

        const loginResponse = await request(app)
            .post('/login')
            .send({
                email: userData.email,
                password: passwordWithSpaces
            });

        expect(loginResponse.status).toBe(200);

        expect(loginResponse.body.token).toEqual(
            expect.any(String)
        );

        const trimmedPasswordResponse = await request(app)
            .post('/login')
            .send({
                email: userData.email,
                password: passwordWithSpaces.trim()
            });

        expect(trimmedPasswordResponse.status).toBe(401);
    });

    test('allows login when email casing differs from the registered email', async () => {
        const registerResponse = await request(app)
            .post('/register')
            .send(userData);

        expect(registerResponse.status).toBe(201);

        const loginResponse = await request(app)
            .post('/login')
            .send({
                email: userData.email.toUpperCase(),
                password: userData.password
            });

        expect(loginResponse.status).toBe(200);

        expect(loginResponse.body.token).toEqual(
            expect.any(String)
        );

        expect(loginResponse.body.user.email).toBe(userData.email);
    });

    test('calls bcrypt.compare exactly once with a valid dummy hash when the user does not exist', async () => {
        const compareSpy = jest.spyOn(bcrypt, 'compare');

        try {
            const response = await request(app)
                .post('/login')
                .send({
                    email: unknownEmail,
                    password: 'Password123!'
                });

            expect(response.status).toBe(401);

            expect(compareSpy).toHaveBeenCalledTimes(1);

            const [comparedPassword, dummyHash] =
                compareSpy.mock.calls[0];

            expect(comparedPassword).toBe('Password123!');

            expect(dummyHash).toMatch(
                /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/
            );

            expect(bcrypt.getRounds(dummyHash)).toBe(SALT_ROUNDS);

        } finally {
            compareSpy.mockRestore();
        }
    });

    test.each([
        {
            description: 'request has no body but includes Content-Type header',
            requestBody: undefined,
            setContentType: true,
            expectedMessage: 'Email is required'
        },
        {
            description: 'request has no body and no Content-Type header',
            requestBody: undefined,
            setContentType: false,
            expectedMessage: 'Request body must be a JSON object'
        },
        {
            description: 'request body is an array',
            requestBody: [],
            setContentType: false,
            expectedMessage: 'Request body must be a JSON object'
        },
        {
            description: 'request body is an empty object',
            requestBody: {},
            setContentType: false,
            expectedMessage: 'Email is required'
        }
    ])(
        'returns 400 when $description',
        async ({ requestBody, setContentType, expectedMessage }) => {
            const loginRequest = request(app).post('/login');

            if (setContentType) {
                loginRequest.set('Content-Type', 'application/json');
            }

            if (requestBody !== undefined) {
                loginRequest.send(requestBody);
            }

            const response = await loginRequest;

            expect(response.status).toBe(400);

            expect(response.body).toEqual({
                message: expectedMessage
            });
        }
    );

    test('returns 400 when login request contains unknown fields', async () => {
        const registerResponse = await request(app)
            .post('/register')
            .send(userData);

        expect(registerResponse.status).toBe(201);

        const loginResponse = await request(app)
            .post('/login')
            .send({
                email: userData.email,
                password: userData.password,
                unexpectedField: true
            });

        expect(loginResponse.status).toBe(400);

        expect(loginResponse.body).toEqual({
            message: 'Unexpected request field'
        });
    });

    test('returns 400 when password contains only whitespace', async () => {
        const registerResponse = await request(app)
            .post('/register')
            .send(userData);

        expect(registerResponse.status).toBe(201);

        const querySpy = jest.spyOn(pool, 'query');

        try {
            const response = await request(app)
                .post('/login')
                .send({
                    email: userData.email,
                    password: '   '
                });

            expect(response.status).toBe(400);

            expect(querySpy).not.toHaveBeenCalled();

        } finally {
            querySpy.mockRestore();
        }
    });
    test('accepts a 72-byte password but rejects a 73-byte password', async () => {
        const password72 = userData.password + 'A'.repeat(60);

        expect(Buffer.byteLength(password72, 'utf8')).toBe(72);

        const registerResponse = await request(app)
            .post('/register')
            .send({
                ...userData,
                password: password72
            });

        expect(registerResponse.status).toBe(201);

        const validLoginResponse = await request(app)
            .post('/login')
            .send({
                email: userData.email,
                password: password72
            });

        expect(validLoginResponse.status).toBe(200);

        const overLimitLoginResponse = await request(app)
            .post('/login')
            .send({
                email: userData.email,
                password: password72 + 'B'
            });

        expect(Buffer.byteLength(password72 + 'B', 'utf8')).toBe(73);
        expect(overLimitLoginResponse.status).toBe(400);
    });
    test('validates password length based on UTF-8 bytes rather than character count', async () => {
        const password36Chars = 'Aa1!' + 'é'.repeat(28) + '€'.repeat(4);

        expect(password36Chars.length).toBe(36);
        expect(Buffer.byteLength(password36Chars, 'utf8')).toBe(72);

        const registerResponse = await request(app)
            .post('/register')
            .send({
                ...userData,
                password: password36Chars
            });

        expect(registerResponse.status).toBe(201);

        const validLoginResponse = await request(app)
            .post('/login')
            .send({
                email: userData.email,
                password: password36Chars
            });

        expect(validLoginResponse.status).toBe(200);

        const password37Chars = password36Chars + 'é';

        expect(password37Chars.length).toBe(37);
        expect(Buffer.byteLength(password37Chars, 'utf8')).toBe(74);

        const overLimitLoginResponse = await request(app)
            .post('/login')
            .send({
                email: userData.email,
                password: password37Chars
            });

        expect(overLimitLoginResponse.status).toBe(400);
    }); 
    test('rejects a modified 70-byte password with a 2-byte suffix', async () => {
        const password70 = userData.password + 'A'.repeat(58);

        expect(Buffer.byteLength(password70, 'utf8')).toBe(70);

        const registerResponse = await request(app)
            .post('/register')
            .send({
                ...userData,
                password: password70
            });

        expect(registerResponse.status).toBe(201);

        const modifiedPassword = password70 + 'é';

        expect(Buffer.byteLength(modifiedPassword, 'utf8')).toBe(72);

        const loginResponse = await request(app)
            .post('/login')
            .send({
                email: userData.email,
                password: modifiedPassword
            });

        expect(loginResponse.status).toBe(401);
    });
    test('returns 401 when an existing user submits an incorrect short password', async () => {
        const registerResponse = await request(app)
            .post('/register')
            .send(userData);

        expect(registerResponse.status).toBe(201);

        const loginResponse = await request(app)
            .post('/login')
            .send({
                email: userData.email,
                password: 'abc'
            });

        expect(loginResponse.status).toBe(401);

        expect(loginResponse.body).toEqual({
            message: 'Invalid email or password'
        });
    });
});

afterAll(async () => {
    await pool.end();
});
