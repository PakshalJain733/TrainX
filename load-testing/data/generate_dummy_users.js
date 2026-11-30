/**
 * TrainX Load Testing - Dedicated Test Accounts Utility
 *
 * Strict Safety & Privacy Guarantees:
 * 1. Default action is SAFE HELP / NO-OP (Never connects to DB automatically or modifies data).
 * 2. Normal load testing uses purely synthetic accounts (--generate-synthetic) with ZERO database contact.
 * 3. Real-data extraction is completely removed for student data privacy and safety.
 * 4. Local seeding/cleanup strictly requires --confirm-isolated-test-db.
 * 5. Dedicated Aiven test database is supported ONLY with --confirm-isolated-aiven-test-db,
 *    requiring NODE_ENV=test, an explicitly approved Aiven test host, and an approved test database name.
 *    The production database name ("training_portal_db") and any unapproved hosts/DBs are strictly rejected.
 * 6. Seeding NEVER updates existing accounts: existing accounts are skipped without modifying any fields.
 * 7. Seeding uses atomic database transactions so a failure cannot leave orphaned or untracked user records.
 * 8. Seed tracker records exact DB_HOST, DB_NAME, NODE_ENV, and environment type.
 * 9. Cleanup strictly verifies that the current host and database match the tracker before proceeding.
 * 10. Cleanup strictly verifies the exact test_student_ prefix, @trainx-qa.local suffix, student role,
 *     and recorded IDs before deleting anything, and wraps deletions in a transaction.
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
const TEST_PREFIX = 'test_student_';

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
    return { type: 'local', dbHost: dbHost || 'localhost', dbName, nodeEnv };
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

  return { type: 'aiven_test', dbHost, dbName, nodeEnv };
}

async function main() {
  const args = process.argv.slice(2);

  // Command Flag Parsers
  const isHelp = args.includes('--help') || args.length === 0;
  const isGenerateSynthetic = args.find(a => a.startsWith('--generate-synthetic'));
  const isSeed = args.find(a => a.startsWith('--seed'));
  const isCleanup = args.includes('--cleanup');

  // SAFE HELP / NO-OP (Default when no flags or --help provided)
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
      Uses transactions; skips existing accounts without modifying them.

  --seed=COUNT --confirm-isolated-aiven-test-db
      Seeds COUNT isolated dummy accounts into verified dedicated Aiven test
      database (Requires NODE_ENV=test and exact host/db allowlists).
      Uses transactions; skips existing accounts without modifying them.

  --cleanup --confirm-isolated-test-db
      Cleans up ONLY recorded test IDs from local test database after
      verifying host, db, role, and test namespace.

  --cleanup --confirm-isolated-aiven-test-db
      Cleans up ONLY recorded test IDs from dedicated Aiven test database after
      verifying host, db, role, and test namespace.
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

    // Requirement 4: Verify current host, database, and environment match tracker exactly
    const trackerHost = (trackerData.dbHost || '').toLowerCase().trim();
    const currentHost = (envInfo.dbHost || '').toLowerCase().trim();
    const trackerDbName = (trackerData.dbName || '').toLowerCase().trim();
    const currentDbName = (envInfo.dbName || '').toLowerCase().trim();

    if (trackerHost !== currentHost || trackerDbName !== currentDbName) {
      console.error(
        `❌ SAFETY ABORT: Current database target (Host: "${currentHost}", DB: "${currentDbName}") ` +
        `does not match the tracker database (Host: "${trackerHost}", DB: "${trackerDbName}"). Cleanup refused!`
      );
      await pool.end();
      process.exit(1);
    }

    if (trackerData.environmentType && trackerData.environmentType !== envInfo.type) {
      console.error(
        `❌ SAFETY ABORT: Environment type mismatch (Tracker: "${trackerData.environmentType}", Current: "${envInfo.type}"). Cleanup refused!`
      );
      await pool.end();
      process.exit(1);
    }

    const trackedIds = Array.isArray(trackerData.userIds) ? trackerData.userIds : [];
    if (trackedIds.length === 0) {
      console.log('ℹ️  No recorded IDs in tracker file. Nothing to clean.');
      await pool.end();
      return;
    }

    // Requirement 5: Verify exact test_student_ prefix, @trainx-qa.local suffix, student role, and recorded IDs
    const placeholders = trackedIds.map(() => '?').join(',');
    const verificationRows = await query(
      `SELECT id, email, role FROM users WHERE id IN (${placeholders})`,
      trackedIds
    );

    const safeIdsToDelete = [];
    for (const row of verificationRows) {
      const emailLower = String(row.email || '').toLowerCase();
      const matchesPrefix = emailLower.startsWith(TEST_PREFIX);
      const matchesSuffix = emailLower.endsWith(TEST_DOMAIN);
      const matchesRole = row.role === 'student';
      const isRecordedId = trackedIds.includes(row.id);

      if (matchesPrefix && matchesSuffix && matchesRole && isRecordedId) {
        safeIdsToDelete.push(row.id);
      } else {
        console.error(
          `⚠️ SAFETY VIOLATION: User ID #${row.id} ("${row.email}", role: "${row.role}") ` +
          `failed strict safety verification (prefix: ${matchesPrefix}, suffix: ${matchesSuffix}, role: ${matchesRole}, recorded: ${isRecordedId}). ` +
          `Aborting entire cleanup without deleting any records!`
        );
        await pool.end();
        process.exit(1);
      }
    }

    if (safeIdsToDelete.length > 0) {
      const deletePlaceholders = safeIdsToDelete.map(() => '?').join(',');

      // Use a transaction for safe profile & user deletion
      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();

        // Explicitly delete dependent student profiles first
        await conn.execute(
          `DELETE FROM student_profiles WHERE user_id IN (${deletePlaceholders})`,
          safeIdsToDelete
        );

        // Explicitly delete users with strict guards: exact ID list, student role, test prefix and suffix
        const [deleteRes] = await conn.execute(
          `DELETE FROM users WHERE id IN (${deletePlaceholders}) AND role = 'student' AND email LIKE '${TEST_PREFIX}%${TEST_DOMAIN}'`,
          safeIdsToDelete
        );

        await conn.commit();
        console.log(`✅ Safely removed ${deleteRes.affectedRows || 0} verified test student records.`);
      } catch (delErr) {
        await conn.rollback();
        console.error('❌ Cleanup transaction failed and was rolled back:', delErr.message);
        conn.release();
        await pool.end();
        process.exit(1);
      } finally {
        conn.release();
      }
    }

    fs.unlinkSync(ID_TRACKER_FILE);
    if (fs.existsSync(SYNTHETIC_OUTPUT_FILE)) {
      fs.unlinkSync(SYNTHETIC_OUTPUT_FILE);
    }
    console.log('🗑️  Removed local tracker and dataset files.');
    await pool.end();
    return;
  }

  // MODE 3: SEEDING DUMMY ACCOUNTS WITH ID TRACKING & TRANSACTIONS
  if (isSeed) {
    const count = parseInt(isSeed.split('=')[1], 10) || 50;
    console.log(`🌱 Seeding ${count} isolated dummy student accounts in ${envInfo.type} database (${envInfo.dbName})...`);

    const defaultPassword = 'Password@1234';
    const hash = await bcrypt.hash(defaultPassword, 10);
    const seededList = [];
    const createdIds = [];

    for (let i = 1; i <= count; i++) {
      const pad = String(i).padStart(3, '0');
      const email = `${TEST_PREFIX}${pad}${TEST_DOMAIN}`;
      const name = `LoadTest Student ${pad}`;
      const rollNumber = `LT-QA-${pad}`;

      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();

        // Requirement 1: Seeding must NEVER update existing accounts.
        const [existing] = await conn.execute('SELECT id FROM users WHERE email = ?', [email]);
        if (existing.length > 0) {
          console.log(`ℹ️  [SKIP] Account "${email}" already exists (ID #${existing[0].id}). Skipping without modification.`);
          await conn.rollback();
          continue;
        }

        // Insert new user record
        const [insertUser] = await conn.execute(
          `INSERT INTO users (name, email, role, password_hash, is_active, is_verified, is_approved, is_profile_updated)
           VALUES (?, ?, 'student', ?, 1, 1, 1, 1)`,
          [name, email, hash]
        );
        const userId = insertUser.insertId;

        // Requirement 2: Insert student profile inside same transaction
        await conn.execute(
          `INSERT INTO student_profiles (user_id, roll_number, semester, department, is_profile_updated)
           VALUES (?, ?, 'Semester 5', 'Computer Engineering', 1)`,
          [userId, rollNumber]
        );

        await conn.commit();

        createdIds.push(userId);
        seededList.push({
          id: userId,
          name,
          email,
          password: defaultPassword,
          role: 'student',
        });
      } catch (err) {
        await conn.rollback();
        console.warn(`[WARN] Transaction failed for ${email}, rolled back:`, err.message);
      } finally {
        conn.release();
      }
    }

    // Requirement 3: Record exact DB_HOST, DB_NAME, NODE_ENV and environment type
    fs.writeFileSync(
      ID_TRACKER_FILE,
      JSON.stringify(
        {
          seededAt: new Date().toISOString(),
          environmentType: envInfo.type,
          dbHost: envInfo.dbHost,
          dbName: envInfo.dbName,
          nodeEnv: envInfo.nodeEnv,
          testNamespace: TEST_DOMAIN,
          testPrefix: TEST_PREFIX,
          count: createdIds.length,
          userIds: createdIds,
        },
        null,
        2
      )
    );

    fs.writeFileSync(SYNTHETIC_OUTPUT_FILE, JSON.stringify(seededList, null, 2));
    console.log(`✅ Successfully seeded ${seededList.length} accounts (${count - seededList.length} skipped or failed).`);
    console.log(`📝 Exact user IDs tracked in: ${ID_TRACKER_FILE}`);
    await pool.end();
    return;
  }

  await pool.end();
}

main().catch((err) => {
  console.error('❌ Fatal error:', err.message);
  process.exit(1);
});
/**
 * TrainX Load Testing - Dedicated Test Accounts Utility
 *
 * Strict Safety & Privacy Guarantees:
 * 1. Default action is SAFE HELP / NO-OP (Never connects to DB automatically or modifies data).
 * 2. Normal load testing uses purely synthetic accounts (--generate-synthetic) with ZERO database contact.
 * 3. Real-data extraction is completely removed for student data privacy and safety.
 * 4. Local seeding/cleanup strictly requires --confirm-isolated-test-db.
 * 5. Dedicated Aiven test database is supported ONLY with --confirm-isolated-aiven-test-db,
 *    requiring NODE_ENV=test, an explicitly approved Aiven test host, and an approved test database name.
 *    The production database name ("training_portal_db") and any unapproved hosts/DBs are strictly rejected.
 * 6. Seeding NEVER updates existing accounts: existing accounts are skipped without modifying any fields.
 * 7. Seeding uses atomic database transactions so a failure cannot leave orphaned or untracked user records.
 * 8. Seed tracker records exact DB_HOST, DB_NAME, NODE_ENV, and environment type.
 * 9. Cleanup strictly verifies that the current host and database match the tracker before proceeding.
 * 10. Cleanup strictly verifies the exact test_student_ prefix, @trainx-qa.local suffix, student role,
 *     and recorded IDs before deleting anything, and wraps deletions in a transaction.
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
const TEST_PREFIX = 'test_student_';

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
    return { type: 'local', dbHost: dbHost || 'localhost', dbName, nodeEnv };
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

  return { type: 'aiven_test', dbHost, dbName, nodeEnv };
}

async function main() {
  const args = process.argv.slice(2);

  // Command Flag Parsers
  const isHelp = args.includes('--help') || args.length === 0;
  const isGenerateSynthetic = args.find(a => a.startsWith('--generate-synthetic'));
  const isSeed = args.find(a => a.startsWith('--seed'));
  const isCleanup = args.includes('--cleanup');

  // SAFE HELP / NO-OP (Default when no flags or --help provided)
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
      Uses transactions; skips existing accounts without modifying them.

  --seed=COUNT --confirm-isolated-aiven-test-db
      Seeds COUNT isolated dummy accounts into verified dedicated Aiven test
      database (Requires NODE_ENV=test and exact host/db allowlists).
      Uses transactions; skips existing accounts without modifying them.

  --cleanup --confirm-isolated-test-db
      Cleans up ONLY recorded test IDs from local test database after
      verifying host, db, role, and test namespace.

  --cleanup --confirm-isolated-aiven-test-db
      Cleans up ONLY recorded test IDs from dedicated Aiven test database after
      verifying host, db, role, and test namespace.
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

    // Requirement 4: Verify current host, database, and environment match tracker exactly
    const trackerHost = (trackerData.dbHost || '').toLowerCase().trim();
    const currentHost = (envInfo.dbHost || '').toLowerCase().trim();
    const trackerDbName = (trackerData.dbName || '').toLowerCase().trim();
    const currentDbName = (envInfo.dbName || '').toLowerCase().trim();

    if (trackerHost !== currentHost || trackerDbName !== currentDbName) {
      console.error(
        `❌ SAFETY ABORT: Current database target (Host: "${currentHost}", DB: "${currentDbName}") ` +
        `does not match the tracker database (Host: "${trackerHost}", DB: "${trackerDbName}"). Cleanup refused!`
      );
      await pool.end();
      process.exit(1);
    }

    // Require exact equality between trackerData.nodeEnv and envInfo.nodeEnv
    const trackerNodeEnv = (trackerData.nodeEnv || '').toLowerCase().trim();
    const currentNodeEnv = (envInfo.nodeEnv || '').toLowerCase().trim();
    if (!trackerNodeEnv || !currentNodeEnv || trackerNodeEnv !== currentNodeEnv) {
      console.error(
        `❌ SAFETY ABORT: NODE_ENV mismatch or missing (Tracker: "${trackerNodeEnv}", Current: "${currentNodeEnv}"). Cleanup refused!`
      );
      await pool.end();
      process.exit(1);
    }

    if (trackerData.environmentType && trackerData.environmentType !== envInfo.type) {
      console.error(
        `❌ SAFETY ABORT: Environment type mismatch (Tracker: "${trackerData.environmentType}", Current: "${envInfo.type}"). Cleanup refused!`
      );
      await pool.end();
      process.exit(1);
    }

    const trackedIds = Array.isArray(trackerData.userIds) ? trackerData.userIds : [];
    if (trackedIds.length === 0) {
      console.log('ℹ️  No recorded IDs in tracker file. Nothing to clean.');
      await pool.end();
      return;
    }

    // Transactional Verification & Deletion
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();

      // Requirement 5 & 3: Move user verification SELECT inside same transaction using conn.execute()
      const placeholders = trackedIds.map(() => '?').join(',');
      const [verificationRows] = await conn.execute(
        `SELECT id, email, role FROM users WHERE id IN (${placeholders})`,
        trackedIds
      );

      // Validate every tracked ID before deleting anything
      if (verificationRows.length !== trackedIds.length) {
        throw new Error(
          `Record count mismatch: Expected ${trackedIds.length} tracked records in database, found ${verificationRows.length}. ` +
          `Aborting cleanup to prevent partial or inconsistent deletion.`
        );
      }

      const safeIdsToDelete = [];
      for (const row of verificationRows) {
        const emailLower = String(row.email || '').toLowerCase();
        const matchesPrefix = emailLower.startsWith(TEST_PREFIX);
        const matchesSuffix = emailLower.endsWith(TEST_DOMAIN);
        const matchesRole = row.role === 'student';
        const isRecordedId = trackedIds.includes(row.id);

        if (matchesPrefix && matchesSuffix && matchesRole && isRecordedId) {
          safeIdsToDelete.push(row.id);
        } else {
          throw new Error(
            `User ID #${row.id} ("${row.email}", role: "${row.role}") failed strict safety verification ` +
            `(prefix: ${matchesPrefix}, suffix: ${matchesSuffix}, role: ${matchesRole}, recorded: ${isRecordedId}).`
          );
        }
      }

      if (safeIdsToDelete.length > 0) {
        const deletePlaceholders = safeIdsToDelete.map(() => '?').join(',');

        // Explicitly delete dependent student profiles first
        await conn.execute(
          `DELETE FROM student_profiles WHERE user_id IN (${deletePlaceholders})`,
          safeIdsToDelete
        );

        // Explicitly delete users with strict guards: exact ID list, student role, test prefix and suffix
        const [deleteRes] = await conn.execute(
          `DELETE FROM users WHERE id IN (${deletePlaceholders}) AND role = 'student' AND email LIKE '${TEST_PREFIX}%${TEST_DOMAIN}'`,
          safeIdsToDelete
        );

        await conn.commit();
        console.log(`✅ Safely removed ${deleteRes.affectedRows || 0} verified test student records.`);
      } else {
        await conn.commit();
      }
    } catch (cleanupErr) {
      await conn.rollback();
      console.error('❌ Cleanup transaction failed and was rolled back:', cleanupErr.message);
      await pool.end();
      process.exit(1);
    } finally {
      conn.release();
    }

    fs.unlinkSync(ID_TRACKER_FILE);
    if (fs.existsSync(SYNTHETIC_OUTPUT_FILE)) {
      fs.unlinkSync(SYNTHETIC_OUTPUT_FILE);
    }
    console.log('🗑️  Removed local tracker and dataset files.');
    await pool.end();
    return;
  }

  // MODE 3: SEEDING DUMMY ACCOUNTS WITH ID TRACKING & TRANSACTIONS
  if (isSeed) {
    const count = parseInt(isSeed.split('=')[1], 10) || 50;
    console.log(`🌱 Seeding ${count} isolated dummy student accounts in ${envInfo.type} database (${envInfo.dbName})...`);

    const defaultPassword = 'Password@1234';
    const hash = await bcrypt.hash(defaultPassword, 10);
    const seededList = [];
    const createdIds = [];

    for (let i = 1; i <= count; i++) {
      const pad = String(i).padStart(3, '0');
      const email = `${TEST_PREFIX}${pad}${TEST_DOMAIN}`;
      const name = `LoadTest Student ${pad}`;
      const rollNumber = `LT-QA-${pad}`;

      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();

        // Requirement 1: Seeding must NEVER update existing accounts.
        const [existing] = await conn.execute('SELECT id FROM users WHERE email = ?', [email]);
        if (existing.length > 0) {
          console.log(`ℹ️  [SKIP] Account "${email}" already exists (ID #${existing[0].id}). Skipping without modification.`);
          await conn.rollback();
          continue;
        }

        // Insert new user record
        const [insertUser] = await conn.execute(
          `INSERT INTO users (name, email, role, password_hash, is_active, is_verified, is_approved, is_profile_updated)
           VALUES (?, ?, 'student', ?, 1, 1, 1, 1)`,
          [name, email, hash]
        );
        const userId = insertUser.insertId;

        // Requirement 2: Insert student profile inside same transaction
        await conn.execute(
          `INSERT INTO student_profiles (user_id, roll_number, semester, department, is_profile_updated)
           VALUES (?, ?, 'Semester 5', 'Computer Engineering', 1)`,
          [userId, rollNumber]
        );

        await conn.commit();

        createdIds.push(userId);
        seededList.push({
          id: userId,
          name,
          email,
          password: defaultPassword,
          role: 'student',
        });
      } catch (err) {
        await conn.rollback();
        console.warn(`[WARN] Transaction failed for ${email}, rolled back:`, err.message);
      } finally {
        conn.release();
      }
    }

    // Requirement 3: Record exact DB_HOST, DB_NAME, NODE_ENV and environment type
    fs.writeFileSync(
      ID_TRACKER_FILE,
      JSON.stringify(
        {
          seededAt: new Date().toISOString(),
          environmentType: envInfo.type,
          dbHost: envInfo.dbHost,
          dbName: envInfo.dbName,
          nodeEnv: envInfo.nodeEnv,
          testNamespace: TEST_DOMAIN,
          testPrefix: TEST_PREFIX,
          count: createdIds.length,
          userIds: createdIds,
        },
        null,
        2
      )
    );

    fs.writeFileSync(SYNTHETIC_OUTPUT_FILE, JSON.stringify(seededList, null, 2));
    console.log(`✅ Successfully seeded ${seededList.length} accounts (${count - seededList.length} skipped or failed).`);
    console.log(`📝 Exact user IDs tracked in: ${ID_TRACKER_FILE}`);
    await pool.end();
    return;
  }

  await pool.end();
}

main().catch((err) => {
  console.error('❌ Fatal error:', err.message);
  process.exit(1);
});

