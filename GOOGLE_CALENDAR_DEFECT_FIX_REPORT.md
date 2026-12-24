# TRAINX — Google Calendar & Google Meet Defect Fix Report

**Branch:** `fix/google-calendar-verification` (not merged, not deployed)  
**Date:** 2026-12-23  
**Scope:** Strictly Defects **D1, D2, D3, D4, and D5** from `GOOGLE_CALENDAR_FINAL_VERIFICATION.md`. No changes made to `Backend/.env`, OAuth credentials, database schema, or deployment config.

---

## Defect-by-Defect Report

### D1 — HIGH: Mentor/Trainer College Isolation
- **Original issue:** `assignedMentorId` and `assignedTrainerId` were queried via `SELECT id, name, email FROM users WHERE id = ? LIMIT 1` without validating `college_id`, active status, or eligible role.
- **Root cause:** `resolveBatchAndRecipients` checked `college_id` for batches and students, but skipped validation on assigned faculty IDs, and `rescheduleAdminSession` did not re-validate updated faculty assignments.
- **Files modified:** `Backend/src/controllers/adminSessions.controller.js`
- **Fix implemented:**
  - Added exported `validateAssignedFaculty({ userId, allowedRoles, collegeId, isSuperAdmin, label, queryFn })`.
  - Enforces active status (`404`), role eligibility (`mentor`/`coordinator` for Mentor, `trainer`/`mentor` for Trainer — `400`), and `college_id` isolation for non-`super_admin` callers (`403`).
  - Applied in both `resolveBatchAndRecipients` (create) and `rescheduleAdminSession` (when `assignedMentorId`/`assignedTrainerId` are passed).
- **Tests executed & actual results:** 5/5 unit tests passed in `Backend/tests/google_calendar_defects.test.mjs`:
  - Same-college active mentor accepted
  - Cross-college mentor rejected with `403`
  - Student assigned as trainer rejected with `400`
  - Inactive faculty rejected with `404`
  - `super_admin` cross-college override allowed
- **Status:** **PASS** (unit tested)

---

### D2 — MEDIUM: Email Retry Logic
- **Original issue:** `retryFailedSessionEmails` passed `notificationType: null`, retrying failed rows across all types (`invite`, `reschedule`, `cancel`).
- **Root cause:** Missing session-state check before retrying `session_email_deliveries` rows.
- **Files modified:** `Backend/src/controllers/adminSessions.controller.js`
- **Fix implemented:**
  - Added exported `resolveRetryNotificationType(sessionStatus, existingTypes)`.
  - `Cancelled` → retries only `'cancel'`.
  - Rescheduled (any `'reschedule'` delivery rows exist) → retries only `'reschedule'`.
  - Otherwise → retries only `'invite'`.
  - Preserves `UNIQUE KEY` duplicate prevention and never touches already-`'Sent'` rows.
- **Tests executed & actual results:** 3/3 unit tests passed:
  - Upcoming with `['invite']` → `'invite'`
  - Upcoming with `['invite', 'reschedule']` → `'reschedule'`
  - Cancelled with `['invite', 'reschedule', 'cancel']` → `'cancel'`
- **Status:** **PASS** (unit tested)

---

### D3 — MEDIUM: Google OAuth Security
- **Original issue:** `GET /api/google/auth/login?userId=` was unauthenticated and trusted the caller-supplied `userId` query parameter.
- **Root cause:** Browser redirect navigation used `window.location.href` without `Authorization` header, so the legacy route passed `?userId=` in the query string.
- **Files modified:**
  - `Backend/src/routes/googleAuth.routes.js`
  - `Frontend/src/pages/Admin/Components/AD_LiveSessions.jsx`
  - `Frontend/src/pages/Mentor/Components/MN_LiveSessions.jsx`
- **Fix implemented:**
  - Added `requireGoogleOAuthRole` allowlist (`super_admin`, `college_admin`, `mentor`, `trainer`, `coordinator`).
  - Added `POST /api/google/auth/initiate` behind `authenticateToken` + `requireGoogleOAuthRole`, deriving `userId` strictly from `req.user` and returning `{ success: true, authUrl }`.
  - Protected `GET /api/google/auth/login` with `authenticateToken` + `requireGoogleOAuthRole` and removed all trust of `req.query.userId`.
  - Updated both `AD_LiveSessions.jsx` and `MN_LiveSessions.jsx` Connect buttons to call `POST /google/auth/initiate` via `apiFetch` (sending verified JWT header) and redirect to `res.authUrl`.
- **Tests executed & actual results:** 1/1 unit test passed verifying both `/initiate` and `/login` require `authenticateToken` + `requireGoogleOAuthRole` and zero references to `req.query.userId` remain.
- **Status:** **PASS** (static/unit tested) / **NOT TESTED (live OAuth consent)** — blocked by missing OAuth2 credentials in `Backend/.env` (**B1**).

---

### D4 — MEDIUM: Email HTML Injection
- **Original issue:** User-supplied fields (`title`, `subject`, `department`, `batch`, `mentorName`, `trainerName`, `notes`, `organizerName`, `meetingLink`) were interpolated unescaped into email HTML.
- **Root cause:** Missing HTML escaping helper and URL scheme guard in `sendSessionInviteEmail`.
- **Files modified:** `Backend/src/services/email.service.js`
- **Fix implemented:**
  - Added exported `escapeEmailHtml` (`&`, `<`, `>`, `"`, `'`) and `sanitizeMeetingUrl` (`http://` / `https://` only).
  - Extracted pure exported `buildSessionInviteEmailContent` and escaped every user-controlled value while keeping the exact TrainX HTML design intact.
- **Tests executed & actual results:** 2/2 unit tests passed verifying `<script>`, `<img src=x onerror=...>`, `<svg onload=...>`, `<iframe>`, and `javascript:` URLs are safely escaped/blocked.
- **Status:** **PASS** (unit tested)

---

### D5 — LOW: Status UI & Email Dispatch Batching
- **Original issue:**
  1. `PATCH /api/admin/live-sessions/:id/status` had no UI control in `AD_LiveSessions.jsx`.
  2. `queueAndSendDeliveryRows` dispatched emails sequentially (`for ... await`) instead of bounded parallel batches.
- **Files modified:**
  - `Frontend/src/pages/Admin/Components/AD_LiveSessions.jsx`
  - `Backend/src/controllers/adminSessions.controller.js`
- **Fix implemented:**
  - Added inline `<select>` status dropdown (`Upcoming` / `Live` / `Completed`) in `AD_LiveSessions.jsx` calling `PATCH /admin/live-sessions/:id/status`, keeping `Cancelled` locked as a read-only badge.
  - Updated `queueAndSendDeliveryRows` to process rows in bounded parallel batches of `EMAIL_BATCH_CONCURRENCY = Math.max(1, Math.min(5, EMAIL_MAX_CONCURRENT))` via `Promise.allSettled`, matching `email.service.js` limits and skipping already-`Sent` records.
- **Tests executed & actual results:** 1/1 unit test passed confirming 10 pending rows dispatched in bounded parallel batches (`1 < peak <= 5`) while 2 already-`Sent` rows were skipped.
- **Status:** **PASS** (unit tested + frontend build verified)

---

## Overall Verification Summary

| Check | Result |
|-------|--------|
| `node --check` on modified backend files | **PASS** (`SYNTAX_OK`) |
| `node --test Backend/tests/google_calendar_defects.test.mjs` | **PASS** (12/12 passed, 0 failed, 3.0s) |
| `npm --prefix Frontend run build` | **PASS** (`✓ built in 1m 50s`, integrity check passed, published to `dist/`) |
| Live Google OAuth / Meet creation / reschedule / cancel | **NOT TESTED** (blocked by B1: missing `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` in `Backend/.env`) |
| Live SMTP / Brevo email delivery | **NOT TESTED** (no live email dispatched) |

## Remaining Blocker Before Production
- **B1:** Add `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `GOOGLE_REDIRECT_URI` to `Backend/.env` (matching Google Cloud Console with Google Calendar API enabled), then run the manual live tests in `GOOGLE_CALENDAR_FINAL_VERIFICATION.md`.

---

## Independent Read-Only Code Review (Branch: `fix/google-calendar-verification`)

### 1. Git Review
- **Current branch:** `fix/google-calendar-verification` (branched from `ganeshpakshal`; **not merged**, **not deployed**).
- **Modified tracked files (14):** `Backend/src/config/init_db.js`, `Backend/src/controllers/mentor.controller.js`, `Backend/src/routes/admin.routes.js`, `Backend/src/routes/googleAuth.routes.js`, `Backend/src/services/email.service.js`, `Backend/src/utils/googleMeet.js`, `Frontend/src/App.jsx`, `Frontend/src/pages/Admin/Components/AD_Batches.jsx`, `Frontend/src/pages/Admin/Components/AD_Sidebar.jsx`, `Frontend/src/pages/Admin/Styles/AD_Batches.css`, `Frontend/src/pages/Mentor/Components/MN_Batches.jsx`, `Frontend/src/pages/Mentor/Components/MN_LiveSessions.jsx`, `Frontend/src/pages/Mentor/Components/MN_Quizzes.jsx`, `Frontend/src/styles/mobile-foundation.css`. (`830 insertions(+), 52 deletions(-)`)
- **Untracked new files (7):** `Backend/src/controllers/adminSessions.controller.js`, `Backend/tests/google_calendar_defects.test.mjs`, `Frontend/src/pages/Admin/Components/AD_LiveSessions.jsx`, `Frontend/src/pages/Admin/Styles/AD_LiveSessions.css`, `GOOGLE_CALENDAR_DEFECT_FIX_REPORT.md`, `GOOGLE_CALENDAR_FINAL_VERIFICATION.md`, `walkthrough.md`.
- **Secrets / `.env` check:** **PASS** — zero `.env`, `credentials.json`, or `token.json` files modified, and secret pattern scan (`AIza`, `GOCSPX`, `ya29.`, `BEGIN PRIVATE KEY`, `SMTP_PASS=`, `BREVO_API_KEY=`) returned **0 matches**.
- **Unrelated modifications note:** **WARN** — Earlier uncommitted work from the same session (`AD_Batches.*`, `MN_Batches.jsx`, `MN_Quizzes.jsx`, `mentor.controller.js`, `mobile-foundation.css`) is present in the working tree alongside the Google Calendar changes.

### 2. Review Matrix (PASS / FAIL / NOT TESTED)

| Area | Requirement | Status | Notes |
|------|-------------|--------|-------|
| D1 | Mentor/Trainer college isolation on create & reschedule | **PASS** | `validateAssignedFaculty` enforces active status, role allowlist, and `college_id` (5/5 unit tests passed). |
| D2 | Retry selects only current notification type & skips `Sent` | **PASS** | `resolveRetryNotificationType` returns `cancel` / `reschedule` / `invite`; `Sent` rows skipped (3/3 unit tests passed). |
| D3 | Backend OAuth routes (`/initiate`, `/login`) enforce auth & ignore `?userId=` | **PASS** | Both require `authenticateToken` + `requireGoogleOAuthRole`; no `req.query.userId` reference (1/1 unit test passed). |
| D3 | **Regression check: ALL frontend Google Connect buttons** | **PASS (FIXED — R1)** | `AD_LiveSessions.jsx`, `MN_LiveSessions.jsx`, and `MN_ProfilePage.jsx` ALL now use authenticated `POST /google/auth/initiate`. Zero remaining `/google/auth/login?userId=...` callers in `Frontend/src`. |
| D4 | HTML escaping & Meet URL scheme validation | **PASS** | `escapeEmailHtml` + `sanitizeMeetingUrl` verified against `<script>`, `<img onerror>`, `<svg onload>`, `<iframe>`, and `javascript:` (2/2 unit tests passed). |
| D5 | Status dropdown (`PATCH /status`) & bounded email concurrency (`<= 5`) | **PASS** | Inline `<select>` wired for non-cancelled sessions; `Promise.allSettled` batching bounded to `EMAIL_BATCH_CONCURRENCY <= 5` (1/1 unit test passed). |
| Tests | `node --test Backend/tests/google_calendar_defects.test.mjs` | **PASS** | 12/12 passed, 0 failed (1.22s). |
| Build | `npm --prefix Frontend run build` | **PASS** | `✓ built in 46.54s`, integrity check PASSED (`index.html`, 323 JS chunks, 103 CSS files published to `dist/`). |
| Live | Real Google OAuth consent, Meet link create/patch/delete, SMTP send | **NOT TESTED** | Blocked by missing `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` in `Backend/.env` (**B1**). |

### 3. R1 Fix Details (`MN_ProfilePage.jsx`)
- **Original issue:** `Frontend/src/pages/Mentor/Components/MN_ProfilePage.jsx:89` still redirected via `window.location.href` to `${apiBase}/google/auth/login?userId=${userId}&returnTo=${returnUrl}`, which returns `401 Unauthorized` after D3 locked down `/google/auth/login`.
- **Root cause:** `MN_ProfilePage.jsx` was missed during the initial D3 update (only `AD_LiveSessions.jsx` and `MN_LiveSessions.jsx` were updated).
- **File modified:** `Frontend/src/pages/Mentor/Components/MN_ProfilePage.jsx` (no backend OAuth code, `.env`, DB schema, or unrelated working-tree changes touched).
- **Fix implemented:** Removed unused `getApiBaseUrl` import and replaced `handleConnectGoogle` with an async `apiFetch("/google/auth/initiate", { method: "POST", body: JSON.stringify({ returnTo: window.location.pathname }) })` call that redirects to `res.authUrl` on success or surfaces errors via `setGoogleToast`.
- **Verification:**
  - Verified across `Frontend/src` that **all 3** callers (`AD_LiveSessions.jsx:169`, `MN_LiveSessions.jsx:103`, `MN_ProfilePage.jsx:82`) use `POST /google/auth/initiate` with **zero** legacy `/google/auth/login` callers left.
  - `node --test Backend/tests/google_calendar_defects.test.mjs`: **12/12 passed** (`fail 0`, 1.22s).
  - `npm --prefix Frontend run build`: **PASS** (`✓ built in 46.54s`, published to `dist/`).
- **Status:** **PASS** (code/tests/build verified; live Google OAuth consent still awaits **B1** credentials in `Backend/.env`).

### 4. Remaining Risks & Final Recommendation
- **B1 (CRITICAL — Env Setup):** Add `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `GOOGLE_REDIRECT_URI` to `Backend/.env` before live OAuth / Meet testing.
- **Git hygiene:** Earlier uncommitted mobile-responsive / pending-tasks changes remain intact in the working tree alongside this branch — separate or commit cleanly before merging.
- **Safe to proceed to manual Google OAuth testing?** **YES** for both Admin (`/admin/live-sessions`) and Mentor (`/mentor/live-sessions`, `/mentor/profile`) once **B1** credentials are added to `Backend/.env`.

