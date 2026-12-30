import { Router } from 'express';
import {
  getAdminData,
  getAdminStats,
  getAdminUsers,
  getAdminPendingUsers,
  approveUserAdmin,
  rejectUserAdmin,
  resendStaffActivationAdmin,
  createUserAdmin,
  bulkCreateUsersAdmin,
  updateUserAdmin,
  deleteUserAdmin,
  getAdminPracticeProblems,
  createAdminPracticeProblem,
  bulkCreateAdminPracticeProblems,
  updateAdminPracticeProblem,
  deleteAdminPracticeProblem,
  generateAIPracticeProblemController,
  getAdminProfile,
  updateAdminProfile,
  getAdminBroadcasts,
  createAdminBroadcast,
  deleteAdminBroadcast,
  getAdminPerformance,
  assignMentorToStudents,
  unassignMentorFromStudents,
  getMentorAssignments,
  getAdminC2CEnrollments,
  getAdminSupportTickets,
  updateAdminSupportTicket,
  escalateSupportTicketToSuperAdmin,
  createAdminSupportTicket,
  handleCareerGatewayInboundSync,
  handleCareerGatewayOutboundSync,
  handleCareerGatewaySyncStatus,
  getAdminStudyPlans,
  getAdminStudyPlanById,
  createAdminStudyPlan,
  updateAdminStudyPlan,
  deleteAdminStudyPlan,
  getAdminPlanItems,
  createAdminPlanItem,
  updateAdminPlanItem,
  deleteAdminPlanItem,
  bulkCreateAdminPlanItems,
} from '../controllers/admin.controller.js';
import {
  getReportFilters,
  getOverallReport,
  getTaskReports,
  getQuizReports,
  getAttendanceReports,
  getCompleteStudentReport,
  getMentorReports,
  getMentorBroadcastPreview,
  broadcastMentorReport,
  getMentorBroadcastHistory,
  deleteMentorBroadcastHistory,
} from '../controllers/adminReports.controller.js';
import {
  getAdminLiveSessions,
  getAdminSessionTargets,
  getAdminSessionById,
  createAdminLiveSession,
  rescheduleAdminSession,
  cancelAdminSession,
  retryCalendarCancelSync,
  retryFailedSessionEmails,
  updateAdminSessionStatus,
} from '../controllers/adminSessions.controller.js';
import { authenticateToken } from '../middleware/auth.middleware.js';
import { authorizeRoles } from '../middleware/role.middleware.js';
import { ROLES } from '../utils/constants.js';
import { getAllCodingSubmissionsAdmin, updateSubmissionFeedbackController } from '../controllers/codingSubmission.controller.js';
import { requireFeature } from '../middleware/featureSwitch.middleware.js';

const router = Router();

// Protect Admin API with authenticateToken & authorizeRoles
router.use(authenticateToken);
router.use(authorizeRoles(ROLES.SUPER_ADMIN, ROLES.COLLEGE_ADMIN));

router.get('/', getAdminData);
router.get('/stats', getAdminStats);
router.get('/users', getAdminUsers);
router.get('/pending-users', requireFeature('adminApproveUsers'), getAdminPendingUsers);
router.patch('/users/:id/approve', requireFeature('adminApproveUsers'), approveUserAdmin);
router.patch('/users/:id/reject', requireFeature('adminApproveUsers'), rejectUserAdmin);
router.post('/users/:id/resend-activation', resendStaffActivationAdmin);
router.post('/users', createUserAdmin);
router.post('/users/bulk-upload', bulkCreateUsersAdmin);
router.put('/users/:id', updateUserAdmin);
router.delete('/users/:id', deleteUserAdmin);

// Admin Profile
router.get('/profile', getAdminProfile);
router.put('/profile', updateAdminProfile);

// Coding Tasks / Practice Hub
router.use('/practice-problems', requireFeature('adminPracticeProblems'));
router.get('/practice-problems/study-plans', getAdminStudyPlans);
router.get('/practice-problems/study-plans/:id', getAdminStudyPlanById);
router.post('/practice-problems/study-plans', createAdminStudyPlan);
router.put('/practice-problems/study-plans/:id', updateAdminStudyPlan);
router.delete('/practice-problems/study-plans/:id', deleteAdminStudyPlan);
router.get('/practice-problems/study-plans/:planId/items', getAdminPlanItems);
router.post('/practice-problems/study-plans/:planId/items/bulk', bulkCreateAdminPlanItems);
router.post('/practice-problems/study-plans/:planId/items', createAdminPlanItem);
router.put('/practice-problems/study-plans/:planId/items/:itemId', updateAdminPlanItem);
router.delete('/practice-problems/study-plans/:planId/items/:itemId', deleteAdminPlanItem);
router.get('/practice-problems', getAdminPracticeProblems);
router.post('/practice-problems/bulk', bulkCreateAdminPracticeProblems);
router.post('/practice-problems', createAdminPracticeProblem);
router.put('/practice-problems/:id', updateAdminPracticeProblem);
router.post('/practice-problems/generate-ai', generateAIPracticeProblemController);
router.delete('/practice-problems/:id', deleteAdminPracticeProblem);
router.get('/practice-problems/submissions', getAllCodingSubmissionsAdmin);
router.patch('/practice-problems/submissions/:id/feedback', updateSubmissionFeedbackController);
router.post('/practice-problems/submissions/:id/feedback', updateSubmissionFeedbackController);

// Broadcast Notifications Center
router.get('/broadcast', authorizeRoles(ROLES.SUPER_ADMIN, ROLES.COLLEGE_ADMIN, ROLES.COORDINATOR, ROLES.MENTOR), getAdminBroadcasts);
router.post('/broadcast', createAdminBroadcast);
router.delete('/broadcast/:id', deleteAdminBroadcast);

// Performance Analysis
router.get('/performance', getAdminPerformance);

// Faculty Mentor Assignment Routes
router.post('/assign-mentor', assignMentorToStudents);
router.get('/assign-mentor', getMentorAssignments);
router.delete('/assign-mentor', unassignMentorFromStudents);
router.post('/unassign-mentor', unassignMentorFromStudents);

// C2C 2029 Training Enrollments
router.get('/c2c/enrollments', getAdminC2CEnrollments);

// Support Ticket Management & Escalation
router.get('/support/tickets', getAdminSupportTickets);
router.post('/support/tickets', createAdminSupportTicket);
router.put('/support/tickets/:id', updateAdminSupportTicket);
router.post('/support/tickets/:id/escalate', escalateSupportTicketToSuperAdmin);


// Career Gateway Data Bridge Routes
router.post('/career-gateway/sync-inbound', requireFeature('adminCareerGatewaySync'), handleCareerGatewayInboundSync);
router.post('/career-gateway/sync-outbound', requireFeature('adminCareerGatewaySync'), handleCareerGatewayOutboundSync);
router.get('/career-gateway/sync-status', requireFeature('adminCareerGatewaySync'), handleCareerGatewaySyncStatus);

// Centralized Reports Module
router.get('/reports/filters', getReportFilters);
router.get('/reports/overall', getOverallReport);
router.get('/reports/tasks', getTaskReports);
router.get('/reports/quizzes', getQuizReports);
router.get('/reports/attendance', getAttendanceReports);
router.get('/reports/mentors', getMentorReports);
router.get('/reports/mentors/broadcast-preview', getMentorBroadcastPreview);
router.post('/reports/mentors/broadcast', broadcastMentorReport);
router.get('/reports/mentors/broadcast-history', getMentorBroadcastHistory);
router.delete('/reports/mentors/broadcast-history/:id', deleteMentorBroadcastHistory);
router.get('/reports/student/:studentId', getCompleteStudentReport);

// Online Sessions & Google Calendar / Meet Integration
router.get('/live-sessions', getAdminLiveSessions);
router.get('/live-sessions/targets', getAdminSessionTargets);
router.get('/live-sessions/:id', getAdminSessionById);
router.post('/live-sessions', createAdminLiveSession);
router.put('/live-sessions/:id/reschedule', rescheduleAdminSession);
router.post('/live-sessions/:id/cancel', cancelAdminSession);
router.post('/live-sessions/:id/retry-calendar-cancel', retryCalendarCancelSync);
router.post('/live-sessions/:id/retry-emails', retryFailedSessionEmails);
router.post('/live-sessions/:id/resend-emails', retryFailedSessionEmails);
router.patch('/live-sessions/:id/status', updateAdminSessionStatus);
router.delete('/live-sessions/:id', cancelAdminSession);

export default router;
