import request from 'supertest';

import app from '../app.js';
import pool from '../db.js';
import { MAX_POSTGRES_INTEGER } from '../constants.js';


const insertFacility = async ({
    name,
    description = null,
    location,
    capacity,
    status = 'active',
}) => {
    const result = await pool.query(
        `
            INSERT INTO facilities (
                name,
                description,
                location,
                capacity,
                status
            )
            VALUES ($1, $2, $3, $4, $5)
            RETURNING id, name
        `,
        [name, description, location, capacity, status]
    );

    return result.rows[0];
};

beforeEach(async () => {
    await pool.query('DELETE FROM bookings');
    await pool.query('DELETE FROM facilities');
});

afterAll(async () => {
    await pool.end();
});

describe('GET /facilities', () => {
    test('returns 200 with an empty array when no facilities exist', async () => {
        const response = await request(app)
            .get('/facilities');

        expect(response.status).toBe(200);
        expect(response.body).toEqual([]);
    });

    test('returns facilities ordered by name ascending and id ascending', async () => {
        const zulu = await insertFacility({
            name: 'Zulu Hall',
            location: 'Building Z',
            capacity: 100,
        });

        const betaOlder = await insertFacility({
            name: 'Beta Room',
            location: 'Building A',
            capacity: 20,
        });

        const alpha = await insertFacility({
            name: 'Alpha Hall',
            location: 'Building A',
            capacity: 50,
        });

        const betaNewer = await insertFacility({
            name: 'Beta Room',
            location: 'Building B',
            capacity: 30,
        });

        await pool.query(
            `
                UPDATE facilities
                SET description = $1
                WHERE id = $2
            `,
            ['Updated after insertion', betaOlder.id]
        );

        const response = await request(app)
            .get('/facilities');

        expect(response.status).toBe(200);

        expect(
            response.body.map(({ id, name }) => ({ id, name }))
        ).toEqual([
            { id: alpha.id, name: 'Alpha Hall' },
            { id: betaOlder.id, name: 'Beta Room' },
            { id: betaNewer.id, name: 'Beta Room' },
            { id: zulu.id, name: 'Zulu Hall' },
        ]);
    });

    test('includes inactive facilities and their status', async () => {
        const activeFacility = await insertFacility({
            name: 'Active Hall',
            description: 'Available for booking',
            location: 'Building A',
            capacity: 30,
            status: 'active',
        });

        const inactiveFacility = await insertFacility({
            name: 'Inactive Hall',
            description: 'Currently unavailable',
            location: 'Building B',
            capacity: 20,
            status: 'inactive',
        });

        const response = await request(app)
            .get('/facilities');

        expect(response.status).toBe(200);

        expect(
            response.body.map(({ id, status }) => ({ id, status }))
        ).toStrictEqual([
            {
                id: activeFacility.id,
                status: 'active',
            },
            {
                id: inactiveFacility.id,
                status: 'inactive',
            },
        ]);
    });

    test('returns only the public facility fields', async () => {
        const facility = await insertFacility({
            name: 'Meeting Room',
            description: null,
            location: 'Building A',
            capacity: 12,
            status: 'active',
        });

        const response = await request(app)
            .get('/facilities');

        expect(response.status).toBe(200);

        expect(response.body).toStrictEqual([
            {
                id: facility.id,
                name: 'Meeting Room',
                description: null,
                location: 'Building A',
                capacity: 12,
                status: 'active',
            },
        ]);
    });
});

describe('GET /facilities/:id', () => {

    test('returns 200 with the requested inactive facility', async () => {
        const targetFacility = await insertFacility({
            name: 'Inactive Meeting Room',
            description: 'Temporarily unavailable',
            location: 'Building B',
            capacity: 20,
            status: 'inactive',
        });

        const response = await request(app)
            .get(`/facilities/${targetFacility.id}`);

        expect(response.status).toBe(200);

        expect(response.body).toStrictEqual({
            id: targetFacility.id,
            name: 'Inactive Meeting Room',
            description: 'Temporarily unavailable',
            location: 'Building B',
            capacity: 20,
            status: 'inactive',
        });
    });

    test('returns 404 when a valid facility ID does not exist', async () => {
        const facility = await insertFacility({
            name: 'Facility to be deleted',
            description: 'Temporary test facility',
            location: 'Building A',
            capacity: 10,
            status: 'active',
        });

        await pool.query(
            'DELETE FROM facilities WHERE id = $1',
            [facility.id]
        );

        const response = await request(app)
            .get(`/facilities/${facility.id}`);

        expect(response.status).toBe(404);

        expect(response.body).toStrictEqual({
            message: 'Facility not found',
        });
    });

    test.each([
        'abc',
        '0',
        '-1',
        '1.5',
        String(MAX_POSTGRES_INTEGER + 1),
    ])(
        'returns 400 for invalid facility ID "%s"',
        async (id) => {
            const response = await request(app)
                .get(`/facilities/${id}`);

            expect(response.status).toBe(400);

            expect(response.body).toStrictEqual({
                message: 'Invalid facility ID',
            });
        }
    );


    test('returns 200 with the requested active facility', async () => {
        await insertFacility({
            name: 'First Facility',
            description: 'First facility description',
            location: 'Building A',
            capacity: 10,
            status: 'active',
        });

        const targetFacility = await insertFacility({
            name: 'Second Facility',
            description: null,
            location: 'Building B',
            capacity: 20,
            status: 'active',
        });

        const response = await request(app)
            .get(`/facilities/${targetFacility.id}`);

        expect(response.status).toBe(200);

        expect(response.body).toStrictEqual({
            id: targetFacility.id,
            name: 'Second Facility',
            description: null,
            location: 'Building B',
            capacity: 20,
            status: 'active',
        });
    });
});