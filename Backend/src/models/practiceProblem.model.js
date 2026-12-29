import { query } from '../config/db.js';

let dailyDateEnsured = false;
export const ensureDailyDateColumn = async () => {
  if (dailyDateEnsured) return;
  try {
    await query(`ALTER TABLE practice_problems ADD COLUMN daily_date DATE NULL`);
  } catch (_) {}
  try {
    await query(`ALTER TABLE practice_problems ADD COLUMN sr_no INT NULL`);
  } catch (_) {}
  try {
    // Backfill sr_no for any existing problems that don't have one yet
    const missing = await query(`SELECT id FROM practice_problems WHERE sr_no IS NULL ORDER BY id ASC`);
    if (Array.isArray(missing) && missing.length > 0) {
      const [maxRow] = (await query(`SELECT COALESCE(MAX(sr_no), 0) AS max_sr FROM practice_problems`)) || [];
      let nextSr = Number(maxRow?.max_sr || 0);
      for (const row of missing) {
        nextSr += 1;
        await query(`UPDATE practice_problems SET sr_no = ? WHERE id = ? AND sr_no IS NULL`, [nextSr, row.id]).catch(() => {});
      }
    }
  } catch (_) {}
  dailyDateEnsured = true;
};

const formatDbDate = (val) => {
  if (!val) return null;
  if (val instanceof Date) {
    const year = val.getFullYear();
    const month = String(val.getMonth() + 1).padStart(2, '0');
    const day = String(val.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
  return String(val).slice(0, 10);
};

// Get all practice problems
export const getPracticeProblemsModel = async ({ collegeId = null, batchId = null, difficulty = null, forStudent = false } = {}) => {
  try {
    await ensureDailyDateColumn();
    let sql = `
      SELECT p.*, b.name AS associated_batch_name
      FROM practice_problems p
      LEFT JOIN batches b ON p.batch_id = b.id
      WHERE 1=1
    `;
    const params = [];

    if (collegeId) {
      sql += ' AND (p.college_id = ? OR p.college_id IS NULL)';
      params.push(parseInt(collegeId, 10));
    }
    if (batchId && batchId !== 'All') {
      sql += ' AND (p.batch_id = ? OR p.batch_name = "All Batches" OR p.batch_id IS NULL)';
      params.push(parseInt(batchId, 10));
    }
    if (difficulty && difficulty !== 'All') {
      sql += ' AND p.difficulty = ?';
      params.push(difficulty);
    }

    sql += ' ORDER BY COALESCE(p.sr_no, p.id) ASC, p.id ASC';

    const results = await query(sql, params);
    if (results && Array.isArray(results) && results.length > 0) {
      const pIds = results.map(r => r.id);
      let allTestCases = [];
      try {
        allTestCases = await query(
          `SELECT id, problem_id, input, expected_output, is_hidden 
           FROM coding_test_cases 
           WHERE problem_id IN (${pIds.map(() => '?').join(',')}) 
           ORDER BY id ASC`,
          pIds
        );
      } catch (e) {
        console.warn('[getPracticeProblemsModel] test cases fetch warning:', e.message);
      }

      const tcMap = {};
      for (const tc of allTestCases) {
        if (!tcMap[tc.problem_id]) tcMap[tc.problem_id] = [];
        const isHidden = Boolean(tc.is_hidden === 1 || tc.is_hidden === true || String(tc.is_hidden).toLowerCase() === 'true');
        tcMap[tc.problem_id].push({
          id: tc.id,
          input: tc.input || '',
          output: tc.expected_output || '',
          expectedOutput: tc.expected_output || '',
          expected_output: tc.expected_output || '',
          is_hidden: isHidden,
          isHidden: isHidden,
        });
      }

      return results.map(r => {
        const hasRef = Boolean(r.reference_solution && String(r.reference_solution).trim());
        const item = {
          ...r,
          tags: r.tags ? r.tags.split(',').map(t => t.trim()).filter(Boolean) : [],
          batch: r.batch_name || r.associated_batch_name || 'All Batches',
          due_date: formatDbDate(r.due_date),
          dueDate: formatDbDate(r.due_date),
          daily_date: formatDbDate(r.daily_date),
          dailyDate: formatDbDate(r.daily_date),
          sr_no: r.sr_no != null ? Number(r.sr_no) : Number(r.id),
          srNo: r.sr_no != null ? Number(r.sr_no) : Number(r.id),
          testCases: tcMap[r.id] || [],
          hasReferenceSolution: hasRef,
          execution_mode: ['interactive', 'leetcode'].includes(r.execution_mode) ? r.execution_mode : 'testcase',
          executionMode: ['interactive', 'leetcode'].includes(r.execution_mode) ? r.execution_mode : 'testcase',
        };
        if (forStudent) {
          delete item.reference_solution;
          delete item.reference_language;
          item.testCases = (item.testCases || []).filter((tc) => !tc.is_hidden);
        }
        return item;
      });
    }
  } catch (error) {
    console.error(`[Practice Problem Model] Database query error: ${error.message}`);
  }
  return [];
};

// Get single problem by ID
export const getPracticeProblemByIdModel = async (id, { forStudent = false } = {}) => {
  const numId = parseInt(id, 10);
  try {
    const rows = await query('SELECT * FROM practice_problems WHERE id = ?', [numId]);
    if (rows && rows.length > 0) {
      const r = rows[0];
      let testCases = await query('SELECT id, input, expected_output, is_hidden FROM coding_test_cases WHERE problem_id = ? ORDER BY id ASC', [numId]);
      
      if (forStudent && Array.isArray(testCases)) {
        testCases = testCases.filter(tc => !(tc.is_hidden === true || tc.is_hidden === 1 || String(tc.is_hidden).toLowerCase() === 'true'));
      }

      const formattedTestCases = (testCases || []).map(tc => {
        const isHidden = Boolean(tc.is_hidden === 1 || tc.is_hidden === true || String(tc.is_hidden).toLowerCase() === 'true');
        return {
          id: tc.id,
          input: tc.input || '',
          output: tc.expected_output || '',
          expectedOutput: tc.expected_output || '',
          expected_output: tc.expected_output || '',
          is_hidden: isHidden,
          isHidden: isHidden,
        };
      });

      let desc = r.description;
      if (!desc || desc === 'No problem description provided.') {
        desc = `Write a program to solve '${r.title}'. Read input from standard input and output the evaluated result.\n\nInput: Input data corresponding to ${r.category || 'DSA'} constraints.\nOutput: Computed solution for the problem statement.`;
      }

      const hasRef = Boolean(r.reference_solution && String(r.reference_solution).trim());
      const item = {
        ...r,
        description: desc,
        tags: r.tags ? r.tags.split(',').map(t => t.trim()).filter(Boolean) : [],
        batch: r.batch_name || 'All Batches',
        testCases: formattedTestCases,
        due_date: formatDbDate(r.due_date),
        dueDate: formatDbDate(r.due_date),
        daily_date: formatDbDate(r.daily_date),
        dailyDate: formatDbDate(r.daily_date),
        sr_no: r.sr_no != null ? Number(r.sr_no) : Number(r.id),
        srNo: r.sr_no != null ? Number(r.sr_no) : Number(r.id),
        hasReferenceSolution: hasRef,
        execution_mode: ['interactive', 'leetcode'].includes(r.execution_mode) ? r.execution_mode : 'testcase',
        executionMode: ['interactive', 'leetcode'].includes(r.execution_mode) ? r.execution_mode : 'testcase',
      };
      if (forStudent) {
        delete item.reference_solution;
        delete item.reference_language;
        item.testCases = (item.testCases || []).filter((tc) => !tc.is_hidden);
      }
      return item;
    }
  } catch (error) {
    console.error(`[Practice Problem Model] Database query error: ${error.message}`);
  }
  return null;
};

// Create a new practice problem / coding task
export const createPracticeProblemModel = async ({
  college_id = null,
  batch_id = null,
  batch_name = 'All Batches',
  title,
  description = '',
  difficulty = 'Medium',
  category = 'General DSA',
  tags = '',
  points = 100,
  created_by = null,
  sampleInput = '',
  sampleOutput = '',
  testCases = [],
  due_date = null,
  daily_date = null,
  sr_no = null,
  language = null,
  reference_solution = null,
  reference_language = null,
  execution_mode = 'testcase',
  output_matching = 'flexible',
  function_signature = null,
  starter_code = null,
  hints = null,
  constraints_list = null,
  examples_list = null,
  editorial = null,
  any_order = 0,
  float_tolerance = 1e-6,
  time_limit_ms = 2000,
  memory_limit_mb = 256,
}) => {
  const tagsStr = Array.isArray(tags) ? tags.join(', ') : (tags || '');
  const langVal = language && language !== 'All' && language !== 'Any' ? language : null;
  const refSolVal = reference_solution && String(reference_solution).trim() ? String(reference_solution) : null;
  const refLangVal = refSolVal ? (reference_language && String(reference_language).trim() ? String(reference_language).trim() : (langVal || 'Java')) : null;
  const execModeVal = ['interactive', 'leetcode'].includes(execution_mode) ? execution_mode : 'testcase';
  const outMatchVal = output_matching === 'exact' ? 'exact' : 'flexible';
  const toJsonText = (v) => (v == null ? null : (typeof v === 'string' ? v : JSON.stringify(v)));

  // Validate college_id foreign key against colleges table
  let validCollegeId = null;
  if (college_id) {
    try {
      const colRows = await query('SELECT id FROM colleges WHERE id = ?', [parseInt(college_id, 10)]);
      if (colRows && colRows.length > 0) {
        validCollegeId = parseInt(college_id, 10);
      }
    } catch (e) {
      validCollegeId = null;
    }
  }

  // Validate created_by foreign key against users table
  let validCreatedBy = null;
  if (created_by) {
    try {
      const userRows = await query('SELECT id FROM users WHERE id = ?', [created_by]);
      if (userRows && userRows.length > 0) {
        validCreatedBy = created_by;
      }
    } catch (e) {
      validCreatedBy = null;
    }
  }

  // Validate batch_id foreign key against batches table
  let validBatchId = null;
  if (batch_id && batch_id !== 'All') {
    try {
      const batchRows = await query('SELECT id FROM batches WHERE id = ?', [parseInt(batch_id, 10)]);
      if (batchRows && batchRows.length > 0) {
        validBatchId = parseInt(batch_id, 10);
      }
    } catch (e) {
      validBatchId = null;
    }
  }

  let res;
  try {
    res = await query(
      `INSERT INTO practice_problems 
        (college_id, batch_id, batch_name, title, description, difficulty, category, tags, points, due_date, created_by, language, reference_solution, reference_language, execution_mode, output_matching, function_signature, starter_code, hints, constraints_list, examples_list, editorial, any_order, float_tolerance, time_limit_ms, memory_limit_mb) 
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        validCollegeId, validBatchId, batch_name || 'All Batches', title.trim(), description || '', difficulty, category, tagsStr, points || 100, due_date || null, validCreatedBy, langVal, refSolVal, refLangVal, execModeVal, outMatchVal,
        toJsonText(function_signature), toJsonText(starter_code), toJsonText(hints), toJsonText(constraints_list), toJsonText(examples_list), editorial || null,
        any_order ? 1 : 0, Number(float_tolerance) || 1e-6, parseInt(time_limit_ms, 10) || 2000, parseInt(memory_limit_mb, 10) || 256,
      ]
    );
  } catch (err) {
    if (err && err.message && (err.message.includes("Unknown column 'due_date'") || err.message.includes("Unknown column 'language'") || err.message.includes("Unknown column 'reference_solution'") || err.message.includes("Unknown column 'execution_mode'"))) {
      console.warn('[Practice Problem Model] falling back to insert without due_date/language');
      res = await query(
        `INSERT INTO practice_problems 
          (college_id, batch_id, batch_name, title, description, difficulty, category, tags, points, created_by) 
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [validCollegeId, validBatchId, batch_name || 'All Batches', title.trim(), description || '', difficulty, category, tagsStr, points || 100, validCreatedBy]
      );
    } else {
      throw err;
    }
  }

  if (res && res.insertId) {
    const probId = res.insertId;
    await ensureDailyDateColumn();
    let assignedSrNo = sr_no !== null && sr_no !== undefined && String(sr_no).trim() !== '' ? parseInt(sr_no, 10) : null;
    if (!Number.isFinite(assignedSrNo) || assignedSrNo <= 0) {
      const [maxRow] = (await query(`SELECT COALESCE(MAX(sr_no), 0) AS max_sr FROM practice_problems`).catch(() => [])) || [];
      assignedSrNo = Number(maxRow?.max_sr || 0) + 1;
    }
    await query(`UPDATE practice_problems SET sr_no = ? WHERE id = ?`, [assignedSrNo, probId]).catch(() => {});
    if (daily_date) {
      await query(`UPDATE practice_problems SET daily_date = ? WHERE id = ?`, [daily_date, probId]).catch(() => {});
    }

    try {
      await query(
        `INSERT INTO coding_problems (id, title, description, difficulty, category, execution_mode, output_matching) 
         VALUES (?, ?, ?, ?, ?, ?, ?) 
         ON DUPLICATE KEY UPDATE title = VALUES(title), description = VALUES(description), difficulty = VALUES(difficulty), category = VALUES(category), execution_mode = VALUES(execution_mode), output_matching = VALUES(output_matching)`,
        [probId, title.trim(), description || '', difficulty, category, execModeVal, outMatchVal]
      );
    } catch (e) {
      console.warn('[Practice Problem Model] coding_problems sync notice:', e.message);
    }

    if (Array.isArray(testCases) && testCases.length > 0) {
      for (const tc of testCases) {
        const inp = tc.input || '';
        const out = tc.expectedOutput || tc.expected_output || tc.output || '';
        if (inp || out) {
          const isHidden = (tc.isHidden === true || tc.is_hidden === true || tc.isHidden === 1 || tc.is_hidden === 1 || String(tc.isHidden).toLowerCase() === 'true' || String(tc.is_hidden).toLowerCase() === 'true') ? 1 : 0;
          try {
            await query(
              `INSERT INTO coding_test_cases (problem_id, input, expected_output, is_hidden) VALUES (?, ?, ?, ?)`,
              [probId, inp, out, isHidden]
            );
          } catch (e) { }
        }
      }
    }

    return getPracticeProblemByIdModel(probId);
  }
  return null;
};

// Delete a practice problem
export const deletePracticeProblemModel = async (id) => {
  const numId = parseInt(id, 10);
  try {
    await query('DELETE FROM coding_test_cases WHERE problem_id = ?', [numId]);
  } catch (e) { }
  return await query('DELETE FROM practice_problems WHERE id = ?', [numId]);
};
