
---

## TrainX-Specific Security Checks (15 Checks)

[TX-1] Five role permissions enforced: PASS
Evidence: Backend/src/middleware/role.middleware.js + authorizeRoles across admin, superadmin, mentor, coordinator, codingSubmission routes · Confirmed

[TX-2] Multi-college data isolation: FAIL
Severity: High
Evidence: Backend/src/controllers/codingSubmission.controller.js:77-121 (getCodingSubmissionById & getStudentCodingSubmissions block students from other students, but staffOrAdmin does not verify college_id match); Backend/src/controllers/assessment.controller.js:119-148,541-642 (getAssessmentById & getAssessmentResults do not filter by college_id for non-superadmin staff) · Confirmed
Risk: A College Admin, Mentor, or Coordinator from College A can read coding submissions or assessment results belonging to College B by changing :id or :studentId.
Fix: Enforce req.user.college_id === target.college_id for all non-super_admin roles in codingSubmission and assessment controllers.

[TX-3] Department & batch access restrictions: PASS (spot-checked) / CAN'T VERIFY all endpoints
Evidence: Backend/src/controllers/retake.controller.js:96-143, Backend/src/controllers/batch.controller.js · Confirmed

[TX-4] Mentor assignment restrictions: PASS (spot-checked)
Evidence: Backend/src/controllers/assessment.controller.js:144-148 (canStudentAccessMentorItem) · Confirmed

[TX-5] Attendance record protection: PASS
Evidence: Backend/src/routes/attendance.routes.js (QR session, roster, history, settings restricted via authorizeRoles) · Confirmed

[TX-6] Assessment result integrity: PASS (server-side scoring) / FAIL (cross-college read in TX-2)
Evidence: Backend/src/controllers/assessment.controller.js:541-646 · Confirmed

[TX-7] Coding submission ownership: PASS (students) / FAIL (cross-college staff in TX-2)
Evidence: Backend/src/controllers/codingSubmission.controller.js:87-89,110-112 · Confirmed

[TX-8] Hidden test case protection: PASS
Evidence: Verified GET /api/v1/batches/24/tasks returns hasRef=false, hiddenCasesReturned=0 · Confirmed

[TX-9] Bulk student upload security: PASS (college_id isolated)
Evidence: Backend/src/controllers/admin.controller.js:1089-1097 enforces req.user.college_id for non-super_admin · Confirmed

[TX-10] Administrative action authorization: PASS
Evidence: Backend/src/routes/admin.routes.js, superadmin.routes.js, secureCode.routes.js · Confirmed

[TX-11] AI access restrictions: PASS (auth) / FAIL (high rate limit in 8.1)
Evidence: Backend/src/app.js:128-147,273-275 · Confirmed

[TX-12] Student profile modification restrictions: PASS
Evidence: Backend/src/controllers/student.controller.js:212-220 & auth.controller.js:279-288 use strict field allowlists · Confirmed

[TX-13] API endpoint authorization: PASS
Evidence: All 30 route files in Backend/src/routes/ audited · Confirmed

[TX-14] Sensitive info not exposed in API responses: FAIL
Severity: Medium
Evidence: Backend/src/controllers/auth.controller.js:315-336 (unauthenticated GET /auth/registration-status leaks email registration existence, user name, role, approval status) and Backend/src/controllers/auth.controller.js:365 (requestSecureCode error leaks registered college contact_email) · Confirmed
Risk: Unauthenticated attackers can enumerate registered accounts, names, roles, and college admin emails.
Fix: Require auth or return generic status without PII/role on /registration-status, and remove raw registeredEmail from the 403 error in requestSecureCode.

[TX-15] Privilege escalation via request payloads: PASS
Evidence: auth.controller.js:279-288 and student.controller.js:212-220 strip role, is_approved, college_id · Confirmed
