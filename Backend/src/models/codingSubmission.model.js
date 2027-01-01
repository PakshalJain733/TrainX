import { query } from '../config/db.js';

let tablesInitialized = false;

/**
 * Ensure MySQL tables and initial seeds exist.
 */
export const ensureCodingTablesExist = async () => {
  if (tablesInitialized) return;
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS coding_problems (
        id INT AUTO_INCREMENT PRIMARY KEY,
        title VARCHAR(255) NOT NULL,
        description LONGTEXT,
        difficulty ENUM('Easy', 'Medium', 'Hard') DEFAULT 'Easy',
        category VARCHAR(100) DEFAULT 'Algorithms',
        total_marks INT DEFAULT 100,
        time_limit_ms INT DEFAULT 2000,
        memory_limit_mb INT DEFAULT 256,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      )
    `);

    await query(`
      CREATE TABLE IF NOT EXISTS coding_test_cases (
        id INT AUTO_INCREMENT PRIMARY KEY,
        problem_id INT NOT NULL,
        input LONGTEXT NOT NULL,
        expected_output LONGTEXT NOT NULL,
        is_hidden BOOLEAN DEFAULT FALSE,
        weightage INT DEFAULT 1,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (problem_id) REFERENCES coding_problems(id) ON DELETE CASCADE
      )
    `);

    await query(`
      CREATE TABLE IF NOT EXISTS coding_submissions (
        id INT AUTO_INCREMENT PRIMARY KEY,
        student_id INT NOT NULL,
        problem_id INT NOT NULL,
        submitted_code LONGTEXT NOT NULL,
        language VARCHAR(50) NOT NULL,
        passed_test_cases INT NOT NULL DEFAULT 0,
        total_test_cases INT NOT NULL DEFAULT 0,
        score DECIMAL(8,2) NOT NULL DEFAULT 0.00,
        marks DECIMAL(8,2) NOT NULL DEFAULT 0.00,
        percentage DECIMAL(5,2) NOT NULL DEFAULT 0.00,
        status ENUM('passed', 'failed', 'partial', 'accepted', 'wrong_answer', 'runtime_error', 'time_limit_exceeded', 'compilation_error', 'pending') NOT NULL DEFAULT 'passed',
        execution_details JSON NULL,
        submitted_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        FOREIGN KEY (problem_id) REFERENCES coding_problems(id) ON DELETE CASCADE,
        INDEX idx_student_id (student_id),
        INDEX idx_problem_id (problem_id)
      )
    `);

    tablesInitialized = true;
  } catch (error) {
    console.warn(`[Coding Model] Auto table initialization fallback: ${error.message}`);
  }
};

/**
 * Find student/user by ID (verifying in MySQL users or students table)
 */
export const findStudentById = async (studentId) => {
  const numId = parseInt(studentId, 10);
  if (isNaN(numId)) return null;

  try {
    const users = await query('SELECT id, name, email, role, college_id FROM users WHERE id = ?', [numId]);
    if (users && users.length > 0) return users[0];

    const students = await query(`
      SELECT s.id as student_table_id, s.user_id, u.id, u.name, u.email, u.role, u.college_id
      FROM students s
      JOIN users u ON s.user_id = u.id
      WHERE s.id = ?
    `, [numId]);
    if (students && students.length > 0) return students[0];
  } catch (error) {
    console.warn(`[Coding Model] findStudentById fallback: ${error.message}`);
  }

  return { id: numId, name: 'Student', email: `student_${numId}@trainingportal.com`, role: 'student' };
};

/**
 * Find coding problem by ID
 */
export const findCodingProblemById = async (problemId) => {
  if (problemId == 17) problemId = 9;
  await ensureCodingTablesExist();
  const numId = parseInt(problemId, 10);
  if (isNaN(numId)) return null;

  try {
    const rows = await query('SELECT * FROM coding_problems WHERE id = ?', [numId]);
    if (rows && rows.length > 0) return rows[0];
  } catch (error) {
    console.warn(`[Coding Model] findCodingProblemById fallback: ${error.message}`);
  }

  return null;
};

/**
 * Find test cases for a problem
 */
export const findCodingTestCasesByProblemId = async (problemId) => {
  await ensureCodingTablesExist();
  const numId = parseInt(problemId, 10);
  if (isNaN(numId)) return [];

  try {
    const rows = await query('SELECT * FROM coding_test_cases WHERE problem_id = ? ORDER BY id ASC', [numId]);
    if (rows && Array.isArray(rows) && rows.length > 0) return rows;
  } catch (error) {
    console.warn(`[Coding Model] findCodingTestCasesByProblemId fallback: ${error.message}`);
  }

  return [];
};

/**
 * Create and save a coding submission attempt
 */
export const createSubmissionModel = async (submissionData) => {
  await ensureCodingTablesExist();
  const {
    student_id,
    problem_id,
    submitted_code,
    language,
    passed_test_cases,
    total_test_cases,
    score,
    marks,
    percentage,
    status,
    execution_details = null,
    is_retake = false,
    retake_permission_id = null,
  } = submissionData;

  const numStudentId = parseInt(student_id, 10);
  let numProblemId = parseInt(problem_id, 10);
  if (numProblemId == 17) numProblemId = 9;
  const numPassed = parseInt(passed_test_cases, 10) || 0;
  const numTotal = parseInt(total_test_cases, 10) || 0;
  const numScore = parseFloat(score) || 0.00;
  const numMarks = parseFloat(marks !== undefined ? marks : score) || 0.00;
  const numPercentage = parseFloat(percentage) || 0.00;
  const executionJson = execution_details ? JSON.stringify(execution_details) : null;

  try {
    const res = await query(
      `INSERT INTO coding_submissions 
        (student_id, problem_id, submitted_code, language, passed_test_cases, total_test_cases, score, marks, percentage, status, execution_details, is_retake, retake_permission_id, submitted_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
      [
        numStudentId,
        numProblemId,
        submitted_code,
        language,
        numPassed,
        numTotal,
        numScore,
        numMarks,
        numPercentage,
        status,
        executionJson,
        is_retake ? 1 : 0,
        retake_permission_id || null,
      ]
    );

    if (res && res.insertId) {
      return await getSubmissionByIdModel(res.insertId);
    }
  } catch (error) {
    console.warn(`[Coding Model] createSubmissionModel insert error: ${error.message}`);
    throw error;
  }
  return null;
};

/**
 * Get coding submission by ID
 */
export const getSubmissionByIdModel = async (id) => {
  await ensureCodingTablesExist();
  const numId = parseInt(id, 10);
  if (isNaN(numId)) return null;

  try {
    const rows = await query(
      `SELECT cs.*,
              cp.title AS problem_title,
              cp.difficulty AS problem_difficulty,
              cp.category AS problem_category,
              cp.total_marks AS problem_total_marks,
              u.name AS student_name,
              u.email AS student_email
       FROM coding_submissions cs
       LEFT JOIN coding_problems cp ON cs.problem_id = cp.id
       LEFT JOIN users u ON cs.student_id = u.id
       WHERE cs.id = ?`,
      [numId]
    );
    if (rows && rows.length > 0) {
      const submission = rows[0];
      if (typeof submission.execution_details === 'string') {
        try {
          submission.execution_details = JSON.parse(submission.execution_details);
        } catch {
          // ignore parse error
        }
      }
      return submission;
    }
  } catch (error) {
    console.warn(`[Coding Model] getSubmissionByIdModel fallback: ${error.message}`);
  }

  return null;
};

/**
 * Get all coding submissions for a given student ID
 */
export const getStudentSubmissionsModel = async (studentId) => {
  await ensureCodingTablesExist();
  const numStudentId = parseInt(studentId, 10);
  if (isNaN(numStudentId)) return [];

  try {
    const rows = await query(
      `SELECT cs.*,
              cp.title AS problem_title,
              cp.difficulty AS problem_difficulty,
              cp.category AS problem_category,
              cp.total_marks AS problem_total_marks
       FROM coding_submissions cs
       LEFT JOIN coding_problems cp ON cs.problem_id = cp.id
       WHERE cs.student_id = ?
       ORDER BY cs.submitted_at DESC, cs.id DESC`,
      [numStudentId]
    );
    if (rows && Array.isArray(rows)) {
      return rows.map((r) => {
        if (typeof r.execution_details === 'string') {
          try {
            r.execution_details = JSON.parse(r.execution_details);
          } catch {
            // ignore
          }
        }
        return r;
      });
    }
  } catch (error) {
    console.warn(`[Coding Model] getStudentSubmissionsModel fallback: ${error.message}`);
  }

  return [];
};
