# TrainX — Complete End-to-End Mobile Responsiveness Audit

> **Milestone 6D Final Verification Closure (2026-12-23):**
> - **`TX-AUD-026` (`/admin/batches`):** **Layout: `PASS`** (`10/10` widths `320`–`1440px`, `0` overflows, `allTabsUnclipped: true`). **Interactions: `PARTIAL`** — tab switching (`320×568` Playwright), `Copy Code`, `Regenerate/Refresh Join Code` (`M6JOIN` → `IQYZ3SBW`, restored), and `Edit Batch Name` modal open/close (`Page 2` Chrome, `0` console errors, no data modified) **PASS**; `Enlarge Join Code` modal open/close **NOT VERIFIED** in the final Chrome pass (window-resize coordinate shift opened Batch Dashboard instead).
> - **`TX-AUD-027` (`/super-admin/colleges`):** **Layout: `PASS`** (`10/10` widths `320`, `360`, `375`, `390`, `414`, `430`, `768`, `1024`, `1280`, `1440px` live on authenticated Super Admin `Page 7`; single crisp line at `320/360/375/390/414/430/768/1280/1440px`, clean 2-line wrap at `1024×768`, contained table scroll, zero page overflow). Recording: `recording_46.mp4`.
> - **`TX-AUD-028` through `TX-AUD-032`:** **FIXED & VERIFIED `PASS`** (`70/70` checks across all 14 viewports `320×568`–`2560×1440`, `0` clipped controls, `0` overflows).
> - **Targeted ESLint (`AD_Batches.jsx`, `SA_Colleges.jsx`):** **PASS (`0` errors, `83` pre-existing warnings)**. **`npm run build`:** **PASS** (`42.94s`).

> **Milestone 6D 14-Viewport Fixes COMPLETE (2026-12-23):** All **7 responsive defects (`TX-AUD-026` through `TX-AUD-032`)** patched; `70/70` checks across all 14 viewports (`320×568` through `2560×1440`) returned **`0` clipped controls** and **`0` horizontal page overflows**. `npm run build` **PASS** (`42.94s`).

> **Milestone 6C Update (2026-12-23):** Live Playwright DOM audit completed **`720/720` checks (`72` routes × `10` exact viewports: `320×568`–`1440×900`)** with **`0` horizontal page overflows** across Public (`5`), Trainer (`8`), Coordinator (`12`), Mentor (`16`), Student (`12`), and College Admin (`19`). Chrome mobile spot-checks on Super Admin (`Page 7`: `/colleges`, `/users`, `/maintenance` at `320`, `375`, `768`, `1440px`) and College Admin (`Page 2`: `/batches`, `/users` at `320`, `768`, `1440px`) found **0 CRITICAL / 0 HIGH** issues and **2 minor CSS findings** (`TX-AUD-026` MEDIUM on `/admin/batches` @ `320×568`, `TX-AUD-027` LOW on `/super-admin/colleges` @ `320/375px`). Super Admin intermediate Playwright widths remain not run due to `.env`-restricted login (`auth.service.js:890`). Source code unchanged pending approval.

> **Audit Mode:** STRICTLY READ-ONLY (zero source code modified)  
> **Application URL:** `http://localhost:5173` (Backend: `http://localhost:5000`)  
> **Audit Date:** 2026-12-23  
> **Stack:** React 19 + Vite 6 + React Router 7 + Recharts + Monaco Editor + Custom CSS (`index.css`, `mobile-foundation.css`, per-page CSS files)

---

## Executive Summary

A full static codebase audit (all routes, 6 role workspaces including `Trainer`, all sidebar/layout stylesheets, and shared responsive utilities) was combined with live rendered browser testing via Chrome DevTools across mobile, tablet, and desktop viewports.

### Headline Findings
- **2 CRITICAL live bugs** caused by a single global CSS specificity leak in `Frontend/src/styles/mobile-foundation.css:1378` (`img:not([class*="avatar"]):not([class*="icon"]) { height: auto; }` overriding single-class logo height rules):
  - `/setup-institution` (`320×844`): `TrainX.png` (`.setup-brand-x`) explodes past the card and viewport edge alongside a duplicate logo block.
  - `/register` (`1280×800`): `Logo.png` (`.register-banner-logo`) blows up to dominate the card, crushing the `"Train X"` title and clipping `"X"` at the right edge.
- **2 HIGH live bugs** on `/admin` and `/student` dashboards at `390×844`: 2-column mobile KPI cards clip uppercase titles (`"COORDINATORS"` → `"COORDINATO"`, `"ATTENDANCE RATE"` → `"ATTENDANC["`).
- **Multiple static CSS selector mismatches & gaps** across role workspaces (`AD_Overview.css` and `ST_Overview.css` mobile media queries target `.overview-hero-card` instead of `.overview-hero-card-admin` / `.overview-hero-card-student`; `AD_Reports.css` has 0 `@media` queries; `LeetCodeProblemConfig.jsx` uses hardcoded 4-column inline grids; `mobile-foundation.css` forces `.sidebar-label-*` to `display: flex !important` which breaks `text-overflow: ellipsis`).
- **Overview button in mobile sidebar drawer (Verified Live on `/admin` and `/student`):** Visible, active-highlighted, properly padded, and **not overlapping or clipped** at `390×844` and `320×844`. However, several underlying CSS fragility issues were identified in the sidebar stylesheets that should be cleaned up to prevent regression on other roles or collapsed-then-opened transitions.

### Tooling & Access Limitations
- `chrome_devtools/evaluate_script` was blocked by a user-configured MCP deny rule in this session. Therefore, exact JS-computed values (`document.documentElement.scrollWidth`, `window.innerWidth`, `getBoundingClientRect()`, computed CSS, and exact `<44px` hit-target heights) could not be extracted programmatically. All live findings are verified via emulated viewport screenshots, accessibility tree snapshots, and console logs.
- No credentials were invented and no authentication was bypassed. Only the **already-authenticated** `/admin` and `/student` sessions plus all **5 public/auth routes** were tested live. All other roles (`Super Admin`, `Coordinator`, `Mentor`, `Trainer`) and sub-pages remain **NOT TESTED** live until test access is provided.

---

## A. Complete Route Inventory

Extracted from `Frontend/src/App.jsx` (340 lines):

### Public & Authentication Routes
| Route | Component | Maintenance Guard Key |
| :--- | :--- | :--- |
| `/` | `Login` (`pages/authentication/login.jsx`) | `loginWithPassword` |
| `/register` | `Register` (`pages/authentication/register.jsx`) | `userRegistration` |
| `/setup-institution` | `SetupInstitution` (`pages/authentication/SetupInstitution.jsx`) | None |
| `/activate-account` | `ActivateAccount` (`pages/authentication/ActivateAccount.jsx`) | None |
| `/trainings/register` | `TrainingRegistrationPage` (`pages/Student/Components/TrainingRegistrationPage.jsx`) | `trainingRegistration` |

### Role Workspaces
- **Super Admin** (`/super-admin/*`, `allowedRoles: ["superadmin"]`, redirects from `/superadmin`, `/super_admin`)
- **College Admin** (`/admin/*`, `allowedRoles: ["admin"]`)
- **Coordinator** (`/coordinator/*`, `allowedRoles: ["coordinator"]`)
- **Mentor** (`/mentor/*`, `allowedRoles: ["mentor"]`)
- **Student** (`/student/*`, `allowedRoles: ["student"]`)
- **Trainer** (`/trainer/*`, `allowedRoles: ["trainer"]` — *additional 6th role discovered in codebase*)

---

## B. Role-Wise Page Inventory

### 1. Super Admin (`/super-admin`) — `SA_Layout.jsx` / `SA_Sidebar.jsx`
| Sidebar Group | Route | Component | Live Tested? |
| :--- | :--- | :--- | :--- |
| Workspace | `/super-admin` | `SA_Overview.jsx` | NOT TESTED (login required) |
| Workspace | `/super-admin/colleges`, `/:collegeId` | `SA_Colleges.jsx` | NOT TESTED |
| Users & Access | `/super-admin/approve-users` | `SA_ApproveUsers.jsx` | NOT TESTED |
| Users & Access | `/super-admin/users` (aliases: `verification`, `coordinators`, `mentors`, `students`) | `SA_ManageUsers.jsx` | NOT TESTED |
| System & Controls | `/super-admin/maintenance` | `SA_MaintenanceControls.jsx` | NOT TESTED |
| System & Controls | `/super-admin/health` | `SA_SystemHealth.jsx` | NOT TESTED |
| Support (Footer) | `/super-admin/tickets` (alias: `support`) | `SA_Tickets.jsx` | NOT TESTED |
| Other Routes | `/super-admin/batches`, `leaderboard`, `attendance`, `coding-practice`, `ai-roadmaps`, `ai-interviews`, `notifications`, `weekly-reports`, `reports`, `profile` | `SA_Batches`, `AD_Leaderboard`, `SA_Performance`, `ST_Notifications`, `AD_WeeklyReports`, `AD_Reports`, `SA_Profile` | NOT TESTED |

### 2. College Admin (`/admin`) — `AD_Layout.jsx` / `AD_Sidebar.jsx`
| Sidebar Group | Route | Component | Live Tested? |
| :--- | :--- | :--- | :--- |
| Workspace | `/admin` | `AD_Overview.jsx` | **TESTED (390×844, drawer 390×844 & 320×844)** |
| Users & Structure | `/admin/approve-users` | `AD_ApproveUsers.jsx` | NOT TESTED |
| Users & Structure | `/admin/users` | `AD_Users.jsx` | NOT TESTED |
| Users & Structure | `/admin/departments` | `AD_Departments.jsx` | NOT TESTED |
| Academics & Practice | `/admin/batches` | `AD_Batches.jsx` | NOT TESTED |
| Academics & Practice | `/admin/trainings` (alias: `c2c`) | `AD_Trainings.jsx` | NOT TESTED |
| Academics & Practice | `/admin/learning` | `AD_LearningContent.jsx` | NOT TESTED |
| Academics & Practice | `/admin/practice` (alias: `coding-practice`) | `AD_PracticeProblems.jsx` | NOT TESTED |
| Academics & Practice | `/admin/quiz` | `AD_Quizzes.jsx` | NOT TESTED |
| Attendance & Insights | `/admin/attendance` | `AD_Attendance.jsx` | NOT TESTED |
| Attendance & Insights | `/admin/progress` | `AD_Progress.jsx` | NOT TESTED |
| Attendance & Insights | `/admin/leaderboard` | `AD_Leaderboard.jsx` | NOT TESTED |
| Attendance & Insights | `/admin/weekly-reports` | `AD_WeeklyReports.jsx` | NOT TESTED |
| Attendance & Insights | `/admin/reports` | `AD_Reports.jsx` | NOT TESTED |
| Attendance & Insights | `/admin/defaulters` | `MN_Defaulters.jsx` | NOT TESTED |
| Attendance & Insights | `/admin/career-gateway` | `AD_CareerGatewaySync.jsx` | NOT TESTED |
| Support (Footer) | `/admin/broadcast`, `/admin/help` | `AD_Broadcast.jsx`, `AD_Help.jsx` | NOT TESTED |
| Header / Other | `/admin/notifications`, `/admin/profile` | `ST_Notifications.jsx`, `AD_Profile.jsx` | NOT TESTED |

### 3. Coordinator (`/coordinator`) — `CO_Layout.jsx` / `CO_Sidebar.jsx`
| Sidebar Group | Route | Component | Live Tested? |
| :--- | :--- | :--- | :--- |
| Batch | `/coordinator` | `CO_Overview.jsx` | NOT TESTED (login required) |
| Batch | `/coordinator/batches` | `CO_Batches.jsx` | NOT TESTED |
| Batch | `/coordinator/students` | `CO_Students.jsx` | NOT TESTED |
| Batch | `/coordinator/mentors` | `CO_Mentors.jsx` | NOT TESTED |
| Monitoring | `/coordinator/attendance` | `CO_Attendance.jsx` | NOT TESTED |
| Monitoring | `/coordinator/performances` (alias: `coding-performance`) | `CO_Performances.jsx` | NOT TESTED |
| Monitoring | `/coordinator/leaderboard` | `CO_Leaderboard.jsx` | NOT TESTED |
| Monitoring | `/coordinator/improvement` | `CO_StudentsNeedImprovement.jsx` | NOT TESTED |
| Monitoring | `/coordinator/requests` | `CO_Requests.jsx` | NOT TESTED |
| Support (Footer) | `/coordinator/broadcast`, `/coordinator/help` (alias: `support`) | `CO_Broadcast.jsx`, `CO_Help.jsx` | NOT TESTED |
| Other Routes | `quizzes-and-codes`, `practice`, `assessments`, `interviews`, `placement`, `notifications`, `weekly-reports`, `profile`, `settings` | Various | NOT TESTED |

### 4. Mentor (`/mentor`) — `MN_Layout.jsx` / `MN_Sidebar.jsx`
| Sidebar Group | Route | Component | Live Tested? |
| :--- | :--- | :--- | :--- |
| Workspace | `/mentor`, `attendance`, `batches`, `students`, `broadcast` | `MN_Overview`, `MN_Attendance`, `MN_Batches`, `MN_Students`, `MN_Broadcast` | NOT TESTED (login required) |
| Academics & AI | `coding-practice` (`practice-problems`), `quizzes` (`assessments`), `study-material`, `roadmaps` *(AI Interviews commented out in sidebar)* | `MN_PracticeProblems`, `MN_Quizzes`, `MN_StudyMaterial`, `MN_Roadmaps` | NOT TESTED |
| Tracking & Reports | `performance`, `skill-gaps`, `leaderboard`, `weekly-reports`, `defaulters` | `MN_Performance`, `MN_SkillGaps`, `MN_Leaderboard`, `MN_WeeklyReports`, `MN_Defaulters` | NOT TESTED |
| Support (Footer) | `/mentor/help` | `MN_Help.jsx` | NOT TESTED |
| Other Routes | `ai-interviews`, `assignments`, `sessions`, `notifications`, `profile`, `settings` | Various | NOT TESTED |

### 5. Student (`/student`) — `ST_Layout.jsx` / `ST_Sidebar.jsx`
| Sidebar Group | Route | Component | Live Tested? |
| :--- | :--- | :--- | :--- |
| Workspace | `/student` (`overview`) | `ST_Overview.jsx` | **TESTED (390×844, drawer 390×844)** |
| Workspace | `/student/attendance`, `/student/batches` | `ST_Attendance.jsx`, `ST_Batches.jsx` | NOT TESTED |
| Academics & Practice | `/student/learning`, `/student/practice`, `/student/quiz` (aliases: `quizzes`, `academic-quiz`, `academic-quizzes`) | `ST_LearningContent`, `ST_PracticeProblems`, `ST_AcademicQuiz` | NOT TESTED |
| AI Prep | `/student/roadmap` *(AI Interview commented out in sidebar)* | `ST_AiRoadmap.jsx` | NOT TESTED |
| Performance | `/student/progress`, `/student/leaderboard`, `/student/weekly-reports` | `ST_ProgressAnalytics`, `ST_Leaderboard`, `ST_WeeklyReports` | NOT TESTED |
| Support (Footer) | `/student/help` | `ST_Help.jsx` | NOT TESTED |
| Other / Fullscreen | `/student/coding-platform/:taskId`, `/student/ai-interview`, `/student/skill-gaps`, `/student/notifications`, `/student/profile`, `/student/settings` | Various | NOT TESTED |

### 6. Trainer (`/trainer`) — `TR_Layout.jsx` / `TR_Sidebar.jsx` *(Additional Role Found)*
- Routes: `/trainer`, `/trainer/batches`, `/trainer/tasks`, `/trainer/submissions`, `/trainer/leaderboard`, `/trainer/profile`, `/trainer/notifications`, `/trainer/help` — **NOT TESTED (login required)**.

### CSS & `@media` Coverage Inventory (Static Scan)
| Area | CSS Files | `@media` Blocks | Notes |
| :--- | :---: | :---: | :--- |
| `Admin` | 21 | 68 | `AD_Reports.css` (363 lines) has **0** `@media` blocks |
| `Student` | 21 | 81 | `ST_Overview.css` mobile hero selector mismatch |
| `Mentor` | 23 | 65 | `MN_Overview.css` lacks mobile hero stacking rule |
| `Coordinator` | 19 | 62 | `CO_Overview.css` hero lacks `flex-wrap` & mobile rule |
| `SuperAdmin` | 12 | 38 | `SA_Sidebar.css` lacks `z-index: 1100` locally (relies on `mobile-foundation.css`) |
| `Trainer` | 7 | 15 | Minimal mobile overrides |
| `authentication` | 4 | 15 | `ActivateAccount.css` (1), `SetupInstitution.css` (1), `login.css` (7), `register.css` (6) |

---

## C. Viewport-Wise Testing Results (Live Browser)

| Route | 320px | 360px | 375px | 390px | 414px | 430px | 768px | 1024px | 1280px | 1440px |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `/` (Login) | Low-contrast logo | — | — | — | — | — | Low-contrast logo | — | OK | — |
| `/register` | OK | — | — | — | — | — | OK | — | **CRITICAL (giant logo)** | — |
| `/setup-institution` | **CRITICAL (overflow)** | — | — | — | — | — | — | — | — | — |
| `/activate-account` | OK (minor trunc.) | — | — | — | — | — | — | — | — | — |
| `/trainings/register` | Contrast + 401 err | — | — | — | — | — | — | — | — | — |
| `/admin` (Overview) | Drawer OK | — | — | **HIGH (KPI clip)** | — | — | — | — | — | — |
| `/student` (Overview) | — | — | — | **HIGH (KPI clip)** | — | — | — | — | — | — |
| All other routes | NOT TESTED | NOT TESTED | NOT TESTED | NOT TESTED | NOT TESTED | NOT TESTED | NOT TESTED | NOT TESTED | NOT TESTED | NOT TESTED |

> Viewports marked `—` were not individually screenshot-captured during the browser subagent pass because `evaluate_script` was denied for bulk automated looping. Representative breakpoints (`320px`, `390px`, `768px`, `1280px`) were verified visually.

---

## D & E. Responsive Issues Identified (Detailed)

### Issue 1 — Unconstrained `TrainX.png` Overflows Viewport + Duplicate Logo
- **Page / Route:** `/setup-institution`
- **User Role:** Public / Institution Admin (invite flow)
- **Component Name:** `SetupInstitution` (`Frontend/src/pages/authentication/SetupInstitution.jsx`, `SetupInstitution.css`)
- **Screen Width:** `320px` (affects all widths)
- **Description:** Renders both `Logo2.png` (which already contains the full "TrainX" wordmark) and a second `Train` + `TrainX.png` ("X") block below it. `TrainX.png` expands dramatically past the right edge of both the card and the `320px` viewport.
- **Root Cause:** `Frontend/src/styles/mobile-foundation.css:1378-1381` (imported after `App.jsx` in `main.jsx:5`) declares:
  ```css
  img:not([class*="avatar"]):not([class*="icon"]), video { height: auto; }
  ```
  Its specificity `(0, 2, 1)` beats `.setup-brand-x` `(0, 1, 0)` and `.setup-inst-logo` `(0, 1, 0)`, overriding `height: 20px` / `height: 44px` to `height: auto`.
- **Suggested Technical Correction:** Fix the global `img` rule in `mobile-foundation.css` to wrap it in `:where(...)` (zero specificity) or scope it inside `@media (max-width: 768px)` without overriding explicit brand logo classes. Also remove the duplicate `Train` + `TrainX.png` block (or add explicit width/max-width).
- **Severity:** **Critical**

### Issue 2 — Unconstrained `Logo.png` Crushes Title & Clips `"X"` on Desktop
- **Page / Route:** `/register`
- **User Role:** Public / New User
- **Component Name:** `Register` (`Frontend/src/pages/authentication/register.jsx:750`, `register.css:53,494,838,1401`)
- **Screen Width:** `1280px` (renders correctly at `320px` and `768px`)
- **Description:** On `1280×800`, `Logo.png` blows up to occupy most of the card width, crushing `"Train X"` and `"Create your account to get started."` into a narrow column. The `"X"` image clips at the right edge of the card, subtitle wraps one word per line, and the submit button/login link are pushed below the fold.
- **Root Cause:** Same global CSS specificity bug at `mobile-foundation.css:1378` — `.register-banner-logo` `(0, 1, 0)` does not contain `"avatar"` or `"icon"`, so `img:not([class*="avatar"]):not([class*="icon"]) { height: auto; }` `(0, 2, 1)` overrides its explicit height on desktop. Meanwhile `.register-brand-x-icon` contains `"icon"`, which is why only `Logo.png` broke!
- **Suggested Technical Correction:** Lower the specificity of the global `img` rule in `mobile-foundation.css` using `:where()` and/or exclude logo classes (`:not([class*="logo"]):not([class*="brand"])`).
- **Severity:** **Critical**

### Issue 3 — 2-Column Mobile KPI Cards Clip `"COORDINATORS"`
- **Page / Route:** `/admin`
- **User Role:** College Admin
- **Component Name:** `AD_Overview` (`Frontend/src/pages/Admin/Styles/AD_Overview.css`)
- **Screen Width:** `390px` (and likely `360px`–`430px`)
- **Description:** In the 2-column mobile KPI grid (`390px`), `"COORDINATORS"` is clipped to `"COORDINATO"`, `"TOTAL ACCOUNTS"` sits flush against the right edge, and green subtitle badges wrap awkwardly onto 2–3 lines.
- **Root Cause:** `mobile-foundation.css:825` forces `.overview-grid-4` to `repeat(2, minmax(0, 1fr))` on `360px–640px`, while the card header holds both an icon container (`32px`) + gap + uppercase wide-tracked label (`letter-spacing: 0.05em`). Also, `AD_Overview.css:422` targets `.overview-hero-card` instead of `.overview-hero-card-admin`, so its mobile hero rules never apply!
- **Suggested Technical Correction:** Either stack KPI cards to 1 column below `480px` (`grid-template-columns: 1fr`), or reduce padding/icon size/font-size and allow label wrapping with `overflow-wrap: break-word` and tighter `letter-spacing`. Fix the `.overview-hero-card` → `.overview-hero-card-admin` selector mismatch in `AD_Overview.css:422`.
- **Severity:** **High**

### Issue 4 — 2-Column Mobile KPI Cards Clip `"ATTENDANCE RATE"`
- **Page / Route:** `/student`
- **User Role:** Student
- **Component Name:** `ST_Overview` (`Frontend/src/pages/Student/Styles/ST_Overview.css`)
- **Screen Width:** `390px` (and likely `360px`–`430px`)
- **Description:** `"ATTENDANCE RATE"` is clipped to `"ATTENDANC["`, `"ACTIVE BATCHES"` sits flush against the right edge, and subtitle pills wrap onto 2 lines inside narrow cards.
- **Root Cause:** Same 2-column `repeat(2, minmax(0, 1fr))` mobile grid combined with wide uppercase label + icon inside ~170px card width. Additionally, `ST_Overview.css:815` targets `.overview-hero-card` instead of `.overview-hero-card-student`, so the Student mobile hero stacking/padding rules never apply!
- **Suggested Technical Correction:** Stack KPI cards or allow label wrapping with smaller font/padding below `480px`. Rename `.overview-hero-card` → `.overview-hero-card-student` at `ST_Overview.css:815`.
- **Severity:** **High**

### Issue 5 — Hero Card Mobile Selector Mismatches & Missing Rules (Static Code Finding)
- **Page / Route:** `/coordinator`, `/mentor`, `/admin`, `/student`
- **User Role:** Coordinator, Mentor, College Admin, Student
- **Component Name:** `CO_Overview.css`, `MN_Overview.css`, `AD_Overview.css`, `ST_Overview.css`
- **Screen Width:** `<= 768px`
- **Description:**
  - `AD_Overview.css:422`: Targets `.overview-hero-card` instead of `.overview-hero-card-admin`.
  - `ST_Overview.css:815`: Targets `.overview-hero-card` instead of `.overview-hero-card-student`.
  - `CO_Overview.css:8`: `.overview-hero-card-coordinator` lacks `flex-wrap: wrap` and has NO `@media (max-width: 768px)` stacking rule.
  - `MN_Overview.css:9`: `.overview-hero-card-mentor` has NO `@media (max-width: 768px)` stacking/button rule.
- **Root Cause:** Class names were suffixed per role (`-admin`, `-student`, `-coordinator`, `-mentor`) after mobile media queries were written.
- **Suggested Technical Correction:** Align all media query selectors with the exact role-suffixed class names.
- **Severity:** **High**

### Issue 6 — Low-Contrast Dark Wordmark on Mobile/Tablet Login Banner
- **Page / Route:** `/` (Login)
- **User Role:** Public
- **Component Name:** `Login` (`Frontend/src/pages/authentication/login.jsx`, `login.css`)
- **Screen Width:** `320px`, `768px`
- **Status:** **FIXED (Pending independent browser re-verification)**
- **Description:** The dark navy `"Train"` wordmark inside `Logo2.png` sits directly on a dark blue gradient header banner on mobile/tablet, causing very low contrast. (The `1280×800` split-screen layout is crisp and well-balanced.)
- **Root Cause:** Reuses the dark-on-light `Logo2.png` asset on a dark mobile hero background.
- **Fix Applied:** Upgraded `.mobile-banner-logo-wrap` in `Frontend/src/pages/authentication/login.css` to a solid `#ffffff` container with subtle border, shadow, `max-width: 100%`, and compact `320px` sizing (`@media (max-width: 374px)`), keeping desktop (`> 880px`) completely unchanged.
- **Severity:** **Medium**

### Issue 7 — `/trainings/register` Heading Contrast & Unauthenticated 401 Fetch
- **Page / Route:** `/trainings/register`
- **User Role:** Public / Student
- **Component Name:** `TrainingRegistrationPage.jsx`
- **Screen Width:** `320px` (affects all widths)
- **Status:** **FIXED (Pending independent browser re-verification; accessibility label associations remain open)**
- **Description:** Dark `"Campus to Corporate (C2C) 2026"` heading sits on a bright purple gradient banner (weak contrast). Console logs `401 Unauthorized` twice for `[apiFetch] /departments: Authentication token required`, plus 11 missing form label associations and 12 missing `id`/`name` attributes.
- **Root Cause:**
  1. Dark text color on purple header.
  2. Calling the protected `/departments` endpoint (which returns HOD emails and student/batch counts and properly requires `authenticateToken`) from a public route.
  3. React 19 `<StrictMode>` (`Frontend/src/main.jsx`) double-invokes `useEffect` in development, and the department fetch shared the `[queryCode, queryId]` effect without a deduplication ref guard, causing two `401` requests per mount.
- **Fix Applied:** Separated department loading in `TrainingRegistrationPage.jsx` into a mount-only `useEffect` guarded by `hasFetchedDeptsRef` and `isMountedRef`. Authenticated visitors with a non-expired token (`getAuthToken()` / `!isTokenExpired(token)`) call `/departments` with fallback to the public endpoint; unauthenticated visitors call the existing public `/auth/departments-by-email?email=` endpoint directly (zero sensitive fields exposed, zero `/departments` 401s, zero backend security weakening).
- **Severity:** **Medium**

### Issue 8 — Hardcoded 4-Column Inline Grids in Shared Component
- **Page / Route:** Practice Problem creation/editing modals across Admin & Mentor
- **User Role:** College Admin, Mentor
- **Component Name:** `LeetCodeProblemConfig.jsx` (`lines 331, 433`)
- **Screen Width:** `<= 640px`
- **Description:** Uses inline `gridTemplateColumns: "repeat(4, 1fr)"` (limits row) and `"1fr 1fr 1fr auto"` (examples row) with no mobile breakpoint.
- **Root Cause:** Inline styles cannot be targeted by `@media` queries without overriding classes.
- **Suggested Technical Correction:** Replace inline grid styles with responsive CSS classes (`.form-grid-4` / `.lc-example-row`) that collapse to 1–2 columns on `<= 640px`.
- **Severity:** **High** *(static finding; modal not live-tested)*

### Issue 9 — Zero `@media` Queries in `AD_Reports.css`
- **Page / Route:** `/admin/reports`, `/super-admin/reports`
- **User Role:** College Admin, Super Admin
- **Component Name:** `AD_Reports.css` (363 lines)
- **Screen Width:** `<= 768px`
- **Description:** No dedicated responsive rules for KPI strip, filter grid, export toolbar, or pagination bar on mobile. Relies solely on `auto-fit` and global overrides in `mobile-foundation.css`.
- **Root Cause:** Missing `@media` breakpoints in stylesheet.
- **Suggested Technical Correction:** Add `@media (max-width: 640px)` rules to tune padding, button wrapping, and compact table/card layout.
- **Severity:** **Medium** *(static finding; page not live-tested)*

### Issue 10 — Sidebar CSS Fragility & `text-overflow: ellipsis` Broken on Mobile Labels
- **Page / Route:** All role workspaces (navigation drawer)
- **User Role:** All 6 Roles
- **Component Name:** `mobile-foundation.css:345-358`, `AD_Sidebar.css:442,456`, `MN_Sidebar.css:405`, `ST_Sidebar.css:417`, `SA_Sidebar.css`, `TR_Sidebar.css:68`
- **Screen Width:** `<= 1024px` (especially `320px`)
- **Description:**
  1. `mobile-foundation.css:345-358` sets `.sidebar-label-*` to `display: flex !important;`, which disables CSS `text-overflow: ellipsis` (only works on `block`/`inline-block`).
  2. Role sidebar CSS files set `width: 260px !important` on `.sidebar--collapsed` at `<= 1024px`, conflicting with `mobile-foundation.css`'s `var(--mobile-drawer-width)` (`min(84vw, 286px)`).
  3. `AD_Sidebar.css:456`, `MN_Sidebar.css`, and `ST_Sidebar.css` only restore `.sidebar-label` (not `.sidebar-label-admin` / `-mentor` / `-student`) on collapsed drawers.
  4. `AD_Sidebar.css:45-47` and `ST_Sidebar.css:42-47` apply `contain: layout; isolation: isolate; transform: translateZ(0);` on the sidebar shell, creating containing blocks/stacking contexts that can interfere with `position: fixed` and `z-index` layering.
  5. `SA_Sidebar.css` omits `z-index: 1100` in its own mobile media query (works only because `mobile-foundation.css` provides it).
- **Root Cause:** Accumulated overlapping overrides between `index.css`, per-role `*_Sidebar.css`, and `mobile-foundation.css`.
- **Suggested Technical Correction:** Consolidate mobile drawer rules into a single source of truth in `mobile-foundation.css`, change `.sidebar-label-*` to `display: block !important;` so ellipsis works, and remove `contain: layout` / `transform: translateZ(0)` from fixed mobile drawers.
- **Severity:** **Medium**

### Issue 11 — Minor Inline Fixed Widths & 3-Col Inline Grid
- **Page / Route:** `AD_Batches.jsx:3126`, `MN_Batches.jsx:983`, `MN_Roadmaps.jsx:73`
- **User Role:** College Admin, Mentor
- **Component Name:** `AD_Batches`, `MN_Batches`, `MN_Roadmaps`
- **Screen Width:** `<= 640px`
- **Description:** `AD_Batches.jsx:3126` uses inline `gridTemplateColumns: "1fr 1fr 1fr"`; `MN_Batches.jsx:983` and `MN_Roadmaps.jsx:73` use inline `minWidth: "260px"` / `"280px"`.
- **Root Cause:** Inline styles bypass stylesheet breakpoints (though `mobile-foundation.css` attempts attribute-selector patches for `min-width`).
- **Suggested Technical Correction:** Move inline grids/widths to CSS classes with mobile breakpoints.
- **Severity:** **Medium** *(static finding)*

### Issue 12 — `/activate-account` Placeholder Truncation
- **Page / Route:** `/activate-account`
- **User Role:** Public / New User
- **Component Name:** `ActivateAccount.jsx`
- **Screen Width:** `320px`
- **Description:** Password placeholder `"Enter a secure password (mi..."` truncates near the eye toggle icon; `"Request a Fresh Activation Link"` is a compact text button.
- **Root Cause:** Long placeholder text + narrow `320px` input width.
- **Suggested Technical Correction:** Shorten placeholder copy (e.g., `"Min. 8 characters"`) and ensure link button has adequate vertical padding for touch.
- **Severity:** **Low**

### Issue 13 — `z-index: 1000` Sticky Header Conflict on Tablet (`769px–1024px`)
- **Page / Route:** All role layouts
- **User Role:** All 6 Roles
- **Component Name:** `*_Layout.css` (`AD_Layout.css:704`, `CO_Layout.css:663`, `MN_Layout.css:874`, `ST_Layout.css:650`, `SA_Layout.css:66`, `TR_Layout.css:76`) vs `mobile-foundation.css`
- **Screen Width:** `769px–1024px`
- **Description:** `mobile-foundation.css` lowers sticky headers from `z-index: 1000 !important` to `900` only at `max-width: 768px`, leaving headers at `1000` on `769px–1024px` while drawers activate at `max-width: 1024px`.
- **Root Cause:** Breakpoint mismatch (`1024px` drawer vs `768px` header z-index override).
- **Suggested Technical Correction:** Move the `z-index: var(--z-sticky-header) !important` override into the `@media (max-width: 1024px)` block.
- **Severity:** **Low**

---

## Special Investigation: The `Overview` Button in Mobile Navigation

**Live Browser Finding (`/admin` at `390×844` & `320×844`, `/student` at `390×844`):**
- When the mobile drawer is open, the `Overview` button renders **correctly**: clearly visible at the top of the `WORKSPACE` group, highlighted in active blue (`#0055ba`), properly aligned with balanced horizontal padding, zero clipping, and zero overlap.
- The drawer footer (`Profile` / `Logout`) renders side-by-side at `390px` and cleanly stacks vertically at `320px`.
- Items below `Manage Content` (Admin) and `PERFORMANCE` (Student) require vertical scrolling inside the drawer at `844px` height — expected behavior.

**Why it may appear broken in other situations (Root Cause Check):**
1. On **Admin** and **Student** overview *pages* (not the sidebar button), the hero banner `.overview-hero-card-admin` / `.overview-hero-card-student` misses its mobile CSS rules due to the `.overview-hero-card` selector mismatch in `AD_Overview.css:422` and `ST_Overview.css:815`.
2. In the **sidebar drawer**, `mobile-foundation.css:345-358` forces `.sidebar-label-*` to `display: flex !important;`, breaking ellipsis truncation on long nav labels at narrow widths.
3. On **untested roles** (`Super Admin`, `Coordinator`, `Mentor`, `Trainer`), desktop collapsed state (`sidebar--collapsed`) combined with mobile drawer open could trigger conflicting `260px` vs `min(84vw, 286px)` width rules and missing `.sidebar-label-<role>` restoration rules in `*_Sidebar.css`.

---

## F. Screenshots & Recordings Collected

Browser subagent session artifacts (all read-only):
- `/register` `1280×800` (CRITICAL giant logo): `C:\Users\paksh\.gemini\antigravity\brain\a7015a0d-95c5-44a7-b032-bdd12411f662\.system_generated\steps\53\media_0.png`
- `/register` `320×844` (OK): `C:\Users\paksh\.gemini\antigravity\brain\a7015a0d-95c5-44a7-b032-bdd12411f662\.system_generated\steps\62\media_0.png`
- `/register` `768×1024` (OK): `C:\Users\paksh\.gemini\antigravity\brain\a7015a0d-95c5-44a7-b032-bdd12411f662\.system_generated\steps\70\media_0.png`
- `/setup-institution` `320×844` (CRITICAL overflow + duplicate logo): `C:\Users\paksh\.gemini\antigravity\brain\a7015a0d-95c5-44a7-b032-bdd12411f662\.system_generated\steps\81\media_0.png`
- `/admin` Overview `390×844` (HIGH KPI clip): `C:\Users\paksh\.gemini\antigravity\brain\a7015a0d-95c5-44a7-b032-bdd12411f662\.system_generated\steps\114\media_0.png`
- `/admin` Drawer open `390×844`: `C:\Users\paksh\.gemini\antigravity\brain\a7015a0d-95c5-44a7-b032-bdd12411f662\.system_generated\steps\121\media_0.png`
- `/admin` Drawer open `320×844`: `C:\Users\paksh\.gemini\antigravity\brain\a7015a0d-95c5-44a7-b032-bdd12411f662\.system_generated\steps\129\media_0.png`
- `/student` Overview `390×844` (HIGH KPI clip): `C:\Users\paksh\.gemini\antigravity\brain\a7015a0d-95c5-44a7-b032-bdd12411f662\.system_generated\steps\146\media_0.png`
- `/student` Drawer open `390×844`: `C:\Users\paksh\.gemini\antigravity\brain\a7015a0d-95c5-44a7-b032-bdd12411f662\.system_generated\steps\153\media_0.png`
- Session recordings:
  - `recording.mp4`, `recording_2.mp4`, `recording_3.mp4`, `recording_4.mp4` in `C:\Users\paksh\.gemini\antigravity\brain\a7015a0d-95c5-44a7-b032-bdd12411f662\`

---

## G. Pages Not Tested Live & Why

| Role / Group | Reason |
| :--- | :--- |
| **Super Admin** (`/super-admin/*` — all pages) | No authenticated session / test credentials not provided |
| **Coordinator** (`/coordinator/*` — all pages) | No authenticated session / test credentials not provided |
| **Mentor** (`/mentor/*` — all pages) | No authenticated session / test credentials not provided |
| **Trainer** (`/trainer/*` — all pages) | No authenticated session / test credentials not provided |
| **College Admin sub-pages** (`/admin/users`, `batches`, `attendance`, `learning`, `practice`, `quiz`, `reports`, etc.) | Only `/admin` overview and drawer were tested during this read-only pass |
| **Student sub-pages** (`/student/learning`, `practice`, `coding-platform`, `quiz`, `roadmap`, `attendance`, etc.) | Only `/student` overview and drawer were tested during this read-only pass |

---

## H. Overall Responsive Readiness Assessment

- **Current Status:** **NOT production-ready across all breakpoints.**
- **What Works Well:**
  - Modern mobile off-canvas drawer architecture (`useMobileDrawer`, `SidebarNavGroups`, `MobileDrawerFooter`, `100dvh`) is cleanly implemented and verified working on `/admin` and `/student` at `320px` and `390px`.
  - `/register` at `320px` & `768px`, `/activate-account` at `320px`, and `/` (Login) layout structure are largely clean.
- **What Must Be Fixed First (Priority Order):**
  1. Fix the global `img:not([class*="avatar"]):not([class*="icon"]) { height: auto; }` specificity bug in `mobile-foundation.css:1378` (resolves **both CRITICAL bugs** on `/setup-institution` and `/register`).
  2. Remove the duplicate logo block on `/setup-institution`.
  3. Fix 2-column mobile KPI card text clipping on `/admin` and `/student` (`AD_Overview.css`, `ST_Overview.css`, `mobile-foundation.css`).
  4. Fix `.overview-hero-card` selector mismatches in `AD_Overview.css:422` and `ST_Overview.css:815`, and add missing mobile hero rules in `CO_Overview.css` and `MN_Overview.css`.
  5. Replace hardcoded 3–4 column inline grids (`LeetCodeProblemConfig.jsx:331,433`, `AD_Batches.jsx:3126`) with responsive CSS classes.
  6. Clean up mobile sidebar CSS conflicts (`display: block` for ellipsis, unified drawer width, remove `contain: layout` on mobile drawers, align tablet `z-index` breakpoint to `1024px`).
  7. Address contrast/API polish on `/` (mobile logo) and `/trainings/register` (heading contrast + public `/departments` fetch).

---

---

## I. Remediation Update (2026-12-23)

Two remaining issues flagged by independent browser QA re-verification were updated:
1. **`/` Login logo contrast (`320px`):** Solid `#ffffff` container (`.mobile-banner-logo-wrap`) with subtle border and compact `@media (max-width: 374px)` sizing in `Frontend/src/pages/authentication/login.css`. Desktop split-screen (`> 880px`) is unchanged.
2. **`/trainings/register` unauthenticated `/departments` 401s:** Auth-aware, single-request department loading in `Frontend/src/pages/Student/Components/TrainingRegistrationPage.jsx` using the existing public `/auth/departments-by-email?email=` endpoint when unauthenticated (no backend security changes).

Previously passing fixes (Setup Institution logo, Registration logo, Activate Account placeholder, Admin KPI grids, Student KPI grid) were not modified in this pass.

**Remaining Open / Unverified:**
- Independent browser re-verification is still required for `/` (`320px` logo contrast) and `/trainings/register` (no `401` console errors).
- Form accessibility (`label` associations and `id`/`name` attributes) on `/trainings/register` remains open.
- Other roles (`Super Admin`, `Coordinator`, `Mentor`, `Trainer`) and authenticated subpages have **not** been live-verified yet; the application should not be claimed fully responsive across all routes.

**Next Step:** Run independent browser re-verification on `/` (`320px`) and `/trainings/register`, and provide test access for remaining roles to complete full responsive QA.


---

## J. Portal-Wide Visual Usability Redesign Audit & Phased Plan (2026-12-23)

> **Audit Mode:** Strictly read-only (zero application source code modified).  
> **Scope:** Live authenticated visual inspection of **College Admin Batch Dashboard (`Page 2`, 7 widths `320`–`1440px`)** + automated Playwright visual/DOM usability audit across **55 routes** (`public`, `trainer`, `coordinator`, `mentor`, `student` at `360×640` and `768×1024`) + static JSX/CSS anti-pattern scan across all **105 JSX files** & **84 `<table>` elements**.  
> **Evidence:** Screenshots saved under `scratch/responsive_audit/` + live Chrome recording `recording_48.mp4`.

### Complete Defect Inventory (Grouped by Scope & Root Cause)

#### A. Shared / Layout & Cross-Role Root Causes
| Finding ID | Scope / Roles | Affected Viewports | Root Cause & Observed Defect | Proposed Files |
| :--- | :--- | :--- | :--- | :--- |
| **`TX-UX-010`** | Trainer Header (`/trainer/*`) | `360×640` | Top-right `MT` profile button renders a stretched wide oval pill behind the circular avatar. | `TR_Layout.css` |
| **`TX-UX-011`** | Help Pages (`/*/help` — 4 roles) | `360×640`, `768×1024` | Help category pills (`Account & Security`, `Exams & Marks`, `Coding & Quizzes`, `AI Prep & Roadmap`) clip horizontally off-screen without scroll cue. | `TR_Help`, `CO_Help`, `MN_Help`, `ST_Help` CSS |
| **`TX-UX-013`** | Empty States Inside Wide Tables (`MN_Defaulters`, `AD_Defaulters`) | `360×640` | **HIGH:** Empty-state text (`"No records yet"` / `"No defaulters..."`) sits centered inside the `623px+` scrollable `<table>`, so mobile shows only **`"N"`** or **`"rds yet"`**. Move empty-state block **outside** the `<table>` scroll container. | `MN_Defaulters.jsx` / `.css`, `mobile-foundation.css` |
| **`TX-UX-014`** | Dense Data Tables (14 Routes across 5 Roles) | `360×640`, `768×1024` | **HIGH:** Tables hide 3–8 columns off-screen with zero visual scroll affordance. Add reusable right-edge scroll fade + subtle `"Swipe →"` hint in `mobile-foundation.css` when `scrollWidth > clientWidth`. | `mobile-foundation.css` + role table wrappers |

#### B. College Admin & Super Admin Defects (Live Chrome `360×640`, `Page 2` & `Page 7`)
| Finding ID | Role | Route | Severity | Observed Defect | Proposed Files |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`TX-UX-001`** | College Admin | `/admin/batches` *(Batch Dashboard)* | **HIGH** | `.batch-detail-tabs` uses inline `display: "flex"` without `flexWrap` / `overflowX`. At `320`–`430px`, tabs balloon to 2–3 lines, 3rd tab (`Add Batch Task`) slices to `"+"` / `"Ad / Bat / Ta"`, and 4th tab (`Assigned Tasks`) is hidden off-screen. | `AD_Batches.jsx`, `AD_Batches.css` |
| **`TX-UX-009`** | College Admin | `/admin/batches` *(Batch Dashboard)* | **MEDIUM** | Inline `minWidth: "260px"` on roster search; placeholder `"Search name, roll no, dept, email..."` truncates even at `1440px`; filter + badge push roster below fold on `360×640`. | `AD_Batches.jsx`, `AD_Batches.css` |
| **`TX-UX-012`** | College Admin | `/admin/batches` *(Batch Dashboard)* | **MEDIUM** | **Root Cause Confirmed:** Open Batch Dashboard is ephemeral `useState(null)` at `AD_Batches.jsx:187` with no URL param/route (`/admin/batches/:batchId` or `?batchId=`). Any component remount, page refresh, or Chrome `isMobile` reload resets the user back to `/admin/batches`. | `AD_Batches.jsx` (+ optional `App.jsx` route) |
| **`TX-UX-015`** | College Admin | `/admin/progress` | **HIGH** | **3 of 4 KPI cards overflow/collide!** `↗ 0 High Ach` pill bleeds across into `QUIZ ASSESSMENT AVG`; `Strong Practical` and `Regular` pills bleed past right borders. Stack to 1-col on `< 640px` or wrap value+badge row. | `AD_Progress.css` |
| **`TX-UX-016`** | College Admin | `/admin/approve-users` | **HIGH** | `COORDINATORS` KPI card shield icon overflows right outside card border in 2-col mobile grid. | `AD_ApproveUsers.css` |
| **`TX-UX-017`** | Super Admin | `/super-admin/tickets` | **MEDIUM** | Segmented filter bar clips `"Resolved"` tab off the right edge with no scroll indicator. | `SA_Tickets.css` |
| **`TX-UX-018`** | Super Admin | `/super-admin/batches` | **LOW** *(copy)* | First table column header literally reads **`"BATCH BATCH"`**. | `SA_Batches.jsx` |

#### C. Coordinator, Mentor, Trainer, Student & Public Defects (Playwright Visual Audit + Screenshots)
| Finding ID | Role | Route | Severity | Screenshot / Evidence & Observed Defect | Proposed Files |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`TX-UX-005`** | Mentor | `/mentor/roadmaps` | **CRITICAL** | `mentor_roadmaps_360.png`: Search input collapses to **`54px`** square and **overlaps `"Filter Batch:"`** (`"ilter Batch:"`). | `MN_Roadmaps.jsx`, `MN_Roadmaps.css` |
| **`TX-UX-019`** | Mentor | `/mentor/batches` | **CRITICAL** | `mentor_batches_360.png`: Search input collapses to **`74px`** square and **physically covers `"All (1)"` tab pill** (`"ll (1)"`). | `MN_Batches.jsx`, `MN_Batches.css` |
| **`TX-UX-006`** | Trainer | `/trainer/leaderboard` | **HIGH** | `trainer_leaderboard_360.png`: Ranking label squeezes search to **`88px`** (`"Search by s"`), `MS` table avatar squishes into vertical oval (missing `flex-shrink: 0`), 3/5 columns hidden. | `TR_Leaderboard.jsx`, `TR_Leaderboard.css` |
| **`TX-UX-002`** | Coordinator | `/coordinator/performances` | **HIGH** | `coordinator_performances_360.png`: `Quiz Performance` slices to `"Quiz Perf"` with zero scroll cue; heading icon misaligned beside body text. | `CO_Performances.jsx`, `CO_CodingPerformance.css` |
| **`TX-UX-003`** | Coordinator | `/coordinator/attendance` | **MEDIUM** | `Defaulter View (2)` tab clipped right; table `969/282px` (`8/9` cols hidden at `360px`). | `CO_Attendance.jsx`, `CO_Attendance.css` |
| **`TX-UX-020`** | Coordinator | `/coordinator/improvement` | **MEDIUM** | `coordinator_improvement_360.png`: Middle KPI card (`"Most Common Weak Skills"`) clips top/bottom text (`"Affecting 2 students"` sliced). | `CO_StudentsNeedImprovement.css` |
| **`TX-UX-004`** | Mentor | `/mentor/coding-practice` | **MEDIUM** | `mentor_coding_practice_360.png`: `DIFFICULTY` header & `EASY` badge sliced mid-word; stacked 3-tab pills consume half viewport. | `MN_PracticeProblems.css` |
| **`TX-UX-008`** | Trainer | `/trainer/tasks` | **MEDIUM** | `Marks` numeric inputs squeezed to `70px` at `360px` & `768px`. | `TR_Batches.css` |
| **`TX-UX-021`** | Public | `/trainings/register` | **LOW** | `public_trainings_register_360.png`: 2-column mobile row clips `"10-digit mobile"` placeholder at `360px`. | `TrainingRegistration.css` |

#### D. Student Roster Design Decision: Mobile Cards vs. Contained Horizontal-Scroll Table
- **Recommendation for `/admin/batches` Student Roster: Mobile Cards on `< 640px` (keep desktop 5-column table intact on `>= 640px`).**
  - Each row has **only 4 unique fields** (`Name`, `Roll No`, `Department`, `Enrollment Status`; `Email` is duplicated in both `Student Details` subtext and its own column) and requires **no cross-row metric comparison**.
  - Mobile cards eliminate horizontal scrolling entirely, show every field cleanly above the fold, remove redundant email text, and give clean space for future row actions.
- **Where Contained Horizontal-Scroll Tables Are Better:** Multi-metric comparison matrices (`MN_Performance` 8 cols, `CO_Attendance` 9 cols, `MN_SkillGaps` 7 cols, `MN_Leaderboard` 7 cols) — pair with a visible scroll fade + `"Swipe →"` hint AND move empty states outside the `<table>`.

#### E. Coverage Limitations (Strictly Honest)
- **College Admin (`Page 2`):** 10 of 17 sub-routes + Batch Dashboard visually confirmed; 7 frames (`/admin/practice`, `quiz`, `attendance`, `weekly-reports`, `career-gateway`, `help`, `profile`) captured the mobile drawer or a mid-navigation redirect during rapid sweep and remain **`NOT VERIFIED`** for visual polish.
- **Student (`m6.student1`):** All 14 routes audited in Playwright; note the `"Complete Your Profile"` onboarding modal rendered cleanly centered at `360×640` over underlying routes — dismiss via `"Skip for now"` during post-fix verification to inspect underlying Student views unobstructed.
- **Super Admin (`Page 7`):** All 12/12 core routes visually verified at `360×640` (`11 PASS`, `1 FAIL` `TX-UX-017`, `1 LOW` copy bug `TX-UX-018`).

### Recommended Phased Implementation Plan (Awaiting Approval)

- **Batch 1 — Batch Dashboard Redesign (`AD_Batches.jsx`, `AD_Batches.css`):**
  1. Fix `TX-UX-001` (crisp 2×2 grid or `nowrap` scrollable tab strip with fade cue on `< 640px` — user preference requested).
  2. Fix `TX-UX-009` (full-width roster search, `"Search students..."`, side-by-side dept filter + count badge).
  3. Convert Student Roster to **mobile cards on `< 640px`** (desktop 5-col table intact, fix `768px` `ENROLLMENT STATUS` clip).
  4. Fix `TX-UX-012` (sync `selectedBatch` with URL `?batchId=` so refresh & resize never reset the open dashboard).

- **Batch 2 — Critical Overlaps, KPI Bleed & Header Fixes (`MN_Roadmaps`, `MN_Batches`, `AD_Progress`, `AD_ApproveUsers`, `TR_Leaderboard`, `TR_Layout.css`, `CO_StudentsNeedImprovement`):**
  - Resolves **`TX-UX-005`** (`54px` overlapping search), **`TX-UX-019`** (`74px` overlapping search), **`TX-UX-015`** (`/admin/progress` KPI bleed), **`TX-UX-016`** (`/admin/approve-users` icon bleed), **`TX-UX-006`** + **`TX-UX-010`** (`TR_Leaderboard` search/oval avatar + `MT` header pill), and **`TX-UX-020`** (`CO_Improvement` KPI clip).

- **Batch 3 — Clipped Tabs, Empty States & Minor Polish (`CO_Performances`, `CO_Attendance`, `SA_Tickets`, `SA_Batches`, `MN_Defaulters`, `MN_PracticeProblems`, `TR_Batches.css`, `TrainingRegistration.css`, `/*/help`):**
  - Resolves `TX-UX-002`, `003`, `004`, `008`, `011`, `013` (empty state outside table), `017`, `018`, `021`.

- **Batch 4 — Shared Table Scroll Affordance & Verification Gate:**
  - Add reusable `"Swipe →"` / right-fade scroll indicator in `mobile-foundation.css` for the 14 dense analytics tables (`TX-UX-014`).
  - Targeted ESLint + `npm run build` + Playwright before/after screenshots across `320`, `360`, `375`, `390`, `414`, `430`, `600`, `768`, `1024`, `1280`, `1366`, `1440`, `1600`, `1920`, `2560px` + real interaction tests (and re-capture the 7 `NOT VERIFIED` Admin sub-routes + unobstructed Student views).

*Status: **WAITING FOR USER APPROVAL** before modifying any source code.*
