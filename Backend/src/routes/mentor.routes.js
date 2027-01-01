import { Router } from 'express';
import {
  getMentorOverview,
  getMentorBatches,
  getMentorBatchDetails,
  saveMentorSubmissionFeedback,
  getMentorLeaderboard,
  getMentorDefaulters,
  submitMentorDefaulterRequest,
  getMentorStudentsPerformance,
  getMentorWeeklyReports,
  submitMentorWeeklyReport,
  getMentorDirectory,
  getMentorAssignments,
  createMentorAssignment,
  deleteMentorAssignment,
  getMentorProfile,
  getMentorAttendanceBatches,
  saveMentorAttendance,
  saveMentorAbsentReasons,
  getLiveSessions,
  createLiveSession,
  deleteLiveSession,
  getStudyMaterials,
  createStudyMaterial,
  deleteStudyMaterial,
  getMentorNotifications,
  getMentorMenteeInterviews,
  getMentorSupportTickets,
  createMentorSupportTicket,
  updateMentorSupportTicket,
  escalateMentorSupportTicket,
  updateMentorProfile,
  getMentorBroadcasts,
  createMentorBroadcast,
  deleteMentorBroadcast,
} from '../controllers/mentor.controller.js';
import {
  getAdminPracticeProblems,
  createAdminPracticeProblem,
  bulkCreateAdminPracticeProblems,
  updateAdminPracticeProblem,
  deleteAdminPracticeProblem,
  generateAIPracticeProblemController,
  deleteAdminBroadcast,
  getAdminStudyPlans,
  getAdminStudyPlanById,
  createAdminStudyPlan,
  updateAdminStudyPlan,
  deleteAdminStudyPlan,
  getAdminPlanItems,
  bulkCreateAdminPlanItems,
  createAdminPlanItem,
  updateAdminPlanItem,
  deleteAdminPlanItem,
} from '../controllers/admin.controller.js';
import {
  getAllCodingSubmissionsAdmin,
  updateSubmissionFeedbackController,
} from '../controllers/codingSubmission.controller.js';
import { authenticateToken } from '../middleware/auth.middleware.js';
import { authorizeRoles } from '../middleware/role.middleware.js';
import { requireFeature } from '../middleware/featureSwitch.middleware.js';
import { ROLES } from '../utils/constants.js';
import { upload } from '../utils/s3Upload.js';
import { createCoordinatorBroadcast } from '../controllers/coordinator.controller.js';
const router = Router();

router.use(authenticateToken);

// Mentor-scoped data: students, batches and analytics are always resolved from
const mentorOnly = authorizeRoles(ROLES.MENTOR, ROLES.SUPER_ADMIN);

router.get('/overview', mentorOnly, getMentorOverview);
router.get('/stats', mentorOnly, getMentorOverview);
router.get('/batches', mentorOnly, getMentorBatches);
router.get('/batches/:batchId/details', mentorOnly, getMentorBatchDetails);
router.post('/submissions/:submissionId/feedback', mentorOnly, saveMentorSubmissionFeedback);
router.get('/leaderboard', mentorOnly, getMentorLeaderboard);
router.get('/defaulters', mentorOnly, getMentorDefaulters);
router.post('/defaulters/request', mentorOnly, submitMentorDefaulterRequest);
router.get('/students', mentorOnly, getMentorStudentsPerformance);
router.get('/students/performance', mentorOnly, getMentorStudentsPerformance);
router.get('/weekly-reports', mentorOnly, getMentorWeeklyReports);
router.post('/weekly-reports', mentorOnly, submitMentorWeeklyReport);
router.get('/mentors-list', mentorOnly, getMentorDirectory);
router.get('/interviews', mentorOnly, getMentorMenteeInterviews);
router.get('/profile', mentorOnly, getMentorProfile);
router.put('/profile', mentorOnly, updateMentorProfile);
router.patch('/profile', mentorOnly, updateMentorProfile);

// Mentor Coding Practice Problems Management (just like Admin)
router.use('/practice-problems', requireFeature('mentorCodingPractice'));
router.get('/practice-problems/study-plans', mentorOnly, getAdminStudyPlans);
router.get('/practice-problems/study-plans/:id', mentorOnly, getAdminStudyPlanById);
router.post('/practice-problems/study-plans', mentorOnly, createAdminStudyPlan);
router.put('/practice-problems/study-plans/:id', mentorOnly, updateAdminStudyPlan);
router.delete('/practice-problems/study-plans/:id', mentorOnly, deleteAdminStudyPlan);
router.get('/practice-problems/study-plans/:planId/items', mentorOnly, getAdminPlanItems);
router.post('/practice-problems/study-plans/:planId/items/bulk', mentorOnly, bulkCreateAdminPlanItems);
router.post('/practice-problems/study-plans/:planId/items', mentorOnly, createAdminPlanItem);
router.put('/practice-problems/study-plans/:planId/items/:itemId', mentorOnly, updateAdminPlanItem);
router.delete('/practice-problems/study-plans/:planId/items/:itemId', mentorOnly, deleteAdminPlanItem);
router.get('/practice-problems', mentorOnly, getAdminPracticeProblems);
router.post('/practice-problems/bulk', mentorOnly, bulkCreateAdminPracticeProblems);
router.post('/practice-problems', mentorOnly, createAdminPracticeProblem);
router.put('/practice-problems/:id', mentorOnly, updateAdminPracticeProblem);
router.delete('/practice-problems/:id', mentorOnly, deleteAdminPracticeProblem);
router.post('/practice-problems/generate-ai', mentorOnly, generateAIPracticeProblemController);
router.get('/practice-problems/submissions', mentorOnly, getAllCodingSubmissionsAdmin);
router.patch('/practice-problems/submissions/:id/feedback', mentorOnly, updateSubmissionFeedbackController);
router.post('/practice-problems/submissions/:id/feedback', mentorOnly, updateSubmissionFeedbackController);

router.get('/assignments', mentorOnly, getMentorAssignments);
router.post('/assignments', mentorOnly, createMentorAssignment);
router.delete('/assignments/:id', mentorOnly, deleteMentorAssignment);

router.get('/attendance/batches', mentorOnly, getMentorAttendanceBatches);
router.post('/attendance/save', mentorOnly, saveMentorAttendance);
router.post('/attendance/reasons', mentorOnly, saveMentorAbsentReasons);

// Live sessions are owned by the mentor who created them; assigned students can read.
const liveSessionsAccess = authorizeRoles(ROLES.MENTOR, ROLES.SUPER_ADMIN, ROLES.STUDENT);
router.get('/live-sessions', liveSessionsAccess, getLiveSessions);
router.post('/live-sessions', mentorOnly, createLiveSession);
router.delete('/live-sessions/:id', mentorOnly, deleteLiveSession);

// Study materials are shared library content consumed by the mentor workspace,
// the college admin learning-content page and the student learning page.
const materialsAccess = authorizeRoles(ROLES.MENTOR, ROLES.COLLEGE_ADMIN, ROLES.SUPER_ADMIN, ROLES.STUDENT);
const materialsWrite = authorizeRoles(ROLES.MENTOR, ROLES.COLLEGE_ADMIN, ROLES.SUPER_ADMIN);

router.get('/materials', materialsAccess, getStudyMaterials);
router.get('/study-materials', materialsAccess, getStudyMaterials);
router.post('/materials', materialsWrite, upload.single('file'), createStudyMaterial);
router.post('/study-materials', materialsWrite, upload.single('file'), createStudyMaterial);
router.delete('/materials/:id', materialsWrite, deleteStudyMaterial);
router.delete('/study-materials/:id', materialsWrite, deleteStudyMaterial);

router.get('/notifications', mentorOnly, getMentorNotifications);
// Broadcasts strictly scoped to this mentor's assigned mentees
router.get('/broadcast', mentorOnly, getMentorBroadcasts);
router.post('/broadcast', mentorOnly, createMentorBroadcast);
router.delete('/broadcast/:id', mentorOnly, deleteMentorBroadcast);

// Mentor Support Tickets & Escalation to College Admin
const supportTicketsAccess = authorizeRoles(ROLES.MENTOR, ROLES.COLLEGE_ADMIN, ROLES.SUPER_ADMIN, ROLES.COORDINATOR);
router.get('/support/tickets', supportTicketsAccess, getMentorSupportTickets);
router.post('/support/tickets', supportTicketsAccess, createMentorSupportTicket);
router.put('/support/tickets/:id', supportTicketsAccess, updateMentorSupportTicket);
router.post('/support/tickets/:id/escalate', supportTicketsAccess, escalateMentorSupportTicket);

export default router;
