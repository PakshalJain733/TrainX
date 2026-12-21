import { Router } from 'express';
import {
  getMyNotifications,
  postNotification,
  markAsRead,
  markAllAsRead,
  deleteMyNotification,
  clearAllMyNotifications,
  getPushPublicKey,
  subscribePush,
  unsubscribePush,
  sendTestPush,
} from '../controllers/notification.controller.js';
import { authenticateToken } from '../middleware/auth.middleware.js';
import { requireFeature } from '../middleware/featureSwitch.middleware.js';

const router = Router();

// All notification endpoints require authenticated user
router.use(authenticateToken);

router.get('/push-public-key', getPushPublicKey);
router.post('/push-subscribe', subscribePush);
router.delete('/push-unsubscribe', unsubscribePush);
router.post('/push-test', sendTestPush);
router.get('/', getMyNotifications);
router.post('/', requireFeature('broadcast'), postNotification);
router.put('/read-all', markAllAsRead);
router.put('/:id/read', markAsRead);
router.delete('/clear-all', clearAllMyNotifications);
router.delete('/:id', deleteMyNotification);

export default router;

