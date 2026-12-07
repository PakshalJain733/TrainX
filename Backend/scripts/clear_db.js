import 'dotenv/config';
import mysql from 'mysql2/promise';
import { initializeDatabase } from '../src/config/init_db.js';

async function clearDatabase() {
  console.log('=== CLEARING ALL DATA FROM DATABASE FOR FRESH REGISTER ===');
  
  try {
    const dbName = process.env.DB_NAME || 'training_portal_db';
    const conn = await mysql.createConnection({
      host: process.env.DB_HOST || 'localhost',
      port: parseInt(process.env.DB_PORT || '3306', 10),
      user: process.env.DB_USER || 'root',
      password: process.env.DB_PASSWORD || '',
      database: dbName,
    });

    console.log('[DB Clear] Connected to MySQL database:', dbName);

    // Disable foreign key checks to allow truncating all tables in any order
    await conn.query('SET FOREIGN_KEY_CHECKS = 0');

    const [tableRows] = await conn.query('SHOW TABLES');
    const tablesToClear = tableRows.map((row) => Object.values(row)[0]).filter(Boolean);

    for (const table of tablesToClear) {
      try {
        await conn.query(`TRUNCATE TABLE \`${table}\``);
        console.log(`[DB Clear] Truncated table: ${table}`);
      } catch (err) {
        console.log(`[DB Clear] Could not truncate ${table}: ${err.message}`);
      }
    }

    // Re-enable foreign key checks
    await conn.query('SET FOREIGN_KEY_CHECKS = 1');
    await conn.end();

    console.log('[DB Clear] All database tables successfully cleared!');
    console.log('[DB Clear] Re-initializing schema and ENV-only Super Admin...');
    
    await initializeDatabase();
    console.log('=== DATABASE RESET COMPLETED SUCCESSFULLY! READY FOR FRESH REGISTRATION ===');
    process.exit(0);
  } catch (error) {
    console.error('[DB Clear Error]', error);
    process.exit(1);
  }
}

clearDatabase();
