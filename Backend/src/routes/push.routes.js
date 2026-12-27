import express from 'express';
import { authenticateToken } from '../middleware/auth.middleware.js';
import { sendSuccess, sendError } from '../utils/response.js';
import {
  getVapidPublicKey,
  isWebPushConfigured,
  savePushSubscription,
  removePushSubscription,
  sendPushToUsers,
} from '../services/webPush.service.js';

const router = express.Router();

// Public: Frontend fetches VAPID public key to subscribe browser
router.get('/vapid-public-key', (_req, res) => {
  const publicKey = getVapidPublicKey();
  return sendSuccess(res, 'VAPID public key', {
    configured: isWebPushConfigured(),
    publicKey: publicKey || null,
  });
});

// Authenticated: Save/update device push subscription
router.post('/subscribe', authenticateToken, async (req, res, next) => {
  try {
    const userId = req.user?.userId || req.user?.id;
    const subscription = req.body?.subscription || req.body;
    await savePushSubscription(userId, subscription, req.headers['user-agent'] || '');
    return sendSuccess(res, 'Push subscription saved.', { subscribed: true });
  } catch (err) {
    if (err.message === 'Invalid push subscription payload.') {
      return sendError(res, err.message, 400);
    }
    next(err);
  }
});

// Authenticated: Remove device push subscription
router.post('/unsubscribe', authenticateToken, async (req, res, next) => {
  try {
    const userId = req.user?.userId || req.user?.id;
    const endpoint = req.body?.endpoint;
    await removePushSubscription(userId, endpoint);
    return sendSuccess(res, 'Push subscription removed.', { subscribed: false });
  } catch (err) {
    next(err);
  }
});

// Authenticated: Send a self-test push notification to verify closed-tab delivery
router.post('/test', authenticateToken, async (req, res, next) => {
  try {
    const userId = req.user?.userId || req.user?.id;
    const result = await sendPushToUsers([userId], {
      title: 'TrainX Background Push Active',
      body: 'You will now receive TrainX alerts even when the browser tab is closed.',
      url: '/',
      tag: 'trainx-push-test',
    });
    return sendSuccess(res, 'Test push triggered.', result);
  } catch (err) {
    next(err);
  }
});

export default router;
