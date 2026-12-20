import request from 'supertest';
import app from '../app.js';
import pool from '../db.js'; 
import bcrypt from 'bcrypt';
import { jest } from '@jest/globals';


beforeEach(async () => {
    await pool.query(
        'TRUNCATE users, facilities, bookings RESTART IDENTITY CASCADE'
    );
});

afterEach(() => {
    jest.restoreAllMocks();
});

describe('POST /register', () => {
  
    test('returns 201 and safe user data when registration succeeds', async () => {
        const response = await request(app)
            .post('/register')
            .send({
            username: 'username_test',
            email: 'users_test@example.com',
            password: 'StrongPassword123!',
            });

        expect(response.status).toBe(201);

        expect(response.body).toEqual({
            id: expect.any(Number),
            username: 'username_test',
            email: 'users_test@example.com',
            role: 'user',
        });

        expect(response.body).not.toHaveProperty('password');
        expect(response.body).not.toHaveProperty('password_hash');
    });

    test('stores the password as a bcrypt hash', async () => {
        const password = 'StrongPassword123!';

        await request(app)
            .post('/register')
            .send({
                username: 'username_hash_test',
                email: 'users_hash_test@example.com',
                password,
            })
            .expect(201);

        const result = await pool.query(
            'SELECT password_hash FROM users WHERE email = $1',
            ['users_hash_test@example.com']
        );

        expect(result.rows).toHaveLength(1);

        const storedHash = result.rows[0].password_hash;

        expect(storedHash).not.toBe(password);


        const isPasswordValid = await bcrypt.compare(
            password,
            storedHash
        );

        expect(isPasswordValid).toBe(true);
    });

    test('trims and lowercases the email', async () => {
        const email = ' userS_teSt@test.com  ';
        const expectedEmail = 'users_test@test.com';
        const response = await request(app)
            .post('/register')
            .send({
                username: 'username_test',
                email,
                password: 'StrongPassword123!'
            })
        expect(response.status).toBe(201);

        const result = await pool.query(`SELECT email FROM users 
                                         WHERE username  = $1`, ['username_test']);
        
        
        expect(result.rows).toHaveLength(1);
        expect(result.rows[0].email).toBe(expectedEmail);
    });

    test('rejects an email that differs only by letter case with 409', async () => {
        const response1 = await request(app)
            .post('/register')
            .send({
                username: 'username_test',
                email:'users_test@test.com',
                password: 'StrongPassword123!'
            });
        expect(response1.status).toBe(201);

        const response2 = await request(app)
            .post('/register')
            .send({
                username: 'username2_test',
                email:'usErS_Test@test.com',
                password: 'StrongPassword123!'
            });
        expect(response2.status).toBe(409);
        expect(response2.body).toEqual({
            message: 'Email already in use'
        });
            
        
    });

    test('rejects a username that differs only by letter case with 409', async () => {
        const response1 = await request(app)
            .post('/register')
            .send({
                username: 'username_test',
                email:'users_test@test.com',
                password: 'StrongPassword123!'
            });
        expect(response1.status).toBe(201);

        const response2 = await request(app)
            .post('/register')
            .send({
                username: 'userNAME_test',
                email:'users_test2@test.com',
                password: 'StrongPassword123!'
            });
        expect(response2.status).toBe(409)
        expect(response2.body).toEqual({
            message: 'Username already in use'
        });            
        
    });

    test('rejects role in the request body with 400', async () => {
        const response = await request(app)
            .post('/register')
            .send({
                username: 'username_test',
                email: 'users_test@test.com',
                password: 'StrongPassword123!',
                role: 'admin'
            });

        expect(response.status).toBe(400);
        expect(response.body).toEqual({
            message: 'Unexpected request field'
        });

        const result = await pool.query(
            'SELECT id FROM users WHERE email = $1',
            ['users_test@test.com']
        );

        expect(result.rows).toHaveLength(0);
    });

    test.each([
        {
            case: 'username absent',
            message: 'Username is required',
            body: {
                email: 'test@example.com',
                password: 'Password123!',
            },
        },
        {
            case: 'email absent',
            message: 'Email is required',
            body: {
                username: 'testuser',
                password: 'Password123!',
            },
        },
        {
            case: 'password absent',
            message: 'Password is required',
            body: {
                username: 'testuser',
                email: 'test@example.com',
            },
        },
        {
            case: 'username is null',
            message: 'Username is required',
            body: {
                username: null,
                email: 'test@example.com',
                password: 'Password123!',
            },
        },
        {
            case: 'email is null',
            message: 'Email is required',
            body: {
                username: 'testuser',
                email: null,
                password: 'Password123!',
            },
        },
        {
            case: 'password is null',
            message: 'Password is required',
            body: {
                username: 'testuser',
                email: 'test@example.com',
                password: null
            },
        },{
            case: 'username is an empty string',
            message: 'Username is required',
            body: {
                username: '',
                email: 'test@example.com',
                password: 'Password123!',
            },
        },
        {
            case: 'email is an empty string',
            message: 'Email is required',
            body: {
                username: 'testuser',
                email: '',
                password: 'Password123!',
            },
        },
        {
            case: 'password is an empty string',
            message: 'Password is required',
            body: {
                username: 'testuser',
                email: 'test@example.com',
                password: ''
            },
        },            
        {
            case: 'username contains only whitespace',
            message: 'Username is required',
            body: {
                username: '  ',
                email: 'test@example.com',
                password: 'Password123!',
            },
        },
        {
            case: 'email contains only whitespace',
            message: 'Email is required',
            body: {
                username: 'testuser',
                email: '  ',
                password: 'Password123!',
            },
        },
        {
            case: 'password contains only whitespace',
            message: 'Password is required',
            body: {
                username: 'testuser',
                email: 'test@example.com',
                password: '  '
            },
        },    
    ])('should reject registration when $case', async ({ message, body }) => {
        const response = await request(app)
            .post('/register')
            .send(body);

        expect(response.status).toBe(400);
        expect(response.body.message).toBe(message);
        
        const result = await pool.query('SELECT id FROM users');
        expect(result.rows).toHaveLength(0);
    });

    test.each([
        ['without body', undefined],
        ['array body', []]
    ])('rejects %s', async (description, body) => {
        let req = request(app).post('/register');

        if (body !== undefined) {
            req = req.send(body);
        }

        const response = await req;

        expect(response.status).toBe(400);
        expect(response.body.message).toBe(
            'Request body must be a JSON object'
        );

        const result = await pool.query(
            'SELECT id FROM users'
        );

        expect(result.rows).toHaveLength(0);
    });
    
    test.each([
        {
            invalid: 'username',
            message: 'Username must be a string',
            body: {
                username: 123,
                email: 'test@example.com',
                password: 'Password123!',
            },
        },
        {
            invalid: 'email',
            message: 'Email must be a string',
            body: {
                username: 'testuser',
                email: 123,
                password: 'Password123!',
            },
        },
        {
            invalid: 'password',
            message: 'Password must be a string',
            body: {
                username: 'testuser',
                email: 'test@example.com',
                password: 123,
            },
        },
        {
            invalid: 'username object',
            message: 'Username must be a string',
            body: {
                username: { a: 1 },
                email: 'test@example.com',
                password: 'Password123!',
            },
        },
        {
            invalid: 'username array',
            message: 'Username must be a string',
            body: {
                username: ['x'],
                email: 'test@example.com',
                password: 'Password123!',
            },
        },
    ])('rejects fields with invalid $invalid with 400', async ({message, body}) => {
        const response = await request(app)
            .post('/register')
            .send(body);

        expect(response.status).toBe(400);
        expect(response.body.message).toBe(message);
        
        const result = await pool.query('SELECT id FROM users');
        expect(result.rows).toHaveLength(0);
    });


    test.each([
        {
            boundary: 'one below minimum',
            password: 'a'.repeat(7),
            expectedStatus: 400,
            expectedMessage: 'Password must be at least 8 characters',
        },
        {
            boundary: 'minimum exactly',
            password: 'a'.repeat(8),
            expectedStatus: 201,
        },
        {
            boundary: 'maximum exactly',
            password: 'a'.repeat(72),
            expectedStatus: 201,
        },
        {
            boundary: 'one byte above maximum',
            password: 'a'.repeat(73),
            expectedStatus: 400,
            expectedMessage: 'Password must not exceed 72 bytes',
        },
        {
            boundary: 'emoji exceeding maximum bytes',
            password: '😀'.repeat(19),
            expectedStatus: 400,
            expectedMessage: 'Password must not exceed 72 bytes',
        },
        {
            boundary: 'four emoji below minimum',
            password: '😀'.repeat(4),
            expectedStatus: 400,
            expectedMessage: 'Password must be at least 8 characters',
        },
    ])('validates password at $boundary', async ({
        password,
        expectedStatus,
        expectedMessage,
    }) => {
        const response = await request(app)
            .post('/register')
            .send({
                username: 'testuser',
                email: 'test@example.com',
                password,
            });

        expect(response.status).toBe(expectedStatus);

        if (expectedStatus === 400) {
            expect(response.body.message).toBe(expectedMessage);

            const result = await pool.query('SELECT id FROM users');
            expect(result.rows).toHaveLength(0);
        }
    });

    test.each([
        {
            case: 'password contains leading whitespace',
            password: '   abcde',
        },
        {
            case: 'password contains internal whitespace',
            password: 'abc defg',
        },
    ])('$case should be accepted without removing whitespace', async ({ password }) => {
        const response = await request(app)
            .post('/register')
            .send({
                username: 'usn3Test',
                email: 'test@example.com',
                password,
            });

        expect(response.status).toBe(201);


        const result = await pool.query(
            'SELECT password_hash FROM users WHERE username = $1',
            ['usn3Test']
        );

        expect(result.rows).toHaveLength(1);

        const isPasswordPreserved = await bcrypt.compare(
            password,
            result.rows[0].password_hash
        );

        expect(isPasswordPreserved).toBe(true);

    });

    test('allows only one of two concurrent registrations with the same email', async () => {
        const email = 'concurrent.test@example.com';

        const responses = await Promise.all([
            request(app)
                .post('/register')
                .send({
                    username: 'usernameOne',
                    email,
                    password: 'ValidPassword123!',
                }),

            request(app)
                .post('/register')
                .send({
                    username: 'usernameTwo',
                    email,
                    password: 'ValidPassword123!',
                }),
        ]);

        const statuses = responses
            .map(response => response.status)
            .sort((a, b) => a - b);

        expect(statuses).toEqual([201, 409]);

        const conflictResponse = responses.find(
            response => response.status === 409
        );

        expect(conflictResponse.body.message).toBe('Email already in use');

        const result = await pool.query(
            'SELECT COUNT(*)::int AS count FROM users WHERE email = $1',
            [email]
        );

        expect(result.rows[0].count).toBe(1);
    });

    test(
    'preserves the original casing of the username',
    async () => {
        const response = await request(app)
            .post('/register')
            .send({
                username: 'usnTeSt88',
                email: 'emailtesting@test.com',
                password: 'ValidPassword33!'
        })
        expect(response.status).toBe(201);

        const createdUser = response.body;
        
        expect(createdUser.username).toBe('usnTeSt88')

        const result = await pool.query(
            'SELECT username FROM users WHERE id = $1', 
            [createdUser.id]
        )

        expect(result.rows).toHaveLength(1);
        expect(result.rows[0].username).toBe('usnTeSt88');
    });  
    
    test('rejects a malformed JSON body with 400', async () => {
        const response = await request(app)
            .post('/register')
            .set('Content-Type', 'application/json')
            .send('{bad json');
        
        expect(response.status).toBe(400);
        expect(response.headers['content-type']).toEqual(
            expect.stringContaining('json')
        );

        expect(response.body).toEqual({
            message: 'Invalid JSON body'
        });
        
        const result = await pool.query('SELECT id FROM users');

        expect(result.rows).toHaveLength(0);
    });

    test('should return 500 when an unexpected error occurs', async () => {
        jest.spyOn(pool, 'query')
            .mockRejectedValueOnce(new Error('boom'));

        const response = await request(app)
            .post('/register')
            .send({
                username: 'usnt3st',
                email: 'test@example.com',
                password: 'password123'
            });

        expect(response.status).toBe(500);

        expect(response.body).toEqual({
            message: 'Internal server error'
        });
    });
    it('should return 413 when request body exceeds the size limit', async () => {
        const response = await request(app)
            .post('/register')
            .send({
                username: 'a'.repeat(200_000)
            });

        expect(response.status).toBe(413);
    });
});

afterAll(async () => {
    await pool.end();
});