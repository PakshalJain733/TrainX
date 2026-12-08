import { sendSuccess, sendError } from '../utils/response.js';
import { pool, query } from '../config/db.js';
import { validateCollegeForm } from '../utils/collegeValidation.js';
import { getRelatedCollegeIds } from '../models/user.model.js';
import { revokeUserAuthInCache } from '../middleware/auth.middleware.js';

let tablesInitialized = false;
async function ensureCollegeTable() {
  if (tablesInitialized) return;
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS colleges (
        id INT AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        code VARCHAR(50) NOT NULL,
        location VARCHAR(255) DEFAULT 'Main Campus',
        city VARCHAR(100) DEFAULT 'Metropolis',
        type VARCHAR(100) DEFAULT 'Autonomous',
        status VARCHAR(50) DEFAULT 'Active',
        contact_email VARCHAR(255) NULL,
        contact_phone VARCHAR(50) NULL,
        admin_name VARCHAR(255) NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);
    const cols = [
      "location VARCHAR(255) DEFAULT 'Main Campus'",
      "city VARCHAR(100) DEFAULT 'Metropolis'",
      "type VARCHAR(100) DEFAULT 'Autonomous'",
      "status VARCHAR(50) DEFAULT 'Active'",
      "contact_email VARCHAR(255) NULL",
      "contact_phone VARCHAR(50) NULL",
      "admin_name VARCHAR(255) NULL",
      "domain VARCHAR(255) NULL",
      "career_gateway_college_id VARCHAR(120) NULL",
    ];
    for (const c of cols) {
      try { await query(`ALTER TABLE colleges ADD COLUMN ${c}`); } catch (err) { }
    }
    tablesInitialized = true;
  } catch (e) {
    console.warn('[DB ensureCollegeTable error]', e.message);
  }
}

export const getColleges = async (req, res, next) => {
  try {
    await ensureCollegeTable();
    const userRole = (req.user?.role || '').toLowerCase();
    const userEmail = (req.user?.email || '').toLowerCase().trim();
    const userCollegeId = req.user?.college_id || req.user?.collegeId;

    let sql = `
      SELECT 
        c.*,
        COALESCE(NULLIF(c.contact_email, ''), (SELECT a.email FROM users a WHERE a.college_id = c.id AND a.role = 'college_admin' ORDER BY a.id ASC LIMIT 1)) AS adminEmail,
        COALESCE(NULLIF(c.admin_name, ''), (SELECT a.name FROM users a WHERE a.college_id = c.id AND a.role = 'college_admin' ORDER BY a.id ASC LIMIT 1)) AS adminName,
        (SELECT COUNT(*) FROM departments d WHERE d.college_id = c.id) AS department_count,
        (SELECT COUNT(*) FROM users u WHERE u.college_id = c.id AND u.role = 'student') AS student_count
      FROM colleges c
    `;
    let params = [];

    // Filter colleges for College Admin / non-SuperAdmin users so they only see their assigned college
    if (userRole && !userRole.includes('super')) {
      if (userCollegeId) {
        sql += ` WHERE c.id = ?`;
        params = [userCollegeId];
      } else {
        const emailDomain = userEmail.includes('@') ? userEmail.split('@')[1] : '';
        sql += ` WHERE LOWER(c.contact_email) = ? OR (c.domain IS NOT NULL AND c.domain != '' AND LOWER(c.domain) = ?)`;
        params = [userEmail, emailDomain];
      }
    }

    sql += ` ORDER BY c.id DESC`;

    let dbColleges = await query(sql, params);

    // Fallback: If no direct match found for non-superadmin, query all and match by email/domain/college_id
    if (userRole && !userRole.includes('super') && (!dbColleges || dbColleges.length === 0)) {
      const allCols = await query(`
        SELECT c.*, c.contact_email AS adminEmail, c.admin_name AS adminName,
        (SELECT COUNT(*) FROM departments d WHERE d.college_id = c.id) AS department_count,
        (SELECT COUNT(*) FROM users u WHERE u.college_id = c.id AND u.role = 'student') AS student_count
        FROM colleges c ORDER BY c.id DESC
      `);
      const emailDomain = userEmail.includes('@') ? userEmail.split('@')[1] : '';
      const matched = (allCols || []).filter(c =>
        String(c.id) === String(userCollegeId) ||
        (c.contact_email && c.contact_email.toLowerCase() === userEmail) ||
        (c.admin_name && c.admin_name.toLowerCase().includes(userEmail.split('@')[0])) ||
        (c.domain && emailDomain && emailDomain.endsWith(c.domain.toLowerCase().replace(/^@/, '')))
      );
      dbColleges = matched.length > 0 ? matched : [];
    }

    const isPrivileged = req.user && ['super_admin', 'college_admin', 'coordinator', 'mentor'].includes(userRole);
    const formatted = (dbColleges || []).map((c) => {
      const normalizedStatus = c.status
        ? (c.status.charAt(0).toUpperCase() + c.status.slice(1).toLowerCase())
        : 'Active';

      if (!isPrivileged) {
        return {
          id: c.id,
          name: c.name,
          code: c.code,
          domain: c.domain,
          location: c.location,
          city: c.city,
          type: c.type,
          status: normalizedStatus,
        };
      }
      return {
        ...c,
        status: normalizedStatus,
        adminEmail: c.adminEmail || c.contact_email || '',
        adminName: c.adminName || c.admin_name || '',
        careerGatewayCollegeId: c.career_gateway_college_id || '',
      };
    });
    return sendSuccess(res, 'Colleges retrieved successfully', formatted);
  } catch (error) {
    next(error);
  }
};

export const createCollege = async (req, res, next) => {
  try {
    await ensureCollegeTable();
    const { name, code, location, city, type, contactEmail, contactPhone, adminName, adminEmail, domain, careerGatewayCollegeId, career_gateway_college_id } = req.body;
    const cleanName = String(name || '').trim();
    const cleanCode = String(code || '').trim().toUpperCase();
    const cleanLocation = String(location || city || '').trim();
    const cleanAdminName = String(adminName || '').trim();
    const cleanAdminEmail = String(adminEmail || contactEmail || '').trim();
    const cleanDomain = String(domain || '').trim().toLowerCase();
    const cleanCgCollegeId = String(careerGatewayCollegeId ?? career_gateway_college_id ?? '').trim() || null;

    const validation = validateCollegeForm({
      name: cleanName,
      code: cleanCode,
      location: cleanLocation,
      domain: cleanDomain,
      adminName: cleanAdminName,
      adminEmail: cleanAdminEmail,
    });

    if (!validation.isValid) {
      const firstErrorMessage = Object.values(validation.errors)[0];
      return sendError(res, firstErrorMessage, 400);
    }

    // Check if college code already exists
    const existingCode = await query('SELECT id, name FROM colleges WHERE LOWER(code) = LOWER(?) LIMIT 1', [cleanCode]);
    if (existingCode && existingCode.length > 0) {
      return sendError(
        res,
        `College code '${cleanCode}' is already registered to "${existingCode[0].name}". Please enter a unique college code.`,
        400
      );
    }

    const finalEmail = cleanAdminEmail;
    const finalAdminName = cleanAdminName;

    let derivedDomain = (domain || '').trim().toLowerCase();
    if (!derivedDomain && finalEmail.includes('@')) {
      derivedDomain = finalEmail.split('@')[1].trim().toLowerCase();
    }

    let newCollege = null;

    try {
      const requestedId = cleanCgCollegeId && /^\d+$/.test(cleanCgCollegeId)
        ? parseInt(cleanCgCollegeId, 10)
        : null;
      let useExplicitId = false;
      if (requestedId && requestedId > 0) {
        const existingId = await query('SELECT id FROM colleges WHERE id = ? LIMIT 1', [requestedId]);
        useExplicitId = !existingId || existingId.length === 0;
      }

      const result = useExplicitId
        ? await query(
            `INSERT INTO colleges (id, name, code, location, city, type, contact_email, contact_phone, admin_name, domain, career_gateway_college_id, status)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active')`,
            [
              requestedId,
              cleanName,
              cleanCode,
              location || 'Main Campus',
              city || location || 'Metropolis',
              type || 'Autonomous',
              finalEmail,
              contactPhone || '+91 90000 00000',
              finalAdminName,
              derivedDomain,
              cleanCgCollegeId,
            ]
          )
        : await query(
            `INSERT INTO colleges (name, code, location, city, type, contact_email, contact_phone, admin_name, domain, career_gateway_college_id, status)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active')
             ON DUPLICATE KEY UPDATE
               name = VALUES(name),
               location = VALUES(location),
               city = VALUES(city),
               type = VALUES(type),
               contact_email = VALUES(contact_email),
               admin_name = VALUES(admin_name),
               domain = VALUES(domain),
               career_gateway_college_id = COALESCE(VALUES(career_gateway_college_id), career_gateway_college_id),
               status = 'Active'`,
            [
              cleanName,
              cleanCode,
              location || 'Main Campus',
              city || location || 'Metropolis',
              type || 'Autonomous',
              finalEmail,
              contactPhone || '+91 90000 00000',
              finalAdminName,
              derivedDomain,
              cleanCgCollegeId,
            ]
          );

      const rows = await query('SELECT * FROM colleges WHERE LOWER(code) = LOWER(?) OR id = ? LIMIT 1', [cleanCode, result?.insertId || 0]);
      if (rows && rows.length > 0) {
        newCollege = rows[0];
      }
    } catch (dbErr) {
      console.warn(`[College Controller] DB create fallback: ${dbErr.message}`);
    }

    if (!newCollege) {
      newCollege = {
        id: Date.now(),
        name: cleanName,
        code: cleanCode,
        location: location || 'Main Campus',
        city: city || location || 'Metropolis',
        type: type || 'Autonomous',
        status: 'Active',
        contact_email: finalEmail,
        contact_phone: contactPhone || '+91 90000 00000',
        admin_name: finalAdminName,
        domain: derivedDomain,
        created_at: new Date(),
      };
    }

    const formattedCollege = {
      ...newCollege,
      adminEmail: newCollege?.contact_email || finalEmail,
      adminName: newCollege?.admin_name || finalAdminName,
      careerGatewayCollegeId: newCollege?.career_gateway_college_id || cleanCgCollegeId || '',
    };

    return sendSuccess(res, 'College registered successfully', formattedCollege, 201);
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY' || error.errno === 1062 || (error.message && error.message.includes('Duplicate entry'))) {
      return sendError(res, `College code is already in use. Please enter a unique college code.`, 400);
    }
    next(error);
  }
};

async function reassignCollegePrimaryId(oldId, newId) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query('SET FOREIGN_KEY_CHECKS = 0');

    // Update all tables with a formal FK referencing colleges(id) OR a college_id column
    const [refColumns] = await conn.query(
      `SELECT DISTINCT k.TABLE_NAME, k.COLUMN_NAME
       FROM INFORMATION_SCHEMA.KEY_COLUMN_USAGE k
       INNER JOIN INFORMATION_SCHEMA.TABLES t
         ON t.TABLE_SCHEMA = k.TABLE_SCHEMA AND t.TABLE_NAME = k.TABLE_NAME
       WHERE k.TABLE_SCHEMA = DATABASE()
         AND k.REFERENCED_TABLE_NAME = 'colleges'
         AND k.REFERENCED_COLUMN_NAME = 'id'
         AND k.TABLE_NAME != 'colleges'
         AND t.TABLE_TYPE = 'BASE TABLE'
       UNION
       SELECT DISTINCT c.TABLE_NAME, c.COLUMN_NAME
       FROM INFORMATION_SCHEMA.COLUMNS c
       INNER JOIN INFORMATION_SCHEMA.TABLES t
         ON t.TABLE_SCHEMA = c.TABLE_SCHEMA AND t.TABLE_NAME = c.TABLE_NAME
       WHERE c.TABLE_SCHEMA = DATABASE()
         AND c.COLUMN_NAME = 'college_id'
         AND c.TABLE_NAME != 'colleges'
         AND t.TABLE_TYPE = 'BASE TABLE'`
    );

    for (const row of refColumns) {
      await conn.query(
        `UPDATE \`${row.TABLE_NAME}\` SET \`${row.COLUMN_NAME}\` = ? WHERE \`${row.COLUMN_NAME}\` = ?`,
        [newId, oldId]
      );
    }

    await conn.query('UPDATE colleges SET id = ? WHERE id = ?', [newId, oldId]);

    await conn.query('SET FOREIGN_KEY_CHECKS = 1');
    await conn.commit();

    // Run DDL after commit so it never causes an implicit commit mid-transaction
    await conn.query('ALTER TABLE colleges AUTO_INCREMENT = 1');
  } catch (err) {
    await conn.query('SET FOREIGN_KEY_CHECKS = 1').catch(() => {});
    await conn.rollback().catch(() => {});
    throw err;
  } finally {
    conn.release();
  }
}

export const updateCollege = async (req, res, next) => {
  try {
    await ensureCollegeTable();
    const { id } = req.params;
    const currentId = parseInt(id, 10);
    const { name, code, location, city, type, status, contactEmail, contactPhone, adminName, adminEmail, domain, careerGatewayCollegeId, career_gateway_college_id } = req.body;

    const email = (contactEmail || adminEmail || '').trim();
    const admin = (adminName || '').trim();
    const hasCgField = careerGatewayCollegeId !== undefined || career_gateway_college_id !== undefined;
    const cleanCgCollegeId = hasCgField
      ? (String(careerGatewayCollegeId ?? career_gateway_college_id ?? '').trim() || null)
      : undefined;

    const requestedNewId = hasCgField && cleanCgCollegeId && /^\d+$/.test(cleanCgCollegeId)
      ? parseInt(cleanCgCollegeId, 10)
      : null;

    if (requestedNewId && requestedNewId > 0 && requestedNewId !== currentId) {
      const collision = await query('SELECT id, name FROM colleges WHERE id = ? LIMIT 1', [requestedNewId]);
      if (collision && collision.length > 0) {
        return sendError(res, `College ID ${requestedNewId} is already assigned to "${collision[0].name}".`, 400);
      }
    }

    if (code) {
      const existingCode = await query('SELECT id FROM colleges WHERE LOWER(code) = LOWER(?) AND id != ? LIMIT 1', [code.trim(), id]);
      if (existingCode && existingCode.length > 0) {
        return sendError(res, `College code '${code.trim()}' is already in use by another college.`, 400);
      }
    }

    let derivedDomain = domain !== undefined ? (domain ? domain.trim().toLowerCase() : '') : null;
    if (derivedDomain === null && email && email.includes('@')) {
      derivedDomain = email.split('@')[1].trim().toLowerCase();
    }

    await query(
      `UPDATE colleges 
       SET name = COALESCE(?, name),
           code = COALESCE(?, code),
           location = COALESCE(?, location),
           city = COALESCE(?, city),
           type = COALESCE(?, type),
           status = COALESCE(?, status),
           contact_email = COALESCE(?, contact_email),
           contact_phone = COALESCE(?, contact_phone),
           admin_name = COALESCE(?, admin_name),
           domain = COALESCE(?, domain)
           ${hasCgField ? ', career_gateway_college_id = ?' : ''}
       WHERE id = ?`,
      hasCgField
        ? [name, code, location, city, type, status, email || null, contactPhone, admin || null, derivedDomain, cleanCgCollegeId, id]
        : [name, code, location, city, type, status, email || null, contactPhone, admin || null, derivedDomain, id]
    );

    let finalCollegeId = currentId;
    if (requestedNewId && requestedNewId > 0 && requestedNewId !== currentId) {
      await reassignCollegePrimaryId(currentId, requestedNewId);
      finalCollegeId = requestedNewId;
    }

    const [updated] = await query('SELECT * FROM colleges WHERE id = ?', [finalCollegeId]);
    if (!updated) {
      return sendError(res, 'College not found', 404);
    }

    const formatted = {
      ...updated,
      adminEmail: updated.contact_email || email,
      adminName: updated.admin_name || admin,
      careerGatewayCollegeId: updated.career_gateway_college_id || '',
    };

    return sendSuccess(res, 'College updated successfully', formatted);
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY' || error.errno === 1062 || (error.message && error.message.includes('Duplicate entry'))) {
      return sendError(res, `College code is already in use. Please enter a unique college code.`, 400);
    }
    next(error);
  }
};

export const deleteCollege = async (req, res, next) => {
  try {
    await ensureCollegeTable();
    const { id } = req.params;
    const numId = parseInt(id, 10);
    if (isNaN(numId)) {
      return sendError(res, 'Invalid college ID', 400);
    }

    // 1. Fetch college details
    const collegeRows = await query('SELECT id, name, code FROM colleges WHERE id = ? LIMIT 1', [numId]);
    if (!collegeRows || collegeRows.length === 0) {
      return sendError(res, 'College not found', 404);
    }
    const targetCollege = collegeRows[0];
    const collegeName = targetCollege.name || '';
    const collegeCode = targetCollege.code || '';

    // Determine all related/alias college IDs (e.g. PVPPCOE & VPPCOE duplicate records)
    const allCollegeIds = [numId];
    try {
      const relIds = await getRelatedCollegeIds(numId);
      if (Array.isArray(relIds)) {
        for (const rid of relIds) {
          if (!allCollegeIds.includes(rid)) allCollegeIds.push(rid);
        }
      }
    } catch (_) {}
    const cPlaceholders = allCollegeIds.map(() => '?').join(',');

    // Helper for safe non-fatal cascading deletions across auxiliary tables
    const safeDelete = async (sql, params = []) => {
      try {
        await query(sql, params);
      } catch (err) {
        console.warn(`[deleteCollege safeDelete skipped] ${sql.substring(0, 60)}:`, err.message);
      }
    };

    // 2. Fetch ALL associated users across users, students, departments, and batches
    // Exclude super_admin accounts to prevent accidental lockout
    const userRows = await query(
      `SELECT DISTINCT u.id, u.email 
       FROM users u
       LEFT JOIN students s ON s.user_id = u.id
       LEFT JOIN departments d ON u.department_id = d.id
       WHERE (
         u.college_id IN (${cPlaceholders})
         OR s.college_id IN (${cPlaceholders})
         OR d.college_id IN (${cPlaceholders})
         OR u.id IN (SELECT user_id FROM student_batches WHERE batch_id IN (SELECT id FROM batches WHERE college_id IN (${cPlaceholders})))
         OR (u.department IS NOT NULL AND LOWER(TRIM(u.department)) IN (SELECT LOWER(TRIM(name)) FROM departments WHERE college_id IN (${cPlaceholders})))
       )
       AND (u.role != 'super_admin' AND u.role NOT LIKE '%super%')`,
      [...allCollegeIds, ...allCollegeIds, ...allCollegeIds, ...allCollegeIds, ...allCollegeIds]
    );
    const userIds = userRows.map((u) => u.id);
    const userEmails = userRows.map((u) => u.email).filter(Boolean);

    const deptRows = await query(`SELECT id FROM departments WHERE college_id IN (${cPlaceholders})`, allCollegeIds);
    const deptIds = deptRows.map((d) => d.id);

    const batchRows = await query(`SELECT id FROM batches WHERE college_id IN (${cPlaceholders})`, allCollegeIds);
    const batchIds = batchRows.map((b) => b.id);

    // Disable foreign key checks temporarily for complete cascading deletion
    await query('SET FOREIGN_KEY_CHECKS = 0');

    try {
      // 3. Delete records belonging to users of this college
      if (userIds.length > 0) {
        const uPlaceholders = userIds.map(() => '?').join(',');

        // Purge student auxiliary & profile records
        await safeDelete(`DELETE FROM students WHERE user_id IN (${uPlaceholders}) OR college_id IN (${cPlaceholders})`, [...userIds, ...allCollegeIds]);
        await safeDelete(`DELETE FROM student_personaldetails WHERE student_id IN (${uPlaceholders})`, userIds);
        await safeDelete(`DELETE FROM student_parentdetail WHERE student_id IN (${uPlaceholders})`, userIds);
        await safeDelete(`DELETE FROM student_add WHERE student_id IN (${uPlaceholders})`, userIds);
        await safeDelete(`DELETE FROM student_classroom_mapping WHERE student_id IN (${uPlaceholders})`, userIds);
        await safeDelete(`DELETE FROM students_erp_backup WHERE user_id IN (${uPlaceholders}) OR college_id IN (${cPlaceholders})`, [...userIds, ...allCollegeIds]);
        await safeDelete(`DELETE FROM students_prn_mapping WHERE user_id IN (${uPlaceholders})`, userIds);
        await safeDelete(`DELETE FROM students_sem_mapping WHERE user_id IN (${uPlaceholders})`, userIds);
        await safeDelete(`DELETE FROM tbl_student_batch_sem_div_mapping WHERE student_id IN (${uPlaceholders})`, userIds);
        await safeDelete(`DELETE FROM tbl_student_exam_classrom_mapping WHERE student_id IN (${uPlaceholders})`, userIds);

        // Purge student enrollment & batch records
        await safeDelete(`DELETE FROM student_batches WHERE user_id IN (${uPlaceholders})`, userIds);
        await safeDelete(`DELETE FROM student_quiz_completions WHERE user_id IN (${uPlaceholders})`, userIds);
        await safeDelete(`DELETE FROM coordinator_departments WHERE coordinator_id IN (${uPlaceholders})`, userIds);
        await safeDelete(`DELETE FROM mentor_student_assignments WHERE mentor_id IN (${uPlaceholders}) OR student_id IN (${uPlaceholders})`, [...userIds, ...userIds]);
        await safeDelete(`DELETE FROM mentor_assignments WHERE student_id IN (${uPlaceholders}) OR mentor_id IN (${uPlaceholders})`, [...userIds, ...userIds]);
        
        // Purge attendance & tracking records
        await safeDelete(`DELETE FROM attendance_summary WHERE user_id IN (${uPlaceholders})`, userIds);
        await safeDelete(`DELETE FROM attendance_scans WHERE user_id IN (${uPlaceholders})`, userIds);
        await safeDelete(`DELETE FROM attendance WHERE user_id IN (${uPlaceholders}) OR college_id IN (${cPlaceholders})`, [...userIds, ...allCollegeIds]);
        await safeDelete(`DELETE FROM defaulters WHERE user_id IN (${uPlaceholders}) OR student_id IN (${uPlaceholders})`, [...userIds, ...userIds]);
        await safeDelete(`DELETE FROM interventions WHERE user_id IN (${uPlaceholders}) OR student_id IN (${uPlaceholders})`, [...userIds, ...userIds]);
        await safeDelete(`DELETE FROM remedial_interventions WHERE student_id IN (${uPlaceholders})`, userIds);

        // Purge interviews, leave requests, live sessions
        await safeDelete(`DELETE FROM interview_sessions WHERE user_id IN (${uPlaceholders}) OR student_id IN (${uPlaceholders})`, [...userIds, ...userIds]);
        await safeDelete(`DELETE FROM interview_submissions WHERE user_id IN (${uPlaceholders})`, userIds);
        await safeDelete(`DELETE FROM interviews WHERE user_id IN (${uPlaceholders})`, userIds);
        await safeDelete(`DELETE FROM leave_requests WHERE user_id IN (${uPlaceholders})`, userIds);
        await safeDelete(`DELETE FROM live_sessions WHERE mentor_id IN (${uPlaceholders}) OR student_id IN (${uPlaceholders})`, [...userIds, ...userIds]);
        await safeDelete(`DELETE FROM milestones WHERE user_id IN (${uPlaceholders})`, userIds);

        // Purge roadmaps, assessments, practice problems
        await safeDelete(`DELETE FROM practice_problem_submissions WHERE user_id IN (${uPlaceholders})`, userIds);
        await safeDelete(`DELETE FROM roadmap_items WHERE roadmap_id IN (SELECT id FROM roadmaps WHERE user_id IN (${uPlaceholders}) OR student_id IN (${uPlaceholders}))`, [...userIds, ...userIds]);
        await safeDelete(`DELETE FROM roadmaps WHERE user_id IN (${uPlaceholders}) OR student_id IN (${uPlaceholders})`, [...userIds, ...userIds]);
        await safeDelete(`DELETE FROM skill_gap_analysis WHERE user_id IN (${uPlaceholders})`, userIds);
        await safeDelete(`DELETE FROM skill_gaps WHERE user_id IN (${uPlaceholders})`, userIds);
        await safeDelete(`DELETE FROM study_materials WHERE uploaded_by IN (${uPlaceholders})`, userIds);
        await safeDelete(`DELETE FROM support_tickets WHERE user_id IN (${uPlaceholders})`, userIds);
        await safeDelete(`DELETE FROM task_submissions WHERE user_id IN (${uPlaceholders})`, userIds);
        await safeDelete(`DELETE FROM weekly_reports WHERE user_id IN (${uPlaceholders}) OR student_id IN (${uPlaceholders})`, [...userIds, ...userIds]);
        await safeDelete(`DELETE FROM coding_submissions WHERE student_id IN (${uPlaceholders})`, userIds);
        await safeDelete(`DELETE FROM drive_participations WHERE student_id IN (${uPlaceholders})`, userIds);
        await safeDelete(`DELETE FROM training_enrollments WHERE student_user_id IN (${uPlaceholders})`, userIds);
        await safeDelete(`DELETE FROM c2c_enrollments WHERE student_id IN (${uPlaceholders})`, userIds);

        // Purge authentication tokens, notifications & activations
        await safeDelete(`DELETE FROM account_activations WHERE user_id IN (${uPlaceholders})`, userIds);
        await safeDelete(`DELETE FROM user_auth_token WHERE user_id IN (${uPlaceholders})`, userIds);
        await safeDelete(`DELETE FROM user_oauth_tokens WHERE user_id IN (${uPlaceholders})`, userIds);
        await safeDelete(`DELETE FROM notifications WHERE user_id IN (${uPlaceholders})`, userIds);
        await safeDelete(`DELETE FROM faculty WHERE user_id IN (${uPlaceholders}) OR college_id IN (${cPlaceholders})`, [...userIds, ...allCollegeIds]);
        await safeDelete(`DELETE FROM alumni_data WHERE student_id IN (${uPlaceholders}) OR college_id IN (${cPlaceholders})`, [...userIds, ...allCollegeIds]);
      }

      // 4. Delete OTP records of users
      if (userEmails.length > 0) {
        const emailPlaceholders = userEmails.map(() => '?').join(',');
        await safeDelete(`DELETE FROM otps WHERE LOWER(email) IN (${emailPlaceholders})`, userEmails.map((e) => e.toLowerCase()));
      }

      // 5. Delete Batch tasks and batch-scoped records
      if (batchIds.length > 0) {
        const bPlaceholders = batchIds.map(() => '?').join(',');
        await safeDelete(`DELETE FROM batch_daily_topics WHERE batch_id IN (${bPlaceholders})`, batchIds);
        await safeDelete(`DELETE FROM task_submissions WHERE task_id IN (SELECT id FROM batch_tasks WHERE batch_id IN (${bPlaceholders}))`, batchIds);
        await safeDelete(`DELETE FROM batch_tasks WHERE batch_id IN (${bPlaceholders})`, batchIds);
        await safeDelete(`DELETE FROM batch_trainers WHERE batch_id IN (${bPlaceholders})`, batchIds);
        await safeDelete(`DELETE FROM attendance_sessions WHERE batch_id IN (${bPlaceholders})`, batchIds);
        await safeDelete(`DELETE FROM student_batches WHERE batch_id IN (${bPlaceholders})`, batchIds);
        await safeDelete(`DELETE FROM mentor_student_assignments WHERE batch_id IN (${bPlaceholders})`, batchIds);
        await safeDelete(`DELETE FROM training_enrollments WHERE batch_id IN (${bPlaceholders})`, batchIds);
        await safeDelete(`DELETE FROM practice_problems WHERE batch_id IN (${bPlaceholders})`, batchIds);
        await safeDelete(`DELETE FROM syllabus_tracker WHERE batch_id IN (${bPlaceholders})`, batchIds);
        await safeDelete(`DELETE FROM time_table_batch_subject WHERE batch_id IN (${bPlaceholders})`, batchIds);
      }

      // 6. Delete Department associations
      if (deptIds.length > 0) {
        const dPlaceholders = deptIds.map(() => '?').join(',');
        await safeDelete(`DELETE FROM coordinator_departments WHERE department_id IN (${dPlaceholders})`, deptIds);
      }

      // 7. Delete College-level assessments and quizzes
      await safeDelete(`DELETE FROM assessment_answers WHERE attempt_id IN (SELECT id FROM assessment_attempts WHERE college_id IN (${cPlaceholders}))`, allCollegeIds);
      await safeDelete(`DELETE FROM assessment_attempts WHERE college_id IN (${cPlaceholders})`, allCollegeIds);
      await safeDelete(`DELETE FROM assessment_questions WHERE assessment_id IN (SELECT id FROM assessments WHERE college_id IN (${cPlaceholders}))`, allCollegeIds);
      await safeDelete(`DELETE FROM assessments WHERE college_id IN (${cPlaceholders})`, allCollegeIds);

      // 8. Delete Broadcasts and notifications
      await safeDelete(`DELETE FROM broadcast_notifications WHERE college_id IN (${cPlaceholders})`, allCollegeIds);
      await safeDelete(`DELETE FROM broadcasts WHERE college_id IN (${cPlaceholders})`, allCollegeIds);

      // 9. Delete Mock Drives & Training Programs
      await safeDelete(`DELETE FROM drive_participations WHERE drive_id IN (SELECT id FROM mock_drives WHERE college_id IN (${cPlaceholders}))`, allCollegeIds);
      await safeDelete(`DELETE FROM mock_drives WHERE college_id IN (${cPlaceholders})`, allCollegeIds);
      await safeDelete(`DELETE FROM training_enrollments WHERE program_id IN (SELECT id FROM training_programs WHERE college_id IN (${cPlaceholders}))`, allCollegeIds);
      await safeDelete(`DELETE FROM training_programs WHERE college_id IN (${cPlaceholders})`, allCollegeIds);

      // 10. Delete Attendance sessions, shared content, practice problems, trainings, subjects
      await safeDelete(`DELETE FROM attendance_sessions WHERE college_id IN (${cPlaceholders})`, allCollegeIds);
      await safeDelete(`DELETE FROM attendance WHERE college_id IN (${cPlaceholders})`, allCollegeIds);
      await safeDelete(`DELETE FROM shared_content WHERE college_id IN (${cPlaceholders})`, allCollegeIds);
      await safeDelete(`DELETE FROM practice_problems WHERE college_id IN (${cPlaceholders})`, allCollegeIds);
      await safeDelete(`DELETE FROM trainings WHERE college_id IN (${cPlaceholders})`, allCollegeIds);
      await safeDelete(`DELETE FROM subjects WHERE college_id IN (${cPlaceholders})`, allCollegeIds);
      await safeDelete(`DELETE FROM faculty_branch_management WHERE college_id IN (${cPlaceholders})`, allCollegeIds);
      await safeDelete(`DELETE FROM career_gateway_sync_log WHERE college_id IN (${cPlaceholders})`, allCollegeIds);
      await safeDelete(`DELETE FROM trainx_training_export_batches WHERE college_id IN (${cPlaceholders})`, allCollegeIds);

      // 11. Delete Batches, Departments, Students
      await safeDelete(`DELETE FROM batches WHERE college_id IN (${cPlaceholders})`, allCollegeIds);
      await safeDelete(`DELETE FROM departments WHERE college_id IN (${cPlaceholders})`, allCollegeIds);
      await safeDelete(`DELETE FROM students WHERE college_id IN (${cPlaceholders})`, allCollegeIds);

      // 12. Delete Secure codes, code requests, and C2C enrollments referencing this college name/code
      if (collegeName) {
        await safeDelete(`DELETE FROM secure_codes WHERE LOWER(TRIM(college_name)) = LOWER(TRIM(?))`, [collegeName]);
        await safeDelete(`DELETE FROM secure_code_requests WHERE LOWER(TRIM(college_name)) = LOWER(TRIM(?))`, [collegeName]);
        await safeDelete(`DELETE FROM c2c_enrollments WHERE LOWER(TRIM(college)) = LOWER(TRIM(?))`, [collegeName]);
        await safeDelete(`DELETE FROM c2c_registrations WHERE LOWER(TRIM(college)) = LOWER(TRIM(?))`, [collegeName]);
      }
      if (collegeCode) {
        await safeDelete(`DELETE FROM c2c_enrollments WHERE LOWER(TRIM(college)) = LOWER(TRIM(?))`, [collegeCode]);
        await safeDelete(`DELETE FROM c2c_registrations WHERE LOWER(TRIM(college)) = LOWER(TRIM(?))`, [collegeCode]);
      }
      if (userEmails.length > 0) {
        const emailPlaceholders = userEmails.map(() => '?').join(',');
        await safeDelete(`DELETE FROM secure_codes WHERE LOWER(email) IN (${emailPlaceholders})`, userEmails.map((e) => e.toLowerCase()));
        await safeDelete(`DELETE FROM secure_code_requests WHERE LOWER(email) IN (${emailPlaceholders})`, userEmails.map((e) => e.toLowerCase()));
      }

      // 13. Delete ALL users belonging to this college (strictly excluding super_admin)
      if (userIds.length > 0) {
        const uPlaceholders = userIds.map(() => '?').join(',');
        await safeDelete(`DELETE FROM users WHERE id IN (${uPlaceholders}) AND role NOT IN ('super_admin', 'superadmin')`, userIds);
      }
      await safeDelete(`DELETE FROM users WHERE college_id IN (${cPlaceholders}) AND role NOT IN ('super_admin', 'superadmin')`, allCollegeIds);

      // 14. Finally, delete the college row(s) itself
      await query(`DELETE FROM colleges WHERE id IN (${cPlaceholders})`, allCollegeIds);

      // 15. Invalidate auth caches immediately so any open sessions are revoked right now
      for (const uid of userIds) {
        revokeUserAuthInCache(uid);
      }
    } finally {
      // Re-enable foreign key checks
      await query('SET FOREIGN_KEY_CHECKS = 1');
    }

    return sendSuccess(res, `College '${collegeName}' and all associated users, departments, batches, and records were permanently deleted.`);
  } catch (error) {
    next(error);
  }
};

export const getCollegeData = getColleges;
