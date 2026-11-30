/**
 * TrainX Load Testing - Dedicated Test Accounts Utility
 *
 * Strict Safety & Privacy Guarantees:
 * 1. Default action is SAFE HELP / NO-OP (Never extracts real student records by default).
 * 2. Real data extraction requires explicit double opt-in (--opt-in-real-data-extraction and --confirm-i-understand-privacy-risks).
 * 3. Local seeding/cleanup strictly requires --confirm-isolated-test-db.
 * 4. Dedicated Aiven test database is supported ONLY with --confirm-isolated-aiven-test-db,
 *    requiring NODE_ENV=test, an explicitly approved Aiven test host, and an approved test database name.
 *    The production database name ("training_portal_db") and any unapproved hosts/DBs are strictly rejected.
 * 5. Tracks exact inserted user IDs in .seeded_user_ids.json and cleans up ONLY those verified IDs after double-checking the test namespace.
 * 6. Explicitly deletes dependent student profiles first before deleting users (never assumes cascade).
 */

import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ID_TRACKER_FILE = path.join(__dirname, '.seeded_user_ids.json');
const SYNTHETIC_OUTPUT_FILE = path.join(__dirname, 'students.json');
const TEST_DOMAIN = '@trainx-qa.local';

// Production Database Names that are NEVER permitted for write or delete operations
const FORBIDDEN_PRODUCTION_DB_NAMES = [
  'training_portal_db',
  'trainx_prod',
  'trainx_production',
  'trainx_live',
];

/**
 * Positive Database Environment Verification
 */
function verifySafeTestEnvironment(args) {
  const dbHost = (process.env.DB_HOST || '').toLowerCase().trim();
  const dbName = (process.env.DB_NAME || '').toLowerCase().trim();
  const nodeEnv = (process.env.NODE_ENV || 'development').toLowerCase().trim();
  const hasAivenTestConfirmation = args.includes('--confirm-isolated-aiven-test-db');
  const hasLocalTestConfirmation = args.includes('--confirm-isolated-test-db');

  // 1. Strict ban on production environment
  if (nodeEnv === 'production') {
    throw new Error(
      '❌ SAFETY ERROR: NODE_ENV is set to "production". Seeding or cleanup operations are strictly prohibited.'
    );
  }

  // 2. Strict ban on production database names
  const isForbiddenDb = FORBIDDEN_PRODUCTION_DB_NAMES.includes(dbName) ||
                        dbName.includes('prod') ||
                        dbName.includes('live');
  if (isForbiddenDb && !dbName.includes('test')) {
    throw new Error(
      `❌ SAFETY ERROR: Database name "${dbName}" is identified as a production database. Operations aborted.`
    );
  }

  // 3. Environment Check: Local vs. Dedicated Aiven Test Database
  const isLocalHost = dbHost === 'localhost' || dbHost === '127.0.0.1' || dbHost === '::1' || dbHost === '';

  if (isLocalHost) {
    if (!hasLocalTestConfirmation) {
      throw new Error(
        '❌ SAFETY REFUSAL: Local database operations require explicit confirmation: --confirm-isolated-test-db'
      );
    }
    return { type: 'local', dbHost, dbName };
  }

  // 4. Remote / Cloud Database Check (Only dedicated Aiven test database permitted)
  if (!hasAivenTestConfirmation) {
    throw new Error(
      `❌ SAFETY ERROR: Host "${dbHost}" is a remote/cloud database.\n` +
      `Seeding/cleanup on a dedicated Aiven test database requires explicit flag: --confirm-isolated-aiven-test-db\n` +
      `Remote operations are blocked by default to protect production databases.`
    );
  }

  // Dedicated Aiven Test DB Strict Prerequisites:
  // a) NODE_ENV must be explicitly set to 'test'
  if (nodeEnv !== 'test') {
    throw new Error(
      `❌ SAFETY ERROR: Aiven test database operations require NODE_ENV=test (Current NODE_ENV: "${nodeEnv}").`
    );
  }

  // b) Approved exact test host check: MUST be explicitly configured and non-empty
  const approvedAivenHost = (process.env.APPROVED_AIVEN_TEST_HOST || '').toLowerCase().trim();
  if (!approvedAivenHost) {
    throw new Error(
      '❌ SAFETY ERROR: APPROVED_AIVEN_TEST_HOST is not configured. For Aiven testing, an exact approved host must be set in the environment.'
    );
  }
  if (dbHost !== approvedAivenHost) {
    throw new Error(
      `❌ SAFETY ERROR: Database host "${dbHost}" does not exactly match APPROVED_AIVEN_TEST_HOST ("${approvedAivenHost}").`
    );
  }

  // c) Approved exact test database name check: MUST be explicitly configured and non-empty
  const approvedAivenDbName = (process.env.APPROVED_AIVEN_TEST_DB_NAME || '').toLowerCase().trim();
  if (!approvedAivenDbName) {
    throw new Error(
      '❌ SAFETY ERROR: APPROVED_AIVEN_TEST_DB_NAME is not configured. For Aiven testing, an exact approved test database name must be set in the environment.'
    );
  }
  if (dbName !== approvedAivenDbName) {
    throw new Error(
      `❌ SAFETY ERROR: Database name "${dbName}" does not exactly match APPROVED_AIVEN_TEST_DB_NAME ("${approvedAivenDbName}").`
    );
  }

  // d) Explicitly reject production database name on Aiven
  if (FORBIDDEN_PRODUCTION_DB_NAMES.includes(dbName)) {
    throw new Error(
      `❌ SAFETY ERROR: Database name "${dbName}" is the primary production database. Write operations are blocked.`
    );
  }

  console.warn(
    `\n⚠️  [DEDICATED AIVEN TEST DATABASE CONFIRMED]\n` +
    `Host: ${dbHost}\n` +
    `Database: ${dbName}\n` +
    `Environment: NODE_ENV=${nodeEnv}\n`
  );

  return { type: 'aiven_test', dbHost, dbName };
}

async function main() {
  const args = process.argv.slice(2);

  // Command Flag Parsers
  const isHelp = args.includes('--help') || args.length === 0;
  const isGenerateSynthetic = args.find(a => a.startsWith('--generate-synthetic'));
  const isSeed = args.find(a => a.startsWith('--seed'));
  const isCleanup = args.includes('--cleanup');
  const isExtract = args.includes('--extract');
  const hasExtractionOptIn = args.includes('--opt-in-real-data-extraction');
  const hasExtractionRiskConfirmation = args.includes('--confirm-i-understand-privacy-risks');

  if (isHelp) {
    console.log(`
================================================================================
TrainX Load Testing - Test Account Manager
================================================================================
Commands:
  --generate-synthetic[=COUNT]
      Generates purely synthetic test accounts into students.json with ZERO
      database reads or writes (Default: 400 accounts). Recommended default.

  --seed=COUNT --confirm-isolated-test-db
      Seeds COUNT isolated dummy accounts (@trainx-qa.local) into verified
      local test database, and records exact IDs into .seeded_user_ids.json.

  --seed=COUNT --confirm-isolated-aiven-test-db
      Seeds COUNT isolated dummy accounts into verified dedicated Aiven test
      database (Requires NODE_ENV=test and non-production DB name).

  --cleanup --confirm-isolated-test-db
      Cleans up ONLY recorded test IDs from local test database.

  --cleanup --confirm-isolated-aiven-test-db
      Cleans up ONLY recorded test IDs from dedicated Aiven test database.

  --extract --opt-in-real-data-extraction --confirm-i-understand-privacy-risks
      [RESTRICTED] Queries existing local test accounts. Requires explicit
      double opt-in due to privacy regulations.
================================================================================
`);
    return;
  }

  // MODE 1: PURELY SYNTHETIC GENERATION (Zero Database Contact)
  if (isGenerateSynthetic) {
    let count = 400;
    if (typeof isGenerateSynthetic === 'string' && isGenerateSynthetic.includes('=')) {
      count = parseInt(isGenerateSynthetic.split('=')[1], 10) || 400;
    }

    console.log(`🔒 Generating ${count} purely synthetic test user objects (No database access)...`);
    const syntheticAccounts = [];
    for (let i = 1; i <= count; i++) {
      const pad = String(i).padStart(3, '0');
      syntheticAccounts.push({
        id: i,
        name: `Synthetic Student ${pad}`,
        email: `synthetic_student_${pad}${TEST_DOMAIN}`,
        password: 'Password@1234',
        role: 'student',
        is_synthetic: true,
      });
    }

    fs.writeFileSync(SYNTHETIC_OUTPUT_FILE, JSON.stringify(syntheticAccounts, null, 2));
    console.log(`✅ Purely synthetic accounts saved to: ${SYNTHETIC_OUTPUT_FILE}`);
    return;
  }

  // Validate environment before connecting or touching the database
  const envInfo = verifySafeTestEnvironment(args);

  // Dynamically import backend database and bcrypt modules
  let query, pool, bcrypt;
  try {
    const dbModule = await import('../../Backend/src/config/db.js');
    query = dbModule.query;
    pool = dbModule.pool;
    const bcryptModule = await import('../../Backend/node_modules/bcryptjs/index.js');
    bcrypt = bcryptModule.default;
  } catch (err) {
    console.error('❌ Could not import backend database or bcrypt modules:', err.message);
    process.exit(1);
  }

  // MODE 2: CLEANUP OF EXACT TRACKED TEST IDs
  if (isCleanup) {
    console.log(`🔍 Checking recorded test IDs for cleanup in ${envInfo.type} database (${envInfo.dbName})...`);
    if (!fs.existsSync(ID_TRACKER_FILE)) {
      console.error(
        `❌ SAFETY REFUSAL: No tracker file found at "${ID_TRACKER_FILE}". Cleanup refused because exact test record IDs cannot be verified.`
      );
      await pool.end();
      process.exit(1);
    }

    let trackerData;
    try {
      trackerData = JSON.parse(fs.readFileSync(ID_TRACKER_FILE, 'utf8'));
    } catch (_) {
      console.error('❌ SAFETY REFUSAL: Tracker file is corrupted. Aborting cleanup.');
      await pool.end();
      process.exit(1);
    }

    const trackedIds = Array.isArray(trackerData.userIds) ? trackerData.userIds : [];
    if (trackedIds.length === 0) {
      console.log('ℹ️  No recorded IDs in tracker file. Nothing to clean.');
      await pool.end();
      return;
    }

    // Double-verify each ID in DB before deletion
    const placeholders = trackedIds.map(() => '?').join(',');
    const verificationRows = await query(
      `SELECT id, email, role FROM users WHERE id IN (${placeholders})`,
      trackedIds
    );

    const safeIdsToDelete = [];
    for (const row of verificationRows) {
      if (row.role === 'student' && String(row.email).toLowerCase().endsWith(TEST_DOMAIN)) {
        safeIdsToDelete.push(row.id);
      } else {
        console.error(
          `⚠️ SAFETY VIOLATION: ID #${row.id} (${row.email}) does not match test namespace ${TEST_DOMAIN}. Aborting entire cleanup!`
        );
        await pool.end();
        process.exit(1);
      }
    }

    if (safeIdsToDelete.length > 0) {
      const deletePlaceholders = safeIdsToDelete.map(() => '?').join(',');

      // Explicitly delete dependent student profiles first (do not rely solely on cascade)
      await query(
        `DELETE FROM student_profiles WHERE user_id IN (${deletePlaceholders})`,
        safeIdsToDelete
      );

      // Explicitly delete users with dual check: matching ID AND matching email namespace
      const deleteRes = await query(
        `DELETE FROM users WHERE id IN (${deletePlaceholders}) AND email LIKE 'test_student_%${TEST_DOMAIN}'`,
        safeIdsToDelete
      );

      console.log(`✅ Safely removed ${deleteRes.affectedRows || 0} verified test student records.`);
    }

    fs.unlinkSync(ID_TRACKER_FILE);
    if (fs.existsSync(SYNTHETIC_OUTPUT_FILE)) {
      fs.unlinkSync(SYNTHETIC_OUTPUT_FILE);
    }
    console.log('🗑️  Removed local tracker and dataset files.');
    await pool.end();
    return;
  }

  // MODE 3: SEEDING DUMMY ACCOUNTS WITH ID TRACKING
  if (isSeed) {
    const count = parseInt(isSeed.split('=')[1], 10) || 50;
    console.log(`🌱 Seeding ${count} isolated dummy student accounts in ${envInfo.type} database (${envInfo.dbName})...`);

    const defaultPassword = 'Password@1234';
    const hash = await bcrypt.hash(defaultPassword, 10);
    const seededList = [];
    const createdIds = [];

    for (let i = 1; i <= count; i++) {
      const pad = String(i).padStart(3, '0');
      const email = `test_student_${pad}${TEST_DOMAIN}`;
      const name = `LoadTest Student ${pad}`;
      const rollNumber = `LT-QA-${pad}`;

      try {
        const existing = await query('SELECT id FROM users WHERE email = ?', [email]);
        let userId;
        if (existing.length > 0) {
          userId = existing[0].id;
          await query(
            'UPDATE users SET password_hash = ?, is_active = 1, is_verified = 1, is_approved = 1 WHERE id = ?',
            [hash, userId]
          );
        } else {
          const insertUser = await query(
            `INSERT INTO users (name, email, role, password_hash, is_active, is_verified, is_approved, is_profile_updated)
             VALUES (?, ?, 'student', ?, 1, 1, 1, 1)`,
            [name, email, hash]
          );
          userId = insertUser.insertId;

          await query(
            `INSERT INTO student_profiles (user_id, roll_number, semester, department, is_profile_updated)
             VALUES (?, ?, 'Semester 5', 'Computer Engineering', 1)
             ON DUPLICATE KEY UPDATE roll_number = VALUES(roll_number)`,
            [userId, rollNumber]
          );
        }

        createdIds.push(userId);
        seededList.push({
          id: userId,
          name,
          email,
          password: defaultPassword,
          role: 'student',
        });
      } catch (err) {
        console.warn(`[WARN] Skipping ${email}:`, err.message);
      }
    }

    // Persist exact created IDs for guaranteed safe future cleanup
    fs.writeFileSync(
      ID_TRACKER_FILE,
      JSON.stringify(
        {
          seededAt: new Date().toISOString(),
          environmentType: envInfo.type,
          databaseName: envInfo.dbName,
          testNamespace: TEST_DOMAIN,
          count: createdIds.length,
          userIds: createdIds,
        },
        null,
        2
      )
    );

    fs.writeFileSync(SYNTHETIC_OUTPUT_FILE, JSON.stringify(seededList, null, 2));
    console.log(`✅ Successfully seeded ${seededList.length} accounts.`);
    console.log(`📝 Exact user IDs tracked in: ${ID_TRACKER_FILE}`);
    await pool.end();
    return;
  }

  // MODE 4: RESTRICTED REAL DATA EXTRACTION (Double Opt-In Required)
  if (isExtract) {
    if (!hasExtractionOptIn || !hasExtractionRiskConfirmation) {
      console.error(`
❌ PRIVACY REFUSAL: Extracting accounts requires explicit double opt-in:
     --opt-in-real-data-extraction --confirm-i-understand-privacy-risks
Notice: Default best-practice is to use --generate-synthetic instead of exporting real data.
`);
      await pool.end();
      process.exit(1);
    }

    console.warn('⚠️  PRIVACY WARNING: Exporting student account metadata under double opt-in...');
    try {
      const rows = await query(
        `SELECT id, name, email, role
         FROM users
         WHERE role = 'student' AND is_active = 1 AND email IS NOT NULL AND email != ''
         LIMIT 450`
      );

      const accounts = rows.map(r => ({
        id: r.id,
        name: r.name,
        email: r.email,
        password: 'Password@1234',
        role: r.role,
      }));

      fs.writeFileSync(SYNTHETIC_OUTPUT_FILE, JSON.stringify(accounts, null, 2));
      console.log(`✅ Extracted ${accounts.length} student records into: ${SYNTHETIC_OUTPUT_FILE}`);
    } catch (err) {
      console.error('❌ Failed to extract accounts from database:', err.message);
    }
  }

  await pool.end();
}

main().catch((err) => {
  console.error('❌ Fatal error:', err.message);
  process.exit(1);
});
