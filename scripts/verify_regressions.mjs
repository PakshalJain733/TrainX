import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { matchesInteractiveExpected } from '../Backend/src/socket/code.socket.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

let passed = 0;
let failed = 0;

function check(name, condition, detail = '') {
  if (condition) {
    passed++;
    console.log(`PASS: ${name}`);
  } else {
    failed++;
    console.error(`FAIL: ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

function readText(relPath) {
  return fs.readFileSync(path.join(root, relPath), 'utf8');
}

// 1. Output matcher behavior regressions
const diamond = '    *\n   * *\n  *   *\n *     *\n*       *\n *     *\n  *   *\n   * *\n    *';
const tttExp = '1 2 3 \n4 5 6 \n7 8 9 \nPlayer X, enter position (1-9):\n\nX 2 3 \nPlayer X Wins!\n\nFinal Board:\nX 2 3 ';
const tttAct = '1 2 3  \n4 5 6  \n7 8 9  \nPlayer X, enter position(1-9):\nX 2 3 \n\nPlayer X Wins!\nFinal Board: \nX 2 3  ';

check('Hollow Diamond exact match', matchesInteractiveExpected(diamond, diamond, 'exact') === true);
check('Hollow Diamond flexible match', matchesInteractiveExpected(diamond, diamond, 'flexible') === true);
check('Hollow Diamond leading blank newline (exact)', matchesInteractiveExpected(`\n${diamond}\n`, diamond, 'exact') === true);
check('Hollow Diamond leading blank newline (flexible)', matchesInteractiveExpected(`\n${diamond}\n`, diamond, 'flexible') === true);
check('Hollow Diamond trimmed line 0 (flexible)', matchesInteractiveExpected(diamond, diamond.trim(), 'flexible') === true);
check('Hollow Diamond left-aligned rejected (exact)', matchesInteractiveExpected('*\n* *\n*   *\n*     *\n*       *\n*     *\n*   *\n* *\n*', diamond, 'exact') === false);
check('Hollow Diamond solid rejected (exact)', matchesInteractiveExpected('    *\n   ***\n  *****\n *******\n*********\n *******\n  *****\n   ***\n    *', diamond, 'exact') === false);
check('Tic-Tac-Toe spacing/blank lines (flexible)', matchesInteractiveExpected(tttAct, tttExp, 'flexible') === true);
check('Tic-Tac-Toe spacing/blank lines (exact strict)', matchesInteractiveExpected(tttAct, tttExp, 'exact') === false);
check('Numbers spacing 12 3 vs 1 2 3 rejected', matchesInteractiveExpected('12 3\n4 5 6', '1 2 3\n4 5 6', 'flexible') === false);

// 2. Permanent static regression guardrails
const codeSocket = readText('Backend/src/socket/code.socket.js');
check(
  'code.socket.js preserves leading spaces on line 1 (no .trim())',
  !codeSocket.includes("stdoutChunks.join('').trim()"),
  'Found stdoutChunks.join("").trim() which breaks centered/hollow patterns'
);
check(
  'code.socket.js adds newline before multi-line expected output',
  codeSocket.includes("includes('\\n') ? '\\n' : ' '")
);

const adminReports = readText('Backend/src/controllers/adminReports.controller.js');
check(
  'adminReports.controller.js does not select nonexistent aa.incorrect_count',
  !adminReports.includes('aa.incorrect_count'),
  'Found aa.incorrect_count which silently breaks quiz history queries'
);
check(
  'adminReports.controller.js syncs student_quiz_completions',
  adminReports.includes('FROM student_quiz_completions')
);

const codeExecutor = readText('Backend/src/services/code.executor.service.js');
check(
  'code.executor.service.js avoids 64MB JVM stack regression',
  !codeExecutor.includes('-Xss64m') && codeExecutor.includes('-XX:TieredStopAtLevel=1')
);

const leaderboard = readText('Frontend/src/pages/Admin/Components/AD_Leaderboard.jsx');
check(
  'AD_Leaderboard.jsx guards short dept codes against substring match',
  !leaderboard.includes('(studentDept.includes(targetName) || targetName.includes(studentDept))')
);

const codingPlatform = readText('Frontend/src/pages/Student/Components/ST_CodingPlatform.jsx');
check(
  'ST_CodingPlatform.jsx keeps DevTools detection',
  codingPlatform.includes('devtools_open')
);
check(
  'ST_CodingPlatform.jsx keeps Mentor/exemption copy-paste unlock',
  codingPlatform.includes('preventCopyPaste={!isLocalhost && !allowCopyPaste && !isMentorView}')
);

const assessmentCtrl = readText('Backend/src/controllers/assessment.controller.js');
check(
  'assessment.controller.js markQuizCompleted does not silently fail on attempted_questions',
  !assessmentCtrl.includes('markQuizCompleted') || !assessmentCtrl.slice(assessmentCtrl.indexOf('markQuizCompleted')).includes('attempted_questions')
);

const initDb = readText('Backend/src/config/init_db.js');
check(
  'init_db.js runs idempotent syncQuizCompletionsToAttempts backfill',
  initDb.includes('syncQuizCompletionsToAttempts')
);

console.log(`\nRegression suite summary: ${passed} passed, ${failed} failed.`);
if (failed > 0) process.exit(1);
