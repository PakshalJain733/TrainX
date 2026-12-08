import mysql from 'mysql2/promise';
import { initializeDatabase } from '../config/init_db.js';

/**
 * One-time migration to wipe all application tables (resets all AUTO_INCREMENT IDs to 1)
 * while preserving schema_migrations so it only runs once, then re-initializes the
 * ENV-only Super Admin account.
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

    const [tableRows] = await conn.query(
      `SELECT TABLE_NAME
       FROM INFORMATION_SCHEMA.TABLES
       WHERE TABLE_SCHEMA = DATABASE()
         AND TABLE_TYPE = 'BASE TABLE'
         AND TABLE_NAME != 'schema_migrations'`
    );

    for (const row of tableRows) {
      await conn.query(`TRUNCATE TABLE \`${row.TABLE_NAME}\``);
    }

    await conn.query('SET FOREIGN_KEY_CHECKS = 1');
    console.log(`[Migration] Truncated ${tableRows.length} table(s) and reset AUTO_INCREMENT to 1.`);
  } finally {
    await conn.query('SET FOREIGN_KEY_CHECKS = 1').catch(() => {});
    await conn.end();
  }

  await initializeDatabase();
}
