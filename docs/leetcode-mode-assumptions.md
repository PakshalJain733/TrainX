# LeetCode Mode (`execution_mode = 'leetcode'`) — Architecture & Design Assumptions

## 1. Reference Screenshots Used
The prompt referenced 9 views (10 image attachments were provided in chat, two of which showed Compile Error variations):
1. **Description Top (`media_1797285005393_45d1f601.png`):** Title, Easy/Topics/Companies/Hint pills, statement with inline code chips, Example 1, sticky bottom action bar.
2. **Code + Compile Error (`media_1797285005393_ed196ad0.png`):** Code header, toolbar (`Java v`, `Auto`, `{}` format, `↺` reset, expand), `Saving...`, `Ln X, Col Y`, drag pill, Compile Error (`Line 10: error: ';' expected`).
3. **Compile Error Multi-Error (`media_1797285005550_b7bc255e.png`):** Multiple stacked compiler errors inside `#3a2a2a` block with thin vertical scrollbar.
4. **Example 3 & Constraints (`media_1797285005554_c071ae28.png`):** Constraints bullets rendered as inline code chips with real `<sup>` superscripts (`10⁴`, `10⁹`).
5. **Testcase Tab (`media_1797285005576_7a84ecf6.png`):** `Case 1`, `Case 2`, `Case 3`, `+` pills, labeled parameter inputs (`nums =`, `target =`) with blue focus border, `</> Source` & `?` footer.
6. **Test Result Detail (`media_1797285005569_8073a47d.png`):** `Output` block with copy-to-clipboard icon and `Expected` block below.
7. **Test Result Accepted Header (`media_1797285005577_18ed8bb5.png`):** Green `Accepted` + `Runtime: 0 ms`, green check-square case pills, `Input` parameter blocks.
8. **Compile Error EOF (`media_1797285005576_53a0e2f1.png`):** `Line 17: error: reached end of file while parsing`.
9. **Code Editor + Collapsed Console (`media_1797285005578_6de9defd.png` & `media_1797285005580_f69a8bc9.png`):** Collapsed console bar showing only `Testcase | Test Result` tabs; `"log in / sign up"` banner is intentionally omitted because Training Portal students are already authenticated.

---

## 2. UI & Interaction Decisions
- **Theme & Colors:** Page `#1a1a1a`, cards `#282828` (10px radius, 8px gap), inner blocks `#333333`–`#3a3a3a` (8px radius), Accepted `#2cbb5d`, Wrong Answer / Error `#ef4743`, Easy `#00b8a3`, Medium `#ffb800`, Hard `#ff375f`.
- **Left Card Tabs (`Description | Editorial | Solutions | Submissions`):**
  - `Editorial` and `Solutions` render admin-authored content when provided, or a clean dark empty state when absent (no fake problem data).
  - `Submissions` shows both the clickable submission history table and the full detail view (Accepted/Wrong Answer/CE/RE/TLE/MLE, `x / y testcases passed`, Runtime, Memory, first failing case respecting `is_secret`, and submitted code).
- **Sticky Bottom Action Bar (Description):** Renders the icon layout cleanly; bookmark (`localStorage`) and share (copy link) are functional; no fake global vote counts.
- **Keyboard Shortcuts:**
  - `Ctrl+'` / `Cmd+'` → **Run**
  - `Ctrl+Enter` / `Cmd+Enter` → **Submit**
- **Auto-Save:** Debounced (600ms) save to `localStorage` keyed by `tx_lc_code_${taskId}_${lang}`, showing `Saving...` while pending and `Saved` once persisted. Restored on reload and language switch.

---

## 3. Execution, Isolation & Measurement Decisions
- **Single Container Per Run/Submit:** One `docker run` container executes all cases for that Run or Submit sequentially inside the container against `/workspace/cases.json`, enforcing per-case time limits inside the driver plus an overall container watchdog timeout (`EXEC_TIMEOUT`).
- **Separate Files & Line-Number Preservation:**
  - **Java:** Student code in `Solution.java` (same-line prefix `import java.util.*; import java.math.*; ` on line 1 so line numbers never shift); driver in `Main.java`.
  - **Python:** Student code in `solution.py` (same-line prefix `from typing import List, Optional, Dict, Tuple, Set; import collections, heapq, bisect, math, itertools; ` on line 1); driver in `driver.py`.
  - **JavaScript:** Student code in `solution.js`; driver in `driver.js`.
  - **C++:** Student code in `solution.cpp`; driver in `driver.cpp`, compiled with `-include driver_prelude.hpp` so no lines are added to `solution.cpp`.
  - **C:** Student code in `solution.c` using LeetCode-style size & `returnSize` / `returnColumnSizes` parameters; driver in `driver.c`, compiled with `-include driver_prelude.h`.
- **Tamper-Proof Result Channel:**
  - Driver writes structured per-case results to `/workspace/results.json` AND/OR emits a random per-run cryptographic delimiter (`__TX_RES_<16-hex>__`) so student `stdout` (`System.out.println`, `print`, `cout`, `printf`, `console.log`) can never forge a verdict.
- **JSON Parsing & Comparison:**
  - Zero-dependency hand-written JSON parsers/serializers generated inside `Main.java`, `driver.cpp`, and `driver.c` (plus native `json` in Python and `JSON` in Node.js) so no external Docker image rebuild is required.
  - Results are parsed as JSON and deep-compared honoring `any_order` (sorted normalized comparison for arrays) and `float_tolerance` (default `1e-5`).
- **`memory_kb` Measurement:**
  - Measured inside the driver per run using OS/runtime peak memory APIs:
    - **C / C++:** `getrusage(RUSAGE_SELF).ru_maxrss` (Linux reports KB directly).
    - **Python:** `resource.getrusage(resource.RUSAGE_SELF).ru_maxrss` (KB on Linux).
    - **Java:** `(Runtime.getRuntime().totalMemory() - Runtime.getRuntime().freeMemory()) / 1024` (sampled peak across cases in KB).
    - **Node.js:** `Math.round(process.memoryUsage().rss / 1024)` (RSS in KB).
- **Backward Compatibility:**
  - `'testcase'` and `'interactive'` modes, `reference_solution`, and all existing Admin/Trainer/Student flows remain completely intact.
