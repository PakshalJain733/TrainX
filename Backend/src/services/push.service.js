import { createRequire } from 'module';
import { query } from '../config/db.js';

const require = createRequire(import.meta.url);
const webpush = require('web-push');

let pushTableEnsured = false;
let vapidConfigured = false;

const configureVapid = () => {
  if (vapidConfigured) return true;
  const pub = process.env.VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) return false;
  const subject = process.env.VAPID_SUBJECT || 'mailto:support@trainx.in';
  try {
    webpush.setVapidDetails(subject, pub, priv);
    vapidConfigured = true;
    return true;
  } catch (err) {
    console.warn('[Push Service] VAPID config error:', err.message);
    return false;
  }
};

export const getVapidPublicKey = () => process.env.VAPID_PUBLIC_KEY || null;

export const ensurePushTable = async () => {
  if (pushTableEnsured) return;
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS push_subscriptions (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        college_id INT DEFAULT 1,
        endpoint VARCHAR(500) NOT NULL,
        p256dh VARCHAR(255) NOT NULL,
        auth VARCHAR(255) NOT NULL,
        user_agent VARCHAR(255) DEFAULT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uniq_push_endpoint (endpoint),
        INDEX idx_push_user (user_id),
        INDEX idx_push_college (college_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    pushTableEnsured = true;
  } catch (err) {
    console.warn('[Push Service] ensurePushTable notice:', err.message);
  }
};

export const savePushSubscription = async ({ userId, collegeId = 1, subscription, userAgent = null }) => {
  await ensurePushTable();
  if (!userId || !subscription?.endpoint || !subscription?.keys?.p256dh || !subscription?.keys?.auth) {
    throw new Error('Invalid push subscription payload');
  }

  await query(
    `INSERT INTO push_subscriptions (user_id, college_id, endpoint, p256dh, auth, user_agent)
     VALUES (?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       user_id = VALUES(user_id),
       college_id = VALUES(college_id),
       p256dh = VALUES(p256dh),
       auth = VALUES(auth),
       user_agent = VALUES(user_agent),
       updated_at = CURRENT_TIMESTAMP`,
    [
      userId,
      collegeId || 1,
      String(subscription.endpoint).slice(0, 500),
      subscription.keys.p256dh,
      subscription.keys.auth,
      userAgent ? String(userAgent).slice(0, 255) : null,
    ]
  );
  return { saved: true };
};

export const removePushSubscription = async ({ userId, endpoint }) => {
  await ensurePushTable();
  if (!endpoint) return { removed: false };
  await query(
    'DELETE FROM push_subscriptions WHERE endpoint = ? AND (? IS NULL OR user_id = ?)',
    [String(endpoint).slice(0, 500), userId || null, userId || null]
  );
  return { removed: true };
};

const stripTags = (text) =>
  String(text || '')
    .replace(/[\p{Extended_Pictographic}\u{1F300}-\u{1F9FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/gu, '')
    .replace(/\[\s*(Broadcast|Notice|Alert|Task|Announcement|Update|Info|Warning)\s*\]/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

export const sendPushToTarget = async ({
  userId = null,
  collegeId = 1,
  target = 'All Batches',
  excludeUserId = null,
  payload = {},
}) => {
  if (!configureVapid()) return { sent: 0 };
  await ensurePushTable();

  let rows = [];
  try {
    if (userId) {
      rows = await query(
        'SELECT id, user_id, endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ?',
        [userId]
      );
    } else {
      const targetStr = String(target || '').toLowerCase();
      let roleFilter = '';
      if (targetStr.includes('student')) roleFilter = "AND LOWER(u.role) = 'student'";
      else if (targetStr.includes('mentor') || targetStr.includes('trainer')) roleFilter = "AND LOWER(u.role) IN ('mentor', 'trainer')";
      else if (targetStr.includes('coordinator')) roleFilter = "AND LOWER(u.role) = 'coordinator'";

      rows = await query(
        `SELECT ps.id, ps.user_id, ps.endpoint, ps.p256dh, ps.auth
         FROM push_subscriptions ps
         JOIN users u ON u.id = ps.user_id
         WHERE (ps.college_id = ? OR ? IS NULL)
           AND (? IS NULL OR ps.user_id != ?)
           AND COALESCE(u.is_active, 1) = 1
           ${roleFilter}`,
        [collegeId || null, collegeId || null, excludeUserId || null, excludeUserId || null]
      );
    }
  } catch (err) {
    console.warn('[Push Service] Query subscriptions error:', err.message);
    return { sent: 0 };
  }

  if (!rows || rows.length === 0) return { sent: 0 };

  const pushBody = JSON.stringify({
    title: stripTags(payload.title) || 'TrainX Notification',
    body: stripTags(payload.body || payload.message).slice(0, 240),
    url: payload.url || '/student/notifications',
    tag: payload.tag || `trainx-${payload.id || Date.now()}`,
  });

  let sent = 0;
  await Promise.all(
    rows.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          pushBody,
          { TTL: 86400 } // Keep queued up to 24h so offline laptops receive on boot!
        );
        sent += 1;
      } catch (err) {
        if (err.statusCode === 404 || err.statusCode === 410) {
          await query('DELETE FROM push_subscriptions WHERE id = ?', [sub.id]).catch(() => {});
        }
      }
    })
  );

  return { sent };
};
