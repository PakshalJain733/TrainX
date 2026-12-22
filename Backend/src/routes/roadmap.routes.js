import { Router } from 'express';
import {
  getRoadmapData,
  getAllRoadmaps,
  generateRoadmap,
  updateMilestone,
  saveRoadmapProgressController,
  generateTopicQuiz,
  generateMilestonePractice,
  generateMilestoneTheory,
  getMilestoneVideo,
  getRoadmapLockStatus,
  recordRoadmapXpController,
} from '../controllers/roadmap.controller.js';
import { authenticateToken } from '../middleware/auth.middleware.js';
import { requireFeature } from '../middleware/featureSwitch.middleware.js';

const router = Router();

// Protect all roadmap routes (including AI theory, practice, quiz, and video helpers)
router.use(authenticateToken);
router.use(requireFeature('aiRoadmaps'));

// Educational learning endpoints (YouTube Video, AI Theory, Practice Challenge & Quiz)
router.get('/video', getMilestoneVideo);
router.post('/theory/generate', generateMilestoneTheory);
router.post('/practice/generate', generateMilestonePractice);
router.post('/quiz/generate', generateTopicQuiz);

// Rate limiting & lock status check (7-day generation cooldown)
router.get('/lock-status', getRoadmapLockStatus);
router.get('/rate-limit', getRoadmapLockStatus);

// Retrieve student active roadmap
router.get('/', getRoadmapData);
router.get('/all', getAllRoadmaps);
router.get('/my', getRoadmapData);
router.get('/my-roadmap', getRoadmapData);
router.get('/student/:id', getRoadmapData);

// AI Roadmap Generation
router.post('/generate', generateRoadmap);
router.post('/student/:id/generate', generateRoadmap);

// Milestone Item Status & Full Roadmap Progress Updates
router.patch('/items/:itemId', updateMilestone);
router.put('/:id/progress', saveRoadmapProgressController);
router.post('/progress', saveRoadmapProgressController);
router.post('/xp', recordRoadmapXpController);

export default router;
