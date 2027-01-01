import { query } from '../config/db.js';

let dailyDateEnsured = false;
let dailyDateEnsurePromise = null;
export const ensureDailyDateColumn = async () => {
  if (dailyDateEnsured) return;
  if (dailyDateEnsurePromise) return dailyDateEnsurePromise;
  dailyDateEnsurePromise = (async () => {
    try {
      await query(`ALTER TABLE practice_problems ADD COLUMN daily_date DATE NULL`);
    } catch (_) {}
    try {
      await query(`ALTER TABLE practice_problems ADD COLUMN sr_no INT NULL`);
    } catch (_) {}
    try {
      await query(`ALTER TABLE practice_problems ADD COLUMN study_plan_id INT NULL`);
    } catch (_) {}
    try {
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
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
      `);
      try {
        await query(`ALTER TABLE practice_study_plans ADD COLUMN plan_type VARCHAR(40) NOT NULL DEFAULT 'coding'`);
      } catch (_) {}
      try {
        await query(`ALTER TABLE practice_study_plans ADD COLUMN instructions TEXT NULL`);
      } catch (_) {}
      try {
        await query(`ALTER TABLE practice_study_plans ADD COLUMN status VARCHAR(20) NOT NULL DEFAULT 'active'`);
      } catch (_) {}
      try {
        await query(`ALTER TABLE practice_study_plans ADD COLUMN allow_bulk_upload TINYINT(1) NOT NULL DEFAULT 1`);
      } catch (_) {}
      try {
        await query(`ALTER TABLE practice_study_plans ADD COLUMN bulk_template_columns TEXT NULL`);
      } catch (_) {}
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
        )
      `).catch(() => {});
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
        )
      `).catch(() => {});
      // Clean up any duplicate rows caused by concurrent initialization
      const allPlans = (await query(`SELECT id, title, college_id FROM practice_study_plans ORDER BY id ASC`)) || [];
      const seenKey = new Map();
      for (const p of allPlans) {
        const key = `${p.college_id ?? 'global'}::${String(p.title || '').trim().toLowerCase()}`;
        if (seenKey.has(key)) {
          const keepId = seenKey.get(key);
          await query(`UPDATE practice_problems SET study_plan_id = ? WHERE study_plan_id = ?`, [keepId, p.id]).catch(() => {});
          await query(`DELETE FROM practice_study_plans WHERE id = ?`, [p.id]).catch(() => {});
        } else {
          seenKey.set(key, p.id);
        }
      }
      const [defaultPlan] = (await query(`SELECT id FROM practice_study_plans ORDER BY sort_order ASC, id ASC LIMIT 1`)) || [];
      if (defaultPlan?.id) {
        await query(`UPDATE practice_problems SET study_plan_id = ? WHERE study_plan_id IS NULL`, [defaultPlan.id]).catch(() => {});
      }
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
    dailyDateEnsurePromise = null;
  })();
  return dailyDateEnsurePromise;
};

const VALID_PLAN_TYPES = ['coding', 'interview', 'mcq', 'general'];
const normalizePlanType = (val) => {
  const lower = String(val || 'coding').trim().toLowerCase();
  return VALID_PLAN_TYPES.includes(lower) ? lower : 'coding';
};

const mapStudyPlanRow = (r, totalItems = 0) => ({
  id: r.id,
  collegeId: r.college_id || null,
  title: r.title,
  subtitle: r.subtitle || '',
  planType: normalizePlanType(r.plan_type),
  instructions: r.instructions || '',
  status: r.status === 'inactive' ? 'inactive' : 'active',
  allowBulkUpload: r.allow_bulk_upload !== undefined ? Boolean(r.allow_bulk_upload) : true,
  bulkTemplateColumns: r.bulk_template_columns || '',
  colorTheme: r.color_theme || 'blue',
  iconName: r.icon_name || 'Code2',
  isFeatured: Boolean(r.is_featured),
  sortOrder: Number(r.sort_order || 0),
  totalItems: Number(totalItems ?? r.total_items ?? 0),
  createdBy: r.created_by || null,
  createdAt: r.created_at || null,
});

export const getStudyPlansModel = async ({ collegeId = null, activeOnly = false } = {}) => {
  await ensureDailyDateColumn();
  let sql = `
    SELECT sp.*,
      (CASE
        WHEN COALESCE(sp.plan_type, 'coding') = 'coding'
          THEN (SELECT COUNT(*) FROM practice_problems pp WHERE pp.study_plan_id = sp.id)
        ELSE (SELECT COUNT(*) FROM practice_plan_items ppi WHERE ppi.plan_id = sp.id)
      END) AS total_items
    FROM practice_study_plans sp
    WHERE 1=1
  `;
  const params = [];
  if (collegeId) {
    sql += ` AND (sp.college_id = ? OR sp.college_id IS NULL)`;
    params.push(parseInt(collegeId, 10));
  }
  if (activeOnly) {
    sql += ` AND COALESCE(sp.status, 'active') = 'active'`;
  }
  sql += ` ORDER BY sp.is_featured DESC, sp.sort_order ASC, sp.id ASC`;
  const rows = await query(sql, params);
  return (rows || []).map((r) => mapStudyPlanRow(r, r.total_items));
};

export const getStudyPlanByIdModel = async (id) => {
  await ensureDailyDateColumn();
  const numId = parseInt(id, 10);
  if (!Number.isFinite(numId)) return null;
  const rows = await query(
    `SELECT sp.*,
      (CASE
        WHEN COALESCE(sp.plan_type, 'coding') = 'coding'
          THEN (SELECT COUNT(*) FROM practice_problems pp WHERE pp.study_plan_id = sp.id)
        ELSE (SELECT COUNT(*) FROM practice_plan_items ppi WHERE ppi.plan_id = sp.id)
      END) AS total_items
     FROM practice_study_plans sp
     WHERE sp.id = ?`,
    [numId]
  );
  return rows?.[0] ? mapStudyPlanRow(rows[0], rows[0].total_items) : null;
};

export const createStudyPlanModel = async ({
  college_id = null,
  title,
  subtitle = '',
  plan_type = 'coding',
  instructions = '',
  status = 'active',
  allow_bulk_upload = true,
  bulk_template_columns = '',
  color_theme = 'blue',
  icon_name = 'Code2',
  is_featured = true,
  sort_order = 0,
  created_by = null,
}) => {
  await ensureDailyDateColumn();
  const pType = normalizePlanType(plan_type);
  const pStatus = status === 'inactive' ? 'inactive' : 'active';
  const res = await query(
    `INSERT INTO practice_study_plans (college_id, title, subtitle, plan_type, instructions, status, allow_bulk_upload, bulk_template_columns, color_theme, icon_name, is_featured, sort_order, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      college_id ? parseInt(college_id, 10) : null,
      String(title).trim(),
      subtitle ? String(subtitle).trim() : '',
      pType,
      instructions ? String(instructions).trim() : '',
      pStatus,
      allow_bulk_upload ? 1 : 0,
      bulk_template_columns ? String(bulk_template_columns).trim() : '',
      color_theme || 'blue',
      icon_name || 'Code2',
      is_featured ? 1 : 0,
      Number(sort_order || 0),
      created_by || null,
    ]
  );
  return getStudyPlanByIdModel(res.insertId);
};

export const updateStudyPlanModel = async (id, { title, subtitle, plan_type, instructions, status, allow_bulk_upload, bulk_template_columns, color_theme, icon_name, is_featured, sort_order }) => {
  await ensureDailyDateColumn();
  const pType = plan_type !== undefined ? normalizePlanType(plan_type) : null;
  const pStatus = status !== undefined ? (status === 'inactive' ? 'inactive' : 'active') : null;
  await query(
    `UPDATE practice_study_plans
     SET title = COALESCE(?, title),
         subtitle = COALESCE(?, subtitle),
         plan_type = COALESCE(?, plan_type),
         instructions = COALESCE(?, instructions),
         status = COALESCE(?, status),
         allow_bulk_upload = COALESCE(?, allow_bulk_upload),
         bulk_template_columns = COALESCE(?, bulk_template_columns),
         color_theme = COALESCE(?, color_theme),
         icon_name = COALESCE(?, icon_name),
         is_featured = COALESCE(?, is_featured),
         sort_order = COALESCE(?, sort_order)
     WHERE id = ?`,
    [
      title !== undefined ? String(title).trim() : null,
      subtitle !== undefined ? String(subtitle).trim() : null,
      pType,
      instructions !== undefined ? String(instructions).trim() : null,
      pStatus,
      allow_bulk_upload !== undefined ? (allow_bulk_upload ? 1 : 0) : null,
      bulk_template_columns !== undefined ? String(bulk_template_columns).trim() : null,
      color_theme !== undefined ? color_theme : null,
      icon_name !== undefined ? icon_name : null,
      is_featured !== undefined ? (is_featured ? 1 : 0) : null,
      sort_order !== undefined ? Number(sort_order) : null,
      parseInt(id, 10),
    ]
  );
  return getStudyPlanByIdModel(id);
};

export const deleteStudyPlanModel = async (id) => {
  await ensureDailyDateColumn();
  const numId = parseInt(id, 10);
  await query(`DELETE FROM practice_plan_items WHERE plan_id = ?`, [numId]).catch(() => {});
  await query(`UPDATE practice_problems SET study_plan_id = NULL WHERE study_plan_id = ?`, [numId]).catch(() => {});
  return await query(`DELETE FROM practice_study_plans WHERE id = ?`, [numId]);
};

const safeParseJson = (val, fallback = []) => {
  if (Array.isArray(val)) return val;
  if (!val || typeof val !== 'string') return fallback;
  try {
    const parsed = JSON.parse(val);
    return Array.isArray(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
};

const mapPlanItemRow = (r) => ({
  id: r.id,
  planId: Number(r.plan_id),
  collegeId: r.college_id || null,
  itemType: normalizePlanType(r.item_type),
  title: r.title,
  description: r.description || '',
  category: r.category || 'General',
  difficulty: r.difficulty || 'Medium',
  answer: r.answer || '',
  explanation: r.explanation || '',
  options: safeParseJson(r.options_json, []),
  correctOption: r.correct_option || '',
  createdBy: r.created_by || null,
  createdAt: r.created_at || null,
  updatedAt: r.updated_at || null,
});

export const getPlanItemsModel = async ({
  planId,
  collegeId = null,
  search = '',
  category = 'All',
  difficulty = 'All',
  page = 1,
  limit = 20,
} = {}) => {
  await ensureDailyDateColumn();
  const numPlanId = parseInt(planId, 10);
  if (!Number.isFinite(numPlanId)) {
    return { items: [], total: 0, page: 1, limit: 20, totalPages: 1, categories: [] };
  }

  let whereSql = ` WHERE plan_id = ?`;
  const params = [numPlanId];

  if (collegeId) {
    whereSql += ` AND (college_id = ? OR college_id IS NULL)`;
    params.push(parseInt(collegeId, 10));
  }
  if (category && category !== 'All') {
    whereSql += ` AND category = ?`;
    params.push(String(category).trim());
  }
  if (difficulty && difficulty !== 'All') {
    whereSql += ` AND difficulty = ?`;
    params.push(String(difficulty).trim());
  }
  if (search && String(search).trim()) {
    const q = `%${String(search).trim()}%`;
    whereSql += ` AND (title LIKE ? OR description LIKE ? OR category LIKE ? OR answer LIKE ?)`;
    params.push(q, q, q, q);
  }

  const [countRow] = (await query(`SELECT COUNT(*) AS total FROM practice_plan_items ${whereSql}`, params)) || [];
  const total = Number(countRow?.total || 0);

  const safeLimit = Math.min(Math.max(parseInt(limit, 10) || 20, 1), 100);
  const safePage = Math.max(parseInt(page, 10) || 1, 1);
  const offset = (safePage - 1) * safeLimit;

  const rows = await query(
    `SELECT * FROM practice_plan_items ${whereSql} ORDER BY id DESC LIMIT ? OFFSET ?`,
    [...params, safeLimit, offset]
  );

  const catRows = await query(
    `SELECT DISTINCT category FROM practice_plan_items WHERE plan_id = ? AND category IS NOT NULL AND category != '' ORDER BY category ASC`,
    [numPlanId]
  );

  return {
    items: (rows || []).map(mapPlanItemRow),
    total,
    page: safePage,
    limit: safeLimit,
    totalPages: Math.max(1, Math.ceil(total / safeLimit)),
    categories: (catRows || []).map((c) => c.category),
  };
};

export const createPlanItemModel = async ({
  plan_id,
  college_id = null,
  item_type = 'interview',
  title,
  description = '',
  category = 'General',
  difficulty = 'Medium',
  answer = '',
  explanation = '',
  options = [],
  correct_option = '',
  created_by = null,
}) => {
  await ensureDailyDateColumn();
  const optionsJson = Array.isArray(options) && options.length > 0 ? JSON.stringify(options) : null;
  const res = await query(
    `INSERT INTO practice_plan_items
      (plan_id, college_id, item_type, title, description, category, difficulty, answer, explanation, options_json, correct_option, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      parseInt(plan_id, 10),
      college_id ? parseInt(college_id, 10) : null,
      normalizePlanType(item_type),
      String(title).trim(),
      description ? String(description).trim() : '',
      category ? String(category).trim() : 'General',
      difficulty || 'Medium',
      answer ? String(answer).trim() : '',
      explanation ? String(explanation).trim() : '',
      optionsJson,
      correct_option ? String(correct_option).trim() : '',
      created_by || null,
    ]
  );
  const rows = await query(`SELECT * FROM practice_plan_items WHERE id = ?`, [res.insertId]);
  return rows?.[0] ? mapPlanItemRow(rows[0]) : null;
};

export const updatePlanItemModel = async (
  itemId,
  planId,
  { title, description, category, difficulty, answer, explanation, options, correct_option }
) => {
  await ensureDailyDateColumn();
  const optionsJson = options !== undefined ? (Array.isArray(options) ? JSON.stringify(options) : null) : undefined;
  await query(
    `UPDATE practice_plan_items
     SET title = COALESCE(?, title),
         description = COALESCE(?, description),
         category = COALESCE(?, category),
         difficulty = COALESCE(?, difficulty),
         answer = COALESCE(?, answer),
         explanation = COALESCE(?, explanation),
         ${optionsJson !== undefined ? 'options_json = ?,' : ''}
         correct_option = COALESCE(?, correct_option)
     WHERE id = ? AND plan_id = ?`,
    [
      title !== undefined ? String(title).trim() : null,
      description !== undefined ? String(description).trim() : null,
      category !== undefined ? String(category).trim() : null,
      difficulty !== undefined ? difficulty : null,
      answer !== undefined ? String(answer).trim() : null,
      explanation !== undefined ? String(explanation).trim() : null,
      ...(optionsJson !== undefined ? [optionsJson] : []),
      correct_option !== undefined ? String(correct_option).trim() : null,
      parseInt(itemId, 10),
      parseInt(planId, 10),
    ]
  );
  const rows = await query(`SELECT * FROM practice_plan_items WHERE id = ? AND plan_id = ?`, [parseInt(itemId, 10), parseInt(planId, 10)]);
  return rows?.[0] ? mapPlanItemRow(rows[0]) : null;
};

export const deletePlanItemModel = async (itemId, planId) => {
  await ensureDailyDateColumn();
  return await query(`DELETE FROM practice_plan_items WHERE id = ? AND plan_id = ?`, [parseInt(itemId, 10), parseInt(planId, 10)]);
};

export const bulkCreatePlanItemsModel = async ({
  plan_id,
  college_id = null,
  item_type = 'interview',
  items = [],
  created_by = null,
}) => {
  await ensureDailyDateColumn();
  const numPlanId = parseInt(plan_id, 10);
  const normType = normalizePlanType(item_type);
  let insertedCount = 0;

  for (const row of items) {
    const title = String(row?.title || row?.question || '').trim();
    if (!title) continue;
    const options = Array.isArray(row?.options) ? row.options.map((o) => String(o).trim()).filter(Boolean) : [];
    const optionsJson = options.length > 0 ? JSON.stringify(options) : null;
    await query(
      `INSERT INTO practice_plan_items
        (plan_id, college_id, item_type, title, description, category, difficulty, answer, explanation, options_json, correct_option, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        numPlanId,
        college_id ? parseInt(college_id, 10) : null,
        normType,
        title.slice(0, 255),
        row?.description ? String(row.description).trim() : '',
        row?.category ? String(row.category).trim().slice(0, 100) : 'General',
        ['Easy', 'Medium', 'Hard'].includes(row?.difficulty) ? row.difficulty : 'Medium',
        row?.answer ? String(row.answer).trim() : '',
        row?.explanation ? String(row.explanation).trim() : '',
        optionsJson,
        row?.correctOption !== undefined ? String(row.correctOption).trim() : '',
        created_by || null,
      ]
    );
    insertedCount += 1;
  }

  return { insertedCount };
};

export const getStudentPlanItemsWithProgressModel = async ({ planId, studentId, collegeId = null } = {}) => {
  await ensureDailyDateColumn();
  const numPlanId = parseInt(planId, 10);
  const numStudentId = parseInt(studentId, 10);
  let sql = `
    SELECT i.*, COALESCE(pr.status, 'unseen') AS progress_status
    FROM practice_plan_items i
    LEFT JOIN practice_plan_item_progress pr
      ON pr.item_id = i.id AND pr.student_id = ?
    WHERE i.plan_id = ?
  `;
  const params = [Number.isFinite(numStudentId) ? numStudentId : 0, numPlanId];
  if (collegeId) {
    sql += ` AND (i.college_id = ? OR i.college_id IS NULL)`;
    params.push(parseInt(collegeId, 10));
  }
  sql += ` ORDER BY i.id ASC`;
  const rows = await query(sql, params);
  const items = (rows || []).map((r) => ({
    ...mapPlanItemRow(r),
    progressStatus: r.progress_status || 'unseen',
  }));
  const categories = Array.from(new Set(items.map((it) => it.category).filter(Boolean))).sort();
  return { items, categories };
};

export const upsertStudentPlanItemProgressModel = async ({ studentId, planId, itemId, status }) => {
  await ensureDailyDateColumn();
  const allowed = ['unseen', 'mastered', 'revise'];
  const cleanStatus = allowed.includes(String(status)) ? String(status) : 'unseen';
  await query(
    `INSERT INTO practice_plan_item_progress (student_id, plan_id, item_id, status)
     VALUES (?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE status = VALUES(status), updated_at = CURRENT_TIMESTAMP`,
    [parseInt(studentId, 10), parseInt(planId, 10), parseInt(itemId, 10), cleanStatus]
  );
  return { itemId: parseInt(itemId, 10), status: cleanStatus };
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
      SELECT p.*, b.name AS associated_batch_name, sp.title AS study_plan_title
      FROM practice_problems p
      LEFT JOIN batches b ON p.batch_id = b.id
      LEFT JOIN practice_study_plans sp ON p.study_plan_id = sp.id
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
          study_plan_id: r.study_plan_id != null ? Number(r.study_plan_id) : null,
          studyPlanId: r.study_plan_id != null ? Number(r.study_plan_id) : null,
          study_plan_title: r.study_plan_title || 'Practice Problems',
          studyPlanTitle: r.study_plan_title || 'Practice Problems',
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
    const rows = await query(
      `SELECT p.*, sp.title AS study_plan_title
       FROM practice_problems p
       LEFT JOIN practice_study_plans sp ON p.study_plan_id = sp.id
       WHERE p.id = ?`,
      [numId]
    );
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
        study_plan_id: r.study_plan_id != null ? Number(r.study_plan_id) : null,
        studyPlanId: r.study_plan_id != null ? Number(r.study_plan_id) : null,
        study_plan_title: r.study_plan_title || 'Practice Problems',
        studyPlanTitle: r.study_plan_title || 'Practice Problems',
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
  study_plan_id = null,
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
  const effectiveExamples = (examples_list && (!Array.isArray(examples_list) || examples_list.length > 0))
    ? examples_list
    : ((String(sampleInput || '').trim() || String(sampleOutput || '').trim())
      ? [{ input: String(sampleInput || '').trim(), output: String(sampleOutput || '').trim() }]
      : null);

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
        toJsonText(function_signature), toJsonText(starter_code), toJsonText(hints), toJsonText(constraints_list), toJsonText(effectiveExamples), editorial || null,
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
    if (study_plan_id !== null && study_plan_id !== undefined && String(study_plan_id).trim() !== '') {
      await query(`UPDATE practice_problems SET study_plan_id = ? WHERE id = ?`, [parseInt(study_plan_id, 10), probId]).catch(() => {});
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

// Delete a practice problem permanently (cleaning up dependent records first)
export const deletePracticeProblemModel = async (id) => {
  const numId = parseInt(id, 10);
  if (!Number.isFinite(numId)) return null;
  await query('DELETE FROM practice_problem_submissions WHERE problem_id = ?', [numId]).catch(() => {});
  await query('DELETE FROM coding_submissions WHERE problem_id = ?', [numId]).catch(() => {});
  await query("DELETE FROM coding_retake_permissions WHERE target_type = 'practice' AND target_id = ?", [numId]).catch(() => {});
  await query('DELETE FROM coding_test_cases WHERE problem_id = ?', [numId]).catch(() => {});
  return await query('DELETE FROM practice_problems WHERE id = ?', [numId]);
};
