import mysql from 'mysql2/promise';
import { initializeDatabase } from '../config/init_db.js';

/**
 * One-time migration to wipe all application data while preserving schema_migrations,
 * then re-seed only the Super Admin account configured in .env.
 */
export async function up() {
  const dbName = process.env.DB_NAME || 'training_portal_db';
  const dbSsl = process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : undefined;

  const conn = await mysql.createConnection({
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '3306', 10),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: dbName,
    ...(dbSsl ? { ssl: dbSsl } : {}),
  });

  try {
    await conn.query('SET FOREIGN_KEY_CHECKS = 0');

    const [tableRows] = await conn.query('SHOW TABLES');
    const tables = tableRows
      .map((row) => Object.values(row)[0])
      .filter((table) => table && table !== 'schema_migrations');

    for (const table of tables) {
      await conn.query(`TRUNCATE TABLE \`${table}\``);
    }

    await conn.query('SET FOREIGN_KEY_CHECKS = 1');
  } finally {
    await conn.end();
  }

  // Re-initialize Super Admin strictly from .env
  await initializeDatabase();
}
