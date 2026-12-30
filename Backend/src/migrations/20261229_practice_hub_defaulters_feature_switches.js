import { pool, query } from '../config/db.js';

/**
 * Migration: 20261229_practice_hub_defaulters_feature_switches.js
 * Description: Idempotently ensures schema for Practice Hub (plans, items, progress),
 *              Mentor Defaulter Requests, and updated Feature Switches.
 * Compatible with all MySQL 5.7+ / 8.0+ and MariaDB versions.
 */
async function ensureColumn(tableName, columnName, alterSql) {
  const [cols] = await pool.query(
    `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [tableName, columnName]
  );
  if (!cols || cols.length === 0) {
    await query(alterSql);
  }
}

export async function up() {
  console.log('[Migration] Applying Practice Hub, Defaulters & Feature Switches schema...');

  // 1. Practice Hub: practice_study_plans
  await query(`
    CREATE TABLE IF NOT EXISTS practice_study_plans (
      id INT AUTO_INCREMENT PRIMARY KEY,
      college_id INT NULL,
      title VARCHAR(120) NOT NULL,
      subtitle VARCHAR(255) NULL,
      plan_type VARCHAR(40) NOT NULL DEFAULT 'coding',
      instructions TEXT NULL,
      status VARCHAR(20) NOT NULL DEFAULT 'active',
      allow_bulk_upload TINYINT(1) NOT NULL DEFAULT 1,
      bulk_template_columns TEXT NULL,
      color_theme VARCHAR(30) NOT NULL DEFAULT 'blue',
      icon_name VARCHAR(40) NOT NULL DEFAULT 'Code2',
      is_featured TINYINT(1) NOT NULL DEFAULT 1,
      sort_order INT NOT NULL DEFAULT 0,
      created_by INT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);

  await ensureColumn('practice_study_plans', 'plan_type', `ALTER TABLE practice_study_plans ADD COLUMN plan_type VARCHAR(40) NOT NULL DEFAULT 'coding'`);
  await ensureColumn('practice_study_plans', 'instructions', `ALTER TABLE practice_study_plans ADD COLUMN instructions TEXT NULL`);
  await ensureColumn('practice_study_plans', 'status', `ALTER TABLE practice_study_plans ADD COLUMN status VARCHAR(20) NOT NULL DEFAULT 'active'`);
  await ensureColumn('practice_study_plans', 'allow_bulk_upload', `ALTER TABLE practice_study_plans ADD COLUMN allow_bulk_upload TINYINT(1) NOT NULL DEFAULT 1`);
  await ensureColumn('practice_study_plans', 'bulk_template_columns', `ALTER TABLE practice_study_plans ADD COLUMN bulk_template_columns TEXT NULL`);

  // 2. Practice Hub: extend practice_problems
  await ensureColumn('practice_problems', 'daily_date', `ALTER TABLE practice_problems ADD COLUMN daily_date DATE NULL`);
  await ensureColumn('practice_problems', 'sr_no', `ALTER TABLE practice_problems ADD COLUMN sr_no INT NULL`);
  await ensureColumn('practice_problems', 'study_plan_id', `ALTER TABLE practice_problems ADD COLUMN study_plan_id INT NULL`);

  // 3. Practice Hub: practice_plan_items & practice_plan_item_progress
  await query(`
    CREATE TABLE IF NOT EXISTS practice_plan_items (
      id INT AUTO_INCREMENT PRIMARY KEY,
      plan_id INT NOT NULL,
      college_id INT NULL,
      item_type VARCHAR(40) NOT NULL DEFAULT 'interview',
      title VARCHAR(255) NOT NULL,
      description LONGTEXT NULL,
      category VARCHAR(100) NOT NULL DEFAULT 'General',
      difficulty VARCHAR(20) NOT NULL DEFAULT 'Medium',
      answer LONGTEXT NULL,
      explanation LONGTEXT NULL,
      options_json LONGTEXT NULL,
      correct_option VARCHAR(20) NULL,
      created_by INT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_plan_items_plan (plan_id, item_type),
      INDEX idx_plan_items_college (college_id),
      INDEX idx_plan_items_cat_diff (category, difficulty),
      CONSTRAINT fk_plan_items_plan FOREIGN KEY (plan_id) REFERENCES practice_study_plans(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS practice_plan_item_progress (
      id INT AUTO_INCREMENT PRIMARY KEY,
      student_id INT NOT NULL,
      plan_id INT NOT NULL,
      item_id INT NOT NULL,
      status VARCHAR(20) NOT NULL DEFAULT 'unseen',
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uq_student_item (student_id, item_id),
      INDEX idx_progress_student_plan (student_id, plan_id),
      CONSTRAINT fk_progress_item FOREIGN KEY (item_id) REFERENCES practice_plan_items(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);

  // 4. Mentor Defaulter Requests & Admin Approval Queue
  await query(`
    CREATE TABLE IF NOT EXISTS mentor_defaulter_requests (
      id INT AUTO_INCREMENT PRIMARY KEY,
      college_id INT NULL,
      student_id INT NOT NULL,
      mentor_id INT NOT NULL,
      batch_joined TINYINT(1) DEFAULT 0,
      batch_name VARCHAR(255) NULL,
      attendance_pct DECIMAL(5,2) NULL,
      tasks_completed INT DEFAULT 0,
      total_tasks INT DEFAULT 0,
      reason TEXT NULL,
      approval_status ENUM('pending', 'approved', 'rejected') DEFAULT 'pending',
      reviewed_by INT NULL,
      reviewed_at TIMESTAMP NULL,
      admin_note TEXT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uniq_mentor_student_defaulter (mentor_id, student_id),
      INDEX idx_mdr_college_status (college_id, approval_status),
      INDEX idx_mdr_student (student_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);

  // 5. Feature Switches: ensure table + seed/update new Admin & Practice Hub switches
  await query(`
    CREATE TABLE IF NOT EXISTS feature_switches (
      id INT AUTO_INCREMENT PRIMARY KEY,
      feature_key VARCHAR(100) NOT NULL UNIQUE,
      feature_name VARCHAR(255) NOT NULL,
      category VARCHAR(100) DEFAULT 'General',
      is_active TINYINT(1) NOT NULL DEFAULT 1,
      is_enabled TINYINT(1) NOT NULL DEFAULT 1,
      notice_message TEXT NULL,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);

  await ensureColumn(
    'feature_switches',
    'is_enabled',
    `ALTER TABLE feature_switches ADD COLUMN is_enabled TINYINT(1) NOT NULL DEFAULT 1 AFTER is_active`
  );

  const switchesToSync = [
    ['practiceCoding', 'Practice Hub', 'Academics', 1],
    ['adminPracticeProblems', 'Practice Hub (Admin)', 'Academics', 1],
    ['adminLiveSessions', 'Online Sessions', 'Administration', 1],
    ['adminReports', 'Reports', 'Reporting', 1],
  ];

  for (const [key, name, category, active] of switchesToSync) {
    await query(
      `INSERT INTO feature_switches (feature_key, feature_name, category, is_active)
       VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         feature_name = VALUES(feature_name),
         category = VALUES(category)`,
      [key, name, category, active]
    );
  }

  console.log('[Migration] Completed Practice Hub, Defaulters & Feature Switches migration.');
}

// Allow direct execution: node src/migrations/20261229_practice_hub_defaulters_feature_switches.js
const isDirectRun = process.argv[1] && process.argv[1].endsWith('20261229_practice_hub_defaulters_feature_switches.js');
if (isDirectRun) {
  up()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('[Migration Failed]', err);
      process.exit(1);
    });
}
