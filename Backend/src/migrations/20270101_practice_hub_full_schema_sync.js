import { pool, query } from '../config/db.js';

/**
 * Migration: 20270101_practice_hub_full_schema_sync.js
 * Description: Idempotently ensures all Practice Hub tables, columns, and indexes
 *              (practice_study_plans, practice_problems, coding_test_cases,
 *               practice_plan_items, practice_plan_item_progress, practice_problem_submissions)
 *              match the current schema on deployed MySQL/MariaDB servers.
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
  console.log('[Migration] Syncing full Practice Hub schema...');

  // 1. practice_study_plans
  await query(`
    CREATE TABLE IF NOT EXISTS practice_study_plans (
      id INT AUTO_INCREMENT PRIMARY KEY,
      college_id INT NULL,
      title VARCHAR(120) NOT NULL,
      subtitle VARCHAR(255) NULL,
      color_theme VARCHAR(30) NOT NULL DEFAULT 'blue',
      icon_name VARCHAR(40) NOT NULL DEFAULT 'Code2',
      is_featured TINYINT(1) NOT NULL DEFAULT 1,
      sort_order INT NOT NULL DEFAULT 0,
      created_by INT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      plan_type VARCHAR(40) NOT NULL DEFAULT 'coding',
      instructions TEXT NULL,
      status VARCHAR(20) NOT NULL DEFAULT 'active',
      allow_bulk_upload TINYINT(1) NOT NULL DEFAULT 1,
      bulk_template_columns TEXT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);

  await ensureColumn('practice_study_plans', 'plan_type', `ALTER TABLE practice_study_plans ADD COLUMN plan_type VARCHAR(40) NOT NULL DEFAULT 'coding'`);
  await ensureColumn('practice_study_plans', 'instructions', `ALTER TABLE practice_study_plans ADD COLUMN instructions TEXT NULL`);
  await ensureColumn('practice_study_plans', 'status', `ALTER TABLE practice_study_plans ADD COLUMN status VARCHAR(20) NOT NULL DEFAULT 'active'`);
  await ensureColumn('practice_study_plans', 'allow_bulk_upload', `ALTER TABLE practice_study_plans ADD COLUMN allow_bulk_upload TINYINT(1) NOT NULL DEFAULT 1`);
  await ensureColumn('practice_study_plans', 'bulk_template_columns', `ALTER TABLE practice_study_plans ADD COLUMN bulk_template_columns TEXT NULL`);

  // 2. practice_problems
  await query(`
    CREATE TABLE IF NOT EXISTS practice_problems (
      id INT AUTO_INCREMENT PRIMARY KEY,
      college_id INT NULL DEFAULT 1,
      batch_id INT NULL,
      batch_name VARCHAR(100) NULL DEFAULT 'All Batches',
      title VARCHAR(255) NOT NULL,
      description TEXT NULL,
      difficulty ENUM('Easy','Medium','Hard') NOT NULL DEFAULT 'Medium',
      category VARCHAR(100) NULL DEFAULT 'General DSA',
      tags VARCHAR(255) NULL,
      points INT NULL DEFAULT 100,
      due_date DATE NULL,
      created_by INT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      language VARCHAR(100) NULL,
      reference_solution LONGTEXT NULL,
      reference_language VARCHAR(50) NULL,
      execution_mode VARCHAR(20) NULL DEFAULT 'testcase',
      function_signature LONGTEXT NULL,
      starter_code LONGTEXT NULL,
      hints LONGTEXT NULL,
      constraints_list LONGTEXT NULL,
      examples_list LONGTEXT NULL,
      editorial LONGTEXT NULL,
      any_order TINYINT(1) NOT NULL DEFAULT 0,
      float_tolerance DOUBLE NOT NULL DEFAULT 0.000001,
      time_limit_ms INT NOT NULL DEFAULT 2000,
      memory_limit_mb INT NOT NULL DEFAULT 256,
      output_matching VARCHAR(20) NOT NULL DEFAULT 'flexible',
      daily_date DATE NULL,
      sr_no INT NULL,
      study_plan_id INT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);

  const practiceProblemCols = [
    ['batch_id', `ALTER TABLE practice_problems ADD COLUMN batch_id INT NULL`],
    ['batch_name', `ALTER TABLE practice_problems ADD COLUMN batch_name VARCHAR(100) NULL DEFAULT 'All Batches'`],
    ['tags', `ALTER TABLE practice_problems ADD COLUMN tags VARCHAR(255) NULL`],
    ['points', `ALTER TABLE practice_problems ADD COLUMN points INT NULL DEFAULT 100`],
    ['due_date', `ALTER TABLE practice_problems ADD COLUMN due_date DATE NULL`],
    ['language', `ALTER TABLE practice_problems ADD COLUMN language VARCHAR(100) NULL`],
    ['reference_solution', `ALTER TABLE practice_problems ADD COLUMN reference_solution LONGTEXT NULL`],
    ['reference_language', `ALTER TABLE practice_problems ADD COLUMN reference_language VARCHAR(50) NULL`],
    ['execution_mode', `ALTER TABLE practice_problems ADD COLUMN execution_mode VARCHAR(20) NULL DEFAULT 'testcase'`],
    ['function_signature', `ALTER TABLE practice_problems ADD COLUMN function_signature LONGTEXT NULL`],
    ['starter_code', `ALTER TABLE practice_problems ADD COLUMN starter_code LONGTEXT NULL`],
    ['hints', `ALTER TABLE practice_problems ADD COLUMN hints LONGTEXT NULL`],
    ['constraints_list', `ALTER TABLE practice_problems ADD COLUMN constraints_list LONGTEXT NULL`],
    ['examples_list', `ALTER TABLE practice_problems ADD COLUMN examples_list LONGTEXT NULL`],
    ['editorial', `ALTER TABLE practice_problems ADD COLUMN editorial LONGTEXT NULL`],
    ['any_order', `ALTER TABLE practice_problems ADD COLUMN any_order TINYINT(1) NOT NULL DEFAULT 0`],
    ['float_tolerance', `ALTER TABLE practice_problems ADD COLUMN float_tolerance DOUBLE NOT NULL DEFAULT 0.000001`],
    ['time_limit_ms', `ALTER TABLE practice_problems ADD COLUMN time_limit_ms INT NOT NULL DEFAULT 2000`],
    ['memory_limit_mb', `ALTER TABLE practice_problems ADD COLUMN memory_limit_mb INT NOT NULL DEFAULT 256`],
    ['output_matching', `ALTER TABLE practice_problems ADD COLUMN output_matching VARCHAR(20) NOT NULL DEFAULT 'flexible'`],
    ['daily_date', `ALTER TABLE practice_problems ADD COLUMN daily_date DATE NULL`],
    ['sr_no', `ALTER TABLE practice_problems ADD COLUMN sr_no INT NULL`],
    ['study_plan_id', `ALTER TABLE practice_problems ADD COLUMN study_plan_id INT NULL`],
  ];
  for (const [col, sql] of practiceProblemCols) {
    await ensureColumn('practice_problems', col, sql);
  }

  // 3. coding_test_cases
  await query(`
    CREATE TABLE IF NOT EXISTS coding_test_cases (
      id INT AUTO_INCREMENT PRIMARY KEY,
      problem_id INT NOT NULL,
      input LONGTEXT NOT NULL,
      expected_output LONGTEXT NOT NULL,
      is_hidden TINYINT(1) DEFAULT 0,
      weightage INT DEFAULT 1,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      is_secret TINYINT(1) NOT NULL DEFAULT 0,
      INDEX idx_coding_tc_problem (problem_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);
  await ensureColumn('coding_test_cases', 'is_hidden', `ALTER TABLE coding_test_cases ADD COLUMN is_hidden TINYINT(1) DEFAULT 0`);
  await ensureColumn('coding_test_cases', 'weightage', `ALTER TABLE coding_test_cases ADD COLUMN weightage INT DEFAULT 1`);
  await ensureColumn('coding_test_cases', 'is_secret', `ALTER TABLE coding_test_cases ADD COLUMN is_secret TINYINT(1) NOT NULL DEFAULT 0`);

  // 4. practice_plan_items & practice_plan_item_progress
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

  // 5. practice_problem_submissions
  await query(`
    CREATE TABLE IF NOT EXISTS practice_problem_submissions (
      id INT AUTO_INCREMENT PRIMARY KEY,
      problem_id INT NOT NULL,
      user_id INT NOT NULL,
      code_submitted TEXT NULL,
      language VARCHAR(50) DEFAULT 'javascript',
      status VARCHAR(50) DEFAULT 'Solved',
      points_earned INT DEFAULT 100,
      submitted_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_pps_problem (problem_id),
      INDEX idx_pps_user (user_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);

  console.log('[Migration] Full Practice Hub schema sync complete.');
}
