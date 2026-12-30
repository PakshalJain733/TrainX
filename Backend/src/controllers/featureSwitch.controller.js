import { query } from '../config/db.js';
import { sendSuccess, sendError } from '../utils/response.js';
import { clearFeatureCache } from '../middleware/featureSwitch.middleware.js';

const DEFAULT_FEATURES = [
  { key: 'loginWithPassword', name: 'Password & OTP Login System', category: 'Auth & Security', active: 1 },
  { key: 'loginWithOTP', name: 'OTP Login System', category: 'Auth & Security', active: 1 },
  { key: 'userRegistration', name: 'Self-Registration & Sign-Up Flow', category: 'Auth & Security', active: 1 },
  { key: 'passwordReset', name: 'Password Recovery & Reset Modal', category: 'Auth & Security', active: 1 },
  { key: 'adminApproveUsers', name: 'User Registration Approval Workflow', category: 'User Management', active: 1 },
  { key: 'manageUsers', name: 'User Management', category: 'User Management', active: 1 },
  { key: 'adminCareerGatewaySync', name: 'Career Gateway Sync Integration', category: 'Integrations', active: 1 },
  { key: 'codingCompiler', name: 'Code Execution Engine & Compiler', category: 'Academics', active: 1 },
  { key: 'practiceCoding', name: 'Practice Hub', category: 'Academics', active: 1 },
  { key: 'adminPracticeProblems', name: 'Practice Hub (Admin)', category: 'Academics', active: 1 },
  { key: 'adminLiveSessions', name: 'Online Sessions', category: 'Administration', active: 1 },
  { key: 'adminReports', name: 'Reports', category: 'Reporting', active: 1 },
  { key: 'academicQuizzes', name: 'Quizzes & Technical Assessments', category: 'Academics', active: 1 },
  { key: 'aiRoadmaps', name: 'AI Personalized Learning Roadmaps', category: 'AI Features', active: 1 },
  { key: 'aiInterviews', name: 'AI Mock Interview Simulator', category: 'AI Features', active: 1 },
  { key: 'skillGapAnalysis', name: 'Skill Gap Analysis & Student Progress', category: 'Academics', active: 1 },
  { key: 'studentLeaderboard', name: 'Student & Institutional Leaderboard', category: 'Academics', active: 1 },
  { key: 'attendance', name: 'Attendance Tracking & Governance', category: 'Academics', active: 1 },
  { key: 'weeklyReports', name: 'Weekly Progress Reports', category: 'Reporting', active: 1 },
  { key: 'defaulters', name: 'Defaulters Management', category: 'Reporting', active: 1 },
  { key: 'batches', name: 'Batch Management & Scheduling', category: 'Administration', active: 1 },
  { key: 'trainings', name: 'Trainings & C2C Enrollments', category: 'Administration', active: 1 },
  { key: 'departments', name: 'Department Management', category: 'Administration', active: 1 },
  { key: 'broadcast', name: 'Broadcast Notice Center', category: 'Communication', active: 1 },
  { key: 'supportTickets', name: 'Support Tickets & Help Desk', category: 'Support', active: 1 },
  { key: 'trainerOverview', name: 'Trainer Overview & Performance Metrics', category: 'Trainer Features', active: 1 },
  { key: 'trainerBatches', name: 'Trainer Batches & Student Roster', category: 'Trainer Features', active: 1 },
  { key: 'trainerTasks', name: 'Batch Tasks & Programming Assignments', category: 'Trainer Features', active: 1 },
  { key: 'trainerSubmissions', name: 'Student Code Submissions & Evaluation', category: 'Trainer Features', active: 1 },
  { key: 'trainerLeaderboard', name: 'Trainer Batch Leaderboard', category: 'Trainer Features', active: 1 },
  { key: 'trainerProfile', name: 'Trainer Profile & Settings', category: 'Trainer Features', active: 1 },
  { key: 'trainerHelp', name: 'Trainer Support & Help Desk', category: 'Trainer Features', active: 1 },
];

let isTableInitialized = false;
let initPromise = null;
const ensureTableExists = async () => {
  if (isTableInitialized) return;
  if (initPromise) return initPromise;
  initPromise = (async () => {
    try {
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

      try {
        const colRows = await query(
          `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'feature_switches' AND COLUMN_NAME = 'is_enabled'`
        );
        if (!colRows || colRows.length === 0) {
          await query(`ALTER TABLE feature_switches ADD COLUMN is_enabled TINYINT(1) NOT NULL DEFAULT 1 AFTER is_active`);
        }
      } catch (_) {}

      // Seed missing default feature switches without overriding existing active states
      for (const f of DEFAULT_FEATURES) {
        try {
          await query(`
            INSERT INTO feature_switches (feature_key, feature_name, category, is_active)
            VALUES (?, ?, ?, ?)
            ON DUPLICATE KEY UPDATE
              feature_name = VALUES(feature_name),
              category = VALUES(category)
          `, [f.key, f.name, f.category, f.active]);
        } catch (_) {}
      }

      isTableInitialized = true;
    } catch (err) {
      console.warn('[FeatureSwitches] Table check warning:', err.message);
    } finally {
      initPromise = null;
    }
  })();
  return initPromise;
};

/**
 * GET /api/v1/feature-switches
 * Retrieves all feature switch states directly from the database
 */
export const getFeatureSwitches = async (req, res, next) => {
  try {
    await ensureTableExists();
    const rows = await query(`SELECT feature_key, feature_name, category, is_active, is_enabled, notice_message FROM feature_switches`);
    const switches = {};
    const enabledSwitches = {};
    const messages = {};
    let globalEmergencyMode = false;

    (rows || []).forEach((row) => {
      if (row.feature_key === '__global_emergency_mode') {
        globalEmergencyMode = Boolean(row.is_active);
      } else {
        switches[row.feature_key] = Boolean(row.is_active);
        enabledSwitches[row.feature_key] = row.is_enabled === undefined || row.is_enabled === null ? true : Boolean(row.is_enabled);
        if (row.notice_message) {
          messages[row.feature_key] = row.notice_message;
        }
      }
    });

    return sendSuccess(res, 'Feature switches retrieved successfully', {
      switches,
      enabledSwitches,
      messages,
      globalEmergencyMode,
      total: Object.keys(switches).length,
    });
  } catch (err) {
    next(err);
  }
};

/**
 * PUT /api/v1/feature-switches/toggle
 * Toggles a single feature switch's maintenance (is_active) or module availability (is_enabled) in the database
 */
export const toggleFeatureSwitch = async (req, res, next) => {
  try {
    await ensureTableExists();
    const { feature_key, is_active, is_enabled, notice_message, feature_name, category } = req.body;
    if (!feature_key) {
      return sendError(res, 'feature_key is required', 400);
    }

    const hasActive = is_active !== undefined;
    const hasEnabled = is_enabled !== undefined;
    const activeVal = hasActive ? (is_active === false || is_active === 0 || is_active === 'false' ? 0 : 1) : 1;
    const enabledVal = hasEnabled ? (is_enabled === false || is_enabled === 0 || is_enabled === 'false' ? 0 : 1) : 1;

    await query(`
      INSERT INTO feature_switches (feature_key, feature_name, category, is_active, is_enabled, notice_message)
      VALUES (?, ?, ?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE
        is_active = IF(?, VALUES(is_active), is_active),
        is_enabled = IF(?, VALUES(is_enabled), is_enabled),
        notice_message = COALESCE(VALUES(notice_message), notice_message),
        updated_at = CURRENT_TIMESTAMP
    `, [
      feature_key,
      feature_name || feature_key,
      category || 'General',
      activeVal,
      enabledVal,
      notice_message || null,
      hasActive ? 1 : 0,
      hasEnabled ? 1 : 0,
    ]);

    // Also sync shared_content maintenance record if it exists
    try {
      const existing = await query(`SELECT id, data_json FROM shared_content WHERE type = 'maintenance' ORDER BY id DESC LIMIT 1`);
      if (existing && existing.length > 0) {
        const cur = JSON.parse(existing[0].data_json || '{}');
        const updatedSwitches = hasActive ? { ...(cur.switches || {}), [feature_key]: Boolean(activeVal) } : (cur.switches || {});
        const updatedEnabled = hasEnabled ? { ...(cur.enabledSwitches || {}), [feature_key]: Boolean(enabledVal) } : (cur.enabledSwitches || {});
        const updatedModules = { ...(cur.modules || {}) };
        if (updatedModules[feature_key]) {
          updatedModules[feature_key] = {
            ...updatedModules[feature_key],
            ...(hasActive ? { active: Boolean(activeVal) } : {}),
            ...(hasEnabled ? { enabled: Boolean(enabledVal) } : {}),
          };
        }
        await query(`UPDATE shared_content SET data_json = ? WHERE id = ?`, [
          JSON.stringify({ ...cur, switches: updatedSwitches, enabledSwitches: updatedEnabled, modules: updatedModules }),
          existing[0].id,
        ]);
      }
    } catch (_) {}

    // Invalidate in-memory switch cache so backend immediately respects change
    clearFeatureCache();

    // If Approve Users switch is turned OFF, auto-approve all existing pending users
    if (
      (feature_key === 'adminApproveUsers' || feature_key === 'superAdminApproveUsers' || feature_key === 'approveUsers') &&
      ((hasActive && activeVal === 0) || (hasEnabled && enabledVal === 0))
    ) {
      try {
        await query(`
          UPDATE users 
          SET is_approved = 1, is_active = 1 
          WHERE (is_approved = 0 OR is_approved IS NULL) 
            AND role != 'super_admin'
        `);
        console.log('[FeatureSwitches] User approval turned OFF: Auto-approved all pending users in DB.');
      } catch (err) {
        console.warn('[FeatureSwitches] Auto-approve warning:', err.message);
      }
    }

    return sendSuccess(res, `Feature ${feature_key} updated`, {
      feature_key,
      ...(hasActive ? { is_active: Boolean(activeVal) } : {}),
      ...(hasEnabled ? { is_enabled: Boolean(enabledVal) } : {}),
    });
  } catch (err) {
    next(err);
  }
};

/**
 * PUT /api/v1/feature-switches/emergency
 * Toggles global emergency lockout mode in the database
 */
export const toggleEmergencyMode = async (req, res, next) => {
  try {
    const { globalEmergencyMode } = req.body;
    const activeVal = Boolean(globalEmergencyMode) ? 1 : 0;

    await query(`
      INSERT INTO feature_switches (feature_key, feature_name, category, is_active)
      VALUES ('__global_emergency_mode', 'Global Emergency Lockout', 'System', ?)
      ON DUPLICATE KEY UPDATE
        is_active = VALUES(is_active),
        updated_at = CURRENT_TIMESTAMP
    `, [activeVal]);

    clearFeatureCache();

    return sendSuccess(res, `Emergency mode is now ${activeVal === 1 ? 'ON' : 'OFF'}`, {
      globalEmergencyMode: Boolean(activeVal),
    });
  } catch (err) {
    next(err);
  }
};

/**
 * PUT /api/v1/feature-switches/restore-all
 * Turns ALL feature switches ON (true / 1) in the database
 */
export const restoreAllFeatureSwitches = async (req, res, next) => {
  try {
    await query(`UPDATE feature_switches SET is_active = 1, is_enabled = 1 WHERE feature_key != '__global_emergency_mode'`);
    await query(`
      INSERT INTO feature_switches (feature_key, feature_name, category, is_active)
      VALUES ('__global_emergency_mode', 'Global Emergency Lockout', 'System', 0)
      ON DUPLICATE KEY UPDATE is_active = 0, updated_at = CURRENT_TIMESTAMP
    `);

    clearFeatureCache();

    return sendSuccess(res, 'All feature switches have been restored to ON (true)', {
      all_active: true,
      globalEmergencyMode: false,
    });
  } catch (err) {
    next(err);
  }
};

/**
 * PUT /api/v1/feature-switches/notice
 * Updates custom notice message for a feature in the database
 */
export const updateFeatureNotice = async (req, res, next) => {
  try {
    const { feature_key, notice_message } = req.body;
    if (!feature_key) {
      return sendError(res, 'feature_key is required', 400);
    }

    await query(`
      UPDATE feature_switches
      SET notice_message = ?, updated_at = CURRENT_TIMESTAMP
      WHERE feature_key = ?
    `, [notice_message || null, feature_key]);

    clearFeatureCache();

    return sendSuccess(res, 'Feature notice updated successfully', {
      feature_key,
      notice_message,
    });
  } catch (err) {
    next(err);
  }
};
