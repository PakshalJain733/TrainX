# TrainX — Complete Application Inventory

> **Status:** Discovery Complete (Phases 1, 2 & 3 Static Inventory)  
> **Mode:** Read-only discovery — zero source code modified  
> **Date:** 2026-12-23  
> **Workspace:** `c:\Users\paksh\Desktop\Training Portal`

---

## 1. High-Level Architecture & Metrics

| Layer | Technology / Details | Inventory Count |
| :--- | :--- | :--- |
| **Frontend** | React 19, Vite 6, React Router 7, Recharts, Monaco Editor, ExcelJS, jsPDF, jsQR, QRCode, Socket.IO Client | **105** page JSX files (89,005 lines), **136** `<Route>` entries in `Frontend/src/App.jsx` |
| **Backend** | Node.js (ESM), Express 4, MySQL2, JWT, Helmet, Compression, Express Rate Limit, Socket.IO, AWS S3, Nodemailer, Google APIs | **31** route files (**394** HTTP endpoints), **30** controllers, **20** models, **27** services, **6** AI modules, **2** sockets |
| **Database** | MySQL (`Backend/src/config/trainx_complete_schema.sql`) | **90** `CREATE TABLE` definitions, **10** migrations in `Backend/src/migrations/` |
| **Integrations** | Career Gateway M2M bridge (`Backend/src/modules/integrations/careerGateway/`), Google OAuth / Meet | **1** scheduler, **7** CG services, **3** CG controllers, **2** CG middleware |
| **Tests** | Node Test Runner (`Backend/tests/*.test.mjs`), Playwright (devDep in Frontend), ESLint, Load-testing scripts | **11** backend test files, **8** k6/load test scripts |
| **Interactive Surface (Static Count)** | Across all 105 page JSX files | **1,224** buttons/submit controls, **568** inputs/selects/textareas, **78** forms, **84** tables, **1,060** modal/overlay refs |

### Key Structural Files
- **Frontend Entry:** `Frontend/src/main.jsx`, `Frontend/src/App.jsx` (340 lines)
- **Frontend API Layer:** `Frontend/src/utils/api.js`, `Frontend/src/services/api.js`, `Frontend/src/utils/sharedStore.js`
- **Frontend Auth & Maintenance Guards:** `Frontend/src/components/Common/ProtectedRoute.jsx`, `MaintenanceGuard.jsx`, `SystemMaintenanceContext.jsx`, `ForcePasswordChangeModal.jsx`
- **Frontend Styling:** `Frontend/src/index.css`, `Frontend/src/styles/mobile-foundation.css`, `Frontend/src/components/ui/ui.css`, per-page CSS under `pages/<Role>/Styles/`
- **Backend Entry:** `Backend/src/app.js` (316 lines)
- **Backend Auth & RBAC:** `Backend/src/middleware/auth.middleware.js`, `role.middleware.js`, `featureSwitch.middleware.js`, `validation.middleware.js`, `error.middleware.js`
- **Backend Real-Time:** `Backend/src/socket/code.socket.js`, `Backend/src/socket/interview.socket.js`

---

## 2. Shared Frontend Components & Utilities

### Common Components (`Frontend/src/components/Common/`)
- `DesktopNotificationListener.jsx` / `DesktopNotificationToggle.jsx`
- `ErrorBoundary.jsx`
- `ForcePasswordChangeModal.jsx`
- `GlobalHeaderSearch.jsx`
- `GlobalTooltipManager.jsx`
- `GrantRetakeModal.jsx`
- `MaintenanceGuard.jsx`
- `MeetingReminderBanner.jsx`
- `MobileDrawerFooter.jsx`
- `ProtectedRoute.jsx`
- `RouteLoadingFallback.jsx`
- `SidebarNavGroups.jsx`

### UI Kit (`Frontend/src/components/ui/`)
- `AppTooltip`, `Avatar`, `Badge`, `BatchSchedulePicker`, `BroadcastToast`, `Button`, `Card`, `ChangePasswordModal`, `CustomSelect`, `EmptyState`, `Form`, `FullNotificationModal`, `LeetCodeProblemConfig`, `MonacoCodeEditor`, `NotificationDetailModal`, `NotificationDropdown`, `Progress`, `SectionHeader`, `Tabs`, `TestCasesActionBar`

### Utilities (`Frontend/src/utils/`)
- `api.js`, `attendanceSheetExporter.js`, `authRole.js`, `batchReportExporter.js`, `batchScheduleUtils.js`, `browserNotification.js`, `collegeValidation.js`, `dateTime.js`, `departmentHelper.js`, `downloadPdfGuide.js`, `leetcodeHelpers.js`, `reportExporter.js`, `sharedStore.js`, `testCaseActions.js`

### Unreferenced / Legacy Page Files Check
| File | Status |
| :--- | :--- |
| `pages/Admin/Components/AD_C2CEnrollments.jsx` | Used — imported by `AD_Trainings.jsx` |
| `pages/Coordinator/Components/CO_Assessments.jsx` | Used — imported by `CO_QuizzesAndCodes.jsx` |
| `pages/Coordinator/Components/CO_CodingPractice.jsx` | Used — imported by `CO_QuizzesAndCodes.jsx` |
| `pages/Mentor/Components/MN_Notifications.jsx` | **Unused / Legacy** — `/mentor/notifications` renders shared `ST_Notifications.jsx` |

---

## 3. Complete Frontend Route & Role Inventory (6 Roles + Public)

> Note: Source code contains **6 role workspaces** (5 requested roles + bonus `Trainer` role). All statuses start as `NOT TESTED` until verified live in subsequent milestone runs.

### 3.1 Public & Authentication Routes (5 routes)
| Route | Component | Maintenance Guard | Btns | Inputs | Forms | Tables | Modals | Audit Status |
| :--- | :--- | :--- | ---: | ---: | ---: | ---: | ---: | :--- |
| `/` | `authentication/login.jsx` | `loginWithPassword` | 24 | 10 | 6 | 0 | 0 | NOT TESTED |
| `/register` | `authentication/register.jsx` | `userRegistration` | 13 | 14 | 2 | 0 | 8 | NOT TESTED |
| `/setup-institution` | `authentication/SetupInstitution.jsx` | None | 5 | 5 | 1 | 0 | 0 | NOT TESTED |
| `/activate-account` | `authentication/ActivateAccount.jsx` | None | 5 | 5 | 1 | 0 | 0 | NOT TESTED |
| `/trainings/register` | `Student/Components/TrainingRegistrationPage.jsx` | `trainingRegistration` | 2 | 12 | 1 | 0 | 0 | NOT TESTED |

### 3.2 Super Admin (`/super-admin` — `SA_Layout.jsx` / `SA_Sidebar.jsx`)
| Route | Component | Sidebar? | Maintenance Key | Btns | Inputs | Forms | Tables | Modals | Status |
| :--- | :--- | :--- | :--- | ---: | ---: | ---: | ---: | ---: | :--- |
| `/super-admin` (index) | `SA_Overview.jsx` | Yes | `superAdminOverview` | 1 | 0 | 0 | 1 | 0 | NOT TESTED |
| `/super-admin/colleges`, `/:collegeId` | `SA_Colleges.jsx` | Yes | `superAdminColleges` | 20 | 17 | 2 | 1 | 65 | NOT TESTED |
| `/super-admin/approve-users` | `SA_ApproveUsers.jsx` | Yes | `superAdminApproveUsers` | 13 | 1 | 0 | 1 | 30 | NOT TESTED |
| `/super-admin/users` (aliases: `verification`, `coordinators`, `mentors`, `students`) | `SA_ManageUsers.jsx` | Yes | `superAdminUsers` | 37 | 17 | 4 | 5 | 33 | NOT TESTED |
| `/super-admin/maintenance` | `SA_MaintenanceControls.jsx` | Yes | `superAdminFeatureSwitches` | 17 | 3 | 0 | 1 | 10 | NOT TESTED |
| `/super-admin/health` | `SA_SystemHealth.jsx` | Yes | `superAdminSystemHealth` | 7 | 2 | 0 | 3 | 0 | NOT TESTED |
| `/super-admin/tickets` (alias: `support`) | `SA_Tickets.jsx` | Yes (Footer) | `superAdminTickets` | 6 | 2 | 0 | 0 | 3 | NOT TESTED |
| `/super-admin/batches` | `SA_Batches.jsx` | No | `superAdminBatches` | 24 | 9 | 2 | 1 | 9 | NOT TESTED |
| `/super-admin/leaderboard` | `AD_Leaderboard.jsx` | No | `adminLeaderboard` | 7 | 1 | 0 | 0 | 0 | NOT TESTED |
| `/super-admin/attendance`, `coding-practice`, `ai-roadmaps`, `ai-interviews` | `SA_Performance.jsx` | No | `superAdminPerformance` | 3 | 2 | 0 | 2 | 0 | NOT TESTED |
| `/super-admin/notifications` | `ST_Notifications.jsx` | Header | `superAdminBroadcast` | 5 | 1 | 0 | 0 | 9 | NOT TESTED |
| `/super-admin/weekly-reports` | `AD_WeeklyReports.jsx` | No | `adminWeeklyReports` | 6 | 2 | 0 | 1 | 4 | NOT TESTED |
| `/super-admin/reports` | `AD_Reports.jsx` | No | `adminReports` | 16 | 8 | 0 | 3 | 1 | NOT TESTED |
| `/super-admin/profile` | `SA_Profile.jsx` | Header/Drawer | `superAdminProfile` | 5 | 9 | 1 | 0 | 4 | NOT TESTED |
| Redirects: `/superadmin`, `/superadmin/*`, `/super_admin`, `/super_admin/*` | `Navigate` → `/super-admin` | — | — | — | — | — | — | — | NOT TESTED |

### 3.3 College Admin (`/admin` — `AD_Layout.jsx` / `AD_Sidebar.jsx`)
| Route | Component | Sidebar? | Maintenance Key | Btns | Inputs | Forms | Tables | Modals | Status |
| :--- | :--- | :--- | :--- | ---: | ---: | ---: | ---: | ---: | :--- |
| `/admin` (index) | `AD_Overview.jsx` | Yes | `adminDashboard` | 1 | 0 | 0 | 0 | 0 | NOT TESTED |
| `/admin/approve-users` | `AD_ApproveUsers.jsx` | Yes | `adminApproveUsers` | 22 | 1 | 0 | 1 | 49 | NOT TESTED |
| `/admin/users` | `AD_Users.jsx` | Yes | `manageUsers` | 70 | 21 | 5 | 4 | 44 | NOT TESTED |
| `/admin/departments` | `AD_Departments.jsx` | Yes | `adminDepartments` | 21 | 10 | 2 | 0 | 8 | NOT TESTED |
| `/admin/batches` | `AD_Batches.jsx` | Yes | `adminBatches` | 67 | 35 | 4 | 2 | 45 | NOT TESTED |
| `/admin/trainings` (alias: `c2c`) | `AD_Trainings.jsx` (+ `AD_C2CEnrollments`) | Yes | `adminC2CEnrollments` | 30 | 27 | 3 | 3 | 17 | NOT TESTED |
| `/admin/learning` | `AD_LearningContent.jsx` | Yes | `adminLearningContent` | 16 | 5 | 1 | 0 | 11 | NOT TESTED |
| `/admin/practice` (alias: `coding-practice`) | `AD_PracticeProblems.jsx` | Yes | `adminPracticeProblems` | 45 | 24 | 2 | 3 | 40 | NOT TESTED |
| `/admin/quiz` | `AD_Quizzes.jsx` | Yes | `adminQuizzes` | 47 | 17 | 2 | 1 | 24 | NOT TESTED |
| `/admin/attendance` | `AD_Attendance.jsx` | Yes | `adminAttendance` | 24 | 8 | 0 | 4 | 13 | NOT TESTED |
| `/admin/progress` | `AD_Progress.jsx` | Yes | `adminProgress` | 0 | 2 | 0 | 1 | 0 | NOT TESTED |
| `/admin/leaderboard` | `AD_Leaderboard.jsx` | Yes | `adminLeaderboard` | 7 | 1 | 0 | 0 | 0 | NOT TESTED |
| `/admin/weekly-reports` | `AD_WeeklyReports.jsx` | Yes | `adminWeeklyReports` | 6 | 2 | 0 | 1 | 4 | NOT TESTED |
| `/admin/reports` | `AD_Reports.jsx` | Yes | `adminReports` | 16 | 8 | 0 | 3 | 1 | NOT TESTED |
| `/admin/defaulters` | `MN_Defaulters.jsx` | Yes | `defaulters` | 0 | 2 | 0 | 1 | 0 | NOT TESTED |
| `/admin/career-gateway` | `AD_CareerGatewaySync.jsx` | Yes | `adminCareerGatewaySync` | 15 | 1 | 1 | 1 | 8 | NOT TESTED |
| `/admin/broadcast` | `AD_Broadcast.jsx` | Yes (Footer) | `adminBroadcast` | 3 | 3 | 1 | 0 | 0 | NOT TESTED |
| `/admin/help` | `AD_Help.jsx` | Yes (Footer) | `adminHelp` | 20 | 7 | 2 | 0 | 10 | NOT TESTED |
| `/admin/notifications` | `ST_Notifications.jsx` | Header | `adminBroadcast` | 5 | 1 | 0 | 0 | 9 | NOT TESTED |
| `/admin/profile` | `AD_Profile.jsx` | Header/Drawer | `adminProfile` | 5 | 9 | 1 | 0 | 4 | NOT TESTED |

### 3.4 Coordinator (`/coordinator` — `CO_Layout.jsx` / `CO_Sidebar.jsx`)
| Route | Component | Sidebar? | Maintenance Key | Btns | Inputs | Forms | Tables | Modals | Status |
| :--- | :--- | :--- | :--- | ---: | ---: | ---: | ---: | ---: | :--- |
| `/coordinator` (index) | `CO_Overview.jsx` | Yes | `coordinatorDashboard` | 3 | 1 | 0 | 0 | 0 | NOT TESTED |
| `/coordinator/batches` | `CO_Batches.jsx` | Yes | `coordinatorBatches` | 5 | 6 | 1 | 1 | 13 | NOT TESTED |
| `/coordinator/students` | `CO_Students.jsx` | Yes | `coordinatorStudents` | 7 | 3 | 0 | 1 | 0 | NOT TESTED |
| `/coordinator/mentors` | `CO_Mentors.jsx` | Yes | `coordinatorMentors` | 11 | 8 | 2 | 1 | 21 | NOT TESTED |
| `/coordinator/attendance` | `CO_Attendance.jsx` | Yes | `coordinatorAttendance` | 6 | 6 | 0 | 2 | 3 | NOT TESTED |
| `/coordinator/performances` (alias: `coding-performance`) | `CO_Performances.jsx` | Yes | `coordinatorPerformances` | 9 | 8 | 0 | 3 | 4 | NOT TESTED |
| `/coordinator/leaderboard` | `CO_Leaderboard.jsx` | Yes | `coordinatorLeaderboard` | 0 | 0 | 0 | 1 | 0 | NOT TESTED |
| `/coordinator/improvement` | `CO_StudentsNeedImprovement.jsx` | Yes | `coordinatorStudentsNeedImprovement` | 9 | 6 | 1 | 1 | 8 | NOT TESTED |
| `/coordinator/requests` | `CO_Requests.jsx` | Yes | `coordinatorRequests` | 7 | 10 | 1 | 0 | 8 | NOT TESTED |
| `/coordinator/broadcast` | `CO_Broadcast.jsx` | Yes (Footer) | `coordinatorBroadcast` | 4 | 2 | 1 | 0 | 5 | NOT TESTED |
| `/coordinator/help` (alias: `support`) | `CO_Help.jsx` | Yes (Footer) | `coordinatorHelp` | 6 | 0 | 0 | 0 | 3 | NOT TESTED |
| `/coordinator/quizzes-and-codes`, `practice`, `assessments` | `CO_QuizzesAndCodes.jsx` (+ `CO_Assessments`, `CO_CodingPractice`) | No | `academicQuizzes` / `practiceCoding` | 52 | 36 | 4 | 3 | 27 | NOT TESTED |
| `/coordinator/interviews` | `CO_Performances.InterviewPerformance` | No | `coordinatorInterviewPerformance` | — | — | — | — | — | NOT TESTED |
| `/coordinator/placement` | `CO_Placement.jsx` | No | `coordinatorPlacement` | 0 | 0 | 0 | 0 | 0 | NOT TESTED |
| `/coordinator/weekly-reports` | `AD_WeeklyReports.jsx` | No | `mentorWeeklyReports` | 6 | 2 | 0 | 1 | 4 | NOT TESTED |
| `/coordinator/notifications` | `ST_Notifications.jsx` | Header | `coordinatorNotifications` | 5 | 1 | 0 | 0 | 9 | NOT TESTED |
| `/coordinator/profile` (alias: `settings`) | `CO_ProfilePage.jsx` | Header/Drawer | `coordinatorProfile` | 5 | 8 | 1 | 0 | 10 | NOT TESTED |

### 3.5 Mentor (`/mentor` — `MN_Layout.jsx` / `MN_Sidebar.jsx`)
| Route | Component | Sidebar? | Maintenance Key | Btns | Inputs | Forms | Tables | Modals | Status |
| :--- | :--- | :--- | :--- | ---: | ---: | ---: | ---: | ---: | :--- |
| `/mentor` (index) | `MN_Overview.jsx` | Yes | `mentorDashboard` | 2 | 0 | 0 | 0 | 0 | NOT TESTED |
| `/mentor/attendance` | `MN_Attendance.jsx` | Yes | `mentorAttendance` | 11 | 3 | 0 | 2 | 2 | NOT TESTED |
| `/mentor/batches` | `MN_Batches.jsx` | Yes | `mentorBatches` | 24 | 5 | 0 | 2 | 4 | NOT TESTED |
| `/mentor/students` | `MN_Students.jsx` | Yes | `mentorStudents` | 13 | 9 | 1 | 1 | 10 | NOT TESTED |
| `/mentor/broadcast` | `MN_Broadcast.jsx` | Yes | `mentorBroadcast` | 3 | 3 | 1 | 0 | 0 | NOT TESTED |
| `/mentor/coding-practice` (alias: `practice-problems`) | `MN_PracticeProblems.jsx` | Yes | `mentorCodingPractice` | 42 | 18 | 2 | 3 | 35 | NOT TESTED |
| `/mentor/quizzes` (alias: `assessments`) | `MN_Quizzes.jsx` | Yes | `mentorQuizzes` | 31 | 13 | 2 | 2 | 16 | NOT TESTED |
| `/mentor/study-material` | `MN_StudyMaterial.jsx` | Yes | `mentorStudyMaterial` | 8 | 10 | 1 | 1 | 5 | NOT TESTED |
| `/mentor/roadmaps` | `MN_Roadmaps.jsx` | Yes | `mentorRoadmaps` | 0 | 2 | 0 | 1 | 0 | NOT TESTED |
| `/mentor/ai-interviews` | `MN_AIInterviews.jsx` | Commented Out | `mentorAIInterviews` | 5 | 3 | 0 | 1 | 2 | NOT TESTED |
| `/mentor/performance` | `MN_Performance.jsx` | Yes | `mentorPerformance` | 5 | 3 | 0 | 1 | 0 | NOT TESTED |
| `/mentor/skill-gaps` | `MN_SkillGaps.jsx` | Yes | `mentorSkillGaps` | 21 | 8 | 1 | 3 | 52 | NOT TESTED |
| `/mentor/leaderboard` | `MN_Leaderboard.jsx` | Yes | `mentorLeaderboard` | 7 | 2 | 0 | 1 | 0 | NOT TESTED |
| `/mentor/weekly-reports` | `MN_WeeklyReports.jsx` | Yes | `mentorWeeklyReports` | 15 | 9 | 1 | 1 | 16 | NOT TESTED |
| `/mentor/defaulters` | `MN_Defaulters.jsx` | Yes | `defaulters` | 0 | 2 | 0 | 1 | 0 | NOT TESTED |
| `/mentor/assignments` | `MN_Assignments.jsx` | No | `mentorAssignments` | 5 | 6 | 1 | 0 | 11 | NOT TESTED |
| `/mentor/sessions` | `MN_LiveSessions.jsx` | No | `mentorSessions` | 12 | 7 | 1 | 0 | 13 | NOT TESTED |
| `/mentor/notifications` | `ST_Notifications.jsx` | Header | `mentorNotifications` | 5 | 1 | 0 | 0 | 9 | NOT TESTED |
| `/mentor/profile` (alias: `settings`) | `MN_ProfilePage.jsx` | Header/Drawer | `mentorProfile` | 11 | 6 | 1 | 0 | 9 | NOT TESTED |
| `/mentor/help` | `MN_Help.jsx` | Yes (Footer) | `mentorHelp` | 6 | 0 | 0 | 0 | 3 | NOT TESTED |

### 3.6 Student (`/student` — `ST_Layout.jsx` / `ST_Sidebar.jsx`)
| Route | Component | Sidebar? | Maintenance Key | Btns | Inputs | Forms | Tables | Modals | Status |
| :--- | :--- | :--- | :--- | ---: | ---: | ---: | ---: | ---: | :--- |
| `/student` / `/student/overview` | `ST_Overview.jsx` | Yes | `studentDashboard` | 6 | 1 | 1 | 0 | 13 | NOT TESTED |
| `/student/attendance` | `ST_Attendance.jsx` | Yes | `attendance` | 11 | 2 | 2 | 1 | 26 | NOT TESTED |
| `/student/batches` | `ST_Batches.jsx` | Yes | `studentBatches` | 6 | 1 | 1 | 0 | 13 | NOT TESTED |
| `/student/learning` | `ST_LearningContent.jsx` | Yes | `learningContent` | 9 | 1 | 0 | 0 | 43 | NOT TESTED |
| `/student/practice` | `ST_PracticeProblems.jsx` | Yes | `practiceCoding` | 5 | 1 | 0 | 1 | 0 | NOT TESTED |
| `/student/coding-platform`, `/:taskId` | `ST_CodingPlatform.jsx` | Linked | `codingCompiler` | 23 | 4 | 0 | 0 | 28 | NOT TESTED |
| `/student/quiz` (redirects from `quizzes`, `academic-quiz`, `academic-quizzes`) | `ST_AcademicQuiz.jsx` | Yes | `academicQuizzes` | 18 | 0 | 0 | 0 | 22 | NOT TESTED |
| `/student/roadmap` | `ST_AiRoadmap.jsx` | Yes | `aiRoadmaps` | 37 | 5 | 1 | 0 | 0 | NOT TESTED |
| `/student/ai-interview` | `ST_AiInterview.jsx` | Commented Out | `aiInterviews` | 12 | 4 | 0 | 0 | 25 | NOT TESTED |
| `/student/progress` | `ST_ProgressAnalytics.jsx` | Yes | `skillGapAnalysis` | 24 | 2 | 0 | 5 | 0 | NOT TESTED |
| `/student/skill-gaps` | `ST_SkillGaps.jsx` | Linked | `studentSkillGaps` | 7 | 1 | 0 | 0 | 0 | NOT TESTED |
| `/student/leaderboard` | `ST_Leaderboard.jsx` | Yes | `studentLeaderboard` | 4 | 0 | 0 | 0 | 0 | NOT TESTED |
| `/student/weekly-reports` | `ST_WeeklyReports.jsx` | Yes | `weeklyReports` | 2 | 0 | 0 | 0 | 4 | NOT TESTED |
| `/student/help` | `ST_Help.jsx` | Yes (Footer) | `studentHelp` | 14 | 2 | 1 | 1 | 13 | NOT TESTED |
| `/student/notifications` | `ST_Notifications.jsx` | Header | `studentNotifications` | 5 | 1 | 0 | 0 | 9 | NOT TESTED |
| `/student/profile` | `ST_ProfilePage.jsx` | Header/Drawer | `studentProfile` | 8 | 13 | 1 | 0 | 14 | NOT TESTED |
| `/student/settings` | `ST_Settings.jsx` | Header/Drawer | `studentProfile` | 2 | 3 | 1 | 0 | 0 | NOT TESTED |

### 3.7 Trainer (`/trainer` — `TR_Layout.jsx` / `TR_Sidebar.jsx`) — *6th Role Discovered*
> Note: None of the `/trainer` routes in `App.jsx` are wrapped in `<MaintenanceGuard>`, even though `TR_Sidebar.jsx` filters links using `isModuleEnabled(...)`.

| Route | Component | Sidebar? | Maintenance Key (App.jsx) | Btns | Inputs | Forms | Tables | Modals | Status |
| :--- | :--- | :--- | :--- | ---: | ---: | ---: | ---: | ---: | :--- |
| `/trainer` (index) | `TR_Overview.jsx` | Yes | **None** | 3 | 0 | 0 | 0 | 0 | NOT TESTED |
| `/trainer/batches` | `TR_Batches.jsx` | Yes | **None** | 16 | 1 | 0 | 2 | 4 | NOT TESTED |
| `/trainer/tasks` | `TR_Tasks.jsx` | Yes | **None** | 11 | 17 | 1 | 0 | 0 | NOT TESTED |
| `/trainer/submissions` | `TR_Submissions.jsx` | Yes | **None** | 5 | 6 | 1 | 1 | 4 | NOT TESTED |
| `/trainer/leaderboard` | `TR_Leaderboard.jsx` | Yes | **None** | 0 | 2 | 0 | 1 | 0 | NOT TESTED |
| `/trainer/profile` | `TR_Profile.jsx` | Header/Drawer | **None** | 8 | 9 | 1 | 0 | 9 | NOT TESTED |
| `/trainer/notifications` | `ST_Notifications.jsx` | Header | **None** | 5 | 1 | 0 | 0 | 9 | NOT TESTED |
| `/trainer/help` | `MN_Help.jsx` | Yes (Footer) | **None** | 6 | 0 | 0 | 0 | 3 | NOT TESTED |

---

## 4. Complete Backend API Inventory (394 Endpoints)

| Route File | Mount Prefix(es) in `app.js` | Endpoints | Auth / Role Summary |
| :--- | :--- | ---: | :--- |
| `admin.routes.js` | `/api/v1/admin` | 43 | `authenticateToken` + `SUPER_ADMIN`, `COLLEGE_ADMIN` (broadcast GET allows Coord/Mentor) |
| `assessment.routes.js` | `/api/v1/assessments` | 15 | `authenticateToken` + `academicQuizzes`; writes use `instructorOrAdmin` |
| `attendance.routes.js` | `/api/v1/attendance` | 23 | `authenticateToken` + `attendance`; QR/roster/settings restricted by role |
| `auth.routes.js` | `/api/v1/auth`, `/api/v1` | 25 | Mixed public auth + `authenticateToken` + `secureCodeAdminOnly` |
| `batch.routes.js` | `/api/v1/batches`, `/api/batches` | 26 | `authenticateToken` + `batches`; managers/staff gates on writes |
| `c2c.routes.js` | `/api/v1/c2c`, `/api/v1/admin/c2c` | 5 | Public webhooks + admin enrollments |
| `coding.routes.js` | `/api/v1/code`, `/api/v1/coding` | 6 | `authenticateToken` + `codingCompiler` (for run/eval/submit) |
| `codingSubmission.routes.js` | `/api/v1/coding-submissions` | 6 | `authenticateToken` + `staffOrAdmin` for list/feedback |
| `college.routes.js` | `/api/v1/colleges` | 4 | Optional auth GET; `SUPER_ADMIN` CUD |
| `coordinator.routes.js` | `/api/v1/coordinator` | 22 | `authenticateToken` + `COORDINATOR`, `COLLEGE_ADMIN`, `SUPER_ADMIN` |
| `department.routes.js` | `/api/v1/departments` | 4 | `authenticateToken`; `SUPER_ADMIN`, `COLLEGE_ADMIN` CUD |
| `drive.routes.js` | `/api/v1/drives`, `/api/v1/mock-drives` | 4 | `authenticateToken`; create restricted to Admin/Coord |
| `featureSwitch.routes.js` | `/api/v1/feature-switches`, `/api/v1/maintenance` | 9 | Public GET; `superAdminOnly` writes |
| `googleAuth.routes.js` | `/api/google/auth`, `/api/v1/google/auth` | 5 | OAuth callback/login + authenticated user-status/disconnect |
| `intervention.routes.js` | `/api/v1/interventions` | 6 | `authenticateToken` + role queues |
| `interview.routes.js` | `/api/v1/interviews` | 6 | `authenticateToken` + `aiLimiter` + `aiInterviews` |
| `leaderboard.routes.js` | `/api/v1/leaderboards`, `/api/v1/leaderboard` | 6 | `authenticateToken` + `studentLeaderboard` |
| `mentor.routes.js` | `/api/v1/mentor` | 46 | `authenticateToken` + `mentorOnly` (plus scoped access on materials/sessions/tickets) |
| `milestone.routes.js` | `/api/v1/milestones`, `/api/v1/milestone` | 1 | `authenticateToken` |
| `notification.routes.js` | `/api/v1/notifications`, `/api/v1/notification`, `/api/notifications` | 6 | `authenticateToken` + `broadcast` on POST |
| `report.routes.js` | `/api/v1/reports` | 5 | `authenticateToken` + `weeklyReports` + role gates |
| `retake.routes.js` | `/api/v1/retakes`, `/api/retakes` | 5 | `authenticateToken` + `staffOrAdmin` except `/status` |
| `roadmap.routes.js` | `/api/v1/roadmaps`, `/api/v1/roadmap` | 18 | **4 routes before `authenticateToken`** (`/video`, `/theory/generate`, `/practice/generate`, `/quiz/generate`), rest authenticated + `aiLimiter` |
| `secureCode.routes.js` | `/api/v1/secure-codes` | 5 | Public `/verify` (rate limited); rest `adminOnly` |
| `sharedContent.routes.js` | `/api/v1/shared-content` | 3 | GET open/custom; `superAdminOnly` POST/DELETE |
| `skillGap.routes.js` | `/api/v1/skill-gaps`, `/api/v1/skill-gap` | 8 | `authenticateToken` + `aiLimiter` + `skillGapAnalysis` |
| `student.routes.js` | `/api/v1/students`, `/api/v1/student`, `/api/v1/practice-problems`, `/api/v1/users` | 21 | `authenticateToken` |
| `superadmin.routes.js` | `/api/v1/superadmin` | 17 | `authenticateToken` + `SUPER_ADMIN` |
| `systemHealth.routes.js` | `/api/v1/health`, `/api/health`, `/api/v1/system*`, `/api/admin/system-health` | 6 | Public live/ready/root; `SUPER_ADMIN` detailed/history |
| `training.routes.js` | `/api/v1/trainings` | 18 | Mixed public registration/webhooks + `authenticateToken` |
| `careerGateway.routes.js` | `/api/integrations/career-gateway` (+ 4 aliases) | 18 | M2M auth middleware + activation rate limits + admin sync status |
| **TOTAL** | | **394** | |

---

## 5. Controlled Milestone Plan (Next Phases)

1. **Milestone 1 (Complete):** Phases 1–3 Discovery & Inventory (`TRAINX_COMPLETE_APPLICATION_INVENTORY.md`, `TRAINX_COMPLETE_AUDIT_REPORT.md` initialized).
2. **Milestone 2 — Backend Tests, Static Checks & Security Fixes:** Run `npm test` in `Backend`, `npm run lint` & `npm run build` in `Frontend`. Fix confirmed CRITICAL/HIGH backend security findings (`TX-2`, `TX-14`, unauthenticated AI generation routes in `roadmap.routes.js`).
3. **Milestone 3 — Shared Layout, CSS & Responsive Fixes:** Fix `mobile-foundation.css` logo specificity leak, KPI card truncation, hero selector mismatches, and `AD_Reports.css` responsiveness; verify across all 10 viewports (`320, 360, 375, 390, 414, 430, 768, 1024, 1280, 1440px`).
4. **Milestone 4 — Module-by-Module Functional Audit & Fix:**
   - Auth & Public (`/`, `/register`, `/setup-institution`, `/activate-account`, `/trainings/register`)
   - Student Workspace
   - Admin Workspace
   - Coordinator Workspace
   - Mentor Workspace
   - Trainer Workspace
   - Super Admin Workspace
   *(Requires valid test credentials or active authenticated sessions per role for live UI testing; inaccessible roles will remain documented as `BLOCKED`.)*
5. **Milestone 5 — Regression, Build Verification & Final Deliverables:** Update all 5 final Markdown reports (`TRAINX_COMPLETE_APPLICATION_INVENTORY.md`, `TRAINX_COMPLETE_AUDIT_REPORT.md`, `TRAINX_FIX_IMPLEMENTATION_REPORT.md`, `TRAINX_REGRESSION_TEST_REPORT.md`, `TRAINX_RESPONSIVE_TEST_REPORT.md`).
