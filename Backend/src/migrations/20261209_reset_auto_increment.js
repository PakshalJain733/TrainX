import mysql from 'mysql2/promise';

/**
 * One-time migration to reset AUTO_INCREMENT on all tables (excluding schema_migrations).
 * In MySQL/InnoDB, setting AUTO_INCREMENT = 1 resets empty tables to 1 and non-empty
 * tables to MAX(id) + 1 without deleting any data.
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
    const [tables] = await conn.query(
      `SELECT TABLE_NAME 
       FROM INFORMATION_SCHEMA.TABLES 
       WHERE TABLE_SCHEMA = DATABASE() 
         AND AUTO_INCREMENT IS NOT NULL 
         AND TABLE_NAME != 'schema_migrations'`
    );

    for (const row of tables) {
      const tableName = row.TABLE_NAME;
      await conn.query(`ALTER TABLE \`${tableName}\` AUTO_INCREMENT = 1`);
    }

    console.log(`[Migration] Reset AUTO_INCREMENT on ${tables.length} table(s).`);
  } finally {
    await conn.end();
  }
}
