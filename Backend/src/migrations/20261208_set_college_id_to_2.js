import mysql from 'mysql2/promise';

/**
 * One-time migration to update the existing college's ID (and all college_id references)
 * to 2, and set career_gateway_college_id = '2' for Career Gateway tenant resolution.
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
      console.log('[Migration] No colleges found in database; skipping college ID update.');
      return;
    }

    const hasId2 = colleges.some((c) => Number(c.id) === 2);
    const targetCollege = hasId2
      ? colleges.find((c) => Number(c.id) === 2)
      : colleges[0];

    const oldId = Number(targetCollege.id);
    const newId = 2;

    await conn.query('SET FOREIGN_KEY_CHECKS = 0');

    if (oldId !== newId) {
      const [refTables] = await conn.query(
        `SELECT DISTINCT TABLE_NAME 
         FROM INFORMATION_SCHEMA.COLUMNS 
         WHERE TABLE_SCHEMA = DATABASE() 
           AND COLUMN_NAME = 'college_id' 
           AND TABLE_NAME != 'colleges'`
      );

      for (const row of refTables) {
        const tableName = row.TABLE_NAME;
        await conn.query(`UPDATE \`${tableName}\` SET college_id = ? WHERE college_id = ?`, [newId, oldId]);
      }

      await conn.query('UPDATE colleges SET id = ? WHERE id = ?', [newId, oldId]);
      console.log(`[Migration] Updated college '${targetCollege.name}' ID from ${oldId} to ${newId}.`);
    } else {
      console.log(`[Migration] College '${targetCollege.name}' already has ID ${newId}.`);
    }

    // Ensure career_gateway_college_id is also set to '2' if column exists
    const [cgCol] = await conn.query(
      `SELECT COUNT(*) AS cnt 
       FROM INFORMATION_SCHEMA.COLUMNS 
       WHERE TABLE_SCHEMA = DATABASE() 
         AND TABLE_NAME = 'colleges' 
         AND COLUMN_NAME = 'career_gateway_college_id'`
    );
    if (cgCol[0]?.cnt > 0) {
      await conn.query(`UPDATE colleges SET career_gateway_college_id = '2' WHERE id = ?`, [newId]);
    }

    await conn.query('ALTER TABLE colleges AUTO_INCREMENT = 3');
  } finally {
    await conn.query('SET FOREIGN_KEY_CHECKS = 1').catch(() => {});
    await conn.end();
  }
}
