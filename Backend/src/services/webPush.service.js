import { createRequire } from 'node:module';
import { query } from '../config/db.js';

const require = createRequire(import.meta.url);
let webpush = null;
try {
  webpush = require('web-push');
} catch (err) {
  console.warn('[WebPush] Optional package "web-push" is not installed yet — background push disabled until you run `npm install` in Backend.');
}

let vapidConfigured = false;
let tableEnsured = false;

function initVapid() {
  if (!webpush) return false;
  if (vapidConfigured) return true;
  const publicKey = (process.env.VAPID_PUBLIC_KEY || '').trim();
  const privateKey = (process.env.VAPID_PRIVATE_KEY || '').trim();
  const subject = (process.env.VAPID_SUBJECT || 'mailto:trainx.admin@gmail.com').trim();
  if (!publicKey || !privateKey) {
    return false;
  }
  try {
    webpush.setVapidDetails(subject, publicKey, privateKey);
    vapidConfigured = true;
    return true;
  } catch (err) {
    console.warn('[WebPush] Failed to configure VAPID details:', err.message);
    return false;
  }
}

export const getVapidPublicKey = () => (process.env.VAPID_PUBLIC_KEY || '').trim();

export const isWebPushConfigured = () => initVapid();

export const ensurePushTable = async () => {
  if (tableEnsured) return;
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS web_push_subscriptions (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        endpoint VARCHAR(700) NOT NULL,
        p256dh TEXT NOT NULL,
        auth TEXT NOT NULL,
        user_agent VARCHAR(255) NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uniq_push_endpoint (endpoint),
        INDEX idx_push_user (user_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);
    tableEnsured = true;
  } catch (err) {
    console.warn('[WebPush] Table init warning:', err.message);
  }
};

export const savePushSubscription = async (userId, subscription, userAgent = '') => {
  await ensurePushTable();
  const endpoint = String(subscription?.endpoint || '').trim();
  const p256dh = String(subscription?.keys?.p256dh || '').trim();
  const auth = String(subscription?.keys?.auth || '').trim();

  if (!userId || !endpoint || !p256dh || !auth) {
    throw new Error('Invalid push subscription payload.');
  }

  await query(
    `INSERT INTO web_push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
     VALUES (?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       user_id = VALUES(user_id),
       p256dh = VALUES(p256dh),
       auth = VALUES(auth),
       user_agent = VALUES(user_agent),
       updated_at = NOW()`,
    [userId, endpoint, p256dh, auth, String(userAgent || '').slice(0, 255)]
  );
};

export const removePushSubscription = async (userId, endpoint) => {
  await ensurePushTable();
  if (!endpoint) return;
  await query(
    'DELETE FROM web_push_subscriptions WHERE user_id = ? AND endpoint = ?',
    [userId, String(endpoint).trim()]
  );
};

async function deliverToRows(rows, payload) {
  if (!initVapid() || !Array.isArray(rows) || rows.length === 0) return { sent: 0, removed: 0 };
  const bodyStr = JSON.stringify({
    title: payload?.title || 'TrainX',
    body: payload?.body || 'You have a new notification.',
    url: payload?.url || '/',
    tag: payload?.tag || 'trainx-general',
    icon: payload?.icon || '/Favicon.png',
  });

  let sent = 0;
  let removed = 0;
  await Promise.allSettled(
    rows.map(async (row) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: row.endpoint,
            keys: { p256dh: row.p256dh, auth: row.auth },
          },
          bodyStr
        );
        sent++;
      } catch (err) {
        if (err?.statusCode === 404 || err?.statusCode === 410) {
          await query('DELETE FROM web_push_subscriptions WHERE id = ?', [row.id]).catch(() => {});
          removed++;
        } else {
          console.warn(`[WebPush] Delivery error (sub ${row.id}):`, err?.message || err);
        }
      }
    })
  );
  return { sent, removed };
}

export const sendPushToUsers = async (userIds = [], payload = {}) => {
  if (!initVapid()) return { sent: 0, removed: 0 };
  const cleanIds = Array.from(new Set(userIds.map((id) => parseInt(id, 10)).filter((n) => !isNaN(n) && n > 0)));
  if (cleanIds.length === 0) return { sent: 0, removed: 0 };
  await ensurePushTable();
  const placeholders = cleanIds.map(() => '?').join(',');
  const rows = await query(
    `SELECT id, endpoint, p256dh, auth FROM web_push_subscriptions WHERE user_id IN (${placeholders})`,
    cleanIds
  );
  return deliverToRows(rows, payload);
};

export const sendPushToAll = async (payload = {}) => {
  if (!initVapid()) return { sent: 0, removed: 0 };
  await ensurePushTable();
  const rows = await query('SELECT id, endpoint, p256dh, auth FROM web_push_subscriptions');
  return deliverToRows(rows, payload);
};
