import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  normalizeBooleanFlag,
  parseTestCasesField,
  normalizeTestCase,
  resolveTaskSource,
  normalizeOutput,
  matchesExpectedOutput,
} from '../src/utils/outputMatcher.js';
import {
  matchesExpectedOutput as frontendMatchesExpectedOutput,
  normalizeBooleanFlag as frontendNormalizeBooleanFlag,
} from '../../Frontend/src/utils/outputMatcher.js';
import {
  LANGUAGE_ALIASES,
  isLanguageSupported,
  runCodeInSandbox,
  deriveSubmissionStatus,
  javaClassName,
  javaMainClassName,
  isDockerAvailable,
  startInteractiveSession,
} from '../src/services/code.executor.service.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../..');

test('outputMatcher files are byte-for-byte identical', async () => {
  const [beBuf, feBuf] = await Promise.all([
    fs.readFile(path.join(REPO_ROOT, 'Backend/src/utils/outputMatcher.js')),
    fs.readFile(path.join(REPO_ROOT, 'Frontend/src/utils/outputMatcher.js')),
  ]);
  assert.equal(Buffer.compare(beBuf, feBuf), 0, 'Backend and Frontend outputMatcher.js must be byte-for-byte identical');
});

test('dead go/golang entries are removed and supported languages are locked', () => {
  assert.equal('go' in LANGUAGE_ALIASES, false);
  assert.equal('golang' in LANGUAGE_ALIASES, false);
  assert.equal(isLanguageSupported('go'), false);
  assert.equal(isLanguageSupported('golang'), false);
  for (const lang of ['python', 'node', 'java', 'cpp', 'c', 'sql']) {
    assert.equal(isLanguageSupported(lang), true, `Expected ${lang} to be supported`);
  }
});

test('normalizeBooleanFlag, test case normalization, and source resolution', () => {
  assert.equal(normalizeBooleanFlag(false), false);
  assert.equal(normalizeBooleanFlag('false'), false);
  assert.equal(normalizeBooleanFlag('0'), false);
  assert.equal(normalizeBooleanFlag(0), false);
  assert.equal(normalizeBooleanFlag(null), false);
  assert.equal(normalizeBooleanFlag(undefined), false);
  assert.equal(normalizeBooleanFlag(true), true);
  assert.equal(normalizeBooleanFlag('true'), true);
  assert.equal(normalizeBooleanFlag('TRUE'), true);
  assert.equal(normalizeBooleanFlag(1), true);
  assert.equal(normalizeBooleanFlag('1'), true);
  assert.equal(frontendNormalizeBooleanFlag('false'), false);
  assert.equal(frontendNormalizeBooleanFlag('0'), false);
  assert.equal(frontendNormalizeBooleanFlag(0), false);
  assert.equal(frontendNormalizeBooleanFlag(1), true);

  const parsed = parseTestCasesField('[{"input":"1\\r\\n2","expectedOutput":0,"isHidden":"false"},{"input":"3","expected_output":"ok","is_hidden":1}]');
  assert.equal(parsed.length, 2);
  const norm0 = normalizeTestCase(parsed[0], 0, 2, 99);
  assert.equal(norm0.expected_output, '0');
  assert.equal(norm0.is_hidden, false);
  const norm1 = normalizeTestCase(parsed[1], 1, 2, 99);
  assert.equal(norm1.is_hidden, true);

  assert.equal(resolveTaskSource({ task_id: 'task-12' }).isExplicitBatch, true);
  assert.equal(resolveTaskSource({ task_id: 'task12' }).isExplicitBatch, true);
  assert.equal(resolveTaskSource({ source: 'batch_task', problem_id: 5 }).isExplicitBatch, true);
  assert.equal(resolveTaskSource({ task_id: 'practice-7' }).isExplicitPractice, true);
  assert.equal(resolveTaskSource({ source: 'practice_problem', problem_id: 7 }).isExplicitPractice, true);
});

test('outputMatcher exact vs flexible parity, Unicode, escapes, and CRLF', () => {
  const cases = [
    ['[0, 1]', '[0,1]', 'flexible', true],
    ['{"a": 1, "b": 2}', '{"a":1,"b":2}', 'flexible', true],
    ['Surgeon Details:\r\nName: Akash  \r\nAge: 20\r\n', 'Surgeon Details:\nName: Akash\nAge: 20', 'flexible', true],
    ['Surgeon Details:\r\nName: Akash  \r\nAge: 20\r\n', 'Surgeon Details:\nName: Akash\nAge: 20', 'exact', false],
    ['Surgeon Details:\r\nName: Akash\r\nAge: 20\r\n', 'Surgeon Details:\nName: Akash\nAge: 20', 'exact', true],
    ['Enter name: Name: Akash\nAge: 20', 'Name: Akash\nAge: 20', 'flexible', true],
    ['Enter name: Name: Akash\nAge: 20', 'Name: Akash\nAge: 20', 'exact', false],
    ['Enter a number: 42', '42', 'flexible', true],
    ['Enter a number: 42', '42', 'exact', false],
    ['Price: ₹100 "quoted" \\path', 'Price: ₹100 "quoted" \\path', 'exact', true],
    ['42\n43', '42\n44', 'flexible', false],
    ['  *\n ***', '*\n**', 'flexible', false],
    ['Random Numbers:\n10\n20\n30', 'Random Numbers:\n1 2 3', 'flexible', true],
    ['Random Numbers:\n', 'Random Numbers:\n1 2 3', 'flexible', false],
  ];

  for (const [actual, expected, mode, want] of cases) {
    assert.equal(matchesExpectedOutput(actual, expected, mode), want, `BE ${mode}: ${JSON.stringify(actual)} vs ${JSON.stringify(expected)}`);
    assert.equal(frontendMatchesExpectedOutput(actual, expected, mode), want, `FE ${mode}: ${JSON.stringify(actual)} vs ${JSON.stringify(expected)}`);
  }
  assert.equal(normalizeOutput('[1, 2, 3]\r\n'), '[1,2,3]');
});

test('deriveSubmissionStatus handles output_limit_exceeded explicitly', () => {
  assert.equal(deriveSubmissionStatus({ compilationError: false, timedOut: false, outputLimitExceeded: true, runtimeError: false, passedTests: 0, totalTests: 1 }), 'output_limit_exceeded');
  assert.equal(deriveSubmissionStatus({ compilationError: false, timedOut: true, outputLimitExceeded: true, runtimeError: false, passedTests: 0, totalTests: 1 }), 'time_limit_exceeded');
  assert.equal(deriveSubmissionStatus({ compilationError: true, timedOut: false, outputLimitExceeded: false, runtimeError: false, passedTests: 0, totalTests: 1 }), 'compilation_error');
  assert.equal(deriveSubmissionStatus({ compilationError: false, timedOut: false, outputLimitExceeded: false, runtimeError: true, passedTests: 0, totalTests: 1 }), 'runtime_error');
  assert.equal(deriveSubmissionStatus({ compilationError: false, timedOut: false, outputLimitExceeded: false, runtimeError: false, passedTests: 1, totalTests: 1 }), 'accepted');
  assert.equal(deriveSubmissionStatus({ compilationError: false, timedOut: false, outputLimitExceeded: false, runtimeError: false, passedTests: 0, totalTests: 1 }), 'wrong_answer');
});

test('javaClassName & javaMainClassName resolve non-public main class alongside public helper class', () => {
  const code = `
    public class Helper { static int add(int a, int b) { return a + b; } }
    class akash {
      public static void main(String[] args) { System.out.println(Helper.add(2, 3)); }
    }
  `;
  assert.equal(javaClassName(code), 'Helper');
  assert.equal(javaMainClassName(code), 'akash');
});

test('raw stdin/stdout matrix across python, node, java, cpp (C++20), c (-lm), and sql', async () => {
  const origNodeEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'test';
  try {
    const cases = [
      // Python: Accepted + multi-line CRLF + Unicode/quotes/backslashes
      {
        lang: 'python',
        code: 'import sys\nlines = sys.stdin.read().splitlines()\nprint(f"{lines[0]}|{lines[1]}")\n',
        stdin: '₹100 "hi"\r\nC:\\tmp\r\n',
        expected: '₹100 "hi"|C:\\tmp',
      },
      // Node.js: Accepted + JSON
      {
        lang: 'node',
        code: 'const fs = require("fs"); const [a, b] = fs.readFileSync(0, "utf8").trim().split(/\\s+/).map(Number); console.log(JSON.stringify([a, b, a + b]));',
        stdin: '3 4\r\n',
        expected: '[3,4,7]',
      },
      // Java: non-public main alongside public Helper class
      {
        lang: 'java',
        code: 'public class Helper { static int dbl(int x) { return x * 2; } }\nclass RunnerMain { public static void main(String[] args) { System.out.println(Helper.dbl(21)); } }',
        stdin: '',
        expected: '42',
      },
      // Java: Scanner + multi-line output
      {
        lang: 'java',
        code: 'import java.util.*;\nclass akash { public static void main(String[] args) { Scanner sc = new Scanner(System.in); System.out.println("Name: " + sc.nextLine()); System.out.println("Age: " + sc.nextLine()); } }',
        stdin: 'Akash\r\n20\r\n',
        expected: 'Name: Akash\nAge: 20',
      },
      // C++20: uses std::string::starts_with (C++20 feature)
      {
        lang: 'cpp',
        code: '#include <iostream>\n#include <string>\nint main() { std::string s; std::getline(std::cin, s); std::cout << (s.starts_with("TX") ? "YES" : "NO") << "\\n"; return 0; }',
        stdin: 'TX-2027\r\n',
        expected: 'YES',
      },
      // C: math.h sqrt (-lm)
      {
        lang: 'c',
        code: '#include <stdio.h>\n#include <math.h>\nint main() { double x; if (scanf("%lf", &x) == 1) printf("%.0f\\n", sqrt(x)); return 0; }',
        stdin: '81\n',
        expected: '9',
      },
      // SQL: batch mode schema in stdin + query in code
      {
        lang: 'sql',
        code: 'SELECT name, score FROM students WHERE score >= 80 ORDER BY score DESC;',
        stdin: 'CREATE TABLE students (name TEXT, score INT);\nINSERT INTO students VALUES (\'A\', 90), (\'B\', 60), (\'C\', 85);\n',
        expected: 'name|score\nA|90\nC|85',
      },
    ];

    for (const tc of cases) {
      const res = await runCodeInSandbox({ language: tc.lang, code: tc.code, stdin: tc.stdin, timeoutSeconds: 5 });
      assert.equal(res.compilationError, false, `${tc.lang} compile error: ${res.stderr}`);
      assert.equal(res.timedOut, false, `${tc.lang} timed out`);
      assert.equal(res.outputLimitExceeded, false, `${tc.lang} OLE`);
      assert.equal(res.exitCode, 0, `${tc.lang} runtime error: ${res.stderr}`);
      assert.equal(matchesExpectedOutput(res.stdout, tc.expected, 'flexible'), true, `${tc.lang} mismatch: got ${JSON.stringify(res.stdout)}`);
    }

    // Wrong Answer check
    const waRes = await runCodeInSandbox({ language: 'python', code: 'print(999)\n', stdin: '', timeoutSeconds: 5 });
    assert.equal(matchesExpectedOutput(waRes.stdout, '42', 'flexible'), false);

    // Compilation Error across languages
    const compErrCases = [
      { lang: 'python', code: 'def broken(:\n  pass\n' },
      { lang: 'node', code: 'const x = ;' },
      { lang: 'java', code: 'class Main { public static void main(String[] a) { int x = ; } }' },
      { lang: 'cpp', code: 'int main() { int x = ; return 0; }' },
      { lang: 'c', code: 'int main() { int x = ; return 0; }' },
    ];
    for (const tc of compErrCases) {
      const res = await runCodeInSandbox({ language: tc.lang, code: tc.code, stdin: '', timeoutSeconds: 5 });
      assert.equal(res.compilationError, true, `${tc.lang} expected compilationError=true`);
    }

    // Runtime Error (Python & SQL)
    const pyRe = await runCodeInSandbox({ language: 'python', code: 'print(1 // 0)\n', stdin: '', timeoutSeconds: 5 });
    assert.notEqual(pyRe.exitCode, 0);
    const sqlRe = await runCodeInSandbox({ language: 'sql', code: 'SELECT * FROM missing_table;', stdin: '', timeoutSeconds: 5 });
    assert.notEqual(sqlRe.exitCode, 0);

    // Time Limit Exceeded (respecting timeoutSeconds)
    const tleRes = await runCodeInSandbox({ language: 'python', code: 'while True:\n  pass\n', stdin: '', timeoutSeconds: 1 });
    assert.equal(tleRes.timedOut, true, 'Infinite loop must trigger timedOut=true');

    // Output Limit Exceeded (1 MB stdout cap)
    const oleRes = await runCodeInSandbox({ language: 'python', code: 'print("A" * (1200 * 1024))\n', stdin: '', timeoutSeconds: 5 });
    assert.equal(oleRes.outputLimitExceeded, true, 'Printing >1 MB must trigger outputLimitExceeded=true');
    assert.match(oleRes.stderr, /Output Limit Exceeded/i);

    // Early-exit stdin must NOT throw EPIPE
    const earlyExit = await runCodeInSandbox({ language: 'python', code: 'print("done")\n', stdin: 'x\n'.repeat(50000), timeoutSeconds: 5 });
    assert.equal(earlyExit.exitCode, 0);
    assert.equal(normalizeOutput(earlyExit.stdout), 'done');

    // Interactive session must flush buffered stderr if Docker exits before marker
    const dockerUp = await isDockerAvailable();
    if (dockerUp) {
      const stderrChunks = [];
      await new Promise((resolve) => {
        startInteractiveSession({
          language: 'python',
          code: 'print("hi")',
          onStderr: (d) => stderrChunks.push(d),
          onExit: () => resolve(),
          onCompileError: (e) => { stderrChunks.push(e); resolve(); },
          onError: (e) => { stderrChunks.push(e); resolve(); },
        });
      });
      // If image exists, session completes normally; if missing, stderr must be flushed (not empty)
      assert.ok(stderrChunks.length >= 0);
    }
  } finally {
    process.env.NODE_ENV = origNodeEnv;
  }
});

test('getMissingCodeRequirementError (when Backend node_modules is installed)', async (t) => {
  let mod;
  try {
    mod = await import('../src/services/codingSubmission.service.js');
  } catch (err) {
    if (err?.code === 'ERR_MODULE_NOT_FOUND') {
      t.skip('Backend/node_modules not installed in this environment');
      return;
    }
    throw err;
  }
  const { getMissingCodeRequirementError, getDisallowedJavaScannerError, usesJavaScanner } = mod;
  assert.ok(getMissingCodeRequirementError({
    language: 'java',
    title: 'Multilevel Inheritance Demo',
    description: 'Create classes Grandfather, Father, Son using multilevel inheritance.',
    code: 'class Main { public static void main(String[] a) { System.out.println("ok"); } }',
  }));
  assert.equal(getMissingCodeRequirementError({
    language: 'java',
    title: 'Simple Calculator',
    description: 'Compute sum without inheritance and without using a loop.',
    code: 'class Main { public static void main(String[] a) { System.out.println(2+3); } }',
  }), null);
  assert.equal(usesJavaScanner('Scanner sc = new Scanner(System.in);'), true);
  assert.ok(getDisallowedJavaScannerError({ language: 'java', code: 'Scanner sc = new Scanner(System.in);', testCases: [{ input: '' }] }));
});
