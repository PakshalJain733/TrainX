import mysql from 'mysql2/promise';
import bcrypt from 'bcryptjs';
import { syncQuizCompletionsToAttempts } from '../utils/quizSync.js';

export async function initializeDatabase() {
  try {
    const dbHost = process.env.DB_HOST || 'localhost';
    const dbPort = parseInt(process.env.DB_PORT || '3307', 10);
    const dbUser = process.env.DB_USER || 'root';
    const dbPassword = process.env.DB_PASSWORD || '';
    const dbName = process.env.DB_NAME || 'training_portal_db';
    const dbSsl = process.env.DB_SSL === 'true'
      ? {
          rejectUnauthorized: process.env.DB_SSL_REJECT_UNAUTHORIZED === 'false' ? false : true,
          ...(process.env.DB_SSL_CA ? { ca: process.env.DB_SSL_CA } : {}),
        }
      : undefined;
    const connectTimeout = parseInt(process.env.DB_CONNECT_TIMEOUT || '15000', 10);
    const isLocalDbHost = ['localhost', '127.0.0.1', '::1'].includes(String(dbHost).trim().toLowerCase());
    const allowPublicKeyRetrieval =
      !dbSsl && (process.env.DB_ALLOW_PUBLIC_KEY_RETRIEVAL === 'true' || isLocalDbHost);

    // 0. Connect to MySQL server first to ensure database exists (zero-touch VPS setup)
    try {
      const adminConn = await mysql.createConnection({
        host: dbHost,
        port: dbPort,
        user: dbUser,
        password: dbPassword,
        ...(dbSsl ? { ssl: dbSsl } : {}),
        ...(allowPublicKeyRetrieval ? { allowPublicKeyRetrieval: true } : {}),
        connectTimeout: connectTimeout,
      });
      await adminConn.query(`CREATE DATABASE IF NOT EXISTS \`${dbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
      await adminConn.end();
    } catch (dbCreateErr) {
      console.warn('[DB Init] Note on CREATE DATABASE check:', dbCreateErr.message);
    }

    const conn = await mysql.createConnection({
      host: dbHost,
      port: dbPort,
      user: dbUser,
      password: dbPassword,
      database: dbName,
      ...(dbSsl ? { ssl: dbSsl } : {}),
      ...(allowPublicKeyRetrieval ? { allowPublicKeyRetrieval: true } : {}),
      connectTimeout: connectTimeout,
    });

    console.log('[DB Init] Connected to MySQL database:', dbName);

    // 1. Ensure Colleges
    await conn.query(`
      CREATE TABLE IF NOT EXISTS colleges (
        id INT AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        code VARCHAR(50) UNIQUE NOT NULL,
        location VARCHAR(255) DEFAULT 'Main Campus',
        city VARCHAR(100) DEFAULT 'Metropolis',
        type VARCHAR(100) DEFAULT 'Autonomous',
        status VARCHAR(50) DEFAULT 'Active',
        contact_email VARCHAR(255) NULL,
        contact_phone VARCHAR(50) NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    const colColumns = [
      "location VARCHAR(255) DEFAULT 'Main Campus'",
      "city VARCHAR(100) DEFAULT 'Metropolis'",
      "type VARCHAR(100) DEFAULT 'Autonomous'",
      "status VARCHAR(50) DEFAULT 'Active'",
      "contact_email VARCHAR(255) NULL",
      "contact_phone VARCHAR(50) NULL",
      "hours_per_session DECIMAL(4,1) DEFAULT 8.0",
    ];
    for (const c of colColumns) {
      try { await conn.query(`ALTER TABLE colleges ADD COLUMN ${c}`); } catch (_) { }
    }

    // 2. Ensure Departments
    await conn.query(`
      CREATE TABLE IF NOT EXISTS departments (
        id INT AUTO_INCREMENT PRIMARY KEY,
        college_id INT NOT NULL DEFAULT 1,
        name VARCHAR(255) NOT NULL,
        code VARCHAR(50) NOT NULL,
        hod_name VARCHAR(100) NULL,
        hod_email VARCHAR(255) NULL,
        status VARCHAR(50) DEFAULT 'Active',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        FOREIGN KEY (college_id) REFERENCES colleges(id) ON DELETE CASCADE
      )
    `);

    try { await conn.query(`ALTER TABLE departments ADD COLUMN hod_name VARCHAR(100) NULL`); } catch (_) { }
    try { await conn.query(`ALTER TABLE departments ADD COLUMN hod_email VARCHAR(255) NULL`); } catch (_) { }
    try { await conn.query(`ALTER TABLE departments ADD COLUMN status VARCHAR(50) DEFAULT 'Active'`); } catch (_) { }

    // 3. Ensure Batches table
    await conn.query(`
      CREATE TABLE IF NOT EXISTS batches (
        id INT AUTO_INCREMENT PRIMARY KEY,
        college_id INT NOT NULL DEFAULT 1,
        department_id INT NULL,
        name VARCHAR(255) NOT NULL,
        mentor VARCHAR(255) NULL,
        schedule VARCHAR(255) NULL,
        join_code VARCHAR(50) NULL,
        code_expires_at BIGINT NULL,
        students INT DEFAULT 0,
        year VARCHAR(20) DEFAULT 'TE',
        division VARCHAR(20) DEFAULT 'A',
        academic_year VARCHAR(20) DEFAULT '2025-2026',
        start_year INT NULL,
        end_year INT NULL,
        status ENUM('active', 'inactive') DEFAULT 'active',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      )
    `);

    // 4. Ensure Users Table
    await conn.query(`
      CREATE TABLE IF NOT EXISTS users (
        id INT AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        email VARCHAR(255) NULL UNIQUE,
        mobile_number VARCHAR(20),
        password_hash VARCHAR(255) NULL,
        role ENUM('super_admin', 'college_admin', 'coordinator', 'mentor', 'student') NOT NULL DEFAULT 'student',
        college_id INT DEFAULT 1,
        gender VARCHAR(50) NULL,
        city VARCHAR(100) NULL,
        emergency_contact VARCHAR(50) NULL,
        target_track VARCHAR(150) NULL,
        is_active BOOLEAN DEFAULT FALSE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        FOREIGN KEY (college_id) REFERENCES colleges(id) ON DELETE SET NULL
      )
    `);

    try { await conn.query(`ALTER TABLE users MODIFY COLUMN email VARCHAR(255) NULL`); } catch (_) { }

    // Prune redundant duplicate auto-generated indexes on users and students tables
    try {
      const [redundantIndexes] = await conn.query(`
        SELECT DISTINCT TABLE_NAME, INDEX_NAME 
        FROM INFORMATION_SCHEMA.STATISTICS 
        WHERE TABLE_SCHEMA = DATABASE() 
          AND TABLE_NAME IN ('users', 'students') 
          AND (
            INDEX_NAME REGEXP '.*_[0-9]+$' 
            OR (COLUMN_NAME = 'email' AND INDEX_NAME NOT IN ('email', 'PRIMARY', 'users_email_unique'))
          )
          AND INDEX_NAME != 'PRIMARY'
      `);
      for (const row of (redundantIndexes || [])) {
        try {
          await conn.query(`ALTER TABLE \`${row.TABLE_NAME}\` DROP INDEX \`${row.INDEX_NAME}\``);
          console.log(`[DB Init] Pruned redundant duplicate index: ${row.TABLE_NAME}.${row.INDEX_NAME}`);
        } catch (_) {}
      }
    } catch (idxErr) {
      console.warn('[DB Init] Notice checking redundant indexes:', idxErr.message);
    }
    try { await conn.query(`ALTER TABLE users MODIFY COLUMN role ENUM('super_admin', 'college_admin', 'coordinator', 'mentor', 'student', 'trainer') NOT NULL DEFAULT 'student'`); } catch (_) { }
    try { await conn.query(`ALTER TABLE users DROP COLUMN password`); } catch (_) { }
    try { await conn.query(`ALTER TABLE users ADD COLUMN password_hash VARCHAR(255) NULL`); } catch (_) { }
    try { await conn.query(`ALTER TABLE users ADD COLUMN is_active BOOLEAN DEFAULT FALSE`); } catch (_) { }
    try { await conn.query(`ALTER TABLE users MODIFY COLUMN is_active BOOLEAN DEFAULT FALSE`); } catch (_) { }
    try { await conn.query(`ALTER TABLE users ADD COLUMN gender VARCHAR(50) NULL`); } catch (_) { }
    try { await conn.query(`ALTER TABLE users ADD COLUMN city VARCHAR(100) NULL`); } catch (_) { }
    try { await conn.query(`ALTER TABLE users ADD COLUMN emergency_contact VARCHAR(50) NULL`); } catch (_) { }
    try { await conn.query(`ALTER TABLE users DROP COLUMN linkedin_url`); } catch (_) { }
    try { await conn.query(`ALTER TABLE users ADD COLUMN target_track VARCHAR(150) NULL`); } catch (_) { }
    try { await conn.query(`ALTER TABLE users ADD COLUMN is_profile_updated BOOLEAN DEFAULT FALSE`); } catch (_) { }
    try { await conn.query(`ALTER TABLE users ADD COLUMN department VARCHAR(100) NULL`); } catch (_) { }
    try { await conn.query(`ALTER TABLE users ADD COLUMN department_id INT NULL`); } catch (_) { }
    try { await conn.query(`ALTER TABLE users ADD COLUMN is_verified BOOLEAN DEFAULT FALSE`); } catch (_) { }
    try { await conn.query(`ALTER TABLE users ADD COLUMN is_approved BOOLEAN DEFAULT FALSE`); } catch (_) { }
    try { await conn.query(`ALTER TABLE users ADD COLUMN profile_pic VARCHAR(255) NULL`); } catch (_) { }
    try { await conn.query(`ALTER TABLE users ADD COLUMN experience VARCHAR(100) NULL`); } catch (_) { }
    try { await conn.query(`ALTER TABLE users ADD COLUMN cg_synced_at TIMESTAMP NULL DEFAULT NULL`); } catch (_) { }
    try {
      await conn.query(
        `UPDATE users SET is_active = 0 WHERE role != 'super_admin' AND (is_verified = 0 OR is_verified IS NULL)`
      );
    } catch (_) { }

    // 4.05 Ensure Coordinator Departments Mapping Table
    await conn.query(`
      CREATE TABLE IF NOT EXISTS coordinator_departments (
        id INT AUTO_INCREMENT PRIMARY KEY,
        coordinator_id INT NOT NULL,
        department_id INT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY unique_coord_dept (coordinator_id, department_id),
        FOREIGN KEY (coordinator_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE CASCADE
      )
    `);

    // 4.1 Ensure OTPs Table
    await conn.query(`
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

    try { await conn.query(`ALTER TABLE otps ADD COLUMN purpose VARCHAR(50) NOT NULL DEFAULT 'login'`); } catch (_) { }
    try { await conn.query(`ALTER TABLE otps ADD COLUMN attempts INT NOT NULL DEFAULT 0`); } catch (_) { }
    try { await conn.query(`ALTER TABLE otps ADD COLUMN consumed_at DATETIME NULL`); } catch (_) { }
    try { await conn.query(`ALTER TABLE otps ADD INDEX idx_otps_lookup (email, purpose, expires_at)`); } catch (_) { }

    // 5. Ensure Students Table
    await conn.query(`
      CREATE TABLE IF NOT EXISTS students (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT UNIQUE NOT NULL,
        college_id INT DEFAULT 1,
        department_id INT NULL,
        batch_id INT NULL,
        roll_number VARCHAR(100) NOT NULL,
        mobile_number VARCHAR(20) NULL,
        department VARCHAR(100),
        year VARCHAR(20),
        division VARCHAR(20),
        semester VARCHAR(20),
        cgpa VARCHAR(10) DEFAULT '8.5',
        skills TEXT NULL,
        gender VARCHAR(50) NULL,
        city VARCHAR(100) NULL,
        emergency_contact VARCHAR(50) NULL,
        target_track VARCHAR(150) NULL,
        is_profile_updated BOOLEAN DEFAULT FALSE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (college_id) REFERENCES colleges(id) ON DELETE SET NULL,
        FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE SET NULL,
        FOREIGN KEY (batch_id) REFERENCES batches(id) ON DELETE SET NULL
      )
    `);

    try { await conn.query(`ALTER TABLE students ADD COLUMN mobile_number VARCHAR(20) NULL AFTER roll_number`); } catch (_) { }
    try { await conn.query(`ALTER TABLE students ADD COLUMN academic_year VARCHAR(30) NULL AFTER year`); } catch (_) { }
    try { await conn.query(`UPDATE students s JOIN users u ON s.user_id = u.id SET s.mobile_number = u.mobile_number WHERE s.mobile_number IS NULL OR s.mobile_number = ''`); } catch (_) { }
    try { await conn.query(`ALTER TABLE students ADD COLUMN gender VARCHAR(50) NULL`); } catch (_) { }
    try { await conn.query(`ALTER TABLE students ADD COLUMN city VARCHAR(100) NULL`); } catch (_) { }
    try { await conn.query(`ALTER TABLE students ADD COLUMN emergency_contact VARCHAR(50) NULL`); } catch (_) { }
    try { await conn.query(`ALTER TABLE students DROP COLUMN linkedin_url`); } catch (_) { }
    try { await conn.query(`ALTER TABLE students ADD COLUMN target_track VARCHAR(150) NULL`); } catch (_) { }
    try { await conn.query(`ALTER TABLE students ADD COLUMN is_profile_updated BOOLEAN DEFAULT FALSE`); } catch (_) { }
    try { await conn.query(`ALTER TABLE students ADD COLUMN cgpa DECIMAL(4, 2) DEFAULT 8.50`); } catch (_) { }
    try { await conn.query(`ALTER TABLE students ADD COLUMN live_kt INT DEFAULT 0`); } catch (_) { }
    try { await conn.query(`ALTER TABLE students ADD COLUMN dead_kt INT DEFAULT 0`); } catch (_) { }
    try { await conn.query(`ALTER TABLE students ADD COLUMN placement_status VARCHAR(50) DEFAULT 'Unplaced'`); } catch (_) { }
    try { await conn.query(`ALTER TABLE students ADD COLUMN placed_company VARCHAR(255) NULL`); } catch (_) { }
    try { await conn.query(`ALTER TABLE students ADD COLUMN placement_opt_in BOOLEAN DEFAULT TRUE`); } catch (_) { }
    try { await conn.query(`ALTER TABLE students ADD COLUMN linkedin_url VARCHAR(255) NULL`); } catch (_) { }
    try { await conn.query(`ALTER TABLE students ADD COLUMN portfolio_link VARCHAR(255) NULL`); } catch (_) { }
    try { await conn.query(`ALTER TABLE students ADD COLUMN resume_url VARCHAR(255) NULL`); } catch (_) { }
    try { await conn.query(`ALTER TABLE students ADD COLUMN cg_synced_at TIMESTAMP NULL DEFAULT NULL`); } catch (_) { }
    try { await conn.query(`ALTER TABLE students ADD COLUMN notif_milestones TINYINT(1) DEFAULT 1`); } catch (_) { }
    try { await conn.query(`ALTER TABLE students ADD COLUMN notif_weekly_report TINYINT(1) DEFAULT 1`); } catch (_) { }
    try { await conn.query(`ALTER TABLE students ADD COLUMN notif_interview TINYINT(1) DEFAULT 1`); } catch (_) { }

    // 6. Ensure Assessments Table
    await conn.query(`
      CREATE TABLE IF NOT EXISTS assessments (
        id INT AUTO_INCREMENT PRIMARY KEY,
        college_id INT DEFAULT 1,
        batch_id INT NULL,
        title VARCHAR(255) NOT NULL,
        description TEXT,
        category VARCHAR(100) DEFAULT 'Technical Quiz',
        duration_minutes INT DEFAULT 30,
        total_marks INT DEFAULT 50,
        pass_marks INT DEFAULT 0,
        passing_percentage DECIMAL(5,2) DEFAULT 60.00,
        created_by INT NULL,
        status ENUM('draft', 'published', 'archived') DEFAULT 'draft',
        is_published BOOLEAN DEFAULT TRUE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      )
    `);

    // 7. Ensure Assessment Questions Table
    await conn.query(`
      CREATE TABLE IF NOT EXISTS assessment_questions (
        id INT AUTO_INCREMENT PRIMARY KEY,
        assessment_id INT NOT NULL,
        question_text TEXT NOT NULL,
        option_a TEXT NOT NULL,
        option_b TEXT NOT NULL,
        option_c TEXT,
        option_d TEXT,
        correct_option ENUM('a', 'b', 'c', 'd') NOT NULL,
        marks INT DEFAULT 10,
        explanation TEXT NULL,
        question_order INT DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (assessment_id) REFERENCES assessments(id) ON DELETE CASCADE
      )
    `);

    // 8. Ensure Assessment Attempts Table
    await conn.query(`
      CREATE TABLE IF NOT EXISTS assessment_attempts (
        id INT AUTO_INCREMENT PRIMARY KEY,
        assessment_id INT NOT NULL,
        user_id INT NOT NULL,
        college_id INT DEFAULT 1,
        score INT DEFAULT 0,
        total_questions INT NOT NULL DEFAULT 0,
        attempted_questions INT NOT NULL DEFAULT 0,
        correct_count INT NOT NULL DEFAULT 0,
        correct_answers INT DEFAULT 0,
        incorrect_count INT NOT NULL DEFAULT 0,
        unattempted_count INT NOT NULL DEFAULT 0,
        marks_obtained INT NOT NULL DEFAULT 0,
        total_marks INT NOT NULL DEFAULT 0,
        percentage DECIMAL(5,2) NOT NULL DEFAULT 0.00,
        status ENUM('in_progress', 'completed', 'abandoned') DEFAULT 'in_progress',
        started_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        submitted_at TIMESTAMP NULL,
        FOREIGN KEY (assessment_id) REFERENCES assessments(id) ON DELETE CASCADE,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (college_id) REFERENCES colleges(id) ON DELETE SET NULL
      )
    `);

    // 9a. Ensure Attendance Sessions Table
    await conn.query(`
      CREATE TABLE IF NOT EXISTS attendance_sessions (
        id INT AUTO_INCREMENT PRIMARY KEY,
        college_id INT DEFAULT 1,
        batch_id INT NOT NULL,
        session_code VARCHAR(100) NULL,
        title VARCHAR(255) DEFAULT 'Training Lecture',
        session_date DATE NOT NULL,
        start_time TIME NULL,
        end_time TIME NULL,
        faculty_id INT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (batch_id) REFERENCES batches(id) ON DELETE CASCADE
      )
    `);

    // 9b. Ensure Attendance Records Table
    await conn.query(`
      CREATE TABLE IF NOT EXISTS attendance (
        id INT AUTO_INCREMENT PRIMARY KEY,
        college_id INT DEFAULT 1,
        batch_id INT NOT NULL,
        user_id INT NOT NULL,
        session_id INT NULL,
        session_date DATE NOT NULL,
        status ENUM('present', 'absent', 'late', 'excused') NOT NULL DEFAULT 'present',
        marked_by INT NULL,
        remarks VARCHAR(255) NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        FOREIGN KEY (batch_id) REFERENCES batches(id) ON DELETE CASCADE,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      )
    `);

    try {
      await conn.query(`ALTER TABLE attendance ADD COLUMN updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP`);
    } catch (_) { }

    try {
      await conn.query(`ALTER TABLE attendance ADD COLUMN session_id INT NULL`);
    } catch (_) { }

    try {
      await conn.query(`ALTER TABLE attendance ADD INDEX idx_attendance_user (user_id)`);
    } catch (_) { }

    try {
      await conn.query(`ALTER TABLE attendance ADD CONSTRAINT unique_user_batch_date UNIQUE (batch_id, user_id, session_date)`);
    } catch (_) { }

    try {
      await conn.query(`ALTER TABLE attendance DROP INDEX unique_user_session_date`);
    } catch (_) { }

    // 9c. Ensure Attendance Summary Table
    await conn.query(`
      CREATE TABLE IF NOT EXISTS attendance_summary (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT UNIQUE NOT NULL,
        total_classes INT DEFAULT 0,
        present_count INT DEFAULT 0,
        absent_count INT DEFAULT 0,
        late_count INT DEFAULT 0,
        excused_count INT DEFAULT 0,
        attendance_percentage DECIMAL(5,2) DEFAULT 0.00,
        attendance_status VARCHAR(50) DEFAULT 'No Records',
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      )
    `);

    // 9d. Ensure Attendance Scans Table (Stores every QR / code attendance scan)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS attendance_scans (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        batch_id INT NULL,
        session_id INT NULL,
        scanned_code VARCHAR(255) NOT NULL,
        session_date DATE NOT NULL,
        status ENUM('present', 'late', 'absent', 'rejected') NOT NULL DEFAULT 'present',
        ip_address VARCHAR(100) NULL,
        device_info VARCHAR(255) NULL,
        location_lat DECIMAL(10,8) NULL,
        location_lng DECIMAL(11,8) NULL,
        remarks VARCHAR(255) NULL,
        scanned_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        INDEX idx_attendance_scans_user (user_id),
        INDEX idx_attendance_scans_date (session_date),
        INDEX idx_attendance_scans_code (scanned_code)
      )
    `);

    // 9e. Ensure Mentor Assignment Tables (mentor -> batch and mentor -> student)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS mentor_assignments (
        id INT AUTO_INCREMENT PRIMARY KEY,
        mentor_id INT NOT NULL,
        batch_id INT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uq_mentor_batch (mentor_id, batch_id),
        INDEX idx_mentor_assignments_mentor (mentor_id),
        FOREIGN KEY (mentor_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (batch_id) REFERENCES batches(id) ON DELETE CASCADE
      )
    `);

    await conn.query(`
      CREATE TABLE IF NOT EXISTS mentor_student_assignments (
        id INT AUTO_INCREMENT PRIMARY KEY,
        mentor_id INT NOT NULL,
        student_id INT NOT NULL,
        batch_id INT DEFAULT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uq_mentor_student (student_id),
        INDEX idx_mentor_student_assignments_mentor (mentor_id),
        INDEX idx_mentor_student_assignments_batch (batch_id),
        FOREIGN KEY (mentor_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE
      )
    `);

    // 10. Ensure Broadcast Notifications & Broadcasts Table
    await conn.query(`
      CREATE TABLE IF NOT EXISTS broadcast_notifications (
        id INT AUTO_INCREMENT PRIMARY KEY,
        college_id INT NULL,
        title VARCHAR(255) NOT NULL,
        desc_text TEXT NOT NULL,
        type ENUM('calendar', 'alert', 'success', 'document') DEFAULT 'calendar',
        unread BOOLEAN DEFAULT TRUE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    await conn.query(`
      CREATE TABLE IF NOT EXISTS broadcasts (
        id INT AUTO_INCREMENT PRIMARY KEY,
        college_id INT NULL DEFAULT 1,
        title VARCHAR(255) NOT NULL,
        message TEXT NOT NULL,
        target VARCHAR(255) DEFAULT 'All Batches',
        priority VARCHAR(100) DEFAULT 'General Announcement',
        created_by INT NULL,
        created_by_name VARCHAR(255) DEFAULT 'Admin',
        sender_role VARCHAR(100) DEFAULT 'Admin',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);

    try { await conn.query(`ALTER TABLE broadcasts ADD COLUMN target VARCHAR(255) DEFAULT 'All Batches'`); } catch (_) { }
    try { await conn.query(`ALTER TABLE broadcasts ADD COLUMN priority VARCHAR(100) DEFAULT 'General Announcement'`); } catch (_) { }
    try { await conn.query(`ALTER TABLE broadcasts ADD COLUMN created_by_name VARCHAR(255) DEFAULT 'Admin'`); } catch (_) { }
    try { await conn.query(`ALTER TABLE broadcasts ADD COLUMN sender_role VARCHAR(100) DEFAULT 'Admin'`); } catch (_) { }

    // 10b. Ensure Notifications & Per-User Notification State Tracking Tables
    await conn.query(`
      CREATE TABLE IF NOT EXISTS notifications (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT DEFAULT NULL,
        college_id INT DEFAULT 1,
        title VARCHAR(255) NOT NULL,
        message TEXT NOT NULL,
        type VARCHAR(50) DEFAULT 'alert',
        category VARCHAR(50) DEFAULT 'general',
        priority VARCHAR(50) DEFAULT 'General Announcement',
        target VARCHAR(100) DEFAULT 'All Batches',
        created_by INT DEFAULT NULL,
        created_by_name VARCHAR(100) DEFAULT NULL,
        sender_role VARCHAR(50) DEFAULT NULL,
        action_url VARCHAR(255) DEFAULT NULL,
        action_label VARCHAR(100) DEFAULT NULL,
        action_color VARCHAR(50) DEFAULT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_notif_user (user_id),
        INDEX idx_notif_college (college_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    await conn.query(`
      CREATE TABLE IF NOT EXISTS notification_user_states (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        notification_id VARCHAR(100) NOT NULL,
        is_read TINYINT(1) DEFAULT 1,
        is_deleted TINYINT(1) DEFAULT 0,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uniq_user_notif (user_id, notification_id),
        INDEX idx_user_notif_state (user_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    // 11. Ensure Live Sessions Table
    await conn.query(`
      CREATE TABLE IF NOT EXISTS live_sessions (
        id INT AUTO_INCREMENT PRIMARY KEY,
        mentor_id INT NOT NULL,
        title VARCHAR(255) NOT NULL,
        subject VARCHAR(100) NOT NULL,
        batch VARCHAR(100) DEFAULT 'All Batches',
        student_id VARCHAR(100) NULL,
        student_name VARCHAR(255) NULL,
        date VARCHAR(50) NOT NULL,
        time VARCHAR(50) NOT NULL,
        duration VARCHAR(50) DEFAULT '60 mins',
        meeting_link VARCHAR(500) NULL,
        notes TEXT NULL,
        status ENUM('Upcoming', 'Live', 'Completed') DEFAULT 'Upcoming',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (mentor_id) REFERENCES users(id) ON DELETE CASCADE
      )
    `);

    try { await conn.query(`ALTER TABLE live_sessions ADD COLUMN student_id VARCHAR(100) NULL`); } catch (_) { }
    try { await conn.query(`ALTER TABLE live_sessions ADD COLUMN student_name VARCHAR(255) NULL`); } catch (_) { }
    try { await conn.query(`ALTER TABLE live_sessions ADD COLUMN notes TEXT NULL`); } catch (_) { }
    try { await conn.query(`ALTER TABLE live_sessions ADD COLUMN college_id INT NULL`); } catch (_) { }
    try { await conn.query(`ALTER TABLE live_sessions ADD COLUMN target_type VARCHAR(50) DEFAULT 'batch'`); } catch (_) { }
    try { await conn.query(`ALTER TABLE live_sessions ADD COLUMN target_department VARCHAR(100) NULL`); } catch (_) { }
    try { await conn.query(`ALTER TABLE live_sessions ADD COLUMN google_event_id VARCHAR(255) NULL`); } catch (_) { }
    try { await conn.query(`ALTER TABLE live_sessions ADD COLUMN send_calendar_invite TINYINT(1) DEFAULT 0`); } catch (_) { }
    try { await conn.query(`ALTER TABLE live_sessions ADD COLUMN emailed_count INT DEFAULT 0`); } catch (_) { }
    try { await conn.query(`ALTER TABLE live_sessions ADD COLUMN email_failed_count INT DEFAULT 0`); } catch (_) { }
    try { await conn.query(`ALTER TABLE live_sessions ADD COLUMN created_by_role VARCHAR(30) DEFAULT 'mentor'`); } catch (_) { }
    try { await conn.query(`ALTER TABLE live_sessions ADD COLUMN batch_id INT NULL`); } catch (_) { }
    try { await conn.query(`ALTER TABLE live_sessions ADD COLUMN department_id INT NULL`); } catch (_) { }
    try { await conn.query(`ALTER TABLE live_sessions ADD COLUMN end_time VARCHAR(50) NULL`); } catch (_) { }
    try { await conn.query(`ALTER TABLE live_sessions ADD COLUMN assigned_mentor_id INT NULL`); } catch (_) { }
    try { await conn.query(`ALTER TABLE live_sessions ADD COLUMN assigned_trainer_id INT NULL`); } catch (_) { }
    try { await conn.query(`ALTER TABLE live_sessions ADD COLUMN calendar_sync_status VARCHAR(30) DEFAULT 'PENDING'`); } catch (_) { }
    try { await conn.query(`ALTER TABLE live_sessions ADD COLUMN calendar_sync_error TEXT NULL`); } catch (_) { }
    try { await conn.query(`ALTER TABLE live_sessions ADD COLUMN meet_status VARCHAR(30) DEFAULT 'PENDING'`); } catch (_) { }
    try { await conn.query(`ALTER TABLE live_sessions ADD COLUMN cancelled_at DATETIME NULL`); } catch (_) { }
    try { await conn.query(`ALTER TABLE live_sessions MODIFY COLUMN status ENUM('Upcoming', 'Live', 'Completed', 'Cancelled') DEFAULT 'Upcoming'`); } catch (_) { }

    // 11c. Per-recipient email delivery tracking (prevents duplicate emails on retry)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS session_email_deliveries (
        id INT AUTO_INCREMENT PRIMARY KEY,
        session_id INT NOT NULL,
        notification_type VARCHAR(30) NOT NULL DEFAULT 'invite',
        recipient_id INT NOT NULL,
        recipient_email VARCHAR(255) NOT NULL,
        recipient_name VARCHAR(255) NULL,
        recipient_role VARCHAR(30) NOT NULL DEFAULT 'student',
        status ENUM('Pending', 'Sent', 'Failed') NOT NULL DEFAULT 'Pending',
        sent_at DATETIME NULL,
        failure_reason TEXT NULL,
        retry_count INT NOT NULL DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uniq_session_type_recipient (session_id, notification_type, recipient_id),
        INDEX idx_sed_session_status (session_id, status),
        FOREIGN KEY (session_id) REFERENCES live_sessions(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);

    // 11d. Session audit history (CREATED / RESCHEDULED / CANCELLED / EMAIL_RETRY / CANCEL_SYNC_FAILED)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS session_audit_logs (
        id INT AUTO_INCREMENT PRIMARY KEY,
        session_id INT NOT NULL,
        action VARCHAR(50) NOT NULL,
        actor_user_id INT NULL,
        actor_name VARCHAR(255) NULL,
        previous_values TEXT NULL,
        new_values TEXT NULL,
        notes TEXT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_sal_session (session_id),
        FOREIGN KEY (session_id) REFERENCES live_sessions(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);

    // 11b. Ensure User OAuth Tokens (Google Meet / Calendar)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS user_oauth_tokens (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        provider VARCHAR(50) NOT NULL DEFAULT 'google',
        email VARCHAR(255) NULL,
        refresh_token TEXT NULL,
        access_token TEXT NULL,
        expiry_date BIGINT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY unique_user_provider (user_id, provider),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      )
    `);
    try { await conn.query(`ALTER TABLE users ADD COLUMN google_calendar_email VARCHAR(255) NULL`); } catch (_) { }
    try { await conn.query(`ALTER TABLE users ADD COLUMN google_refresh_token TEXT NULL`); } catch (_) { }

    // 12. Ensure Study Materials Table
    await conn.query(`
      CREATE TABLE IF NOT EXISTS study_materials (
        id INT AUTO_INCREMENT PRIMARY KEY,
        uploaded_by INT NOT NULL,
        title VARCHAR(255) NOT NULL,
        description TEXT NULL,
        subject VARCHAR(100) NOT NULL,
        batch VARCHAR(100) DEFAULT 'All Batches',
        type VARCHAR(50) DEFAULT 'PDF',
        file_url VARCHAR(500) NULL,
        link VARCHAR(500) NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (uploaded_by) REFERENCES users(id) ON DELETE CASCADE
      )
    `);

    try {
      await conn.query(`ALTER TABLE study_materials ADD COLUMN description TEXT NULL`);
    } catch (_) { }
    try {
      await conn.query(`ALTER TABLE study_materials ADD COLUMN link VARCHAR(500) NULL`);
    } catch (_) { }
    try {
      await conn.query(`ALTER TABLE study_materials ADD COLUMN deadline VARCHAR(100) NULL`);
    } catch (_) { }

    // 13. Ensure Support Tickets Table
    await conn.query(`
      CREATE TABLE IF NOT EXISTS support_tickets (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        subject VARCHAR(255) NOT NULL,
        category VARCHAR(100) DEFAULT 'Technical',
        priority ENUM('Low', 'Medium', 'High', 'Urgent') DEFAULT 'Medium',
        status VARCHAR(50) DEFAULT 'Open',
        description TEXT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      )
    `);

    try { await conn.query(`ALTER TABLE support_tickets MODIFY COLUMN status VARCHAR(50) DEFAULT 'Open'`); } catch (_) { }
    try { await conn.query(`ALTER TABLE support_tickets ADD COLUMN resolution_note TEXT NULL`); } catch (_) { }
    try { await conn.query(`ALTER TABLE support_tickets ADD COLUMN is_escalated TINYINT(1) DEFAULT 0`); } catch (_) { }
    try { await conn.query(`ALTER TABLE support_tickets ADD COLUMN escalation_reason TEXT NULL`); } catch (_) { }
    try { await conn.query(`ALTER TABLE support_tickets ADD COLUMN escalated_by INT NULL`); } catch (_) { }
    try { await conn.query(`ALTER TABLE support_tickets ADD COLUMN escalated_at TIMESTAMP NULL`); } catch (_) { }

    // 14. Ensure Skill Gap Analysis Table
    await conn.query(`
      CREATE TABLE IF NOT EXISTS skill_gap_analysis (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        overall_status VARCHAR(50) DEFAULT 'Needs Improvement',
        weak_areas_count INT DEFAULT 0,
        weak_areas JSON NULL,
        all_evaluated_skills JSON NULL,
        suggestions JSON NULL,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        UNIQUE KEY unique_user_skill_gap (user_id)
      )
    `);

    // 14b. Ensure Feature Switches & Maintenance Controls Table
    await conn.query(`
      CREATE TABLE IF NOT EXISTS feature_switches (
        id INT AUTO_INCREMENT PRIMARY KEY,
        feature_key VARCHAR(100) NOT NULL UNIQUE,
        feature_name VARCHAR(255) NOT NULL,
        category VARCHAR(100) DEFAULT 'General',
        is_active TINYINT(1) NOT NULL DEFAULT 1,
        notice_message TEXT NULL,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);

    // 15. Ensure Leave Requests Table
    await conn.query(`
      CREATE TABLE IF NOT EXISTS leave_requests (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        college_id INT NULL,
        title VARCHAR(255) NOT NULL,
        category VARCHAR(100) DEFAULT 'General Leave',
        status ENUM('Pending', 'Approved', 'Rejected') DEFAULT 'Pending',
        days INT DEFAULT 1,
        start_date DATE NULL,
        end_date DATE NULL,
        reason TEXT NULL,
        remarks VARCHAR(255) NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (college_id) REFERENCES colleges(id) ON DELETE SET NULL
      )
    `);

    // 16. Ensure Shared Content Table (cross-dashboard sync: quiz, coding, drive, learning, broadcast)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS shared_content (
        id          INT AUTO_INCREMENT PRIMARY KEY,
        type        ENUM('quiz','coding','drive','learning','broadcast') NOT NULL,
        title       VARCHAR(500) NOT NULL,
        description TEXT,
        data_json   TEXT,
        status      VARCHAR(50)  DEFAULT 'Active',
        college_id  INT          DEFAULT 1,
        created_by  INT          DEFAULT NULL,
        batch_id    INT          DEFAULT NULL,
        batch_name  VARCHAR(255) DEFAULT 'All Batches',
        target      VARCHAR(255) DEFAULT 'All',
        created_at  DATETIME     DEFAULT CURRENT_TIMESTAMP,
        updated_at  DATETIME     DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_type    (type),
        INDEX idx_college (college_id),
        INDEX idx_batch   (batch_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);

    try { await conn.query(`ALTER TABLE shared_content ADD COLUMN batch_id INT DEFAULT NULL`); } catch (_) { }
    try { await conn.query(`ALTER TABLE shared_content ADD INDEX idx_batch (batch_id)`); } catch (_) { }

    // 17. Ensure Secure Codes Table
    await conn.query(`
      CREATE TABLE IF NOT EXISTS secure_codes (
        id INT AUTO_INCREMENT PRIMARY KEY,
        code VARCHAR(100) UNIQUE NOT NULL,
        role VARCHAR(50) NOT NULL,
        college_name VARCHAR(255) NULL,
        description VARCHAR(255) NULL,
        max_uses INT DEFAULT 1,
        uses_count INT DEFAULT 0,
        status ENUM('active', 'used', 'expired', 'inactive') DEFAULT 'active',
        created_by INT NULL,
        used_by INT NULL,
        used_at DATETIME NULL,
        expires_at DATETIME NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_code_role (code, role)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);

    try { await conn.query(`ALTER TABLE secure_codes ADD COLUMN max_uses INT DEFAULT 1`); } catch (_) { }
    try { await conn.query(`ALTER TABLE secure_codes ADD COLUMN uses_count INT DEFAULT 0`); } catch (_) { }

    // 18. Ensure Roadmaps Table
    await conn.query(`
      CREATE TABLE IF NOT EXISTS roadmaps (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        goal_name VARCHAR(255) NOT NULL,
        milestones JSON NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      )
    `);

    // 19. Ensure Defaulters Table
    await conn.query(`
      CREATE TABLE IF NOT EXISTS defaulters (
        id INT AUTO_INCREMENT PRIMARY KEY,
        student_name VARCHAR(255) NOT NULL,
        roll_no VARCHAR(100) NOT NULL,
        batch VARCHAR(100) NOT NULL,
        attendance VARCHAR(50),
        missed_assignments VARCHAR(100),
        last_test_score VARCHAR(50),
        reason TEXT,
        risk_level VARCHAR(50) DEFAULT 'High Risk',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // 20. Ensure Weekly Reports Table
    await conn.query(`
      CREATE TABLE IF NOT EXISTS weekly_reports (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        week_label VARCHAR(100) NOT NULL,
        total_quizzes INT DEFAULT 0,
        total_coding INT DEFAULT 0,
        attendance_pct DECIMAL(5,2) DEFAULT 0.00,
        summary TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      )
    `);

    // 21. Ensure Interview Sessions Table
    await conn.query(`
      CREATE TABLE IF NOT EXISTS interview_sessions (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        interview_type VARCHAR(100) DEFAULT 'Technical Mock',
        overall_score DECIMAL(5,2) DEFAULT 0.00,
        grade VARCHAR(50) DEFAULT 'Average',
        feedback TEXT,
        conducted_date DATE,
        status VARCHAR(50) DEFAULT 'Completed',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      )
    `);

    // 22. Ensure Roadmap Items Table & Column Compatibility
    await conn.query(`
      CREATE TABLE IF NOT EXISTS roadmap_items (
        id INT AUTO_INCREMENT PRIMARY KEY,
        roadmap_id INT NULL,
        sequence_order INT DEFAULT 1,
        title VARCHAR(255) NOT NULL,
        description TEXT NULL,
        status VARCHAR(50) DEFAULT 'locked',
        progress INT DEFAULT 0,
        tags JSON NULL,
        topics JSON NULL,
        syllabus JSON NULL,
        resources JSON NULL,
        completed_topics JSON NULL,
        quizzes INT DEFAULT 0,
        exercises INT DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        FOREIGN KEY (roadmap_id) REFERENCES roadmaps(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);

    try { await conn.query(`ALTER TABLE roadmap_items ADD COLUMN sequence_order INT DEFAULT 1`); } catch (_) { }
    try { await conn.query(`ALTER TABLE roadmap_items ADD COLUMN description TEXT NULL`); } catch (_) { }
    try { await conn.query(`ALTER TABLE roadmap_items ADD COLUMN tags JSON NULL`); } catch (_) { }
    try { await conn.query(`ALTER TABLE roadmap_items ADD COLUMN topics JSON NULL`); } catch (_) { }
    try { await conn.query(`ALTER TABLE roadmap_items ADD COLUMN syllabus JSON NULL`); } catch (_) { }
    try { await conn.query(`ALTER TABLE roadmap_items ADD COLUMN resources JSON NULL`); } catch (_) { }
    try { await conn.query(`ALTER TABLE roadmap_items ADD COLUMN completed_topics JSON NULL`); } catch (_) { }
    try { await conn.query(`ALTER TABLE roadmap_items ADD COLUMN quizzes INT DEFAULT 0`); } catch (_) { }
    try { await conn.query(`ALTER TABLE roadmap_items ADD COLUMN exercises INT DEFAULT 0`); } catch (_) { }
    try { await conn.query(`ALTER TABLE roadmap_items ADD COLUMN created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP`); } catch (_) { }
    try { await conn.query(`ALTER TABLE roadmap_items ADD COLUMN updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP`); } catch (_) { }
    try { await conn.query(`ALTER TABLE roadmaps MODIFY COLUMN user_id INT NULL`); } catch (_) { }
    try { await conn.query(`ALTER TABLE roadmaps MODIFY COLUMN goal_name VARCHAR(255) NULL`); } catch (_) { }
    try { await conn.query(`ALTER TABLE roadmaps ADD COLUMN student_id INT NULL`); } catch (_) { }
    try { await conn.query(`ALTER TABLE roadmaps ADD COLUMN target_role VARCHAR(255) NULL`); } catch (_) { }
    try { await conn.query(`ALTER TABLE roadmaps ADD COLUMN career_track VARCHAR(255) NULL`); } catch (_) { }
    try { await conn.query(`ALTER TABLE defaulters ADD COLUMN student_id INT NULL`); } catch (_) { }
    try { await conn.query(`ALTER TABLE defaulters ADD COLUMN user_id INT NULL`); } catch (_) { }
    try { await conn.query(`ALTER TABLE defaulters ADD COLUMN attendance_score VARCHAR(50) NULL`); } catch (_) { }
    try { await conn.query(`ALTER TABLE defaulters ADD COLUMN overall_score DECIMAL(5,2) DEFAULT 0.00`); } catch (_) { }
    try { await conn.query(`ALTER TABLE defaulters ADD COLUMN reasons TEXT NULL`); } catch (_) { }
    try { await conn.query(`ALTER TABLE defaulters ADD COLUMN weak_areas JSON NULL`); } catch (_) { }
    try { await conn.query(`ALTER TABLE weekly_reports ADD COLUMN student_id INT NULL`); } catch (_) { }
    try { await conn.query(`ALTER TABLE weekly_reports ADD COLUMN start_date DATE NULL`); } catch (_) { }
    try { await conn.query(`ALTER TABLE weekly_reports ADD COLUMN end_date DATE NULL`); } catch (_) { }
    try { await conn.query(`ALTER TABLE weekly_reports ADD COLUMN overall_score DECIMAL(5,2) DEFAULT 0.00`); } catch (_) { }
    try { await conn.query(`ALTER TABLE weekly_reports ADD COLUMN attendance_score VARCHAR(50) NULL`); } catch (_) { }
    try { await conn.query(`ALTER TABLE weekly_reports ADD COLUMN quiz_score DECIMAL(5,2) DEFAULT 0.00`); } catch (_) { }
    try { await conn.query(`ALTER TABLE weekly_reports ADD COLUMN coding_score DECIMAL(5,2) DEFAULT 0.00`); } catch (_) { }
    try { await conn.query(`ALTER TABLE defaulters MODIFY COLUMN student_name VARCHAR(255) NULL`); } catch (_) { }
    try { await conn.query(`ALTER TABLE defaulters MODIFY COLUMN roll_no VARCHAR(100) NULL`); } catch (_) { }
    try { await conn.query(`ALTER TABLE defaulters MODIFY COLUMN batch VARCHAR(100) NULL`); } catch (_) { }
    try { await conn.query(`ALTER TABLE defaulters ADD COLUMN status VARCHAR(50) DEFAULT 'Needs Attention'`); } catch (_) { }
    try { await conn.query(`ALTER TABLE defaulters ADD COLUMN updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP`); } catch (_) { }
    try { await conn.query(`ALTER TABLE weekly_reports ADD COLUMN interview_score DECIMAL(5,2) DEFAULT 0.00`); } catch (_) { }
    try { await conn.query(`ALTER TABLE weekly_reports ADD COLUMN milestones_summary JSON NULL`); } catch (_) { }
    try { await conn.query(`ALTER TABLE weekly_reports ADD COLUMN strong_areas JSON NULL`); } catch (_) { }
    try { await conn.query(`ALTER TABLE weekly_reports ADD COLUMN weak_areas JSON NULL`); } catch (_) { }
    try { await conn.query(`ALTER TABLE weekly_reports ADD COLUMN suggestions JSON NULL`); } catch (_) { }
    try { await conn.query(`ALTER TABLE weekly_reports ADD COLUMN trend_status VARCHAR(50) DEFAULT 'On Track'`); } catch (_) { }
    try { await conn.query(`ALTER TABLE weekly_reports ADD COLUMN score_delta VARCHAR(50) DEFAULT '+0%'`); } catch (_) { }
    try { await conn.query(`ALTER TABLE weekly_reports ADD COLUMN full_payload JSON NULL`); } catch (_) { }
    try { await conn.query(`ALTER TABLE weekly_reports ADD COLUMN user_id INT NULL`); } catch (_) { }
    try { await conn.query(`ALTER TABLE weekly_reports ADD COLUMN week_label VARCHAR(100) NULL`); } catch (_) { }
    try { await conn.query(`ALTER TABLE weekly_reports ADD COLUMN generated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP`); } catch (_) { }
    try { await conn.query(`ALTER TABLE interview_sessions ADD COLUMN student_id INT NULL`); } catch (_) { }
    try { await conn.query(`ALTER TABLE interview_sessions ADD COLUMN details JSON NULL`); } catch (_) { }
    try { await conn.query(`ALTER TABLE assessment_attempts ADD COLUMN marks_obtained INT DEFAULT 0`); } catch (_) { }
    try { await conn.query(`ALTER TABLE assessment_attempts ADD COLUMN total_marks INT DEFAULT 100`); } catch (_) { }
    try { await conn.query(`ALTER TABLE assessment_attempts ADD COLUMN correct_count INT DEFAULT 0`); } catch (_) { }

    // 23. Ensure Practice Problems Table
    await conn.query(`
      CREATE TABLE IF NOT EXISTS practice_problems (
        id INT AUTO_INCREMENT PRIMARY KEY,
        college_id INT DEFAULT 1,
        batch_id INT NULL,
        batch_name VARCHAR(255) DEFAULT 'All Batches',
        title VARCHAR(255) NOT NULL,
        description TEXT,
        difficulty VARCHAR(50) DEFAULT 'Medium',
        category VARCHAR(100) DEFAULT 'General DSA',
        tags VARCHAR(255) NULL,
        points INT DEFAULT 100,
        due_date DATE NULL,
        created_by INT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (college_id) REFERENCES colleges(id) ON DELETE SET NULL,
        FOREIGN KEY (batch_id) REFERENCES batches(id) ON DELETE SET NULL,
        FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
      )
    `);
    try { await conn.query(`ALTER TABLE practice_problems ADD COLUMN due_date DATE NULL AFTER points`); } catch (_) { }

    // 24. Ensure Mock Drives Table
    await conn.query(`
      CREATE TABLE IF NOT EXISTS mock_drives (
        id INT AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        scheduled_date DATE NULL,
        college_id INT DEFAULT 1,
        eligible_batches JSON NULL,
        status VARCHAR(50) DEFAULT 'Upcoming',
        aptitude_component JSON NULL,
        coding_component JSON NULL,
        interview_component JSON NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (college_id) REFERENCES colleges(id) ON DELETE SET NULL
      )
    `);

    // 25. Ensure Drive Participations Table
    await conn.query(`
      CREATE TABLE IF NOT EXISTS drive_participations (
        id INT AUTO_INCREMENT PRIMARY KEY,
        drive_id INT NOT NULL,
        student_id INT NOT NULL,
        status VARCHAR(50) DEFAULT 'Completed',
        overall_score DECIMAL(5,2) DEFAULT 0.00,
        grade VARCHAR(50) DEFAULT 'B',
        aptitude_score DECIMAL(5,2) DEFAULT 0.00,
        coding_score DECIMAL(5,2) DEFAULT 0.00,
        interview_score DECIMAL(5,2) DEFAULT 0.00,
        strength_areas JSON NULL,
        weak_areas JSON NULL,
        completed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (drive_id) REFERENCES mock_drives(id) ON DELETE CASCADE,
        FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE,
        UNIQUE KEY unique_drive_student (drive_id, student_id)
      )
    `);

    // 26. Ensure Assessment Answers Table
    await conn.query(`
      CREATE TABLE IF NOT EXISTS assessment_answers (
        id INT AUTO_INCREMENT PRIMARY KEY,
        attempt_id INT NOT NULL,
        question_id INT NOT NULL,
        selected_option VARCHAR(255) NULL,
        is_correct TINYINT(1) DEFAULT 0,
        marks_awarded DECIMAL(5,2) DEFAULT 0.00,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (attempt_id) REFERENCES assessment_attempts(id) ON DELETE CASCADE,
        FOREIGN KEY (question_id) REFERENCES assessment_questions(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);

    // 27. Ensure Student Batches Table
    await conn.query(`
      CREATE TABLE IF NOT EXISTS student_batches (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        batch_id INT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY unique_user_batch (user_id, batch_id),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (batch_id) REFERENCES batches(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);

    // 27.5 Ensure Batch Trainers Table
    await conn.query(`
      CREATE TABLE IF NOT EXISTS batch_trainers (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        batch_id INT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY unique_trainer_batch (user_id, batch_id),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (batch_id) REFERENCES batches(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);

    // 28. Ensure Batch Tasks Table
    await conn.query(`
      CREATE TABLE IF NOT EXISTS batch_tasks (
        id INT AUTO_INCREMENT PRIMARY KEY,
        batch_id INT NOT NULL,
        title VARCHAR(255) NOT NULL,
        topic VARCHAR(100) DEFAULT 'General Assignment',
        difficulty VARCHAR(50) DEFAULT 'Medium',
        points INT DEFAULT 100,
        deadline VARCHAR(100) NULL,
        scheduled_at VARCHAR(100) NULL,
        schedule_notified TINYINT(1) DEFAULT 0,
        description TEXT NULL,
        test_cases TEXT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (batch_id) REFERENCES batches(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);

    // 29. Ensure Task Submissions Table
    await conn.query(`
      CREATE TABLE IF NOT EXISTS task_submissions (
        id INT AUTO_INCREMENT PRIMARY KEY,
        task_id INT NOT NULL,
        user_id INT NOT NULL,
        batch_id INT NULL,
        code_submission TEXT NULL,
        status VARCHAR(50) DEFAULT 'submitted',
        marks_obtained INT DEFAULT 0,
        feedback TEXT NULL,
        submitted_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (task_id) REFERENCES batch_tasks(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);

    try { await conn.query(`ALTER TABLE task_submissions ADD COLUMN created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP`); } catch (_) { }

    // 30. Ensure Student Quiz Completions Table
    await conn.query(`
      CREATE TABLE IF NOT EXISTS student_quiz_completions (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        quiz_id INT NOT NULL DEFAULT 0,
        quiz_title VARCHAR(255) DEFAULT '',
        completed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uq_user_quiz (user_id, quiz_id),
        INDEX idx_user_id (user_id),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);

    // 30a. Ensure every completed quiz in student_quiz_completions is mirrored
    // into assessment_attempts so every module across the portal stays in sync.
    try {
      const syncRes = await syncQuizCompletionsToAttempts(conn);
      if (syncRes?.synced > 0) {
        console.log(`[init_db] Backfilled ${syncRes.synced} missing quiz completion(s) into assessment_attempts.`);
      }
    } catch (syncErr) {
      console.warn('[init_db] Quiz completion sync warning:', syncErr.message);
    }

    
    // 30b. Ensure Batch Trainers and Career Gateway Sync Log Tables
    await conn.query(`
      CREATE TABLE IF NOT EXISTS batch_trainers (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        batch_id INT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY unique_trainer_batch (user_id, batch_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);

    await conn.query(`
      CREATE TABLE IF NOT EXISTS career_gateway_sync_log (
        id INT AUTO_INCREMENT PRIMARY KEY,
        sync_direction ENUM('inbound_from_cg', 'outbound_to_cg') NOT NULL,
        entity_type VARCHAR(50) NOT NULL DEFAULT 'students',
        total_records INT NOT NULL DEFAULT 0,
        success_count INT NOT NULL DEFAULT 0,
        failure_count INT NOT NULL DEFAULT 0,
        status ENUM('success', 'partial', 'failed') NOT NULL DEFAULT 'success',
        details JSON NULL,
        triggered_by VARCHAR(100) DEFAULT 'scheduled_job',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_cg_sync_direction (sync_direction),
        INDEX idx_cg_sync_created (created_at)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    // 30b. Ensure Career Gateway On-Demand Sync Executions Table
    await conn.query(`
      CREATE TABLE IF NOT EXISTS career_gateway_sync_executions (
        id INT AUTO_INCREMENT PRIMARY KEY,
        sync_id VARCHAR(100) NOT NULL UNIQUE,
        request_id VARCHAR(100) NULL,
        sync_type ENUM('manual_student', 'manual_college', 'scheduled_daily') NOT NULL DEFAULT 'manual_student',
        trigger_source ENUM('career_gateway', 'trainx_admin', 'scheduler') NOT NULL DEFAULT 'career_gateway',
        requested_by VARCHAR(150) NULL,
        college_id INT NULL,
        career_gateway_college_id VARCHAR(100) NULL,
        career_gateway_student_id INT NULL,
        trainx_user_id INT NULL,
        export_id VARCHAR(100) NULL,
        status ENUM('queued', 'processing', 'completed', 'partial', 'failed') NOT NULL DEFAULT 'queued',
        records_processed INT NOT NULL DEFAULT 0,
        records_failed INT NOT NULL DEFAULT 0,
        payload_summary JSON NULL,
        error_summary TEXT NULL,
        started_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        completed_at TIMESTAMP NULL,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uq_sync_tenant_req (college_id, trigger_source, request_id),
        INDEX idx_cg_sync_request_id (request_id),
        INDEX idx_cg_sync_status (status),
        INDEX idx_cg_sync_college_id (college_id),
        INDEX idx_cg_sync_student_id (career_gateway_student_id),
        INDEX idx_cg_sync_started (started_at)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    try {
      await conn.query(`ALTER TABLE career_gateway_sync_executions ADD UNIQUE KEY uq_sync_tenant_req (college_id, trigger_source, request_id)`);
    } catch (_) {}

    // 30c. Ensure Career Gateway Student Mappings Table
    await conn.query(`
      CREATE TABLE IF NOT EXISTS career_gateway_student_mappings (
        id INT AUTO_INCREMENT PRIMARY KEY,
        trainx_user_id INT NOT NULL,
        career_gateway_student_id INT NOT NULL,
        clg_id VARCHAR(100) NULL,
        assigned_batch VARCHAR(100) NULL,
        source_system VARCHAR(50) NOT NULL DEFAULT 'career_gateway',
        eligibility_status ENUM('eligible', 'revoked', 'pending') NOT NULL DEFAULT 'eligible',
        provisioned_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        last_synced_at TIMESTAMP NULL DEFAULT NULL,
        revoked_at TIMESTAMP NULL DEFAULT NULL,
        metadata JSON NULL,
        UNIQUE KEY unique_cg_student (career_gateway_student_id),
        UNIQUE KEY unique_tx_user (trainx_user_id),
        FOREIGN KEY (trainx_user_id) REFERENCES users(id) ON DELETE CASCADE,
        INDEX idx_mapping_status (eligibility_status)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    // 30d. Ensure Account Activations Table
    await conn.query(`
      CREATE TABLE IF NOT EXISTS account_activations (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        token_hash VARCHAR(255) NOT NULL,
        expires_at TIMESTAMP NOT NULL,
        consumed_at TIMESTAMP NULL DEFAULT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        INDEX idx_activation_user (user_id),
        INDEX idx_activation_token (token_hash)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    try { await conn.query("ALTER TABLE batches ADD COLUMN mentor VARCHAR(255) NULL"); } catch (e) {}
    try { await conn.query("ALTER TABLE batches ADD COLUMN mentor_id INT NULL"); } catch (e) {}
    try { await conn.query("ALTER TABLE batches ADD COLUMN trainer_id INT NULL"); } catch (e) {}

    // 31. Ensure Mentor Assignments Table
    await conn.query(`
      CREATE TABLE IF NOT EXISTS mentor_assignments (
        id INT AUTO_INCREMENT PRIMARY KEY,
        mentor_name VARCHAR(100) NOT NULL,
        mentor_email VARCHAR(150) NULL,
        student_id VARCHAR(100) NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY unique_mentor_student (mentor_name, student_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);
    try { await conn.query("ALTER TABLE mentor_assignments ADD COLUMN mentor_name VARCHAR(150) NULL"); } catch (e) {}
    try { await conn.query("ALTER TABLE mentor_assignments ADD COLUMN mentor_email VARCHAR(150) NULL"); } catch (e) {}
    try { await conn.query("ALTER TABLE mentor_assignments ADD COLUMN student_id VARCHAR(100) NULL"); } catch (e) {}
    try { await conn.query("ALTER TABLE mentor_assignments ADD COLUMN mentor_id INT NULL"); } catch (e) {}
    try { await conn.query("ALTER TABLE mentor_assignments ADD COLUMN batch_id INT NULL"); } catch (e) {}
    try { await conn.query("ALTER TABLE mentor_assignments MODIFY COLUMN batch_id INT NULL"); } catch (e) {}
    try { await conn.query("ALTER TABLE students ADD COLUMN mentor_name VARCHAR(150) NULL"); } catch (e) {}
    try { await conn.query("ALTER TABLE students ADD COLUMN mentor_id INT NULL"); } catch (e) {}
    try { await conn.query("ALTER TABLE users ADD COLUMN mentor_name VARCHAR(150) NULL"); } catch (e) {}
    try { await conn.query("ALTER TABLE users ADD COLUMN mentor_id INT NULL"); } catch (e) {}
    try { await conn.query("ALTER TABLE broadcasts ADD COLUMN desc_text TEXT NULL"); } catch (e) {}
    try { await conn.query("ALTER TABLE live_sessions ADD COLUMN batch_id INT NULL"); } catch (e) {}
    try { await conn.query("ALTER TABLE support_tickets ADD COLUMN escalated_to VARCHAR(100) NULL"); } catch (e) {}
    try { await conn.query("ALTER TABLE support_tickets ADD COLUMN target_role VARCHAR(100) NULL"); } catch (e) {}
    try { await conn.query("ALTER TABLE leave_requests ADD COLUMN college_id INT NULL"); } catch (e) {}
    try { await conn.query("ALTER TABLE leave_requests ADD COLUMN title VARCHAR(255) NULL"); } catch (e) {}
    try { await conn.query("ALTER TABLE leave_requests ADD COLUMN remarks TEXT NULL"); } catch (e) {}
    try { await conn.query("ALTER TABLE practice_problems ADD COLUMN language VARCHAR(100) NULL"); } catch (e) {}
    try { await conn.query("ALTER TABLE student_quiz_completions ADD COLUMN score_text VARCHAR(50) NULL"); } catch (e) {}
    try { await conn.query("ALTER TABLE weekly_reports ADD COLUMN mentor_id INT NULL"); } catch (e) {}
    try { await conn.query("ALTER TABLE weekly_reports ADD COLUMN title VARCHAR(255) NULL"); } catch (e) {}
    try { await conn.query("ALTER TABLE weekly_reports ADD COLUMN status VARCHAR(50) NULL"); } catch (e) {}
    try { await conn.query("ALTER TABLE drive_participations ADD COLUMN current_step INT NULL"); } catch (e) {}
    try { await conn.query("ALTER TABLE drive_participations ADD COLUMN final_score VARCHAR(50) NULL"); } catch (e) {}
    try { await conn.query("ALTER TABLE drive_participations ADD COLUMN feedback TEXT NULL"); } catch (e) {}
    try { await conn.query("ALTER TABLE training_programs ADD COLUMN upi_id VARCHAR(100) NULL"); } catch (e) {}
    try { await conn.query("ALTER TABLE training_programs ADD COLUMN upi_payee_name VARCHAR(150) NULL"); } catch (e) {}
    try { await conn.query("ALTER TABLE assessment_attempts ADD COLUMN completed_at TIMESTAMP NULL"); } catch (e) {}
    try { await conn.query("ALTER TABLE coding_submissions ADD COLUMN feedback TEXT NULL"); } catch (e) {}
    try { await conn.query("ALTER TABLE coding_submissions ADD COLUMN feedback_by VARCHAR(255) NULL"); } catch (e) {}
    try { await conn.query("ALTER TABLE coding_submissions ADD COLUMN feedback_at DATETIME NULL"); } catch (e) {}
    try { await conn.query("ALTER TABLE coding_submissions ADD COLUMN is_retake BOOLEAN DEFAULT FALSE"); } catch (e) {}
    try { await conn.query("ALTER TABLE coding_submissions ADD COLUMN retake_permission_id INT NULL"); } catch (e) {}
    try { await conn.query("ALTER TABLE task_submissions ADD COLUMN attempt_number INT DEFAULT 1"); } catch (e) {}
    try { await conn.query("ALTER TABLE task_submissions ADD COLUMN is_retake BOOLEAN DEFAULT FALSE"); } catch (e) {}
    try { await conn.query("ALTER TABLE task_submissions ADD COLUMN retake_permission_id INT NULL"); } catch (e) {}

    // 31b. Ensure Coding Retake Permissions Table
    await conn.query(`
      CREATE TABLE IF NOT EXISTS coding_retake_permissions (
        id INT AUTO_INCREMENT PRIMARY KEY,
        target_type VARCHAR(20) NOT NULL,
        target_id INT NOT NULL,
        batch_id INT NULL,
        student_id INT NOT NULL,
        granted_by INT NOT NULL,
        granted_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        status VARCHAR(20) DEFAULT 'pending',
        used_at TIMESTAMP NULL,
        submission_id INT NULL,
        reason VARCHAR(255) NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_retake_lookup (target_type, target_id, student_id, status),
        INDEX idx_retake_student (student_id),
        INDEX idx_retake_target (target_type, target_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);



    // 32. Ensure Interventions Table
    await conn.query(`
      CREATE TABLE IF NOT EXISTS interventions (
        id INT AUTO_INCREMENT PRIMARY KEY,
        student_id INT NOT NULL,
        user_id INT NOT NULL,
        mentor_id INT DEFAULT 1,
        mentor_name VARCHAR(150) DEFAULT 'Assigned Mentor',
        interaction_date DATE NULL,
        notes TEXT NULL,
        action_taken TEXT NULL,
        recommendations TEXT NULL,
        status VARCHAR(50) DEFAULT 'Action Taken',
        next_followup DATE NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);

    // 33. Ensure Practice Problem Submissions Table
    await conn.query(`
      CREATE TABLE IF NOT EXISTS practice_problem_submissions (
        id INT AUTO_INCREMENT PRIMARY KEY,
        problem_id INT NOT NULL,
        user_id INT NOT NULL,
        code_submitted TEXT NULL,
        language VARCHAR(50) DEFAULT 'javascript',
        status VARCHAR(50) DEFAULT 'Solved',
        points_earned INT DEFAULT 100,
        submitted_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (problem_id) REFERENCES practice_problems(id) ON DELETE CASCADE,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);

    // 34. Ensure Interview Submissions Table
    await conn.query(`
      CREATE TABLE IF NOT EXISTS interview_submissions (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        interview_type VARCHAR(100) DEFAULT 'Technical Mock',
        overall_score DECIMAL(5,2) DEFAULT 0.00,
        grade VARCHAR(50) DEFAULT 'Average',
        feedback TEXT,
        conducted_date DATE NULL,
        status VARCHAR(50) DEFAULT 'Completed',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);

    // 35. Ensure Interviews Table
    await conn.query(`
      CREATE TABLE IF NOT EXISTS interviews (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        interview_title VARCHAR(255) DEFAULT 'Mock Interview',
        score DECIMAL(5,2) DEFAULT 0.00,
        status VARCHAR(50) DEFAULT 'Completed',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);

    // 36. Ensure Milestones Table
    await conn.query(`
      CREATE TABLE IF NOT EXISTS milestones (
        id INT AUTO_INCREMENT PRIMARY KEY,
        roadmap_id INT NULL,
        user_id INT NULL,
        title VARCHAR(255) NOT NULL,
        status VARCHAR(50) DEFAULT 'pending',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);

    // 37. Ensure Training Programs Table (Multi-Training system)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS training_programs (
        id INT AUTO_INCREMENT PRIMARY KEY,
        college_id INT NULL DEFAULT 1,
        name VARCHAR(255) NOT NULL,
        code VARCHAR(50) NOT NULL,
        short_name VARCHAR(100) NULL,
        placement_season_year INT NULL,
        graduation_year INT NULL,
        description TEXT NULL,
        fee_amount INT DEFAULT 0,
        status VARCHAR(50) DEFAULT 'Open',
        upi_id VARCHAR(128) NULL,
        upi_payee_name VARCHAR(128) NULL,
        start_date DATE NULL,
        end_date DATE NULL,
        registration_open_date DATE NULL,
        registration_close_date DATE NULL,
        payment_instructions TEXT NULL,
        payment_qr_url TEXT NULL,
        eligibility_criteria TEXT NULL,
        restrictions JSON NULL,
        google_form_url VARCHAR(500) NULL,
        google_sheet_url VARCHAR(500) NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uniq_prog_code (code)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);

    // 38. Ensure Trainings Table
    await conn.query(`
      CREATE TABLE IF NOT EXISTS trainings (
        id INT AUTO_INCREMENT PRIMARY KEY,
        title VARCHAR(255) NOT NULL,
        category VARCHAR(100) DEFAULT 'Technical',
        status VARCHAR(50) DEFAULT 'Active',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);

    // 39. Ensure Training / C2C Enrollments Table
    await conn.query(`
      CREATE TABLE IF NOT EXISTS c2c_enrollments (
        id INT AUTO_INCREMENT PRIMARY KEY,
        training_id INT NULL,
        training_code VARCHAR(100) NULL,
        student_id INT NULL,
        response_id VARCHAR(150) NULL UNIQUE,
        full_name VARCHAR(255) NOT NULL,
        email VARCHAR(255) NOT NULL,
        mobile VARCHAR(50) NULL,
        roll_number VARCHAR(100) NULL,
        college VARCHAR(255) NULL,
        branch VARCHAR(100) NULL,
        year VARCHAR(50) NULL,
        division VARCHAR(50) NULL,
        batch VARCHAR(100) NULL,
        total_fee DECIMAL(10,2) NOT NULL DEFAULT 3500.00,
        amount_paid DECIMAL(10,2) NOT NULL DEFAULT 0.00,
        balance DECIMAL(10,2) NOT NULL DEFAULT 3500.00,
        payment_status VARCHAR(50) NOT NULL DEFAULT 'Pending',
        approval_status VARCHAR(50) NOT NULL DEFAULT 'Pending',
        approved_at DATETIME NULL,
        approved_by INT NULL,
        rejection_reason TEXT NULL,
        utr_number VARCHAR(100) NULL,
        payment_date VARCHAR(100) NULL,
        payment_proof_url TEXT NULL,
        source VARCHAR(50) DEFAULT 'google_form',
        raw_payload JSON NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_c2c_training (training_id),
        INDEX idx_c2c_email (email),
        INDEX idx_c2c_status (payment_status),
        INDEX idx_c2c_approval (approval_status),
        INDEX idx_c2c_utr (utr_number)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);

    // Safe migration columns for existing databases
    for (const col of [
      'ALTER TABLE training_programs ADD COLUMN start_date DATE NULL',
      'ALTER TABLE training_programs ADD COLUMN end_date DATE NULL',
      'ALTER TABLE training_programs ADD COLUMN registration_open_date DATE NULL',
      'ALTER TABLE training_programs ADD COLUMN registration_close_date DATE NULL',
      'ALTER TABLE training_programs ADD COLUMN payment_instructions TEXT NULL',
      'ALTER TABLE training_programs ADD COLUMN payment_qr_url TEXT NULL',
      'ALTER TABLE training_programs ADD COLUMN eligibility_criteria TEXT NULL',
      'ALTER TABLE training_programs ADD COLUMN restrictions JSON NULL',
      'ALTER TABLE training_programs ADD COLUMN google_form_url VARCHAR(500) NULL',
      'ALTER TABLE training_programs ADD COLUMN google_sheet_url VARCHAR(500) NULL',
      'ALTER TABLE c2c_enrollments ADD COLUMN training_id INT NULL',
      'ALTER TABLE c2c_enrollments ADD COLUMN training_code VARCHAR(100) NULL',
      'ALTER TABLE c2c_enrollments ADD COLUMN student_id INT NULL',
      "ALTER TABLE c2c_enrollments ADD COLUMN approval_status VARCHAR(50) NOT NULL DEFAULT 'Pending'",
      'ALTER TABLE c2c_enrollments ADD COLUMN approved_at DATETIME NULL',
      'ALTER TABLE c2c_enrollments ADD COLUMN approved_by INT NULL',
      'ALTER TABLE c2c_enrollments ADD COLUMN rejection_reason TEXT NULL',
    ]) {
      try { await conn.query(col); } catch (_) { }
    }

    // ─── Super Admin Initialization from Environment (.env) ──────────────────
    try {
      const superEmail = process.env.SUPER_ADMIN_EMAIL ? process.env.SUPER_ADMIN_EMAIL.trim().toLowerCase() : null;
      const superPass = process.env.SUPER_ADMIN_PASSWORD;
      const superName = process.env.SUPER_ADMIN_NAME || 'Super Admin';
      const superMobile = process.env.SUPER_ADMIN_MOBILE || '9876543210';

      if (superEmail) {
        // Ensure only the .env Super Admin account exists with super_admin role
        await conn.query(`DELETE FROM users WHERE role = 'super_admin' AND LOWER(email) != ?`, [superEmail]);

        const superPasswordHash = superPass ? await bcrypt.hash(superPass, 12) : null;
        const [superUsers] = await conn.query(`SELECT id FROM users WHERE LOWER(email) = ?`, [superEmail]);
        if (!superUsers || superUsers.length === 0) {
          if (superPasswordHash) {
            await conn.query(
              `INSERT INTO users (name, email, mobile_number, password_hash, role, college_id, is_active, is_verified, is_approved) VALUES (?, ?, ?, ?, 'super_admin', NULL, 1, 1, 1)`,
              [superName, superEmail, superMobile, superPasswordHash]
            );
            console.log(`[DB Init] Initialized Super Admin account from .env for ${superEmail}`);
          } else {
            console.warn('[DB Init] SUPER_ADMIN_PASSWORD not set in .env; Super Admin account not created.');
          }
        } else if (superPasswordHash) {
          await conn.query(
            `UPDATE users SET role = 'super_admin', password_hash = ?, is_active = 1, is_verified = 1, is_approved = 1 WHERE LOWER(email) = ?`,
            [superPasswordHash, superEmail]
          );
        } else {
          await conn.query(
            `UPDATE users SET role = 'super_admin', is_active = 1, is_verified = 1, is_approved = 1 WHERE LOWER(email) = ?`,
            [superEmail]
          );
        }
      } else {
        await conn.query(`DELETE FROM users WHERE role = 'super_admin'`);
        console.log('[DB Init] SUPER_ADMIN_EMAIL not set in .env; skipping automated Super Admin initialization.');
      }
    } catch (e) {
      console.warn('[DB Init] Super Admin initialization notice:', e.message);
    }

    console.log('[DB Init] All database tables and core seed data successfully verified!');

    await conn.end();
    return true;
  } catch (err) {
    console.error('[DB Init Error]', err);
    return false;
  }
}

if (process.argv[1] && process.argv[1].endsWith('init_db.js')) {
  initializeDatabase();
}
