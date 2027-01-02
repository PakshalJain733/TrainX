import 'dotenv/config';
import mysql from 'mysql2/promise';

const dbHost = process.env.DB_HOST || 'localhost';
const dbPort = parseInt(process.env.DB_PORT || '3307', 10);
const dbUser = process.env.DB_USER || 'root';
const dbPassword = process.env.DB_PASSWORD || '';
const dbName = process.env.DB_NAME || 'training_portal_db';
const dbSsl = process.env.DB_SSL === 'true' 
  ? { 
      rejectUnauthorized: process.env.DB_SSL_REJECT_UNAUTHORIZED === 'false' ? false : true,
      ...(process.env.DB_SSL_CA ? { ca: process.env.DB_SSL_CA } : {})
    } 
  : undefined;
const connectTimeout = parseInt(process.env.DB_CONNECT_TIMEOUT || '15000', 10);
const isLocalDbHost = ['localhost', '127.0.0.1', '::1'].includes(String(dbHost).trim().toLowerCase());
const allowPublicKeyRetrieval =
  !dbSsl && (process.env.DB_ALLOW_PUBLIC_KEY_RETRIEVAL === 'true' || isLocalDbHost);

export const pool = mysql.createPool({
  host: dbHost,
  port: dbPort,
  user: dbUser,
  password: dbPassword,
  database: dbName,
  waitForConnections: true,
  connectionLimit: parseInt(process.env.DB_CONNECTION_LIMIT || '40', 10),
  queueLimit: parseInt(process.env.DB_QUEUE_LIMIT || '500', 10),
  enableKeepAlive: true,
  keepAliveInitialDelay: 10000,
  ...(dbSsl ? { ssl: dbSsl } : {}),
  ...(allowPublicKeyRetrieval ? { allowPublicKeyRetrieval: true } : {}),
  connectTimeout: connectTimeout,
});

export const query = async (sql, params = []) => {
  const safeParams = (params || []).map((p) => (p === undefined ? null : p));
  const [results] = await pool.execute(sql, safeParams);
  return results;
};

export const checkDatabaseConnection = async () => {
  try {
    const connection = await pool.getConnection();
    connection.release();
    console.log(`[Database] Connected successfully to MySQL database: ${dbName}`);

    // Ensure extended profile columns exist on users table
    try {
      const existingCols = await query(
        "SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users'"
      );
      const colSet = new Set((existingCols || []).map(c => c.COLUMN_NAME.toLowerCase()));
      const colsToAdd = [
        { name: 'current_year', def: 'VARCHAR(50) DEFAULT NULL' },
        { name: 'area_of_expertise', def: 'VARCHAR(255) DEFAULT NULL' },
        { name: 'specialization', def: 'VARCHAR(255) DEFAULT NULL' },
        { name: 'avatar_url', def: 'LONGTEXT DEFAULT NULL' },
        { name: 'bio', def: 'TEXT DEFAULT NULL' },
        { name: 'force_password_change', def: 'TINYINT(1) DEFAULT 0' },
        { name: 'email_delivery_status', def: "ENUM('pending', 'sent', 'failed', 'bounced') DEFAULT 'pending'" },
        { name: 'activation_status', def: "ENUM('pending', 'completed') DEFAULT 'pending'" },
        { name: 'approval_status', def: "ENUM('pending', 'approved', 'rejected') DEFAULT 'pending'" },
      ];
      for (const col of colsToAdd) {
        if (!colSet.has(col.name.toLowerCase())) {
          await query(`ALTER TABLE users ADD COLUMN ${col.name} ${col.def}`);
          console.log(`[Database Migration] Added column ${col.name} to users table.`);
        }
      }
    } catch (migErr) {
      console.warn(`[Database Migration Warning] Could not verify/apply users schema extensions: ${migErr.message}`);
    }

    // Ensure email and delivery status columns exist on secure_codes table
    try {
      const existingScCols = await query(
        "SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'secure_codes'"
      );
      const scColSet = new Set((existingScCols || []).map(c => c.COLUMN_NAME.toLowerCase()));
      const scColsToAdd = [
        { name: 'email', def: 'VARCHAR(255) DEFAULT NULL' },
        { name: 'email_delivery_status', def: "ENUM('pending', 'sent', 'failed', 'bounced') DEFAULT 'pending'" },
        { name: 'invitation_id', def: 'VARCHAR(100) DEFAULT NULL' },
      ];
      for (const col of scColsToAdd) {
        if (!scColSet.has(col.name.toLowerCase())) {
          await query(`ALTER TABLE secure_codes ADD COLUMN ${col.name} ${col.def}`);
          console.log(`[Database Migration] Added column ${col.name} to secure_codes table.`);
        }
      }
    } catch (scErr) {
      console.warn(`[Database Migration Warning] Could not verify/apply secure_codes schema extensions: ${scErr.message}`);
    }

    // Ensure updated_at exists on attendance table
    try {
      const attCols = await query(
        "SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'attendance'"
      );
      const attColSet = new Set((attCols || []).map(c => c.COLUMN_NAME.toLowerCase()));
      if (!attColSet.has('updated_at')) {
        await query(`ALTER TABLE attendance ADD COLUMN updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP`);
        console.log(`[Database Migration] Added column updated_at to attendance table.`);
      }
    } catch (attMigErr) {
      console.warn(`[Database Migration Warning] Could not verify/apply attendance schema extensions: ${attMigErr.message}`);
    }

    // Ensure reference_solution and reference_language exist on coding problem tables
    for (const tbl of ['batch_tasks', 'practice_problems', 'coding_problems']) {
      try {
        const tblCols = await query(
          "SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?",
          [tbl]
        );
        if (tblCols && tblCols.length > 0) {
          const colSet = new Set(tblCols.map(c => c.COLUMN_NAME.toLowerCase()));
          if (!colSet.has('reference_solution')) {
            await query(`ALTER TABLE ${tbl} ADD COLUMN reference_solution LONGTEXT DEFAULT NULL`);
            console.log(`[Database Migration] Added column reference_solution to ${tbl}.`);
          }
          if (!colSet.has('reference_language')) {
            await query(`ALTER TABLE ${tbl} ADD COLUMN reference_language VARCHAR(50) DEFAULT NULL`);
            console.log(`[Database Migration] Added column reference_language to ${tbl}.`);
          }
          if ((tbl === 'batch_tasks' || tbl === 'practice_problems' || tbl === 'coding_problems') && !colSet.has('execution_mode')) {
            await query(`ALTER TABLE ${tbl} ADD COLUMN execution_mode VARCHAR(20) DEFAULT 'testcase'`);
            console.log(`[Database Migration] Added column execution_mode to ${tbl}.`);
          }
        }
      } catch (refMigErr) {
        console.warn(`[Database Migration Warning] Could not verify/apply reference_solution on ${tbl}: ${refMigErr.message}`);
      }
    }

    // Auto-migrate LeetCode-style execution columns on problem, submission, and test case tables
    try {
      const lcProblemCols = [
        { name: 'function_signature', def: 'LONGTEXT NULL' },
        { name: 'starter_code', def: 'LONGTEXT NULL' },
        { name: 'hints', def: 'LONGTEXT NULL' },
        { name: 'constraints_list', def: 'LONGTEXT NULL' },
        { name: 'examples_list', def: 'LONGTEXT NULL' },
        { name: 'editorial', def: 'LONGTEXT NULL' },
        { name: 'any_order', def: 'TINYINT(1) NOT NULL DEFAULT 0' },
        { name: 'float_tolerance', def: 'DOUBLE NOT NULL DEFAULT 0.000001' },
        { name: 'time_limit_ms', def: 'INT NOT NULL DEFAULT 2000' },
        { name: 'memory_limit_mb', def: 'INT NOT NULL DEFAULT 256' },
        { name: 'difficulty', def: 'VARCHAR(20) NULL' },
        { name: 'tags', def: 'LONGTEXT NULL' },
        { name: 'output_matching', def: "VARCHAR(20) NOT NULL DEFAULT 'flexible'" },
      ];
      for (const tbl of ['batch_tasks', 'practice_problems', 'coding_problems']) {
        const tblExists = await query(
          `SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?`,
          [tbl]
        );
        if (!tblExists || tblExists.length === 0) continue;
        for (const col of lcProblemCols) {
          const exists = await query(
            `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
            [tbl, col.name]
          );
          if (!exists || exists.length === 0) {
            await query(`ALTER TABLE \`${tbl}\` ADD COLUMN \`${col.name}\` ${col.def}`);
          }
        }
      }

      const lcSubCols = [
        { name: 'runtime_ms', def: 'INT NULL' },
        { name: 'memory_kb', def: 'INT NULL' },
        { name: 'failed_case_index', def: 'INT NULL' },
      ];
      for (const tbl of ['coding_submissions', 'task_submissions']) {
        const tblExists = await query(
          `SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?`,
          [tbl]
        );
        if (!tblExists || tblExists.length === 0) continue;
        for (const col of lcSubCols) {
          const exists = await query(
            `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
            [tbl, col.name]
          );
          if (!exists || exists.length === 0) {
            await query(`ALTER TABLE \`${tbl}\` ADD COLUMN \`${col.name}\` ${col.def}`);
          }
        }
      }

      // Add nullable granular verdict column to task_submissions
      const tsExists = await query(
        `SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'task_submissions'`
      );
      if (tsExists && tsExists.length > 0) {
        const verdictCol = await query(
          `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'task_submissions' AND COLUMN_NAME = 'verdict'`
        );
        if (!verdictCol || verdictCol.length === 0) {
          await query(`ALTER TABLE task_submissions ADD COLUMN verdict VARCHAR(50) NULL DEFAULT NULL`);
        }
      }

      const tcExists = await query(
        `SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'coding_test_cases'`
      );
      if (tcExists && tcExists.length > 0) {
        const secretCol = await query(
          `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'coding_test_cases' AND COLUMN_NAME = 'is_secret'`
        );
        if (!secretCol || secretCol.length === 0) {
          await query(`ALTER TABLE coding_test_cases ADD COLUMN is_secret TINYINT(1) NOT NULL DEFAULT 0`);
        }
      }
    } catch (lcMigErr) {
      console.warn(`[Database Migration Warning] LeetCode columns migration: ${lcMigErr.message}`);
    }

    // Auto-normalize student semesters according to academic year (FE -> 1, SE -> 3, TE -> 5, BE -> 7)
    try {
      await query(`
        UPDATE students 
        SET semester = CASE 
          WHEN UPPER(TRIM(year)) IN ('FE', '1', 'FIRST') THEN '1'
          WHEN UPPER(TRIM(year)) IN ('SE', '2', 'SECOND') THEN '3'
          WHEN UPPER(TRIM(year)) IN ('TE', '3', 'THIRD') THEN '5'
          WHEN UPPER(TRIM(year)) IN ('BE', '4', 'FINAL') THEN '7'
          ELSE semester
        END
        WHERE semester IS NULL OR semester IN ('', '1', 'Semester 1', 'Semester 6')
      `);
    } catch (_) {}

    // Auto-create essential performance indexes for 500+ concurrent users
    try {
      const performanceIndexes = [
        { table: 'assessment_attempts', name: 'idx_perf_attempts_user_assessment', sql: 'CREATE INDEX idx_perf_attempts_user_assessment ON assessment_attempts (user_id, assessment_id, status)' },
        { table: 'attendance', name: 'idx_perf_attendance_batch_date', sql: 'CREATE INDEX idx_perf_attendance_batch_date ON attendance (batch_id, session_date)' },
        { table: 'users', name: 'idx_perf_users_role_active', sql: 'CREATE INDEX idx_perf_users_role_active ON users (role, is_active, college_id)' },
        { table: 'practice_problems', name: 'idx_perf_practice_college_batch', sql: 'CREATE INDEX idx_perf_practice_college_batch ON practice_problems (college_id, batch_id)' },
      ];
      for (const idx of performanceIndexes) {
        try {
          const existingIdx = await query(`SHOW INDEX FROM \`${idx.table}\` WHERE Key_name = ?`, [idx.name]);
          if (!existingIdx || existingIdx.length === 0) {
            await query(idx.sql);
            console.log(`[Database Migration] Created performance index ${idx.name} on ${idx.table}.`);
          }
        } catch (_) {}
      }
    } catch (_) {}

    return true;
  } catch (error) {
    console.warn(`[Database Warning] Database connection failed (${error.message}). Server running with fallback mode.`);
    return false;
  }
};
