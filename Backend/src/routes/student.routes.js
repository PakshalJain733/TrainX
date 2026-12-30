import { Router } from 'express';
import {
  getStudentData,
  getStudentProfile,
  updateStudentProfile,
  getStudentDashboard,
  getStudentPracticeProblems,
  getStudentPracticeProblemById,
  getStudentPlanItems,
  saveStudentPlanItemProgress,
  getStudentAttendance,
  applyStudentLeave,
  getStudentNotifications,
  getStudentMaterials,
  getStudentPerformance,
  getStudentTrainingEnrollment,
  getSupportTickets,
  createSupportTicket,
  getStudentWeeklyReports,
} from '../controllers/student.controller.js';
import { getRoadmapData, generateRoadmap } from '../controllers/roadmap.controller.js';
import { getMyBatches } from '../controllers/batch.controller.js';
import { authenticateToken } from '../middleware/auth.middleware.js';
import { requireFeature } from '../middleware/featureSwitch.middleware.js';
import { upload } from '../utils/s3Upload.js';

const router = Router();

// Protect student routes
router.use(authenticateToken);

router.get('/', (req, res, next) => {
  if (req.baseUrl && req.baseUrl.includes('practice-problems')) {
    return requireFeature('practiceCoding')(req, res, () => getStudentPracticeProblems(req, res, next));
  }
  return getStudentData(req, res, next);
});
router.get('/me', getStudentProfile);
router.patch('/me', updateStudentProfile);
router.get('/profile', getStudentProfile);
router.patch('/profile', updateStudentProfile);
router.get('/dashboard', getStudentDashboard);
router.get('/batches', getMyBatches);

// Practice Problems, Materials & Attendance
router.get('/practice-problems', requireFeature('practiceCoding'), getStudentPracticeProblems);
router.get('/practice-problems/study-plans/:planId/items', requireFeature('practiceCoding'), getStudentPlanItems);
router.post('/practice-problems/study-plans/:planId/items/:itemId/progress', requireFeature('practiceCoding'), saveStudentPlanItemProgress);
router.get('/practice-problems/:id', requireFeature('practiceCoding'), getStudentPracticeProblemById);
router.get('/materials', getStudentMaterials);
router.get('/attendance', getStudentAttendance);

router.post('/attendance/leave', upload.single('attachmentFile'), applyStudentLeave);
router.get('/notifications', getStudentNotifications);
router.get('/performance', getStudentPerformance);
router.get('/training-enrollment', getStudentTrainingEnrollment);
router.get('/weekly-reports', getStudentWeeklyReports);
router.get('/support/tickets', getSupportTickets);
router.post('/support/tickets', createSupportTicket);

// Section 11 Roadmap Endpoints
router.get('/:id/roadmap', getRoadmapData);
router.post('/:id/roadmap/generate', generateRoadmap);
router.post('/:id/roadmap/update', generateRoadmap);

export default router;
