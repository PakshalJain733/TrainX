# TrainX — Milestone 6A: Dedicated Dummy Role Accounts Report

> **Branch:** `trainx-complete-audit`  
> **Database:** Local development MySQL (`training_portal_db`) only  
> **Source Code Modified:** **NONE**  
> **Existing Accounts Modified:** **NONE** (only new `M6TEST` records inserted; **retained** for Milestone 6 browser verification)  
> **Secrets Policy:** Zero passwords, password hashes, OTPs, JWTs, or session cookies are stored in this report or in the repository. Local-only credentials are stored outside the git repo at:
> `C:\Users\paksh\.gemini\antigravity\brain\53a9059c-122e-40ae-b6d5-a561cf6af93e\scratch\m6_local_dev_credentials.txt`

---

## 1. Test Environment Hierarchy Created

| Entity | ID | Name | Code / Identifier | Status |
| :--- | :---: | :--- | :--- | :--- |
| College | `45` | `M6 Audit Test College` | `M6TEST` (`m6.college@test.local`) | `Active` |
| Department | `32` | `M6 Computer Engineering` | `M6CE` (`college_id = 45`) | Active |
| Batch | `44` | `M6 Test Batch` | `M6B1` / join code `M6JOIN` (`trainer_id = 2007`, `mentor_id = 2009`) | `active` |

---

## 2. Dummy Accounts & Normal Login Verification

| Email | User ID | Role | `college_id` | Active / Approved / Verified | Normal `POST /auth/login-password` | Expected Landing Route |
| :--- | :---: | :--- | :---: | :---: | :---: | :--- |
| `m6.superadmin@test.local` | `2006` | `super_admin` | `NULL` | `1 / 1 / 1` | **BLOCKED (`403`)** — *"Super Admin login is restricted to the .env configured account."* (`auth.service.js:890`) | `/super-admin` *(use `.env`-configured Super Admin)* |
| `m6.trainer@test.local` | `2007` | `trainer` | `45` | `1 / 1 / 1` | **PASS (`200`, token issued)** | `/trainer` |
| `m6.coordinator@test.local` | `2008` | `coordinator` | `45` | `1 / 1 / 1` | **PASS (`200`, token issued)** | `/coordinator` |
| `m6.mentor@test.local` | `2009` | `mentor` | `45` | `1 / 1 / 1` | **PASS (`200`, token issued)** | `/mentor` |
| `m6.student1@test.local` | `2010` | `student` | `45` | `1 / 1 / 1` | **PASS (`200`, token issued)** | `/student` (`M6S001`, assigned to `M6 Test Batch` & `M6 Mentor`) |
| `m6.student2@test.local` | `2011` | `student` | `45` | `1 / 1 / 1` | **PASS (`200`, token issued)** | `/student` (`M6S002`, assigned to `M6 Test Batch` & `M6 Mentor`) |

---

## 3. Creation Method & Security Notes
- Created directly in local MySQL `training_portal_db` with `bcryptjs` (cost 10) password hashing and `force_password_change = 0` so normal login works immediately without weakening any password, OTP, activation, or RBAC validation.
- **Super Admin Security Control Confirmed:** `auth.service.js:890` strictly restricts Super Admin password login to the `.env`-configured account. This protection was **not** weakened or bypassed.

---

## 4. Cleanup Instructions (After Milestone 6 Browser Verification)
```sql
DELETE FROM student_batches WHERE batch_id = 44;
DELETE FROM students WHERE college_id = 45;
DELETE FROM batches WHERE id = 44;
DELETE FROM users WHERE id IN (2006, 2007, 2008, 2009, 2010, 2011);
DELETE FROM departments WHERE id = 32;
DELETE FROM colleges WHERE id = 45;
```
Also delete the local scratch file: `scratch\m6_local_dev_credentials.txt`.
