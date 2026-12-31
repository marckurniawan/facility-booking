import pool from '../db.js';

export const findAllFacilities = async () => {
    const result = await pool.query(`
        SELECT
            id,
            name,
            description,
            location,
            capacity,
            status
        FROM facilities
        ORDER BY name ASC, id ASC
    `);

    return result.rows;
};

export const findFacilityById = async (id) => {
    const result = await pool.query(
        `
            SELECT
                id,
                name,
                description,
                location,
                capacity,
                status
            FROM facilities
            WHERE id = $1
        `,
        [id]
    );

    return result.rows[0] ?? null;
};