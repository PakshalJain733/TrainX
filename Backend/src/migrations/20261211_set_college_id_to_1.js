import mysql from 'mysql2/promise';

/**
 * One-time migration to move the existing college (e.g. id = 2 or 4) to id = 1
 * along with all college_id references in base tables.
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
    const [colleges] = await conn.query('SELECT id, name FROM colleges ORDER BY id ASC');
    if (!colleges || colleges.length === 0) {
      console.log('[Migration] No colleges found; skipping.');
      return;
    }

    const alreadyHas1 = colleges.some((c) => Number(c.id) === 1);
    const target = alreadyHas1
      ? colleges.find((c) => Number(c.id) === 1)
      : colleges[0];

    const oldId = Number(target.id);
    const newId = 1;

    await conn.query('SET FOREIGN_KEY_CHECKS = 0');

    if (oldId !== newId) {
      const [refTables] = await conn.query(
        `SELECT DISTINCT c.TABLE_NAME
         FROM INFORMATION_SCHEMA.COLUMNS c
         INNER JOIN INFORMATION_SCHEMA.TABLES t
           ON t.TABLE_SCHEMA = c.TABLE_SCHEMA AND t.TABLE_NAME = c.TABLE_NAME
         WHERE c.TABLE_SCHEMA = DATABASE()
           AND c.COLUMN_NAME = 'college_id'
           AND c.TABLE_NAME != 'colleges'
           AND t.TABLE_TYPE = 'BASE TABLE'`
      );

      for (const row of refTables) {
        await conn.query(`UPDATE \`${row.TABLE_NAME}\` SET college_id = ? WHERE college_id = ?`, [newId, oldId]);
      }

      await conn.query('UPDATE colleges SET id = ? WHERE id = ?', [newId, oldId]);
      console.log(`[Migration] Updated college '${target.name}' ID from ${oldId} to ${newId}.`);
    } else {
      console.log(`[Migration] College '${target.name}' already has ID ${newId}.`);
    }

    const [cgCol] = await conn.query(
      `SELECT COUNT(*) AS cnt
       FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE()
         AND TABLE_NAME = 'colleges'
         AND COLUMN_NAME = 'career_gateway_college_id'`
    );
    if (cgCol[0]?.cnt > 0) {
      await conn.query(`UPDATE colleges SET career_gateway_college_id = '1' WHERE id = ?`, [newId]);
    }

    await conn.query('ALTER TABLE colleges AUTO_INCREMENT = 2');
  } finally {
    await conn.query('SET FOREIGN_KEY_CHECKS = 1').catch(() => {});
    await conn.end();
  }
}
