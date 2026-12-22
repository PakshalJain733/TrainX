# TrainX — Regression Test Report (Milestone 3B Checkpoint)

> **Date:** 2026-12-23  
> **Branch:** `trainx-complete-audit`

---

## 1. Automated Backend Regression Suites
| Suite | Result | Details |
| :--- | :--- | :--- |
| `milestone2_security_audit.test.mjs` + `security_and_health.test.mjs` + `forensic_auth_activation_verification.test.mjs` | **14/14 PASS** | `TX-AUD-001` (`401`), `TX-AUD-003` (`401`), `TX-AUD-002` fail-closed (`403`), JWT/XSS/activation regressions |
| `tx_aud_002_isolation.test.mjs` | **1/1 PASS** | End-to-end two-college MySQL isolation (temp rows cleaned up) |
| `tx_aud_011_reports.test.mjs` | **1/1 PASS** | `overall(student)`, `overall(batch)`, `tasks`, `quizzes`, `attendance`, 10 concurrent `feature-switches` |
| `tx_aud_014_015_schema.test.mjs` | **1/1 PASS** | `superadmin/performance` (`200`) & `students/performance` (`200`, 0 SQL warnings) |
| `milestone4_admin_crud.test.mjs` | **1/1 PASS** | Departments, Batches, Users (+ `TX-AUD-019` dup-email fix), Student Profile escalation defense, Support Tickets, Broadcast CRUD (`1.29s`, 100% cleaned up) |
| `milestone4_batch2_attendance_mentor_reports.test.mjs` | **1/1 PASS** | Attendance QR/mark/dup/leave (+ `TX-AUD-020` cross-college `403` fix), Mentor assign/dup/reassign/cross-college/unassign, Report `exportAll` MySQL accuracy & invalid filters (`365.7ms`, 100% cleaned up) |
| `milestone4_batch3_coding_assessments_roadmap.test.mjs` | **1/1 PASS** | Coding validation/ownership/cross-college, Assessment answer-key stripping + server-side scoring (`TX-AUD-021`, `TX-AUD-022` fixes), AI Roadmap `lock-status`/`my`/`PATCH` persistence (`365.7ms`, 100% cleaned up) |
| `milestone4_closure_docker_sandbox.test.mjs` | **1/1 PASS (8/8 checks)** | Live Docker `trainx-code-runner:latest` (Engine `29.8.0`): Java, Python, C++, compile err, runtime err, wrong output, infinite loop timeout, `--network none` isolation (`15.0s`) |
| `milestone6_remaining_roles_api_rbac.test.mjs` | **1/1 PASS** | Super Admin (`9/9` 200, no secret leaks), Trainer (`6/6` ok + `4/4` 403), temp Coordinator (`10/10` 200 + `2/2` 403), temp Mentor (`15/15` 200 + `3/3` 403) — `1.46s`, 100% cleaned up |
| `tx_aud_023_024_025.test.mjs` | **1/1 PASS** | Coordinator `GET /broadcast` (`200`), Trainer strictly `403` on `/admin/broadcast` & `200` on `/shared-content?type=broadcast` (`76.5ms`) |
| **Milestone 6 Playwright UI Re-Verification (3 Roles)** | **36/36 PASS** | Trainer `8/8`, Coordinator `12/12`, Mentor `16/16` — `0` console errors, `0` failed API calls, `6/6` cross-role redirects blocked |
| **Milestone 6B — Super Admin UI Sweep (Chrome)** | **12/12 PASS** | `trainx.admin@gmail.com`: `0` HTTP 4xx/5xx, `0` console errors, `129/129` systems Online incl. all 7 Trainer switches |
| **Milestone 6B — `TX-AUD-005` MaintenanceGuard Live Test** | **PASS (CLOSED)** | `trainerLeaderboard`: OFF (`showsMaintenance: false`) → ON (`is_active: 0`, `showsMaintenance: true`) → Restored ON (`is_active: 1`, `showsMaintenance: false`) |
| **Milestone 6C — 10-Viewport Playwright DOM Overflow Audit** | **720/720 PASS** | `0` page overflows across Public (`5`), Trainer (`8`), Coordinator (`12`), Mentor (`16`), Student (`12`), and College Admin (`19`) at `320×568`–`1440×900` |
| **Milestone 6C — Chrome Mobile Spot-Checks & Fixes (`TX-AUD-026`/`027`)** | **Layout PASS / Interaction PARTIAL (`026`)** | `TX-AUD-026` (`/admin/batches` `10/10` layout **PASS**; tab switch, copy, refresh `M6JOIN`→`IQYZ3SBW` restored, `Edit Batch Name` open/close **PASS**; `Enlarge Join Code` modal **NOT VERIFIED** in final Chrome pass). `TX-AUD-027` (`/super-admin/colleges` `10/10` live Chrome **PASS** at `320`–`1440px`, clean 2-line wrap at `1024×768`, `recording_46.mp4`). Targeted ESLint (`AD_Batches.jsx`, `SA_Colleges.jsx`) **`0` errors** (`83` pre-existing warnings); `npm run build` **PASS** (`42.94s`). |
| **Milestone 6D — 14-Viewport Clipped-Control Fixes (`TX-AUD-028`–`032`)** | **70/70 PASS (`0` hits)** | `/student/coding-platform`, `/mentor/coding-practice`, `/trainer/leaderboard`, `/trainer/submissions`, `/coordinator/attendance` — `0` clipped controls & `0` overflow across `320×568`–`2560×1440`; `npm run build` **PASS** (`42.94s`) |
| **Combined Milestone 2–4 Re-Run (7 suites)** | **9/9 PASS** (`6.37s`) | `milestone2_security_audit`, `tx_aud_002_isolation`, `tx_aud_011_reports`, `tx_aud_014_015_schema`, `milestone4_admin_crud`, `milestone4_batch2_attendance_mentor_reports`, `milestone4_batch3_coding_assessments_roadmap` |
| **Export Binaries (`.xlsx` & `.pdf`)** | **PASS** | `.xlsx` (`16,201 B`, `PK` magic, SheetJS parsed) & `.pdf` (`5,730 B` full / `3,645 B` empty, `%PDF-` + `%%EOF`, exact MySQL parity on `Dummy Student` / `KJS001` / `mysql` / `100%`) |
| **Frontend Targeted ESLint (`--quiet`, 6 files)** | **PASS (`0` errors)** | `AD_Reports.jsx`, `TrainingRegistrationPage.jsx`, `register.jsx`, `login.jsx`, `MN_Defaulters.jsx`, `App.jsx` |
| 70-Endpoint Read-Only GET & RBAC Sweep | **70/70 PASS** *(post-fix)* | Unauth (`10/10` 401), Admin (`24` 200 + `1` 403), Student (`16` 200 + `2` 403), Super Admin (`17/17` 200) |

## 2. Live Browser Regression (Chrome DevTools, `http://localhost:5173`)
| Area | Tested | Result |
| :--- | :---: | :--- |
| Stage A — Public & Auth Routes (`/`, `/register`, `/setup-institution`, `/activate-account`, `/trainings/register`) | 5/5 | **PASS** (after backend restart + `login.jsx`/`register.jsx` fixes) |
| Stage B — College Admin (`/admin` + 11 sub-routes incl. `/admin/defaulters`, `/admin/help`, `/admin/reports`) | 12 | **PASS** (`0` console errors, `0` HTTP 4xx/5xx post `TX-AUD-018` fix) |
| Stage B — Student (`/student` + 11 sub-routes) | 12 | **PASS** (`0` console errors, `0` HTTP 4xx/5xx) |
| Stage B — Super Admin, Coordinator, Mentor, Trainer UI | 0 | **BLOCKED** (no authorized UI sessions open) |
| Responsive Viewports (`320, 360, 375, 390, 414, 430, 768, 1024, 1280, 1440px`) | 10/10 on `/admin` & `/student` | **PASS** |

## 3. Pre-Existing Non-Audit Items Left Unchanged
- `Backend`: 4 pre-existing integration tests fail on missing seed college rows (`assessment_export_schema`, `career_gateway_comprehensive`, `career_gateway_on_demand_sync`, `career_gateway_student_sync_endpoint`); 3 time out (>15s) due to open handles (`career_gateway_batch_analytics_sync`, `cors_comprehensive`, `notification_role_permissions`).
- `Frontend`: `2,753` pre-existing ESLint warnings (`0` errors); `MonacoCodeEditor` chunk-size warning (`4,258.37 kB`).
- `TX-AUD-010`: Unused legacy component `MN_Notifications.jsx`.
