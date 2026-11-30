# TrainX Load & Performance Testing Suite (Grafana k6)

Professional performance, stress, spike, and capacity testing suite designed specifically for **TrainX Training Portal** before onboarding **400+ students**.

---

## 1. Overview & Architecture

This load-testing suite simulates realistic concurrency across all 5 user roles (**Student**, **Mentor**, **Coordinator**, **College Admin**, **Super Admin**), measuring throughput, latency percentiles (p90, p95, p99), error rates, and database connection pool utilization.

### Directory Structure

```text
TrainX/
├── Frontend/
├── Backend/
└── load-testing/
    ├── config/
    │   ├── environments.js     # Target BASE_URL, safety gates & standard headers
    │   ├── scenarios.js        # Baseline 30, Initial 100, Medium 200, Expected 400, Capacity 500, Stress 700, Spike 400
    │   └── thresholds.js       # SLA criteria (p95 < 500ms, error rate < 1%, dashboard p95 < 1s)
    ├── data/
    │   ├── users.sample.json   # Template mock credentials
    │   └── generate_dummy_users.js # Safe test accounts seeder/cleaner (no production corruption)
    ├── tests/
    │   ├── 01_login_load.js    # Multi-user login & token generation (safe, no OTP emails)
    │   ├── 02_student_dashboard.js # 400-student dashboard stats, profiles, & batches
    │   ├── 03_study_materials.js   # Materials listing & document download streaming
    │   ├── 04_attendance.js    # Attendance summary, scans, & history records
    │   ├── 05_assessment.js    # Assessment loading, question retrieval, & attempts
    │   ├── 06_coding_platform.js # Coding problem lists, testcases, & controlled execution
    │   ├── 07_admin_mentor_dashboard.js # Staff stats, student rosters, & batch monitoring
    │   └── 08_full_student_journey.js   # End-to-end multi-step student workflow (400 peak)
    ├── utils/
    │   ├── auth.js             # Reusable authentication & JWT token extractor
    │   ├── reporter.js         # Automated HTML & JSON executive report generator
    │   └── validate_syntax.js  # Script syntax & AST validator
    ├── reports/                # Output folder for generated HTML & JSON test reports
    ├── run_tests.ps1           # PowerShell orchestrator for Windows
    └── README.md               # Complete engineering guide & runbook
```

---

## 2. Installation of Grafana k6 on Windows

### Option A: Using Windows Package Manager (winget - Recommended)
Open Windows PowerShell as Administrator and run:
```powershell
winget install k6 --source winget
```

### Option B: Using Chocolatey
```powershell
choco install k6
```

### Option C: Manual Binary Installation
1. Download the latest official Windows zip from: [https://github.com/grafana/k6/releases](https://github.com/grafana/k6/releases)
2. Extract `k6.exe` into a folder (e.g. `C:\Program Files\k6\` or `C:\Users\<user>\bin\`).
3. Add that directory to your system `PATH`.

### Verify Installation
In your terminal, execute:
```powershell
k6 version
```
Expected output: `k6 v0.50.0` or higher.

---

## 3. Configuration & Target Environments

The test suite defaults to **Local Development** to ensure no unintended traffic ever hits production:

| Target Environment | Base URL | Safety Requirements |
| :--- | :--- | :--- |
| **Local Development** *(Default)* | `http://localhost:5000/api/v1` | Safe to execute anytime |
| **Staging VPS** | `https://staging-api.yourdomain.com/api/v1` | Safe with staging DB |
| **Production VPS / Aiven** | `https://api.trainingportal.getflytechnologies.com/api/v1` | **REQUIRES** `-e CONFIRM_PRODUCTION=true` |

> [!CAUTION]
> If a test targeting production is run without `-e CONFIRM_PRODUCTION=true`, the built-in safety guard in `environments.js` will immediately abort execution.

---

## 4. Test User Data Preparation

To avoid corrupting or altering real student records, use the included utility:

### Step 1: Seed 400 Isolated Test Student Accounts (Local/Staging)
```powershell
# From the project root:
node load-testing/data/generate_dummy_users.js --seed=400
```
This generates `test_student_001@trainx-qa.local` through `test_student_400@trainx-qa.local` with pre-hashed passwords (`Password@1234`), marked as active, verified, and approved.

### Step 2: Extract Existing Local Accounts into Dataset
```powershell
node load-testing/data/generate_dummy_users.js --extract
```

### Step 3: Cleanup Test Accounts After Testing
```powershell
node load-testing/data/generate_dummy_users.js --cleanup
```

---

## 5. Workload Scenarios & Concurrency Profiles

All scripts support dynamic scenario switching via the `-e SCENARIO=<name>` CLI parameter:

| Scenario Name | Target VUs | Duration Profile | Use Case |
| :--- | :--- | :--- | :--- |
| `baseline_30` | **30 VUs** | 30s ramp &rarr; 3m steady &rarr; 30s ramp-down | Baseline sanity & latency verification |
| `initial_100` | **100 VUs** | 1m ramp &rarr; 2m to 100 &rarr; 5m steady | First wave load verification |
| `medium_200` | **200 VUs** | 2m ramp &rarr; 5m steady &rarr; 1m ramp-down | 50% expected peak capacity |
| `expected_400` | **400 VUs** | 2m ramp to 150 &rarr; 3m to 300 &rarr; 2m to 400 &rarr; **7m steady** | **Target 400 student onboarding SLA** |
| `capacity_500` | **500 VUs** | 5m ramp &rarr; 5m steady &rarr; 2m ramp-down | Boundary test (+25% above peak) |
| `stress_700` | **700 VUs** | 3m to 300 &rarr; 3m to 500 &rarr; 3m to 700 &rarr; 5m peak | System degradation and breaking point |
| `spike_400` | **400 VUs** | 10s baseline &rarr; **30s spike to 400** &rarr; 3m hold | Class arrival / sudden bell curve spike |
| `sanity_quick` | **5 VUs** | 30 seconds constant | Rapid local sanity check |

---

## 6. How to Run Tests

### Using the PowerShell Orchestrator (`run_tests.ps1`)

#### Run Default 400-Student Journey Test:
```powershell
.\load-testing\run_tests.ps1 -Test 08_full_student_journey -Scenario expected_400
```

#### Run Spike Test (Sudden jump to 400 VUs):
```powershell
.\load-testing\run_tests.ps1 -Test 08_full_student_journey -Scenario spike_400
```

#### Run Stress Test up to 700 Virtual Users:
```powershell
.\load-testing\run_tests.ps1 -Test 02_student_dashboard -Scenario stress_700
```

#### Run All 7 Test Suites Sequentially:
```powershell
.\load-testing\run_tests.ps1 -Test all -Scenario initial_100
```

---

### Direct k6 CLI Commands

#### 1. Login Load Test
```powershell
k6 run -e SCENARIO=expected_400 load-testing/tests/01_login_load.js
```

#### 2. Student Dashboard Test (Target SLA: p95 < 1s)
```powershell
k6 run -e SCENARIO=expected_400 load-testing/tests/02_student_dashboard.js
```

#### 3. Study Materials & Document Download Test
```powershell
k6 run -e SCENARIO=expected_400 load-testing/tests/03_study_materials.js
```

#### 4. Attendance Concurrency Test
```powershell
k6 run -e SCENARIO=expected_400 load-testing/tests/04_attendance.js
```

#### 5. Assessment Loading & Question Retrieval Test
```powershell
k6 run -e SCENARIO=expected_400 load-testing/tests/05_assessment.js
```

#### 6. Coding Platform & Safe Execution Test
```powershell
k6 run -e SCENARIO=medium_200 load-testing/tests/06_coding_platform.js
```

#### 7. Admin & Mentor Dashboard Test
```powershell
k6 run -e SCENARIO=baseline_30 load-testing/tests/07_admin_mentor_dashboard.js
```

#### 8. Full 400-Student Peak Onboarding Simulation
```powershell
k6 run -e SCENARIO=expected_400 load-testing/tests/08_full_student_journey.js
```

---

## 7. Automated Test Reports

Every test run automatically generates two artifacts in `load-testing/reports/`:
1. **Interactive HTML Executive Report:** (`<test_name>_<timestamp>.html`)
   - Visual Pass/Fail SLA badge.
   - Total requests, throughput (req/s), and error percentage.
   - Exact latency percentiles: min, median, p90, p95, p99, and max.
2. **Full JSON Metrics Dump:** (`<test_name>_<timestamp>.json`)
   - Machine-readable raw metrics for CI/CD pipelines or Grafana dashboards.

To view your report, simply double-click the `.html` file or open it in any browser:
```powershell
Start-Process "load-testing/reports/08_full_student_journey_*.html"
```

---

## 8. Infrastructure Monitoring Guide

While load tests are running, monitor the following metrics in real-time across your stack:

### A. Linux VPS / Backend Monitoring (PM2, Node.js, Nginx)

1. **PM2 Process Monitoring:**
   ```bash
   pm2 monit
   ```
   *Watch for:* Memory creep approaching 1.2 GB per Node process (Node default heap limit). If memory spikes, ensure cluster mode is running.

2. **System CPU & Memory:**
   ```bash
   htop
   # or
   vmstat 1 60
   ```
   *Threshold:* Sustained CPU above 85% indicates need for Node.js clustering across more CPU cores.

3. **Nginx Connection Errors:**
   ```bash
   tail -f /var/log/nginx/error.log
   ```
   *Watch for:* `worker_connections are not enough` or `upstream timed out`.
   *Fix:* Increase `worker_connections 2048;` in `/etc/nginx/nginx.conf`.

---

### B. MySQL / Aiven Cloud Monitoring

1. **Active Database Connections:**
   Run in MySQL client during the 400-user peak:
   ```sql
   SHOW STATUS LIKE 'Threads_connected';
   SHOW STATUS LIKE 'Max_used_connections';
   SHOW VARIABLES LIKE 'max_connections';
   ```
   *Threshold:* `Max_used_connections` must stay safely below Aiven's plan limit (typically 100 to 250 depending on tier).

2. **Slow Queries Log:**
   ```sql
   SHOW STATUS LIKE 'Slow_queries';
   ```
   Any query taking > 200ms must be indexed on `(user_id, created_at)` or `(batch_id, is_active)`.

3. **Connection Pool Utilization in TrainX (`Backend/src/config/db.js`):**
   - Current setting: `connectionLimit: 40`, `queueLimit: 500`.
   - Under 400 users, each connection serves queries in 5–15ms. 40 connections can execute ~2,500 queries/sec.
   - If `DB_CONNECTION_LIMIT` is set too high (e.g. 200), Node.js may exceed Aiven's max connection ceiling and get rejected. Keep it around **30–50** per PM2 instance.

---

## 9. Performance Target Checklist for 400 Students

Before signing off on onboarding 400 students, verify that your test results satisfy all 5 criteria:

- [ ] **Global API Error Rate < 1.0%** (zero 500/502/503 errors under sustained load).
- [ ] **Global p95 Latency < 500 ms** across standard REST calls.
- [ ] **Student Dashboard p95 < 1000 ms** (1.0s maximum perceived latency).
- [ ] **Zero Database Connection Failures** (no `ECONNREFUSED` or `ER_CON_COUNT_ERROR`).
- [ ] **Zero Unhandled Node.js Process Crashes** in PM2 logs.

---

## 10. Bottleneck Troubleshooting Runbook

| Symptom | Probable Root Cause | Recommended Architectural Fix |
| :--- | :--- | :--- |
| **HTTP 429 Too Many Requests** | `authLimiter` rate limit hit during login spikes | Adjust `max: 2000` in `app.js` for campus IP addresses or whitelist campus proxy range. |
| **HTTP 504 Gateway Timeout** | A single unindexed database query blocks pool threads | Run `EXPLAIN SELECT ...` on slow queries; add composite indices on `(user_id, batch_id)`. |
| **p95 Latency > 1500ms on Dashboard** | Dashboard is performing multiple unbatched sequential queries | Ensure `getStudentDashboard` uses `Promise.all()` or a consolidated SQL join. |
| **`ER_CON_COUNT_ERROR` on Aiven** | Total PM2 instances &times; pool size exceeds Aiven limits | If running PM2 in cluster with 4 instances, set `DB_CONNECTION_LIMIT=20` (4 &times; 20 = 80 &le; 100 max). |
| **Docker Runner Freezes during Code Submit** | Too many concurrent compilers spawned simultaneously | Enforce a BullMQ/Redis execution queue with concurrency limit = CPU cores &minus; 1. |
