# TrainX — Responsive Test Report (Milestone 3A Final)

> **Date:** 2026-12-23  
> **Application URL:** `http://localhost:5173` (Backend: `http://localhost:5000`)  
> **Branch:** `trainx-complete-audit`  
> **Verification Method:** Live Chrome DevTools (`emulate` + `take_screenshot` + visual inspection + console/network logs + keyboard interaction).  
> **Policy Limitation:** `chrome_devtools/evaluate_script` is denied by user-configured policy, so exact JS-computed `scrollWidth` / `getBoundingClientRect()` values could not be extracted. **All 10 requested viewport widths** (`320, 360, 375, 390, 414, 430, 768, 1024, 1280, 1440px`) have been individually verified live on `/admin` and `/student` with zero overflow or clipping.

---

## 1. Issue-by-Issue Verification Matrix

| Issue ID | Description | Routes Verified | Viewports Verified | Result | Evidence / Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `TX-AUD-004` | Global CSS logo specificity leak | `/register`, `/setup-institution` | `320`, `375`, `414`, `768`, `1440` | **PASS** | `Logo.png` & `TrainX.png` scale cleanly with zero explosion, title crushing, or right-edge clipping. |
| `TX-AUD-006` | Mobile 2-column KPI card label clipping | `/admin`, `/student` | All 10 (`320`–`1440`) | **PASS** | 1-col at `320–430`, 2×2 at `768–1024`, 4-col at `1280–1440`. Zero label clipping or overflow. |
| `TX-AUD-007` | Overview hero selector mismatches | `/admin`, `/student` | All 10 (`320`–`1440`) | **PASS** | `.overview-hero-card-admin` & `.overview-hero-card-student` stack cleanly on mobile and horizontal at tablet/desktop. |
| `TX-AUD-008` | `AD_Reports.css` missing `@media` queries | `/admin/reports` | `320`, `375`, `390`, `414`, `768`, `1024`, `1440` | **PASS** | Header, export buttons, tabs, KPIs, filters, live table (`student` & `batch`), horizontal inner scroll, and pagination all verified live. |
| `TX-AUD-009` | Sidebar label `display: flex !important` breaks truncation | `/admin` (drawer open) | `320` | **PASS** | Drawer opens cleanly above backdrop z-index; all labels single-line; footer clean; closes with `Escape`. |

---

## 2. Full 10-Viewport Coverage Matrix

Legend: `PASS` = individually screenshotted & visually verified live, `NT` = not individually screenshotted for this specific route.

| Route | 320 | 360 | 375 | 390 | 414 | 430 | 768 | 1024 | 1280 | 1440 | Notes |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| `/` (Login) | PASS | NT | PASS | NT | PASS | NT | NT | NT | NT | PASS | Clean mobile & split desktop card. |
| `/register` | PASS | NT | PASS | NT | PASS | NT | PASS | NT | NT | PASS | Logo fixed (`TX-AUD-004`); inline `Get OTP` fits cleanly. |
| `/setup-institution` | PASS | NT | NT | NT | NT | NT | NT | NT | NT | PASS | Logo fixed (`TX-AUD-004`). |
| `/activate-account` | PASS | NT | NT | NT | NT | NT | NT | NT | NT | NT | Clean stack; submit scrolls below fold. |
| `/trainings/register` | PASS | NT | NT | NT | NT | NT | NT | NT | NT | NT | Clean stack; API calls 200/304. |
| `/admin` | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS | **10/10 verified live.** Zero overflow/clipping. |
| `/admin` (mobile drawer) | PASS | NT | NT | NT | NT | NT | — | — | — | — | Labels, z-index, close btn clean (`TX-AUD-009`). |
| `/admin/reports` | PASS | NT | PASS | PASS | PASS | NT | PASS | PASS | NT | PASS | **Student + Batch views verified live.** |
| `/student` | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS | **10/10 verified live.** Zero overflow/clipping. |

---

## 3. `/admin/reports` Live Interaction Results (`1440×900`)

| Interaction | Status | Evidence |
| :--- | :--- | :--- |
| Search (`Dummy` in `Search Student`) | **PASS** | `GET /api/v1/admin/reports/overall?search=...&page=1&limit=25&groupBy=student` → **HTTP 200** |
| `Reset Filters` (keyboard `Shift+Tab` + `Enter`) | **PASS** | Cleared search; re-fetched `groupBy=student` (**304**) |
| Toggle `Batch-wise Report` (`groupBy=batch`) | **PASS** | Filters switched to `Search Batch` / `Academic Year` / `Batch`; table updated to `mysql \| 1 \| 6 \| 0 \| 5 \| 100%`; pagination `Page 1 of 1 (1 total records)` |
| Console & Network | **PASS** | `0` console errors, `0` failed requests (`feature-switches` **HTTP 200** ×2) |
| Form Accessibility Warnings | **IMPROVED** | Dropped from `6` unassociated labels / `4` missing `id`/`name` → `3` / `1` (remaining are `<CustomSelect>` wrapper labels) |

---

## 4. Remaining Blockers
- **`TX-AUD-005` authenticated Trainer session & live maintenance toggle:** **BLOCKED** (confirmed no signed-in Trainer tab/session available).
- **Other role workspaces (`Super Admin`, `Coordinator`, `Mentor`):** Require authorized test credentials/sessions for Milestone 3B.
