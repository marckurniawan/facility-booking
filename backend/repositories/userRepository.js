import pool from '../db.js';

export const insertUser = async ({ username, email, passwordHash }) => {
    const result = await pool.query(
        `INSERT INTO users (username, email, password_hash)
         VALUES ($1, $2, $3)
         RETURNING id, username, email, role`,
        [username, email, passwordHash]
    );

    return result.rows[0];
};

export const findUserByEmail = async (email) => {
    const result = await pool.query(
        `SELECT id, username, email, password_hash
         FROM users
         WHERE LOWER(email) = $1`,
        [email]
    );

    return result.rows[0] ?? null;
};

export const findUserById = async (userId) => {
    const result = await pool.query(
        `SELECT id, role
         FROM users
         WHERE id = $1`,
        [userId]
    );

    return result.rows[0] ?? null;
};