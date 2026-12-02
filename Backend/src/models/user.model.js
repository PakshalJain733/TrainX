import bcrypt from 'bcryptjs';
import { query } from '../config/db.js';
import { ROLES } from '../utils/constants.js';

const BCRYPT_HASH_PATTERN = /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/;

const hashPasswordValue = async (value) => {
  if (typeof value !== 'string' || value.length === 0) return null;
  if (BCRYPT_HASH_PATTERN.test(value)) return value;
  return bcrypt.hash(value, 12);
};

export const findUserByEmailOrMobile = async (identifier) => {
  if (identifier === undefined || identifier === null) return null;
  const cleanIdentifier = String(identifier).trim();
  if (!cleanIdentifier) return null;

  const emailIdentifier = cleanIdentifier.toLowerCase();
  const looksLikeEmail = cleanIdentifier.includes('@');
  const mobileIdentifiers = looksLikeEmail
    ? []
    : [...new Set([
      cleanIdentifier,
      cleanIdentifier.replace(/[^0-9]/g, ''),
    ].filter(Boolean))];

  const conditions = ['(email IS NOT NULL AND (LOWER(TRIM(email)) = ? OR LOWER(email) = ? OR email = ?))'];
  const params = [emailIdentifier, emailIdentifier, emailIdentifier];

  if (mobileIdentifiers.length > 0) {
    conditions.push(`mobile_number IN (${mobileIdentifiers.map(() => '?').join(', ')})`);
    params.push(...mobileIdentifiers);
  }

  try {
    const results = await query(
      `SELECT * FROM users
       WHERE ${conditions.join(' OR ')}
       LIMIT 1`,
      params
    );
    if (results && results.length > 0) {
      return results[0];
    }
  } catch (error) {
    console.error(`[User Model Error] findUserByEmailOrMobile failed: ${error.message}`);
    throw error;
  }

  return null;
};

export const findUserById = async (id) => {
  const numId = parseInt(id, 10);
  if (isNaN(numId)) return null;
  try {
    const results = await query('SELECT * FROM users WHERE id = ?', [numId]);
    if (results && results.length > 0) {
      return results[0];
    }
  } catch (error) {
    console.error(`[User Model Error] findUserById failed: ${error.message}`);
    throw error;
  }
  return null;
};

const SAFE_USER_FIELDS = [
  'id',
  'name',
  'email',
  'mobile_number',
  'role',
  'college_id',
  'college_name',
  'college',
  'department',
  'department_id',
  'gender',
  'city',
  'emergency_contact',
  'target_track',
  'is_active',
  'is_verified',
  'is_approved',
  'is_profile_updated',
  'current_year',
  'area_of_expertise',
  'specialization',
  'experience',
  'avatar_url',
  'bio',
  'created_at',
  'updated_at',
];

export const toSafeUser = (user) => {
  if (!user) return {};
  const safe = {};
  for (const field of SAFE_USER_FIELDS) {
    if (user[field] !== undefined) safe[field] = user[field];
  }
  return safe;
};

const getValidCollegeId = async (collegeId) => {
  try {
    if (collegeId) {
      const numId = parseInt(collegeId, 10);
      if (!isNaN(numId)) {
        const rows = await query('SELECT id FROM colleges WHERE id = ?', [numId]);
        if (rows && rows.length > 0) return rows[0].id;
      }

      const strVal = String(collegeId).trim();
      if (strVal) {
        const rows = await query(
          'SELECT id FROM colleges WHERE LOWER(code) = LOWER(?) OR LOWER(name) = LOWER(?) OR LOWER(name) LIKE ? ORDER BY id ASC LIMIT 1',
          [strVal, strVal, `%${strVal}%`]
        );
        if (rows && rows.length > 0) return rows[0].id;
      }
    }

    const firstRow = await query('SELECT id FROM colleges ORDER BY id ASC LIMIT 1');
    if (firstRow && firstRow.length > 0) return firstRow[0].id;
  } catch (e) {
    // ignore
  }
  return 1;
};

export const findCollegeByAdminEmail = async (email) => {
  if (!email) return null;
  const cleanEmail = String(email).trim().toLowerCase();
  try {
    const rows = await query(
      'SELECT id, name, code, admin_name, contact_email FROM colleges WHERE LOWER(contact_email) = ? LIMIT 1',
      [cleanEmail]
    );
    if (rows && rows.length > 0) {
      return rows[0];
    }
  } catch (err) {
    console.warn(`[User Model] findCollegeByAdminEmail error: ${err.message}`);
  }
  return null;
};

export const findCollegeByEmailDomain = async (email) => {
  if (!email || typeof email !== 'string' || !email.includes('@')) return null;
  const cleanEmail = email.trim().toLowerCase();
  const parts = cleanEmail.split('@');
  if (parts.length < 2) return null;
  const domain = parts[1].trim();
  if (!domain) return null;

  const publicDomains = ['gmail.com', 'yahoo.com', 'hotmail.com', 'outlook.com', 'icloud.com', 'rediffmail.com'];

  try {
    // 1. Direct match on college domain column (exact or ends with college domain)
    const rows = await query(
      `SELECT id, name, code, contact_email, admin_name, domain FROM colleges 
         WHERE (LOWER(status) = 'active' OR status IS NULL) AND domain IS NOT NULL AND TRIM(domain) != '' AND (
           LOWER(TRIM(REPLACE(domain, '@', ''))) = ? OR 
           ? LIKE CONCAT('%.', LOWER(TRIM(REPLACE(domain, '@', ''))))
         )
         ORDER BY id ASC LIMIT 1`,
      [domain, domain]
    );
    if (rows && rows.length > 0) {
      return rows[0];
    }

    // 2. Direct match on contact_email (if exact email matches contact_email)
    const byContactEmail = await query(
      `SELECT id, name, code, contact_email, admin_name, domain FROM colleges
         WHERE (LOWER(status) = 'active' OR status IS NULL) AND contact_email IS NOT NULL AND LOWER(TRIM(contact_email)) = ?
         ORDER BY id ASC LIMIT 1`,
      [cleanEmail]
    );
    if (byContactEmail && byContactEmail.length > 0) {
      return byContactEmail[0];
    }

    // 3. Domain match against contact_email domain only if not a public email provider
    if (!publicDomains.includes(domain)) {
      const byContactDomain = await query(
        `SELECT id, name, code, contact_email, admin_name, domain FROM colleges
           WHERE (LOWER(status) = 'active' OR status IS NULL) AND contact_email IS NOT NULL AND (
             LOWER(contact_email) LIKE ? OR
             LOWER(contact_email) LIKE ?
           )
           ORDER BY id ASC LIMIT 1`,
        [`%@${domain}`, `%@%.${domain}`]
      );
      if (byContactDomain && byContactDomain.length > 0) {
        return byContactDomain[0];
      }
    }

    // 4. Substring and keyword matching on college code or distinct college name (e.g. 'pvppcoe' in 'pvppcoe.ac.in', 'somaiya' in 'somaiya.edu')
    const allColleges = await query(
      `SELECT id, name, code, contact_email, admin_name, domain FROM colleges WHERE LOWER(status) = 'active' OR status IS NULL ORDER BY id ASC`
    );
    if (allColleges && allColleges.length > 0) {
      for (const col of allColleges) {
        const colCode = (col.code || '').toLowerCase().trim();
        const colName = (col.name || '').toLowerCase().trim();
        if (colCode && colCode.length >= 3 && domain.includes(colCode)) {
          return col;
        }
        const simplifiedName = colName.replace(/[^a-z0-9]/g, '');
        if (simplifiedName && simplifiedName.length >= 5 && domain.replace(/[^a-z0-9]/g, '').includes(simplifiedName)) {
          return col;
        }
        const words = colName.split(/\s+/).filter((w) => w.length >= 5 && !['college', 'engineering', 'technology', 'polytechnic', 'institute'].includes(w));
        for (const w of words) {
          if (domain.includes(w)) {
            return col;
          }
        }
      }
    }

    // 5. Check if this email was recorded in an approved secure code request for a specific college
    const reqRows = await query(
      `SELECT college_name FROM secure_code_requests 
         WHERE LOWER(email) = ? AND college_name IS NOT NULL AND status != 'Rejected'
         ORDER BY id DESC LIMIT 1`,
      [cleanEmail]
    );
    if (reqRows && reqRows.length > 0 && reqRows[0].college_name) {
      const colMatch = await query(
        `SELECT id, name, code, contact_email, admin_name, domain FROM colleges 
           WHERE LOWER(name) = LOWER(?) OR LOWER(code) = LOWER(?) LIMIT 1`,
        [reqRows[0].college_name.trim(), reqRows[0].college_name.trim()]
      );
      if (colMatch && colMatch.length > 0) {
        return colMatch[0];
      }
    }
  } catch (err) {
    console.warn(`[User Model Warning] findCollegeByEmailDomain error: ${err.message}`);
  }

  return null;
};

/**
 * Resolves the college for any user / student from the database.
 * Tries: user.college_id -> student.college_id -> batch.college_id -> training_program.college_id -> email domain -> secure_code_requests -> fallback active college
 */
export const getCollegeForUser = async (userId, userObj = null, studentProfileObj = null) => {
  try {
    let collegeId = userObj?.college_id || studentProfileObj?.college_id || null;

    // 1. If collegeId exists, query colleges table directly
    if (collegeId) {
      const rows = await query('SELECT id, name, code, domain, location FROM colleges WHERE id = ?', [collegeId]);
      if (rows && rows.length > 0) {
        return rows[0];
      }
    }

    // 2. Check users and students table in DB if not provided
    if (!collegeId && userId) {
      const uRows = await query('SELECT college_id, email FROM users WHERE id = ?', [userId]);
      if (uRows && uRows.length > 0 && uRows[0].college_id) {
        const cRows = await query('SELECT id, name, code, domain, location FROM colleges WHERE id = ?', [uRows[0].college_id]);
        if (cRows && cRows.length > 0) return cRows[0];
      }
      const sRows = await query('SELECT college_id, batch_id FROM students WHERE user_id = ?', [userId]);
      if (sRows && sRows.length > 0 && sRows[0].college_id) {
        const cRows = await query('SELECT id, name, code, domain, location FROM colleges WHERE id = ?', [sRows[0].college_id]);
        if (cRows && cRows.length > 0) return cRows[0];
      }
    }

    // 3. Check student batch assignment or training enrollments
    if (userId) {
      const bRows = await query(
        `SELECT c.id, c.name, c.code, c.domain, c.location FROM batches b
         JOIN colleges c ON b.college_id = c.id
         WHERE b.id = (SELECT batch_id FROM students WHERE user_id = ? AND batch_id IS NOT NULL LIMIT 1)
            OR b.id = (SELECT batch_id FROM training_enrollments WHERE student_user_id = ? AND batch_id IS NOT NULL ORDER BY id DESC LIMIT 1)
         LIMIT 1`,
        [userId, userId]
      );
      if (bRows && bRows.length > 0) return bRows[0];

      const tpRows = await query(
        `SELECT c.id, c.name, c.code, c.domain, c.location FROM training_enrollments te
         JOIN training_programs tp ON tp.id = te.program_id
         JOIN colleges c ON tp.college_id = c.id
         WHERE te.student_user_id = ? AND tp.college_id IS NOT NULL
         ORDER BY te.id DESC LIMIT 1`,
        [userId]
      );
      if (tpRows && tpRows.length > 0) return tpRows[0];
    }

    // 4. Try matching college by email domain
    const email = userObj?.email || (userId ? (await query('SELECT email FROM users WHERE id = ?', [userId]))?.[0]?.email : null);
    if (email) {
      const cDomain = await findCollegeByEmailDomain(email);
      if (cDomain) return cDomain;
    }

    // 5. Try secure_code_requests
    if (email) {
      const scr = await query(
        `SELECT college_name FROM secure_code_requests WHERE LOWER(email) = LOWER(?) AND college_name IS NOT NULL AND status != 'Rejected' ORDER BY id DESC LIMIT 1`,
        [email]
      );
      if (scr && scr.length > 0 && scr[0].college_name) {
        const reqName = scr[0].college_name.trim();
        const cMatch = await query(
          'SELECT id, name, code, domain, location FROM colleges WHERE LOWER(name) = LOWER(?) OR LOWER(code) = LOWER(?) LIMIT 1',
          [reqName, reqName]
        );
        if (cMatch && cMatch.length > 0) return cMatch[0];
        return { id: null, name: reqName, code: '' };
      }
    }

    // 6. Fallback to active college in DB
    const defCol = await query("SELECT id, name, code, domain, location FROM colleges WHERE LOWER(status) = 'active' OR status IS NULL ORDER BY id ASC LIMIT 1");
    if (defCol && defCol.length > 0) return defCol[0];

    return null;
  } catch (err) {
    console.warn('[User Model Warning] getCollegeForUser error:', err.message);
    return null;
  }
};

export const getDepartmentsByEmailDomain = async (email) => {
  try {
    let college = null;
    if (email && typeof email === 'string' && email.includes('@')) {
      college = await findCollegeByEmailDomain(email);
    }

    let depts = [];
    if (college && college.id) {
      depts = await query(
        `SELECT id, name, code FROM departments WHERE college_id = ? AND (status IS NULL OR LOWER(status) = 'active') ORDER BY id ASC`,
        [college.id]
      );
    }

    if (!depts || depts.length === 0) {
      depts = await query(
        `SELECT id, name, code FROM departments WHERE (college_id = 1 OR college_id IS NULL) AND (status IS NULL OR LOWER(status) = 'active') ORDER BY id ASC`
      );
    }
    if (!depts || depts.length === 0) {
      depts = await query(
        `SELECT id, name, code FROM departments WHERE (status IS NULL OR LOWER(status) = 'active') ORDER BY id ASC LIMIT 20`
      );
    }

    if (depts && depts.length > 0) {
      const seen = new Set();
      const unique = [];
      for (const d of depts) {
        const shortCode = (d.code && d.code.trim()) || (d.name && d.name.trim()) || '';
        const fullName = (d.name && d.name.trim()) || shortCode;
        const key = `${shortCode.toLowerCase()}-${fullName.toLowerCase()}`;
        if (!seen.has(key)) {
          seen.add(key);
          unique.push({
            value: shortCode,
            label: fullName && shortCode && !fullName.includes(shortCode) ? `${fullName} (${shortCode})` : fullName,
            code: shortCode,
            fullName: fullName,
          });
        }
      }
      return unique;
    }

    return [];
  } catch (err) {
    console.warn(`[User Model Warning] getDepartmentsByEmailDomain error: ${err.message}`);
    return [];
  }
};

export const createUser = async ({
  name,
  email = null,
  mobile_number = null,
  role = ROLES.STUDENT,
  college_id = 1,
  department = null,
  department_id = null,
  password = '',
  password_hash = '',
  is_active = false,
  is_verified = 0,
  is_approved = 1,
}) => {
  const normalizedEmail = typeof email === 'string' && email.trim() ? email.trim() : null;
  const normalizedMobile = typeof mobile_number === 'string' && mobile_number.trim() ? mobile_number.trim() : null;
  const normalizedDept = typeof department === 'string' && department.trim() ? department.trim() : null;
  const normalizedDeptId = department_id ? parseInt(department_id, 10) : null;
  const passwordValue = password || password_hash || '';
  const hashedPassword = passwordValue ? await hashPasswordValue(passwordValue) : '';
  const validCollegeId = await getValidCollegeId(college_id);
  const verifiedValue = is_verified === true || is_verified === 1 || String(is_verified) === '1' ? 1 : 0;
  const requestedActive = is_active === false || is_active === 0 || String(is_active).toLowerCase() === 'false' ? 0 : 1;
  // Non-super_admin users remain inactive until email activation (is_verified = 1) completes
  const activeValue = role === ROLES.SUPER_ADMIN || (requestedActive === 1 && verifiedValue === 1) ? 1 : 0;
  const approvedValue = is_approved === true || is_approved === 1 || String(is_approved) === '1' ? 1 : 0;
  const res = await query(
    'INSERT INTO users (name, email, mobile_number, role, college_id, department, department_id, password_hash, is_active, is_verified, is_approved) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [name, normalizedEmail, normalizedMobile, role, validCollegeId, normalizedDept, normalizedDeptId, hashedPassword, activeValue, verifiedValue, approvedValue]
  );
  if (res && res.insertId) {
    if ((role === 'coordinator' || String(role).toLowerCase().includes('coordinator')) && normalizedDeptId) {
      try {
        await query(
          'INSERT INTO coordinator_departments (coordinator_id, department_id) VALUES (?, ?) ON DUPLICATE KEY UPDATE department_id = VALUES(department_id)',
          [res.insertId, normalizedDeptId]
        );
      } catch (_) { }
    }
    return {
      id: res.insertId,
      name,
      email: normalizedEmail,
      mobile_number: normalizedMobile,
      role,
      college_id: validCollegeId,
      department: normalizedDept,
      department_id: normalizedDeptId,
      is_active: activeValue,
      is_verified: verifiedValue,
      is_approved: approvedValue,
    };
  }
  throw new Error('Failed to create user in MySQL database');
};

export const updateUser = async (userId, updateData) => {
  const numId = parseInt(userId, 10);
  const fields = [];
  const values = [];
  if (updateData.name !== undefined) { fields.push('name = ?'); values.push(updateData.name); }
  if (updateData.email !== undefined) { fields.push('email = ?'); values.push(updateData.email || null); }
  if (updateData.mobile_number !== undefined) { fields.push('mobile_number = ?'); values.push(updateData.mobile_number || null); }
  if (updateData.phone !== undefined) { fields.push('mobile_number = ?'); values.push(updateData.phone || null); }
  if (updateData.password !== undefined || updateData.password_hash !== undefined) {
    const passwordValue = updateData.password_hash !== undefined ? updateData.password_hash : updateData.password;
    const hashedPassword = await hashPasswordValue(passwordValue);
    fields.push('password_hash = ?');
    values.push(hashedPassword);
  }

  if (fields.length > 0) {
    values.push(numId);
    await query(`UPDATE users SET ${fields.join(', ')} WHERE id = ?`, values);
  }
};

export const updateUserRememberMe = async (userId, rememberMe) => {
  const numId = parseInt(userId, 10);
  if (isNaN(numId)) return;
  const isRemember = rememberMe ? 1 : 0;
  try {
    await query('UPDATE users SET remember_me = ? WHERE id = ?', [isRemember, numId]);
  } catch (err) {
    if (err.message && err.message.includes("Unknown column 'remember_me'")) {
      try {
        await query('ALTER TABLE users ADD COLUMN remember_me TINYINT(1) DEFAULT 0');
        await query('UPDATE users SET remember_me = ? WHERE id = ?', [isRemember, numId]);
      } catch (alterErr) {
        console.warn(`[User Model] Failed to add remember_me column to users table: ${alterErr.message}`);
      }
    }
  }
};

export const saveStudentDetails = async ({
  user_id,
  college_id = 1,
  department_id = null,
  batch_id = null,
  roll_number = '',
  department = '',
  year = '',
  division = '',
  semester = '',
  cgpa = '8.5',
  skills = '',
  mobile_number = null,
}) => {
  const validCollegeId = await getValidCollegeId(college_id);
  let res;
  try {
    res = await query(
      `INSERT INTO students 
        (user_id, college_id, department_id, batch_id, roll_number, mobile_number, department, year, division, semester, cgpa, skills) 
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [user_id, validCollegeId, department_id, batch_id, roll_number, mobile_number || null, department, year, division, semester, cgpa, skills]
    );
  } catch (insertErr) {
    if (insertErr.message && insertErr.message.includes("Unknown column 'mobile_number'")) {
      try {
        await query('ALTER TABLE students ADD COLUMN mobile_number VARCHAR(20) NULL AFTER roll_number');
        res = await query(
          `INSERT INTO students 
            (user_id, college_id, department_id, batch_id, roll_number, mobile_number, department, year, division, semester, cgpa, skills) 
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [user_id, validCollegeId, department_id, batch_id, roll_number, mobile_number || null, department, year, division, semester, cgpa, skills]
        );
      } catch (_) {
        res = await query(
          `INSERT INTO students 
            (user_id, college_id, department_id, batch_id, roll_number, department, year, division, semester, cgpa, skills) 
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [user_id, validCollegeId, department_id, batch_id, roll_number, department, year, division, semester, cgpa, skills]
        );
      }
    } else {
      throw insertErr;
    }
  }
  if (res && res.insertId) {
    return { id: res.insertId, user_id, college_id: validCollegeId, department_id, batch_id, roll_number, mobile_number, department, year, division, semester, cgpa, skills };
  }
  return { user_id, college_id: validCollegeId, department_id, batch_id, roll_number, mobile_number, department, year, division, semester, cgpa, skills };
};

export const getStudentByUserId = async (userId) => {
  const numId = parseInt(userId, 10);
  const results = await query('SELECT * FROM students WHERE user_id = ?', [numId]);
  if (results && results.length > 0) {
    return results[0];
  }
  return null;
};

export const saveOtpRecord = async (identifier, otp, purpose = 'login') => {
  const cleanId = String(identifier).trim().toLowerCase();
  const cleanPurpose = String(purpose || 'login').trim().toLowerCase();
  try {
    await query('INSERT INTO otps (email, otp, purpose, expires_at) VALUES (?, ?, ?, DATE_ADD(NOW(), INTERVAL 10 MINUTE))', [cleanId, otp, cleanPurpose]);
  } catch (err) {
    if (err.message && err.message.includes("otps' doesn't exist")) {
      await query(`
        CREATE TABLE IF NOT EXISTS otps (
          id INT AUTO_INCREMENT PRIMARY KEY,
          email VARCHAR(255) NOT NULL,
          otp VARCHAR(20) NOT NULL,
          expires_at DATETIME NOT NULL,
          purpose VARCHAR(50) NOT NULL DEFAULT 'login',
          attempts INT NOT NULL DEFAULT 0,
          consumed_at DATETIME NULL,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
      `);
      await query('INSERT INTO otps (email, otp, purpose, expires_at) VALUES (?, ?, ?, DATE_ADD(NOW(), INTERVAL 10 MINUTE))', [cleanId, otp, cleanPurpose]);
    } else {
      throw err;
    }
  }
};

export const verifyOtpRecord = async (identifier, inputOtp) => {
  if (identifier === undefined || identifier === null || inputOtp === undefined || inputOtp === null) return false;

  const cleanId = String(identifier).trim();
  const cleanOtp = String(inputOtp).trim();
  if (!cleanId || !cleanOtp) return false;

  const identifierCandidates = [...new Set([
    cleanId,
    cleanId.toLowerCase(),
    cleanId.replace(/[^0-9]/g, ''),
  ].filter(Boolean))];
  const placeholders = identifierCandidates.map(() => '?').join(', ');
  try {
    const results = await query(
      `SELECT id, otp, COALESCE(attempts, 0) as attempts FROM otps
       WHERE email IN (${placeholders}) AND expires_at > NOW()
       ORDER BY id DESC LIMIT 1`,
      identifierCandidates
    );
    if (!results || results.length === 0) {
      return false;
    }

    const record = results[0];
    if (record.attempts >= 5) {
      // Invalidate locked OTP record due to brute-force attempts
      await query('DELETE FROM otps WHERE id = ?', [record.id]).catch(() => { });
      return false;
    }

    if (String(record.otp).trim() === cleanOtp) {
      await query('DELETE FROM otps WHERE id = ?', [record.id]).catch(() => { });
      return true;
    }

    // Increment failed attempt counter
    try {
      await query('UPDATE otps SET attempts = attempts + 1 WHERE id = ?', [record.id]);
    } catch (_) {}

    return false;
  } catch (_) {
    return false;
  }
};

const REGISTRATION_OTP_PURPOSE = 'registration';
const REGISTRATION_OTP_COOLDOWN_SECONDS = 60;
const REGISTRATION_OTP_MAX_ATTEMPTS = 5;

const normalizeOtpEmail = (identifier) => String(identifier).trim().toLowerCase();

/**
 * Seconds the caller must wait before another registration OTP may be sent.
 * Returns 0 when a resend is allowed right now.
 */
export const getRegistrationOtpCooldown = async (identifier) => {
  const cleanEmail = normalizeOtpEmail(identifier);
  if (!cleanEmail) return REGISTRATION_OTP_COOLDOWN_SECONDS;

  try {
    const rows = await query(
      `SELECT TIMESTAMPDIFF(SECOND, created_at, NOW()) AS seconds_since
       FROM otps
       WHERE email = ? AND purpose = ?
       ORDER BY id DESC LIMIT 1`,
      [cleanEmail, REGISTRATION_OTP_PURPOSE]
    );
    if (!rows || rows.length === 0) return 0;
    const elapsed = Number(rows[0].seconds_since);
    if (!Number.isFinite(elapsed)) return 0;
    return Math.max(0, REGISTRATION_OTP_COOLDOWN_SECONDS - elapsed);
  } catch (_) {
    return 0;
  }
};

export const saveRegistrationOtp = async (identifier, otp) => {
  const cleanEmail = normalizeOtpEmail(identifier);
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
  await query(
    `INSERT INTO otps (email, otp, expires_at, purpose, attempts, consumed_at)
     VALUES (?, ?, ?, ?, 0, NULL)`,
    [cleanEmail, otp, expiresAt, REGISTRATION_OTP_PURPOSE]
  );
  return { email: cleanEmail, expiresAt };
};

/**
 * Atomically consume the newest unconsumed, unexpired registration OTP.
 * Returns { ok: true } on success, or { ok: false, reason } where reason is
 * one of: 'not_found' | 'expired' | 'too_many_attempts'.
 */
export const consumeRegistrationOtp = async (identifier, inputOtp) => {
  const cleanEmail = normalizeOtpEmail(identifier);
  const cleanOtp = String(inputOtp ?? '').trim();
  if (!cleanEmail || !cleanOtp) return { ok: false, reason: 'not_found' };

  try {
    const rows = await query(
      `SELECT id, otp, expires_at, attempts, (expires_at > NOW()) AS is_valid
       FROM otps
       WHERE email = ? AND purpose = ? AND consumed_at IS NULL
       ORDER BY id DESC LIMIT 5`,
      [cleanEmail, REGISTRATION_OTP_PURPOSE]
    );

    const live = (rows || []).filter((row) => Number(row.is_valid) === 1);
    if (live.length === 0) {
      const expired = (rows || []).some((row) => Number(row.is_valid) !== 1);
      return { ok: false, reason: expired ? 'expired' : 'not_found' };
    }

    const target = live.find((row) => String(row.otp ?? '').trim() === cleanOtp);
    if (!target) {
      const newest = live[0];
      if (Number(newest.attempts) >= REGISTRATION_OTP_MAX_ATTEMPTS) {
        return { ok: false, reason: 'too_many_attempts' };
      }
      await query(
        'UPDATE otps SET attempts = attempts + 1 WHERE id = ?',
        [newest.id]
      );
      return { ok: false, reason: 'not_found' };
    }

    if (Number(target.attempts) >= REGISTRATION_OTP_MAX_ATTEMPTS) {
      return { ok: false, reason: 'too_many_attempts' };
    }

    const result = await query(
      'UPDATE otps SET consumed_at = NOW() WHERE id = ? AND consumed_at IS NULL',
      [target.id]
    );
    if (!result || result.affectedRows !== 1) {
      return { ok: false, reason: 'not_found' };
    }

    return { ok: true, otpId: target.id };
  } catch (err) {
    console.warn(`[AUTH] Registration OTP verification error: ${err.message}`);
    return { ok: false, reason: 'not_found' };
  }
};

export const verifyRegistrationOtpOnly = async (identifier, inputOtp) => {
  const cleanEmail = normalizeOtpEmail(identifier);
  const cleanOtp = String(inputOtp ?? '').trim();
  if (!cleanEmail || !cleanOtp) return { ok: false, reason: 'not_found' };

  try {
    const rows = await query(
      `SELECT id, otp, expires_at, attempts, (expires_at > NOW()) AS is_valid
       FROM otps
       WHERE email = ? AND purpose = ? AND consumed_at IS NULL
       ORDER BY id DESC LIMIT 5`,
      [cleanEmail, REGISTRATION_OTP_PURPOSE]
    );

    const live = (rows || []).filter((row) => Number(row.is_valid) === 1);
    if (live.length === 0) {
      const expired = (rows || []).some((row) => Number(row.is_valid) !== 1);
      return { ok: false, reason: expired ? 'expired' : 'not_found' };
    }

    const target = live.find((row) => String(row.otp ?? '').trim() === cleanOtp);
    if (!target) {
      return { ok: false, reason: 'not_found' };
    }

    return { ok: true, otpId: target.id };
  } catch (err) {
    console.warn(`[AUTH] Registration OTP verify check error: ${err.message}`);
    return { ok: false, reason: 'not_found' };
  }
};

export const invalidateRegistrationOtps = async (identifier) => {
  const cleanEmail = normalizeOtpEmail(identifier);
  if (!cleanEmail) return;
  try {
    await query(
      'UPDATE otps SET consumed_at = NOW() WHERE email = ? AND purpose = ? AND consumed_at IS NULL',
      [cleanEmail, REGISTRATION_OTP_PURPOSE]
    );
  } catch (_) { }
};



/**
 * Resolves all related college IDs for an institution alias (e.g. PVPPCOE & VPPCOE)
 * while preserving strict tenant isolation against different institutions.
 */
export const getRelatedCollegeIds = async (collegeId) => {
  if (!collegeId) return [];
  const targetId = parseInt(collegeId, 10);
  if (isNaN(targetId)) return [];

  try {
    const rows = await query('SELECT id, name, code, domain FROM colleges');
    if (!rows || !Array.isArray(rows) || rows.length === 0) return [targetId];

    const target = rows.find((r) => r.id === targetId);
    if (!target) return [targetId];

    const tCode = String(target.code || '').trim().toLowerCase();
    const tName = String(target.name || '').trim().toLowerCase();

    // Match the target college or duplicate/alias records for the same institution (e.g., PVPPCOE & VPPCOE / Vasant)
    const matched = rows.filter((r) => {
      if (r.id === targetId) return true;
      const c = String(r.code || '').trim().toLowerCase();
      const n = String(r.name || '').trim().toLowerCase();
      if (tCode && c && tCode === c) return true;
      if (tName && n && tName === n) return true;
      const isPvppA = tCode.includes('pvpp') || tCode.includes('vpp') || tName.includes('vasant');
      const isPvppB = c.includes('pvpp') || c.includes('vpp') || n.includes('vasant');
      if (isPvppA && isPvppB) return true;
      return false;
    });

    const ids = matched.map((m) => m.id);
    return ids.length > 0 ? ids : [targetId];
  } catch (_) {
    return [targetId];
  }
};

/**
 * Checks whether two college IDs represent the same institution (including aliases)
 */
export const isSameCollegeOrAlias = async (collegeIdA, collegeIdB) => {
  if (!collegeIdA || !collegeIdB) return false;
  if (String(collegeIdA) === String(collegeIdB)) return true;
  const relatedA = await getRelatedCollegeIds(collegeIdA);
  return relatedA.includes(parseInt(collegeIdB, 10));
};

/**
 * Get all users from MySQL DB with College Isolation filtering support
 * @param {number|null} collegeId - If provided, restricts to only this college
 */
export const getAllUsersModel = async (collegeId = null, department = null) => {
  let sql = `
    SELECT u.id, u.name, u.email, u.mobile_number, u.role, u.college_id, u.is_active, u.is_verified, u.is_approved, u.created_at,
           c.name as college_name,
           s.roll_number,
           COALESCE(s.department_id, u.department_id, d.id) as department_id,
           s.batch_id,
           COALESCE(s.department, u.department, d.name) as department,
           s.year, s.division, s.semester, s.cgpa, s.skills,
           COALESCE(s.gender, u.gender) as gender,
           COALESCE(s.city, u.city) as city,
           COALESCE(s.emergency_contact, u.emergency_contact) as emergency_contact,
           COALESCE(s.target_track, u.target_track) as target_track,
           COALESCE(s.is_profile_updated, u.is_profile_updated, 0) as is_profile_updated,
           COALESCE(m_u.id, msa.mentor_id, s.mentor_id, u.mentor_id, ma.mentor_id) as mentor_id,
           COALESCE(m_u.name, s.mentor_name, u.mentor_name, ma.mentor_name) as mentor_name,
           COALESCE(m_u.email, ma.mentor_email) as mentor_email,
           (CASE 
             WHEN (COALESCE(m_u.name, s.mentor_name, u.mentor_name, ma.mentor_name) IS NOT NULL 
                   AND TRIM(COALESCE(m_u.name, s.mentor_name, u.mentor_name, ma.mentor_name)) != '')
             THEN 'Already Assigned'
             ELSE 'Available'
           END) as mentor_assignment_status
    FROM users u
    LEFT JOIN colleges c ON u.college_id = c.id
    LEFT JOIN students s ON u.id = s.user_id
    LEFT JOIN departments d ON (u.department_id = d.id OR s.department_id = d.id)
    LEFT JOIN mentor_student_assignments msa ON msa.student_id = u.id
    LEFT JOIN users m_u ON msa.mentor_id = m_u.id
    LEFT JOIN (
      SELECT student_id, MAX(mentor_id) as mentor_id, MAX(mentor_name) as mentor_name, MAX(mentor_email) as mentor_email
      FROM mentor_assignments
      GROUP BY student_id
    ) ma ON (ma.student_id COLLATE utf8mb4_unicode_ci = CAST(u.id AS CHAR) COLLATE utf8mb4_unicode_ci OR ma.student_id COLLATE utf8mb4_unicode_ci = CAST(s.id AS CHAR) COLLATE utf8mb4_unicode_ci)
    WHERE 1=1
  `;
  const params = [];
  if (collegeId) {
    const relatedIds = await getRelatedCollegeIds(collegeId);
    if (relatedIds.length === 1) {
      sql += ' AND (u.college_id = ? OR (u.college_id IS NULL AND (s.college_id = ? OR u.role = \'trainer\')))';
      params.push(relatedIds[0], relatedIds[0]);
    } else if (relatedIds.length > 1) {
      const placeholders = relatedIds.map(() => '?').join(',');
      sql += ` AND (u.college_id IN (${placeholders}) OR (u.college_id IS NULL AND (s.college_id IN (${placeholders}) OR u.role = 'trainer')))`;
      params.push(...relatedIds, ...relatedIds);
    }
  }
  if (department && department !== 'all' && department !== 'All') {
    const cleanDept = String(department).trim().toLowerCase();
    sql += ' AND (LOWER(COALESCE(s.department, u.department, d.name)) LIKE ? OR LOWER(COALESCE(s.department, u.department, d.name)) = ? OR CAST(COALESCE(s.department_id, u.department_id, d.id) AS CHAR) = ?)';
    params.push(`%${cleanDept}%`, cleanDept, cleanDept);
  }
  sql += ' ORDER BY u.id DESC';

  const results = await query(sql, params);
  return results && Array.isArray(results) ? results : [];
};

/**
 * Get all pending user registrations (is_active = 0)
 */
export const getPendingUsersModel = async (collegeId = null) => {
  let sql = `
    SELECT u.id, u.name, u.email, u.mobile_number, u.role, u.college_id, u.is_active, u.is_verified, u.is_approved, u.created_at,
           c.name as college_name,
           s.roll_number,
           COALESCE(s.department_id, u.department_id, d.id) as department_id,
           s.batch_id,
           COALESCE(s.department, u.department, d.name) as department,
           s.year, s.division, s.semester, s.cgpa, s.skills,
           COALESCE(s.gender, u.gender) as gender,
           COALESCE(s.city, u.city) as city,
           COALESCE(s.emergency_contact, u.emergency_contact) as emergency_contact,
           COALESCE(s.target_track, u.target_track) as target_track
    FROM users u
    LEFT JOIN colleges c ON u.college_id = c.id
    LEFT JOIN students s ON u.id = s.user_id
    LEFT JOIN departments d ON (u.department_id = d.id OR s.department_id = d.id)
    WHERE (u.is_active = 0 OR u.is_active IS NULL OR u.is_active = false OR u.is_approved = 0)
      AND COALESCE(u.is_verified, 0) = 1
      AND u.role != 'super_admin'
      AND (u.password_hash IS NOT NULL AND u.password_hash != '')
  `;
  const params = [];
  if (collegeId) {
    const relatedIds = await getRelatedCollegeIds(collegeId);
    if (relatedIds.length === 1) {
      sql += ' AND (u.college_id = ? OR u.college_id IS NULL)';
      params.push(relatedIds[0]);
    } else if (relatedIds.length > 1) {
      const placeholders = relatedIds.map(() => '?').join(',');
      sql += ` AND (u.college_id IN (${placeholders}) OR u.college_id IS NULL)`;
      params.push(...relatedIds);
    }
  }
  sql += ' ORDER BY u.id DESC';

  const results = await query(sql, params);
  return results && Array.isArray(results) ? results : [];
};

/**
 * Update user and assigned hierarchy strictly in MySQL DB
 */
export const updateUserModel = async (id, data) => {
  const numId = parseInt(id, 10);
  const {
    name,
    email,
    mobile_number,
    phone,
    role,
    college_id,
    department_id,
    batch_id,
    is_active,
    roll_number,
    rollNo,
    roll_no,
    department,
    year,
    division,
    semester,
    cgpa,
    skills,
    gender,
    city,
    emergency_contact,
    guardianContact,
    target_track,
    track,
    password,
    is_profile_updated,
    is_verified,
    is_approved,
    current_year,
    currentYear,
    area_of_expertise,
    areaOfExpertise,
    specialization,
    avatar_url,
    avatarUrl,
    bio,
  } = data;

  const rollVal = roll_number || rollNo || roll_no || null;
  const phoneVal = mobile_number || phone || null;
  const rawPass = password !== undefined ? password : (data.password_hash !== undefined ? data.password_hash : data.passwordHash);
  const hasPasswordUpdate = rawPass !== undefined && rawPass !== null && rawPass !== '';
  const passVal = hasPasswordUpdate
    ? await hashPasswordValue(rawPass)
    : null;
  const genderVal = gender !== undefined ? gender : null;
  const cityVal = city !== undefined ? city : null;
  const emergencyVal = emergency_contact !== undefined ? emergency_contact : (guardianContact !== undefined ? guardianContact : null);
  const trackVal = target_track !== undefined ? target_track : (track !== undefined ? track : null);
  const specVal = specialization !== undefined ? specialization : (trackVal || null);
  const currentYearVal = data.current_year !== undefined ? data.current_year : (data.currentYear !== undefined ? data.currentYear : null);
  const areaOfExpVal = data.area_of_expertise !== undefined ? data.area_of_expertise : (data.areaOfExpertise !== undefined ? data.areaOfExpertise : (specVal || null));
  const avatarVal = avatar_url !== undefined ? avatar_url : (avatarUrl !== undefined ? avatarUrl : null);
  const bioVal = bio !== undefined ? bio : null;

  const nameVal = name || null;
  const emailVal = email || null;
  const roleVal = role || null;
  const targetCollege = college_id || data.college || data.college_name || data.collegeName;
  const validCollegeId = targetCollege ? await getValidCollegeId(targetCollege) : null;
  const isActiveVal = is_active !== undefined ? (is_active ? 1 : 0) : null;
  const isVerifiedVal = is_verified !== undefined ? (is_verified ? 1 : 0) : null;
  const isApprovedVal = is_approved !== undefined ? (is_approved ? 1 : 0) : null;
  const isProfileUpdatedVal = is_profile_updated !== undefined ? (is_profile_updated ? 1 : 0) : null;

  // Resolve user current state from DB
  const [currentUserRow] = await query('SELECT id, role, college_id, department, department_id FROM users WHERE id = ?', [numId]);
  const effectiveRole = String(roleVal || currentUserRow?.role || '').toLowerCase();
  const effectiveCollegeId = validCollegeId || currentUserRow?.college_id || 1;

  let resolvedDeptId = department_id !== undefined ? (department_id ? parseInt(department_id, 10) : null) : (currentUserRow?.department_id || null);
  let resolvedDeptVal = department !== undefined ? (department || null) : (currentUserRow?.department || null);
  let resolvedDeptCode = null;
  let resolvedDeptName = null;

  if (department !== undefined || department_id !== undefined) {
    const searchVal = department !== undefined && department !== null ? String(department).trim() : null;
    const searchId = department_id !== undefined && department_id !== null && department_id !== '' ? parseInt(department_id, 10) : null;

    if (searchId || searchVal) {
      const deptRows = await query(
        `SELECT id, name, code, college_id FROM departments
         WHERE (college_id = ? OR college_id IS NULL)
           AND (
             (? IS NOT NULL AND id = ?)
             OR (? IS NOT NULL AND (
               code = ? OR name = ?
               OR LOWER(TRIM(code)) = LOWER(TRIM(?))
               OR LOWER(TRIM(name)) = LOWER(TRIM(?))
               OR LOWER(TRIM(code)) LIKE LOWER(CONCAT('%', ?, '%'))
               OR LOWER(TRIM(name)) LIKE LOWER(CONCAT('%', ?, '%'))
             ))
           )
         ORDER BY (college_id = ?) DESC, id ASC LIMIT 1`,
        [
          effectiveCollegeId,
          searchId, searchId,
          searchVal, searchVal, searchVal, searchVal, searchVal, searchVal, searchVal,
          effectiveCollegeId
        ]
      );
      if (deptRows && deptRows.length > 0) {
        const d = deptRows[0];
        resolvedDeptId = d.id;
        resolvedDeptCode = d.code;
        resolvedDeptName = d.name;
        if (searchVal && searchVal.toLowerCase() === (d.name || '').toLowerCase()) {
          resolvedDeptVal = d.name;
        } else if (searchVal && searchVal.toLowerCase() === (d.code || '').toLowerCase()) {
          resolvedDeptVal = d.code;
        } else {
          resolvedDeptVal = d.code || d.name;
        }
      }
    }
  }

  await query(
    `UPDATE users SET
       name = COALESCE(?, name),
       email = COALESCE(?, email),
       mobile_number = COALESCE(?, mobile_number),
       password_hash = COALESCE(?, password_hash),
       role = COALESCE(?, role),
       college_id = COALESCE(?, college_id),
       department = COALESCE(?, department),
       department_id = COALESCE(?, department_id),
       is_active = COALESCE(?, is_active),
       is_verified = COALESCE(?, is_verified),
       is_approved = COALESCE(?, is_approved),
       gender = COALESCE(?, gender),
       city = COALESCE(?, city),
       emergency_contact = COALESCE(?, emergency_contact),
       target_track = COALESCE(?, target_track),
       is_profile_updated = COALESCE(?, is_profile_updated),
       current_year = COALESCE(?, current_year),
       area_of_expertise = COALESCE(?, area_of_expertise),
       specialization = COALESCE(?, specialization),
       avatar_url = COALESCE(?, avatar_url),
       bio = COALESCE(?, bio)
     WHERE id = ?`,
    [nameVal, emailVal, phoneVal, passVal, roleVal, validCollegeId, resolvedDeptVal, resolvedDeptId, isActiveVal, isVerifiedVal, isApprovedVal, genderVal, cityVal, emergencyVal, trackVal || specVal, isProfileUpdatedVal, currentYearVal, areaOfExpVal, areaOfExpVal || specVal, avatarVal, bioVal, numId]
  );

  if (resolvedDeptId && (effectiveRole === 'coordinator' || effectiveRole.includes('coordinator'))) {
    try {
      await query(
        'INSERT INTO coordinator_departments (coordinator_id, department_id) VALUES (?, ?) ON DUPLICATE KEY UPDATE department_id = VALUES(department_id)',
        [numId, resolvedDeptId]
      );
    } catch (_) { }
  }

  if (data.experience !== undefined) {
    try {
      await query('UPDATE users SET experience = ? WHERE id = ?', [data.experience, numId]);
    } catch (_) { }
  }

  

  // Only manage students table if this user is actually a student!
  if (effectiveRole === 'student') {
    const existing = await query('SELECT * FROM students WHERE user_id = ?', [numId]);
    if (existing && existing.length > 0) {
      try {
        await query(
          `UPDATE students SET 
            roll_number = COALESCE(?, roll_number), 
            mobile_number = COALESCE(?, mobile_number),
            college_id = COALESCE(?, college_id),
            department_id = COALESCE(?, department_id),
            batch_id = COALESCE(?, batch_id),
            department = COALESCE(?, department), 
            year = COALESCE(?, year), 
            division = COALESCE(?, division), 
            semester = COALESCE(?, semester),
            cgpa = COALESCE(?, cgpa),
            skills = COALESCE(?, skills),
            gender = COALESCE(?, gender),
            city = COALESCE(?, city),
            emergency_contact = COALESCE(?, emergency_contact),
            target_track = COALESCE(?, target_track),
            is_profile_updated = COALESCE(?, is_profile_updated)
           WHERE user_id = ?`,
          [
            rollVal,
            phoneVal,
            effectiveCollegeId,
            resolvedDeptId,
            batch_id || null,
            resolvedDeptVal,
            year || null,
            division || null,
            semester || null,
            cgpa || null,
            skills || null,
            genderVal,
            cityVal,
            emergencyVal,
            trackVal,
            isProfileUpdatedVal,
            numId,
          ]
        );
      } catch (_) {
        await query(
          `UPDATE students SET 
            roll_number = COALESCE(?, roll_number), 
            college_id = COALESCE(?, college_id),
            department_id = COALESCE(?, department_id),
            batch_id = COALESCE(?, batch_id),
            department = COALESCE(?, department), 
            year = COALESCE(?, year), 
            division = COALESCE(?, division), 
            semester = COALESCE(?, semester),
            cgpa = COALESCE(?, cgpa),
            skills = COALESCE(?, skills),
            gender = COALESCE(?, gender),
            city = COALESCE(?, city),
            emergency_contact = COALESCE(?, emergency_contact),
            target_track = COALESCE(?, target_track),
            is_profile_updated = COALESCE(?, is_profile_updated)
           WHERE user_id = ?`,
          [
            rollVal,
            effectiveCollegeId,
            resolvedDeptId,
            batch_id || null,
            resolvedDeptVal,
            year || null,
            division || null,
            semester || null,
            cgpa || null,
            skills || null,
            genderVal,
            cityVal,
            emergencyVal,
            trackVal,
            isProfileUpdatedVal,
            numId,
          ]
        );
      }
    } else {
      try {
        await query(
          `INSERT INTO students 
            (user_id, college_id, department_id, batch_id, roll_number, mobile_number, department, year, division, semester, cgpa, skills, gender, city, emergency_contact, target_track) 
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [numId, effectiveCollegeId, resolvedDeptId, batch_id || null, rollVal || '', phoneVal, resolvedDeptVal || '', year || '', division || '', semester || '', cgpa || '8.5', skills || '', genderVal || '', cityVal || '', emergencyVal || '', trackVal || '']
        );
      } catch (_) {
        await query(
          `INSERT INTO students 
            (user_id, college_id, department_id, batch_id, roll_number, department, year, division, semester, cgpa, skills, gender, city, emergency_contact, target_track) 
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [numId, effectiveCollegeId, resolvedDeptId, batch_id || null, rollVal || '', resolvedDeptVal || '', year || '', division || '', semester || '', cgpa || '8.5', skills || '', genderVal || '', cityVal || '', emergencyVal || '', trackVal || '']
        );
      }
    }
  }

  return {
    id: numId,
    ...data,
    department: resolvedDeptVal,
    department_id: resolvedDeptId,
    departmentCode: resolvedDeptCode,
    departmentName: resolvedDeptName,
    gender: genderVal,
    city: cityVal,
    emergency_contact: emergencyVal,
    target_track: trackVal,
  };
};

export const deleteUserModel = async (id) => {
  const numId = parseInt(id, 10);
  await query('DELETE FROM students WHERE user_id = ?', [numId]);
  await query('DELETE FROM users WHERE id = ?', [numId]);
  return true;
};

export const getUserStatsModel = async (collegeId = null) => {
  const allUsers = await getAllUsersModel(collegeId);
  // Total registered non-admin users belonging to this college
  const registeredUsers = allUsers.filter((u) => !String(u.role || '').toLowerCase().includes('admin'));
  const students = registeredUsers.filter((u) => u.role === ROLES.STUDENT).length;
  const trainers = registeredUsers.filter((u) => u.role === ROLES.TRAINER).length;
  const mentors = registeredUsers.filter((u) => u.role === ROLES.MENTOR).length;
  const coordinators = registeredUsers.filter((u) => u.role === ROLES.COORDINATOR).length;
  const totalUsers = students + trainers + mentors + coordinators;
  const admins = allUsers.filter((u) => u.role === ROLES.COLLEGE_ADMIN || u.role === ROLES.SUPER_ADMIN).length;

  return {
    totalUsers,
    students,
    trainers,
    mentors,
    coordinators,
    admins,
    collegeId: collegeId || 'all',
  };
};  
