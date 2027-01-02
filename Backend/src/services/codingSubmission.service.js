import { appCache } from '../utils/simpleCache.js';
import {
  findStudentById,
  findCodingProblemById,
  findCodingTestCasesByProblemId,
  createSubmissionModel,
  getSubmissionByIdModel,
  getStudentSubmissionsModel,
} from '../models/codingSubmission.model.js';
import {
  runCodeInSandbox,
  normalizeOutput,
  deriveSubmissionStatus,
  getCanonicalLanguage,
} from './code.executor.service.js';
import { query } from '../config/db.js';
import { formatISTDateTime } from '../utils/dateTime.js';
import { isTaskPublished } from '../utils/taskSchedule.js';
import { runLeetCodeCasesInSandbox, formatLeetCodeError } from './leetcodeDriver.service.js';
import {
  matchesExpectedOutput,
  normalizeBooleanFlag,
  normalizeTestCase,
  parseTestCasesField,
  resolveTaskSource,
} from '../utils/outputMatcher.js';

export function formatProgramCompileError(language, rawStderr, code) {
  const clean = String(rawStderr || '')
    .replace(/\/workspace\//g, '')
    .replace(/\bMain\.java:/g, 'Solution.java:')
    .replace(/\bmain\.(cpp|c|py|js)/g, 'solution.$1');
  const formatted = formatLeetCodeError(language, clean, code);
  if (formatted && formatted.includes('Line ')) return formatted;
  return String(rawStderr || '')
    .replace(/\/workspace\//g, '')
    .replace(/\b(Main\.java|main\.cpp|main\.c|main\.py|main\.js):/g, 'Line ')
    .trim();
}

export const JAVA_SCANNER_DISALLOWED_MSG =
  'Error: Scanner class is not allowed because this question does not require user input.';

export function usesJavaScanner(code) {
  if (!code || typeof code !== 'string') return false;
  // Strip block comments, line comments, and double-quoted string literals
  const stripped = code
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/.*$/gm, ' ')
    .replace(/"(?:\\.|[^"\\])*"/g, '""');
  return /\bScanner\b/.test(stripped);
}

export function getDisallowedJavaScannerError({ language, code, testCases = [] }) {
  if (getCanonicalLanguage(language) !== 'java') return null;
  if (!Array.isArray(testCases) || testCases.length === 0) return null;
  const questionRequiresInput = testCases.some((tc) => String(tc?.input ?? '').trim() !== '');
  if (questionRequiresInput) return null;
  return usesJavaScanner(code) ? JAVA_SCANNER_DISALLOWED_MSG : null;
}

function stripJavaCodeNoise(code) {
  return String(code || '')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/.*$/gm, ' ')
    .replace(/"(?:\\.|[^"\\])*"/g, '""')
    .replace(/'(?:\\.|[^'\\])*'/g, "''");
}

function stripSampleAndExampleSections(text) {
  return String(text || '')
    .replace(/\b(?:sample\s+input|sample\s+output|sample\s+test\s+cases|example\s+input|example\s+output|test\s+case\s+\d+)\s*:[\s\S]*?(?=\n\s*\n(?:[A-Z]|$)|$)/gi, ' ');
}

function isPrecededByNegationOrExample(text, index) {
  const before = text.slice(Math.max(0, index - 40), index).toLowerCase();
  return /\b(?:without|do\s+not|don'?t|avoid|not\s+using|no\s+|e\.g\.|for\s+example|such\s+as|like\s+)\s*[,(:]?\s*$/.test(before);
}

/**
 * Universal anti-hardcoding & requirement verification for Java tasks.
 * Automatically reads the task title, topic, and description (excluding sample
 * I/O sections, negations, and "e.g." examples) and enforces explicitly
 * requested OOP/language features.
 */
export function getMissingCodeRequirementError({ language, code, title = '', description = '', topic = '' }) {
  if (getCanonicalLanguage(language) !== 'java') return null;
  const rawPrompt = `${title}\n${topic}\n${stripSampleAndExampleSections(description)}`;
  const promptText = rawPrompt.toLowerCase();
  if (!promptText.trim()) return null;

  const stripped = stripJavaCodeNoise(code);

  // 1. Inheritance checks
  const multilevelMatch = promptText.match(/\bmultilevel\s+inheritance\b/);
  const isMultilevel = Boolean(multilevelMatch && !isPrecededByNegationOrExample(promptText, multilevelMatch.index));
  const inhMatch = promptText.match(/\binheritance\b|\binherits\b|\bextends\b|\bsubclass\b|\bchild\s+class\b|\bparent\s+class\b/);
  const asksInheritance =
    isMultilevel ||
    Boolean(inhMatch && !isPrecededByNegationOrExample(promptText, inhMatch.index));
  if (asksInheritance) {
    const extendsMatches = stripped.match(/\bextends\b/g) || [];
    if (isMultilevel && extendsMatches.length < 2) {
      return "Requirement not met: This multilevel inheritance task requires at least 2 'extends' relationships (e.g., class Father extends Grandfather and class Son extends Father). Hardcoded output is not allowed.";
    }
    if (extendsMatches.length < 1) {
      return "Requirement not met: This inheritance task requires using the 'extends' keyword to inherit from a parent class. Hardcoded output is not allowed.";
    }
  }

  // 2. Interface / implements check
  const ifaceMatch = promptText.match(/\b(?:create\s+an?\s+interface|implements\s+an?\s+interface|use\s+the\s+implements\s+keyword)\b/);
  if (ifaceMatch && !isPrecededByNegationOrExample(promptText, ifaceMatch.index)) {
    if (!/\binterface\b/.test(stripped) || !/\bimplements\b/.test(stripped)) {
      return "Requirement not met: This task requires defining an 'interface' and using 'implements'. Hardcoded output is not allowed.";
    }
  }

  // 3. Abstract class check
  const absMatch = promptText.match(/\babstract\s+class\b|\babstract\s+method\b/);
  if (absMatch && !isPrecededByNegationOrExample(promptText, absMatch.index)) {
    if (!/\babstract\b/.test(stripped)) {
      return "Requirement not met: This task requires using the 'abstract' keyword as described. Hardcoded output is not allowed.";
    }
  }

  // 4. Exception handling check
  const excMatch = promptText.match(/\bexception\s+handling\b|\btry\s*[-/]\s*catch\b|\btry\s+and\s+catch\b/);
  if (excMatch && !isPrecededByNegationOrExample(promptText, excMatch.index)) {
    if (!/\btry\b/.test(stripped) || !/\bcatch\b/.test(stripped)) {
      return "Requirement not met: This task requires exception handling using 'try' and 'catch'. Hardcoded output is not allowed.";
    }
  }

  // 5. Random numbers check
  const randMatch = promptText.match(/\brandom\s+numbers?\b|\bjava\.util\.random\b|\brandom\s+class\b/);
  if (randMatch && !isPrecededByNegationOrExample(promptText, randMatch.index)) {
    if (!/\bRandom\b/.test(stripped) && !/\bMath\s*\.\s*random\s*\(/.test(stripped)) {
      return "Requirement not met: This task requires generating random numbers using Random or Math.random(). Hardcoded numbers are not allowed.";
    }
  }

  // 6. Explicit loop check (only when prompt clearly asks for a loop)
  const loopMatch = promptText.match(/\b(?:using\s+a\s+loop|use\s+a\s+(?:for|while|do-while)\s+loop|using\s+(?:a\s+)?(?:for|while)\s+loop)\b/);
  if (loopMatch && !isPrecededByNegationOrExample(promptText, loopMatch.index)) {
    if (!/\b(?:for|while)\s*\(|\bdo\s*(?:\{|\s)/.test(stripped)) {
      return "Requirement not met: This task requires using a loop (for / while / do-while). Hardcoded output is not allowed.";
    }
  }

  // 7. Explicitly named classes (e.g. "Create a class `Grandfather`" or "class Animal")
  const STOP_CLASSES = new Set([
    'A', 'An', 'The', 'Parent', 'Child', 'Base', 'Sub', 'Super', 'Derived', 'Main',
    'That', 'Which', 'With', 'And', 'Or', 'To', 'In', 'Of', 'For', 'Each', 'Is', 'It',
    'Java', 'Public', 'Private', 'Static', 'Final', 'Simple', 'Custom', 'New', 'Single',
    'Separate', 'Example', 'Sample', 'Program', 'Code', 'Task', 'File', 'Solution',
  ]);
  const classReqRe = /\b(?:[Cc]reate|[Dd]efine|[Aa]dd|[Ww]rite)\s+(?:(?:a|an)\s+)?[Cc]lass\s+[`'"]?([A-Z][A-Za-z0-9_]*)[`'"]?/g;
  const requiredClasses = new Set();
  let cm;
  while ((cm = classReqRe.exec(rawPrompt)) !== null) {
    if (!STOP_CLASSES.has(cm[1]) && !isPrecededByNegationOrExample(rawPrompt, cm.index)) {
      requiredClasses.add(cm[1]);
    }
  }
  for (const cls of requiredClasses) {
    const clsDefRe = new RegExp(`\\b(?:class|record|interface|enum)\\s+${cls}\\b`);
    if (!clsDefRe.test(stripped)) {
      return `Requirement not met: Your code must define the class '${cls}' as requested. Hardcoded output is not allowed.`;
    }
  }

  // 8. Explicitly named methods (e.g. "method eat()" or "method `displayGrandfather()`")
  const methodReqRe = /\b(?:method|function)\s+[`'"]?([a-z][A-Za-z0-9_]*)\s*\(\)/g;
  const requiredMethods = new Set();
  let mm;
  while ((mm = methodReqRe.exec(rawPrompt)) !== null) {
    if (mm[1] !== 'main' && !isPrecededByNegationOrExample(rawPrompt, mm.index)) {
      requiredMethods.add(mm[1]);
    }
  }
  for (const meth of requiredMethods) {
    const methDefRe = new RegExp(`\\b${meth}\\s*\\(`);
    if (!methDefRe.test(stripped)) {
      return `Requirement not met: Your code must define and call the method '${meth}()' as requested. Hardcoded output is not allowed.`;
    }
  }

  return null;
}

/**
 * Safe Evaluation Sandbox Layer:
 * Untrusted code is NEVER executed inside the Node.js process. Every test case
 * is executed inside an isolated `trainx-code-runner` Docker container via
 * `runCodeInSandbox` (network disabled, memory/CPU/PID limits, timeout,
 * read-only root, non-root user). Hidden expected outputs are never included
 * in the returned results.
 */
export const evaluateCodeInSandbox = async ({ submittedCode: code, language, testCases = [], function_name, functionName, output_matching = 'flexible' }) => {
  const effectiveFunctionName = function_name || functionName || null;
  const matchMode = output_matching === 'exact' ? 'exact' : 'flexible';
  if (testCases.length === 0) {
    return {
      sandbox: 'docker',
      total_test_cases: 0,
      passed_test_cases: 0,
      compilation_error: false,
      timed_out: false,
      runtime_error: false,
      execution_time_ms: 0,
      results: [],
    };
  }

  const scannerErr = getDisallowedJavaScannerError({ language, code, testCases });
  if (scannerErr) {
    return {
      sandbox: 'docker',
      total_test_cases: testCases.length,
      passed_test_cases: 0,
      compilation_error: true,
      timed_out: false,
      runtime_error: false,
      execution_time_ms: 0,
      error: scannerErr,
      results: testCases.map((tc, i) => {
        const isHidden = normalizeBooleanFlag(tc.is_hidden ?? tc.isHidden);
        const base = {
          test_case_id: tc.id,
          test_case_number: i + 1,
          is_hidden: isHidden,
          passed: false,
          execution_time_ms: 0,
        };
        return isHidden
          ? base
          : { ...base, input: tc.input, expected_output: tc.expected_output, actual_output: '', stderr: scannerErr };
      }),
    };
  }

  const results = [];
  let passed = 0;
  let compilationError = false;
  let timedOut = false;
  let outputLimitExceeded = false;
  let runtimeError = false;
  let totalExecutionMs = 0;

  const allRuns = await Promise.all(
    testCases.map((tc) =>
      runCodeInSandbox({
        language,
        code,
        stdin: tc.input || '',
        timeoutSeconds: 5,
        function_name: effectiveFunctionName,
      })
    )
  );

  for (let i = 0; i < testCases.length; i++) {
    const tc = testCases[i];
    if (compilationError || timedOut) break;

    const isHidden = normalizeBooleanFlag(tc.is_hidden ?? tc.isHidden);
    const runResult = allRuns[i];
    totalExecutionMs += runResult.executionTime;

    if (runResult.compilationError) {
      compilationError = true;
      results.push({
        test_case_id: tc.id,
        test_case_number: i + 1,
        is_hidden: isHidden,
        passed: false,
        execution_time_ms: runResult.executionTime,
      });
      break;
    }
    if (runResult.timedOut) {
      timedOut = true;
      results.push({
        test_case_id: tc.id,
        test_case_number: i + 1,
        is_hidden: isHidden,
        passed: false,
        timed_out: true,
        execution_time_ms: runResult.executionTime,
      });
      break;
    }
    const isOle = Boolean(runResult.outputLimitExceeded);
    if (isOle) outputLimitExceeded = true;
    if (!isOle && runResult.exitCode !== 0) runtimeError = true;

    const casePassed = !isOle && runResult.exitCode === 0 && matchesExpectedOutput(runResult.stdout, tc.expected_output, matchMode);
    if (casePassed) passed += 1;

    let failureReason = null;
    if (!casePassed) {
      if (runResult.timedOut) {
        failureReason = 'Time Limit Exceeded';
      } else if (runResult.exitCode !== 0) {
        const errLine = runResult.stderr ? String(runResult.stderr).trim().split(/\r?\n/)[0].slice(0, 140) : '';
        failureReason = `Runtime Error (exit code ${runResult.exitCode})${!Boolean(tc.is_hidden) && errLine ? `: ${errLine}` : ''}`;
      } else {
        failureReason = 'Output did not match expected output';
      }
    }

    const base = {
      test_case_id: tc.id,
      test_case_number: i + 1,
      is_hidden: isHidden,
      passed: casePassed,
      failure_reason: failureReason,
      ...(isOle ? { output_limit_exceeded: true, reason: 'Output Limit Exceeded' } : {}),
      execution_time_ms: runResult.executionTime,
    };
    if (isHidden) {
      results.push(base);
    } else {
      results.push({
        ...base,
        input: tc.input,
        expected_output: tc.expected_output,
        actual_output: runResult.stdout,
        stderr: runResult.stderr,
      });
    }
  }

  for (let i = results.length; i < testCases.length; i++) {
    const tc = testCases[i];
    const isHidden = normalizeBooleanFlag(tc.is_hidden ?? tc.isHidden);
    const base = {
      test_case_id: tc.id,
      test_case_number: i + 1,
      is_hidden: isHidden,
      passed: false,
      not_evaluated: true,
      failure_reason: compilationError ? 'Skipped due to compilation error' : (timedOut ? 'Skipped after previous Time Limit Exceeded' : 'Not evaluated'),
    };
    results.push(isHidden ? base : { ...base, input: tc.input, expected_output: tc.expected_output, actual_output: null });
  }

  return {
    sandbox: 'docker',
    total_test_cases: testCases.length,
    passed_test_cases: passed,
    compilation_error: compilationError,
    timed_out: timedOut,
    output_limit_exceeded: outputLimitExceeded,
    runtime_error: runtimeError,
    execution_time_ms: totalExecutionMs,
    results,
  };
};

/**
 * Evaluate a student's code against the stored test cases for a problem using
 * the real Docker sandbox, then persist the result in MySQL.
 * Hidden expected outputs are never included in the payload returned to the
 * client.
 */
export const submitCodeAndSaveService = async ({ student_id, problem_id, code, language, source = null, task_id = null, function_name = null, functionName = null, time_spent_seconds = 0, auto_submitted = false, violation_reason = null, violation_description = null }) => {
  const safeTimeSpentSec = Math.max(0, Math.min(86400, Math.round(Number(time_spent_seconds) || 0)));
  if (!problem_id) {
    const error = new Error('problem_id is required');
    error.statusCode = 400;
    throw error;
  }
  if (code === undefined || code === null || String(code).trim() === '') {
    const error = new Error('source_code is required');
    error.statusCode = 400;
    throw error;
  }
  if (!language || String(language).trim() === '') {
    const error = new Error('language is required');
    error.statusCode = 400;
    throw error;
  }
  if (!student_id) {
    const error = new Error('Authenticated student id is required');
    error.statusCode = 400;
    throw error;
  }

  const student = await findStudentById(student_id);
  if (!student) {
    const error = new Error(`Student with ID ${student_id} not found`);
    error.statusCode = 404;
    throw error;
  }

  const {
    isExplicitPractice,
    isExplicitBatch,
    numericProblemId,
    numericTaskId,
  } = resolveTaskSource({ source, task_id, problem_id });

  // ── ATTEMPT LIMIT: Maximum 3 submissions allowed per practice problem ──
  const targetStudentId = student.id || student_id;
  const targetProbId = parseInt(problem_id, 10);
  let attemptCount = 0;
  let activePracticeRetake = null;
  let activeBatchRetake = null;

  if (!isExplicitBatch && !isNaN(targetProbId)) {
    try {
      // Check if student has a pending retake permission for this practice problem
      const retakeRows = await query(
        `SELECT id, status FROM coding_retake_permissions 
         WHERE target_type = 'practice' AND target_id = ? AND student_id = ? AND status = 'pending' 
         ORDER BY id DESC LIMIT 1`,
        [targetProbId, targetStudentId]
      );
      if (retakeRows && retakeRows.length > 0) {
        activePracticeRetake = retakeRows[0];
      }

      const prevSubmissions = await query(
        `SELECT COUNT(*) as cnt FROM coding_submissions WHERE student_id = ? AND problem_id = ?`,
        [targetStudentId, targetProbId]
      );
      attemptCount = (prevSubmissions && prevSubmissions[0]) ? parseInt(prevSubmissions[0].cnt, 10) : 0;
    } catch (err) {
      console.warn('[submitCodeAndSaveService] check attempt count warning:', err.message);
    }
  }

  let problem = null;
  let testCases = [];
  let isBatchTask = false;
  let batchTaskRecord = null;

  // 1. If explicit practice problem, look in practice_problems FIRST and NEVER treat as batch task
  if (isExplicitPractice) {
    try {
      const pRows = await query('SELECT * FROM practice_problems WHERE id = ? LIMIT 1', [numericProblemId]);
      if (pRows && pRows.length > 0) {
        const requiredLang = pRows[0].language;
        const canonicalRequired = getCanonicalLanguage(requiredLang);
        if (canonicalRequired) {
          const canonicalSubmitted = getCanonicalLanguage(language);
          if (canonicalSubmitted !== canonicalRequired) {
            const error = new Error(`This problem is restricted to ${requiredLang}. Submissions in ${language} are not permitted.`);
            error.statusCode = 400;
            throw error;
          }
        }
        problem = {
          id: pRows[0].id,
          title: pRows[0].title,
          description: pRows[0].description,
          topic: pRows[0].category || '',
          total_marks: pRows[0].points || 100,
          time_limit_ms: parseInt(pRows[0].time_limit_ms, 10) || 5000,
          execution_mode: pRows[0].execution_mode || 'testcase',
          output_matching: pRows[0].output_matching || 'flexible',
        };
        const tcRows = await query('SELECT * FROM coding_test_cases WHERE problem_id = ? ORDER BY id ASC', [numericProblemId]);
        if (tcRows && tcRows.length > 0) {
          testCases = tcRows.map((tc, idx) => normalizeTestCase(tc, idx, tcRows.length, pRows[0].id));
        }
      }
    } catch (e) {
      if (e.statusCode) throw e;
      console.warn('[submitCodeAndSaveService] practice_problems lookup:', e.message);
    }
  }

  // 2. If explicit batch task, look in batch_tasks
  if (!problem && isExplicitBatch) {
    try {
      const candidates = [numericTaskId, numericProblemId].filter((v) => v && !isNaN(v));
      if (candidates.length > 0) {
        const placeholders = candidates.map(() => '?').join(',');
        const bRows = await query(`SELECT * FROM batch_tasks WHERE id IN (${placeholders}) LIMIT 1`, candidates);
        if (bRows && bRows.length > 0) {
          batchTaskRecord = bRows[0];
          isBatchTask = true;
          problem = {
            id: batchTaskRecord.id,
            title: batchTaskRecord.title,
            description: batchTaskRecord.description || '',
            topic: batchTaskRecord.topic || '',
            total_marks: batchTaskRecord.points || 100,
            time_limit_ms: parseInt(batchTaskRecord.time_limit_ms, 10) || 5000,
          };
          const rawCases = parseTestCasesField(batchTaskRecord.test_cases);
          if (rawCases.length > 0) {
            testCases = rawCases.map((tc, idx) => normalizeTestCase(tc, idx, rawCases.length, batchTaskRecord.id));
          }
        }
      }
    } catch (e) {
      console.warn('[submitCodeAndSaveService] batch_tasks lookup fallback:', e.message);
    }
  }

  // 3. Fallback: check practice_problems if not checked yet and not an explicit batch task
  if (!problem && !isExplicitBatch) {
    try {
      const pRows = await query('SELECT * FROM practice_problems WHERE id = ? LIMIT 1', [numericProblemId]);
      if (pRows && pRows.length > 0) {
        const requiredLang = pRows[0].language;
        const canonicalRequired = getCanonicalLanguage(requiredLang);
        if (canonicalRequired) {
          const canonicalSubmitted = getCanonicalLanguage(language);
          if (canonicalSubmitted !== canonicalRequired) {
            const error = new Error(`This problem is restricted to ${requiredLang}. Submissions in ${language} are not permitted.`);
            error.statusCode = 400;
            throw error;
          }
        }
        problem = {
          id: pRows[0].id,
          title: pRows[0].title,
          description: pRows[0].description,
          topic: pRows[0].category || '',
          total_marks: pRows[0].points || 100,
          time_limit_ms: parseInt(pRows[0].time_limit_ms, 10) || 5000,
          execution_mode: pRows[0].execution_mode || 'testcase',
          output_matching: pRows[0].output_matching || 'flexible',
        };
        const tcRows = await query('SELECT * FROM coding_test_cases WHERE problem_id = ? ORDER BY id ASC', [numericProblemId]);
        if (tcRows && tcRows.length > 0) {
          testCases = tcRows.map((tc, idx) => normalizeTestCase(tc, idx, tcRows.length, pRows[0].id));
        }
      }
    } catch (e) {
      if (e.statusCode) throw e;
      console.warn('[submitCodeAndSaveService] practice_problems fallback:', e.message);
    }
  }

  // 4. Fallback to standard coding_problems table
  if (!problem) {
    problem = await findCodingProblemById(problem_id);
    if (!problem) {
      const error = new Error(`Coding problem with ID ${problem_id} not found`);
      error.statusCode = 404;
      throw error;
    }
    testCases = await findCodingTestCasesByProblemId(problem_id);
  }

  const isInteractiveTask = (batchTaskRecord?.execution_mode || problem?.execution_mode) === 'interactive';
  const hasRealTestCases = Array.isArray(testCases) && testCases.some(
    (tc) => String(tc.input || '').trim() !== '' || String(tc.expected_output || '').trim() !== ''
  );

  // If problem has no test cases configured at all
  if (!testCases || testCases.length === 0) {
    if (!isBatchTask && !isInteractiveTask) {
      // In Coding Practice, reject evaluation with a clear informative error to prevent misleading results/marks
      const unconfiguredError = new Error('This problem is not configured for evaluation yet. Please contact your Mentor.');
      unconfiguredError.statusCode = 400;
      unconfiguredError.unconfigured = true;
      throw unconfiguredError;
    } else {
      // Fallback for batch coursework or interactive tasks with no test cases
      testCases = [{ id: 1, problem_id: problem.id, input: '', expected_output: '', is_hidden: false, weightage: 100 }];
    }
  }

  // Enforce batch enrollment, scheduled release time, and single-submission rule for batch tasks
  if (isBatchTask && batchTaskRecord) {
    if (!isTaskPublished(batchTaskRecord)) {
      const error = new Error(`This task is scheduled to open at ${batchTaskRecord.scheduled_at}. Submissions are not open yet.`);
      error.statusCode = 403;
      throw error;
    }
    const sId = student.id || student_id;
    try {
      const enrollment = await query(
        `SELECT 1 FROM student_batches WHERE user_id = ? AND batch_id = ?
         UNION
         SELECT 1 FROM students WHERE user_id = ? AND batch_id = ? LIMIT 1`,
        [sId, batchTaskRecord.batch_id, sId, batchTaskRecord.batch_id]
      );
      if (!enrollment || enrollment.length === 0) {
        const error = new Error('You are not enrolled in the batch this task belongs to.');
        error.statusCode = 403;
        throw error;
      }
    } catch (enrErr) {
      if (enrErr.statusCode) throw enrErr;
      console.warn('[submitCodeAndSaveService] enrollment check notice:', enrErr.message);
    }

    try {
      const retakeRows = await query(
        `SELECT id, status FROM coding_retake_permissions 
         WHERE target_type = 'task' AND target_id = ? AND student_id = ? AND status = 'pending' 
         ORDER BY id DESC LIMIT 1`,
        [batchTaskRecord.id, sId]
      );
      if (retakeRows && retakeRows.length > 0) {
        activeBatchRetake = retakeRows[0];
      }

      const existingTask = await query(
        `SELECT id, status, submitted_at FROM task_submissions WHERE task_id = ? AND (user_id = ? OR user_id = ?) AND batch_id = ? LIMIT 1`,
        [batchTaskRecord.id, sId, sId, batchTaskRecord.batch_id]
      );
      const existingCode = await query(
        `SELECT id FROM coding_submissions WHERE problem_id = ? AND (student_id = ? OR student_id = ?) LIMIT 1`,
        [batchTaskRecord.id, student.id || student_id, student_id]
      );
      if (((existingTask && existingTask.length > 0) || (existingCode && existingCode.length > 0)) && !activeBatchRetake) {
        const error = new Error('You have already submitted this batch task. The compiler is locked and reattempts are not allowed.');
        error.statusCode = 403;
        error.isBatchLocked = true;
        throw error;
      }
    } catch (e) {
      if (e.statusCode) throw e;
      console.warn('[submitCodeAndSaveService] check existing task_submission fallback:', e.message);
    }
  }

  // ── DEADLINE EXPIRATION CHECK: Allow overdue submissions, but award 0 points ──
  const isDeadlineExpired = (deadline) => {
    if (!deadline || typeof deadline !== 'string') return false;
    const clean = deadline.replace(/^Due\s+/i, '').trim();
    if (!clean || clean.toLowerCase() === 'no deadline' || clean.toLowerCase() === 'none') return false;
    // Interpret naive YYYY-MM-DD or YYYY-MM-DD[ T]HH:mm(:ss) strings as IST (+05:30)
    // so deadlines don't shift early/late on UTC servers (e.g. Render).
    let parsedMs = NaN;
    if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
      parsedMs = Date.parse(`${clean}T23:59:59.999+05:30`);
    } else if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2})?$/.test(clean)) {
      const iso = clean.replace(' ', 'T');
      const withSec = iso.length === 16 ? `${iso}:00` : iso;
      parsedMs = Date.parse(`${withSec}+05:30`);
    } else {
      const d = new Date(clean);
      parsedMs = d.getTime();
    }
    if (!isNaN(parsedMs)) {
      return parsedMs < Date.now();
    }
    return false;
  };

  let isOverdueSubmission = false;
  if (isBatchTask && batchTaskRecord && batchTaskRecord.deadline) {
    if (isDeadlineExpired(batchTaskRecord.deadline)) {
      isOverdueSubmission = true;
    }
  }
  if (problem && (problem.due_date || problem.deadline)) {
    const probDeadline = problem.due_date || problem.deadline;
    if (isDeadlineExpired(String(probDeadline))) {
      isOverdueSubmission = true;
    }
  }

  const problemTimeLimitMs = parseInt((batchTaskRecord?.time_limit_ms || problem.time_limit_ms), 10) || 5000;
  const timeoutSeconds = Math.min(Math.max(Math.round(problemTimeLimitMs / 1000), 5), 10);
  const execMode = batchTaskRecord?.execution_mode || problem?.execution_mode || 'testcase';
  const isLeetCodeMode = execMode === 'leetcode';

  const totalTests = testCases.length;
  let passedTests = 0;
  let overallTimedOut = false;
  let overallOutputLimitExceeded = false;
  let overallCompilationError = false;
  let overallRuntimeError = false;
  let totalExecutionMs = 0;
  let lcMemoryKb = null;
  let lcFailedCaseIndex = null;
  let lcVerdict = null;
  let lcFormattedError = null;
  let lcFailedCase = null;

  const executed = [];

  if (isLeetCodeMode) {
    let sig = batchTaskRecord?.function_signature || problem?.function_signature || {};
    if (typeof sig === 'string') {
      try { sig = JSON.parse(sig); } catch { sig = {}; }
    }
    const lcCases = testCases.map((tc) => ({
      input: tc.input || '{}',
      expectedOutput: tc.expected_output ?? tc.expectedOutput ?? '',
      isHidden: Boolean(tc.is_hidden || tc.isHidden),
      isSecret: Boolean(tc.is_secret || tc.isSecret),
    }));
    const lcRes = await runLeetCodeCasesInSandbox({
      language,
      code,
      functionSignature: sig,
      cases: lcCases,
      anyOrder: Boolean(batchTaskRecord?.any_order ?? problem?.any_order),
      floatTolerance: Number(batchTaskRecord?.float_tolerance ?? problem?.float_tolerance) || 1e-6,
      timeLimitMs: Number(batchTaskRecord?.time_limit_ms ?? problem?.time_limit_ms) || 2000,
      memoryLimitMb: Number(batchTaskRecord?.memory_limit_mb ?? problem?.memory_limit_mb) || 256,
      stopOnFail: true,
    });

    lcVerdict = lcRes.verdict;
    lcFormattedError = lcRes.formattedError || null;
    totalExecutionMs = lcRes.runtimeMs || 0;
    lcMemoryKb = lcRes.memoryKb || null;
    lcFailedCaseIndex = lcRes.failedCaseIndex ?? null;
    passedTests = lcRes.passedCount || 0;
    overallCompilationError = Boolean(lcRes.compileError || lcRes.verdict === 'Compile Error');
    overallTimedOut = Boolean(lcRes.timedOut || lcRes.verdict === 'Time Limit Exceeded');
    overallRuntimeError = Boolean(lcRes.runtimeError || lcRes.verdict === 'Runtime Error');

    (lcRes.results || []).forEach((r, idx) => {
      const tc = testCases[idx] || {};
      const isHidden = Boolean(tc.is_hidden || tc.isHidden);
      const isSecret = Boolean(tc.is_secret || tc.isSecret);
      executed.push({
        test_case_id: tc.id || idx + 1,
        test_case_number: idx + 1,
        is_hidden: isHidden,
        passed: Boolean(r.passed),
        execution_time_ms: r.runtimeMs || 0,
        ...(isHidden ? {} : {
          input: r.input,
          expected_output: r.expectedOutput,
          actual_output: r.actualOutput,
          stdout: r.stdout,
        }),
      });
      if (!r.passed && !lcFailedCase) {
        lcFailedCase = isSecret
          ? { isSecret: true }
          : {
              isSecret: false,
              input: r.input,
              actualOutput: r.actualOutput,
              expectedOutput: r.expectedOutput,
            };
      }
    });
  } else if (isInteractiveTask && !hasRealTestCases) {
    const probeStdin = '10\n5\n20\n30\n';
    const runResult = await runCodeInSandbox({ language, code, stdin: probeStdin, timeoutSeconds });
    totalExecutionMs += runResult.executionTime;
    const tc = testCases[0];
    if (runResult.compilationError) {
      overallCompilationError = true;
      executed.push({
        test_case_id: tc.id,
        test_case_number: 1,
        is_hidden: false,
        passed: false,
        execution_time_ms: runResult.executionTime,
      });
    } else if (runResult.timedOut) {
      overallTimedOut = true;
      executed.push({
        test_case_id: tc.id,
        test_case_number: 1,
        is_hidden: false,
        passed: false,
        timed_out: true,
        execution_time_ms: runResult.executionTime,
      });
    } else if (runResult.exitCode !== 0) {
      overallRuntimeError = true;
      executed.push({
        test_case_id: tc.id,
        test_case_number: 1,
        is_hidden: false,
        passed: false,
        execution_time_ms: runResult.executionTime,
        input: probeStdin,
        expected_output: '',
        actual_output: runResult.stdout,
        stderr: runResult.stderr,
      });
    } else {
      passedTests = 1;
      executed.push({
        test_case_id: tc.id,
        test_case_number: 1,
        is_hidden: false,
        passed: true,
        execution_time_ms: runResult.executionTime,
        input: probeStdin,
        expected_output: runResult.stdout,
        actual_output: runResult.stdout,
        stderr: runResult.stderr,
      });
    }
  } else {
  const scannerErr = getDisallowedJavaScannerError({ language, code, testCases });
  const reqErr = !scannerErr
    ? getMissingCodeRequirementError({
        language,
        code,
        title: batchTaskRecord?.title || problem?.title || '',
        description: batchTaskRecord?.description || problem?.description || '',
        topic: batchTaskRecord?.topic || problem?.topic || '',
      })
    : null;
  const preCheckErr = scannerErr || reqErr;

  // For normal submissions, reject with 400 so the student can fix their code.
  // For proctoring auto-submissions, STILL persist the failed attempt (0 pts)
  // so the task is permanently locked and the student cannot reopen and keep coding.
  if (preCheckErr && !auto_submitted && !violation_reason) {
    const err = new Error(preCheckErr);
    err.statusCode = 400;
    throw err;
  }

  const allRuns = preCheckErr
    ? []
    : await Promise.all(
        testCases.map((tc) =>
          runCodeInSandbox({ language, code, stdin: tc.input || '', timeoutSeconds })
        )
      );

  if (preCheckErr) {
    overallCompilationError = true;
    lcFormattedError = preCheckErr;
    const tc0 = testCases[0];
    if (tc0) {
      executed.push({
        test_case_id: tc0.id,
        test_case_number: 1,
        is_hidden: Boolean(tc0.is_hidden),
        passed: false,
        execution_time_ms: 0,
        error: preCheckErr,
        ...(Boolean(tc0.is_hidden) ? {} : {
          input: tc0.input,
          expected_output: tc0.expected_output,
          actual_output: '',
          stderr: preCheckErr,
        }),
      });
    }
  } else for (let tcIdx = 0; tcIdx < testCases.length; tcIdx++) {
    const tc = testCases[tcIdx];
    const tcNumber = tcIdx + 1;
    if (overallCompilationError || overallTimedOut) break;

    const runResult = allRuns[tcIdx];
    totalExecutionMs += runResult.executionTime;

    if (runResult.compilationError) {
      overallCompilationError = true;
      lcFormattedError = formatProgramCompileError(language, runResult.stderr || runResult.stdout, code);
      executed.push({
        test_case_id: tc.id,
        test_case_number: tcNumber,
        is_hidden: Boolean(tc.is_hidden),
        passed: false,
        execution_time_ms: runResult.executionTime,
      });
      break;
    }

    if (runResult.timedOut) {
      overallTimedOut = true;
      executed.push({
        test_case_id: tc.id,
        test_case_number: tcNumber,
        is_hidden: Boolean(tc.is_hidden),
        passed: false,
        timed_out: true,
        reason: 'Time Limit Exceeded',
        execution_time_ms: runResult.executionTime,
      });
      break;
    }

    const isOle = Boolean(runResult.outputLimitExceeded);
    if (isOle) overallOutputLimitExceeded = true;
    const runtimeError = !isOle && runResult.exitCode !== 0;
    if (runtimeError) overallRuntimeError = true;

    const outputMatchingMode = (batchTaskRecord?.output_matching || problem?.output_matching) === 'exact' ? 'exact' : 'flexible';
    const passed = !isOle && !runtimeError && matchesExpectedOutput(runResult.stdout, tc.expected_output, outputMatchingMode);

    if (passed) passedTests += 1;

    const caseReason = isOle ? 'Output Limit Exceeded' : (runtimeError ? 'Runtime Error' : undefined);
    if (Boolean(tc.is_hidden)) {
      executed.push({
        test_case_id: tc.id,
        test_case_number: tcNumber,
        is_hidden: true,
        passed,
        ...(isOle ? { output_limit_exceeded: true } : {}),
        reason: caseReason,
        execution_time_ms: runResult.executionTime,
      });
    } else {
      executed.push({
        test_case_id: tc.id,
        test_case_number: tcNumber,
        is_hidden: false,
        passed,
        ...(isOle ? { output_limit_exceeded: true } : {}),
        reason: caseReason,
        execution_time_ms: runResult.executionTime,
        input: tc.input,
        expected_output: tc.expected_output,
        actual_output: runResult.stdout,
        stderr: runResult.stderr,
      });
    }
  }
  }

  // If evaluation stopped early (compilation error / time limit exceeded),
  // still report every stored test case so the UI can render a complete list.
  for (let i = executed.length; i < testCases.length; i++) {
    const tc = testCases[i];
    if (Boolean(tc.is_hidden)) {
      executed.push({
        test_case_id: tc.id,
        test_case_number: i + 1,
        is_hidden: true,
        passed: false,
        not_evaluated: true,
      });
    } else {
      executed.push({
        test_case_id: tc.id,
        test_case_number: i + 1,
        is_hidden: false,
        passed: false,
        not_evaluated: true,
        input: tc.input,
        expected_output: tc.expected_output,
        actual_output: null,
      });
    }
  }

  const status = deriveSubmissionStatus({
    timedOut: overallTimedOut,
    outputLimitExceeded: overallOutputLimitExceeded,
    compilationError: overallCompilationError,
    runtimeError: overallRuntimeError,
    passedTests,
    totalTests,
  });

  const problemTotalMarks = parseInt(problem.total_marks || problem.points, 10) || 100;

  // Calculate marks based on test case weights if configured, or equal distribution
  const totalWeight = testCases.reduce(
    (acc, tc) => acc + (Number(tc.weightage) > 0 ? Number(tc.weightage) : 1),
    0
  );
  let passedWeight = 0;
  testCases.forEach((tc, idx) => {
    if (executed[idx] && executed[idx].passed) {
      passedWeight += (Number(tc.weightage) > 0 ? Number(tc.weightage) : 1);
    }
  });

  let marks = 0;
  let score = 0;
  let percentage = 0;

  if (totalTests > 0 && !overallCompilationError) {
    if (passedTests === totalTests) {
      marks = problemTotalMarks;
      score = problemTotalMarks;
      percentage = 100.0;
    } else if (passedTests === 0) {
      marks = 0;
      score = 0;
      percentage = 0.0;
    } else {
      const ratio = totalWeight > 0 ? (passedWeight / totalWeight) : (passedTests / totalTests);
      percentage = Number((ratio * 100).toFixed(2));
      marks = Math.round(ratio * problemTotalMarks);
      score = marks;
    }
  }

  if (!isBatchTask && marks > 0) {
    const attemptNumber = attemptCount + 1;
    if (attemptNumber > 1 && !activePracticeRetake) {
      const attemptMultiplier = Math.max(0.25, 1 - (attemptNumber - 1) * 0.2);
      marks = Math.max(1, Math.round(marks * attemptMultiplier));
      score = marks;
    }
  }

  if (isOverdueSubmission) {
    marks = 0;
    score = 0;
  }

  let submissionRecord = null;

  if (!isBatchTask) {
    // Ensure coding_problems table has an entry for this problem ID so foreign key constraint never fails
    try {
      await query(
        `INSERT INTO coding_problems (id, title, description, difficulty, category, total_marks)
         VALUES (?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE 
           title = COALESCE(VALUES(title), title), 
           total_marks = COALESCE(VALUES(total_marks), total_marks)`,
        [
          problem.id,
          problem.title || `Problem ${problem.id}`,
          problem.description || '',
          problem.difficulty || 'Medium',
          problem.category || 'Practice',
          problemTotalMarks,
        ]
      );
    } catch (e) {
      console.warn('[submitCodeAndSaveService] coding_problems sync notice:', e.message);
    }

    submissionRecord = await createSubmissionModel({
      student_id: student.id || student_id,
      problem_id: problem.id,
      submitted_code: code,
      language,
      passed_test_cases: passedTests,
      total_test_cases: totalTests,
      score,
      marks,
      percentage,
      status,
      execution_details: {
        sandbox: 'docker',
        status,
        score,
        marks,
        total_marks: problemTotalMarks,
        percentage,
        passed_test_cases: passedTests,
        total_test_cases: totalTests,
        execution_time_ms: totalExecutionMs,
        results: executed,
      },
      is_retake: !!activePracticeRetake,
      retake_permission_id: activePracticeRetake ? activePracticeRetake.id : null,
    });

    if (isLeetCodeMode && submissionRecord?.id) {
      try {
        await query(
          `UPDATE coding_submissions SET runtime_ms = ?, memory_kb = ?, failed_case_index = ? WHERE id = ?`,
          [totalExecutionMs, lcMemoryKb, lcFailedCaseIndex, submissionRecord.id]
        );
      } catch (_) {}
    }

    if (activePracticeRetake && submissionRecord?.id) {
      try {
        await query(
          `UPDATE coding_retake_permissions 
           SET status = 'used', used_at = NOW(), submission_id = ? 
           WHERE id = ?`,
          [submissionRecord.id, activePracticeRetake.id]
        );
      } catch (rErr) {
        console.warn('[submitCodeAndSaveService] retake mark used notice:', rErr.message);
      }
    }
  }

  if (isBatchTask && batchTaskRecord) {
    const taskStatus = (status === 'accepted' || status === 'passed')
      ? 'Passed'
      : (passedTests > 0 ? 'Submitted' : 'Failed');
    const granularVerdict = (status === 'accepted' || status === 'passed')
      ? 'Accepted'
      : overallCompilationError
      ? 'Compile Error'
      : overallTimedOut
      ? 'Time Limit Exceeded'
      : overallRuntimeError
      ? 'Runtime Error'
      : 'Wrong Answer';
    const detailLabel = (status === 'accepted' || status === 'passed')
      ? 'Passed'
      : (passedTests > 0 ? 'Partial' : (overallCompilationError ? 'Compilation Error' : (overallTimedOut ? 'Time Limit Exceeded' : 'Wrong Answer')));
    const VIOLATION_LABELS = {
      tab_switch: 'Tab switch / leaving exam window',
      exit_fullscreen: 'Exited full-screen mode',
      window_blur: 'Window focus lost (3-finger swipe / app switch)',
      devtools_open: 'Developer Tools (Inspect / Console) opened',
    };
    const violationLabel = violation_reason
      ? (VIOLATION_LABELS[String(violation_reason).toLowerCase()] || String(violation_reason))
      : (violation_description ? String(violation_description) : 'Rule violation detected');
    const proctorSuffix = (auto_submitted || violation_reason)
      ? ` | Auto-Submitted (Proctoring Violation: ${violationLabel})`
      : '';
    const feedbackText = `${detailLabel}: Passed ${passedTests}/${totalTests} test cases (${percentage}%) - Score: ${score}/${problemTotalMarks} pts${isOverdueSubmission ? ' (Overdue submission - 0 pts awarded)' : ''}${proctorSuffix}`;

    try {
      await query('ALTER TABLE task_submissions ADD COLUMN time_spent_seconds INT DEFAULT 0').catch(() => {});
      if (activeBatchRetake) {
        // Multi-attempt retake: calculate next attempt number and preserve original submission
        let nextAttempt = 2;
        const maxAttRow = await query(
          `SELECT COALESCE(MAX(attempt_number), 1) + 1 AS next_att FROM task_submissions WHERE task_id = ? AND user_id = ?`,
          [batchTaskRecord.id, student.id || student_id]
        );
        if (maxAttRow && maxAttRow[0] && maxAttRow[0].next_att) {
          nextAttempt = parseInt(maxAttRow[0].next_att, 10);
        }

        const insRes = await query(
          `INSERT INTO task_submissions 
            (task_id, user_id, batch_id, status, verdict, score, marks_obtained, submitted_code, code_submission, feedback, attempt_number, is_retake, retake_permission_id, time_spent_seconds, submitted_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, NOW())`,
          [
            batchTaskRecord.id,
            student.id || student_id,
            batchTaskRecord.batch_id || null,
            taskStatus,
            granularVerdict,
            score,
            score,
            code,
            code,
            feedbackText,
            nextAttempt,
            activeBatchRetake.id,
            safeTimeSpentSec,
          ]
        );

        const newSubId = insRes?.insertId;
        await query(
          `UPDATE coding_retake_permissions 
           SET status = 'used', used_at = NOW(), submission_id = ? 
           WHERE id = ?`,
          [newSubId || null, activeBatchRetake.id]
        );
      } else {
        const existingSub = await query(
          `SELECT id FROM task_submissions WHERE task_id = ? AND user_id = ? AND batch_id = ? LIMIT 1`,
          [batchTaskRecord.id, student.id || student_id, batchTaskRecord.batch_id]
        );

        if (existingSub && existingSub.length > 0) {
          await query(
            `UPDATE task_submissions 
             SET status = ?, 
                 verdict = ?,
                 score = ?, 
                 marks_obtained = ?, 
                 submitted_code = ?, 
                 code_submission = ?, 
                 batch_id = COALESCE(?, batch_id), 
                 feedback = ?, 
                 time_spent_seconds = CASE WHEN ? > 0 THEN ? ELSE time_spent_seconds END,
                 submitted_at = NOW()
             WHERE id = ?`,
            [
              taskStatus,
              granularVerdict,
              score,
              score,
              code,
              code,
              batchTaskRecord.batch_id || null,
              feedbackText,
              safeTimeSpentSec,
              safeTimeSpentSec,
              existingSub[0].id,
            ]
          );
        } else {
          await query(
            `INSERT INTO task_submissions 
              (task_id, user_id, batch_id, status, verdict, score, marks_obtained, submitted_code, code_submission, feedback, attempt_number, is_retake, time_spent_seconds, submitted_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0, ?, NOW())`,
            [
              batchTaskRecord.id,
              student.id || student_id,
              batchTaskRecord.batch_id || null,
              taskStatus,
              granularVerdict,
              score,
              score,
              code,
              code,
              feedbackText,
              safeTimeSpentSec,
            ]
          );
        }
      }
    } catch (e) {
      console.warn('[task_submissions save error]', e.message);
      try {
        await query(
          `INSERT INTO task_submissions (task_id, user_id, batch_id, status, score, submitted_code, submitted_at)
           VALUES (?, ?, ?, ?, ?, ?, NOW())`,
          [batchTaskRecord.id, student.id || student_id, batchTaskRecord.batch_id, taskStatus, score, code]
        );
      } catch (innerErr) {
        console.warn('[task_submissions fallback error]', innerErr.message);
      }
    }
  }

  // Also record in practice_problem_submissions for practice problems
  if (!isBatchTask && problem) {
    try {
      const practiceStatus = (status === 'accepted' || status === 'passed') ? 'Solved' : (passedTests > 0 ? 'Partially Solved' : 'Attempted');
      const exist = await query(
        'SELECT id FROM practice_problem_submissions WHERE problem_id = ? AND user_id = ? LIMIT 1',
        [problem.id, student.id || student_id]
      );
      if (exist && exist.length > 0) {
        await query(
          `UPDATE practice_problem_submissions 
           SET code_submitted = ?, language = ?, status = ?, points_earned = ?, submitted_at = NOW() 
           WHERE id = ?`,
          [code, language, practiceStatus, score, exist[0].id]
        );
      } else {
        await query(
          `INSERT INTO practice_problem_submissions (problem_id, user_id, code_submitted, language, status, points_earned, submitted_at) 
           VALUES (?, ?, ?, ?, ?, ?, NOW())`,
          [problem.id, student.id || student_id, code, language, practiceStatus, score]
        );
      }
    } catch (e) {
      console.warn('[practice_problem_submissions save error]', e.message);
    }
  }

  const { execution_details, submitted_code, ...safeSubmission } =
    submissionRecord && typeof submissionRecord === 'object' ? submissionRecord : {};

  appCache.invalidate('raw_perf_');

  const currentAttempts = (attemptCount || 0) + 1;
  const remainingAttempts = null;

  return {
    problem_id: problem.id,
    language,
    status,
    passed_tests: passedTests,
    total_tests: totalTests,
    marks,
    total_marks: problemTotalMarks,
    score,
    percentage,
    execution_time_ms: totalExecutionMs,
    compilation_error: overallCompilationError,
    timed_out: overallTimedOut,
    output_limit_exceeded: overallOutputLimitExceeded,
    test_results: executed,
    submission: safeSubmission || null,
    is_overdue: isOverdueSubmission,
    attempts_used: currentAttempts,
    attempts_remaining: remainingAttempts,
    max_attempts: null,
    formattedError: lcFormattedError || null,
    is_interactive_graded: Boolean(isInteractiveTask && hasRealTestCases),
    ...(isLeetCodeMode
      ? {
          verdict: lcVerdict,
          runtime_ms: totalExecutionMs,
          memory_kb: lcMemoryKb,
          failed_case_index: lcFailedCaseIndex,
          failedCase: lcFailedCase,
          passed_count: passedTests,
          total_count: totalTests,
          code,
        }
      : {}),
  };
};

/**
 * Save student coding attempt and calculate marks (backwards-compatible path).
 */
export const saveCodingSubmissionService = async ({
  student_id,
  problem_id,
  submitted_code,
  language,
  passed_test_cases,
  total_test_cases,
  score,
  marks,
  percentage,
  status,
  execution_details,
}) => {
  // 1. Validate mandatory fields
  if (!problem_id) {
    const error = new Error('problem_id is required');
    error.statusCode = 400;
    throw error;
  }

  if (submitted_code === undefined || submitted_code === null || submitted_code.trim() === '') {
    const error = new Error('submitted_code is required');
    error.statusCode = 400;
    throw error;
  }

  if (!language || language.trim() === '') {
    const error = new Error('language is required');
    error.statusCode = 400;
    throw error;
  }

  if (!student_id) {
    const error = new Error('student_id is required');
    error.statusCode = 400;
    throw error;
  }

  // 2. Validate Student Existence
  const student = await findStudentById(student_id);
  if (!student) {
    const error = new Error(`Student with ID ${student_id} not found`);
    error.statusCode = 404;
    throw error;
  }

  // 3. Validate Problem Existence
  const problem = await findCodingProblemById(problem_id);
  if (!problem) {
    const error = new Error(`Coding problem with ID ${problem_id} not found`);
    error.statusCode = 404;
    throw error;
  }

  // 4. Fetch test cases if total test cases are not explicitly provided
  const testCases = await findCodingTestCasesByProblemId(problem_id);
  const resolvedTotalTestCases =
    total_test_cases !== undefined && total_test_cases !== null
      ? parseInt(total_test_cases, 10)
      : testCases.length > 0
      ? testCases.length
      : 5;

  let resolvedPassedTestCases;
  let resolvedExecutionDetails = execution_details || null;

  if (passed_test_cases !== undefined && passed_test_cases !== null) {
    resolvedPassedTestCases = parseInt(passed_test_cases, 10);
  } else {
    // If passed_test_cases is not provided, evaluate using the structured sandbox adapter
    const effectiveFn = function_name || functionName || problem.function_name || problem.functionName || null;
    const evalResult = await evaluateCodeInSandbox({
      submittedCode: submitted_code,
      language,
      testCases,
      function_name: effectiveFn,
    });
    resolvedPassedTestCases = evalResult.passed_test_cases;
    resolvedExecutionDetails = evalResult;
  }

  // Ensure passed test cases cannot exceed total test cases or be negative
  resolvedPassedTestCases = Math.max(0, Math.min(resolvedPassedTestCases, resolvedTotalTestCases));

  // 5. Calculate Marks and Percentage
  const problemTotalMarks = problem.total_marks || 100;

  const calculatedPercentage =
    resolvedTotalTestCases > 0
      ? Number(((resolvedPassedTestCases / resolvedTotalTestCases) * 100).toFixed(2))
      : 0.00;

  const calculatedScore =
    resolvedTotalTestCases > 0
      ? Number(((resolvedPassedTestCases / resolvedTotalTestCases) * problemTotalMarks).toFixed(2))
      : 0.00;

  const finalPercentage = percentage !== undefined && percentage !== null ? parseFloat(percentage) : calculatedPercentage;
  const finalScore = score !== undefined && score !== null ? parseFloat(score) : (marks !== undefined && marks !== null ? parseFloat(marks) : calculatedScore);
  const finalMarks = marks !== undefined && marks !== null ? parseFloat(marks) : finalScore;

  // Determine status if not explicitly provided
  let finalStatus = status;
  if (!finalStatus) {
    if (resolvedTotalTestCases > 0 && resolvedPassedTestCases === resolvedTotalTestCases) {
      finalStatus = 'passed';
    } else if (resolvedPassedTestCases > 0) {
      finalStatus = 'partial';
    } else {
      finalStatus = 'failed';
    }
  }

  // 6. Save attempt and calculated marks in MySQL
  const submissionRecord = await createSubmissionModel({
    student_id: student.id || student_id,
    problem_id: problem.id,
    submitted_code,
    language,
    passed_test_cases: resolvedPassedTestCases,
    total_test_cases: resolvedTotalTestCases,
    score: finalScore,
    marks: finalMarks,
    percentage: finalPercentage,
    status: finalStatus,
    execution_details: resolvedExecutionDetails,
  });

  return submissionRecord;
};

/**
 * Fetch a single submission by its ID
 */
export const getSubmissionByIdService = async (submissionId) => {
  if (!submissionId) {
    const error = new Error('Submission ID is required');
    error.statusCode = 400;
    throw error;
  }

  const submission = await getSubmissionByIdModel(submissionId);
  if (!submission) {
    const error = new Error(`Coding submission with ID ${submissionId} not found`);
    error.statusCode = 404;
    throw error;
  }

  return submission;
};

/**
 * Fetch all submissions and summary statistics for a student
 */
export const getStudentSubmissionsService = async (studentId) => {
  if (!studentId) {
    const error = new Error('Student ID is required');
    error.statusCode = 400;
    throw error;
  }

  const student = await findStudentById(studentId);
  if (!student) {
    const error = new Error(`Student with ID ${studentId} not found`);
    error.statusCode = 404;
    throw error;
  }

  const submissions = await getStudentSubmissionsModel(studentId);

  // Compute summary stats
  const totalSubmissions = submissions.length;
  const passedCount = submissions.filter((s) => s.status === 'passed' || s.status === 'accepted').length;
  const totalScoreEarned = submissions.reduce((sum, s) => sum + (parseFloat(s.score) || 0), 0);
  const averagePercentage =
    totalSubmissions > 0
      ? Number((submissions.reduce((sum, s) => sum + (parseFloat(s.percentage) || 0), 0) / totalSubmissions).toFixed(2))
      : 0.00;

  return {
    student: {
      id: student.id,
      name: student.name,
      email: student.email,
    },
    summary: {
      totalSubmissions,
      passedSubmissions: passedCount,
      totalScoreEarned,
      averagePercentage,
    },
    submissions,
  };
};

/**
 * Fetch all coding submissions with student and problem details for Admin / Instructors
 */
export const getAllCodingSubmissionsService = async (filters = {}) => {
  const { problem_id, student_id, student_ids, status, college_id, limit = 100, page = 1 } = filters;

  let sql = `
    SELECT 
      cs.id,
      cs.student_id,
      COALESCE(u.name, 'Student') AS student_name,
      u.email AS student_email,
      s.roll_number,
      COALESCE(d.name, s.department, 'General') AS department_name,
      cs.problem_id,
      COALESCE(pp.title, cp.title, CONCAT('Problem #', cs.problem_id)) AS problem_title,
      COALESCE(pp.category, cp.category, 'General DSA') AS problem_category,
      COALESCE(pp.difficulty, cp.difficulty, 'Medium') AS problem_difficulty,
      cs.language,
      cs.passed_test_cases,
      cs.total_test_cases,
      cs.score,
      cs.marks,
      cs.percentage,
      cs.status,
      cs.execution_details,
      cs.submitted_code,
      cs.submitted_at,
      cs.created_at,
      cs.feedback,
      cs.feedback_by,
      cs.feedback_at
    FROM coding_submissions cs
    INNER JOIN practice_problems pp ON cs.problem_id = pp.id
    LEFT JOIN users u ON cs.student_id = u.id
    LEFT JOIN students s ON u.id = s.user_id
    LEFT JOIN departments d ON s.department_id = d.id
    LEFT JOIN coding_problems cp ON cs.problem_id = cp.id
    WHERE 1=1
  `;

  const params = [];

  if (problem_id) {
    sql += ' AND cs.problem_id = ?';
    params.push(parseInt(problem_id, 10));
  }

  if (student_id) {
    sql += ' AND cs.student_id = ?';
    params.push(parseInt(student_id, 10));
  }

  if (Array.isArray(student_ids)) {
    if (student_ids.length === 0) return [];
    const cleanIds = student_ids.map((id) => parseInt(id, 10)).filter((id) => Number.isFinite(id));
    if (cleanIds.length === 0) return [];
    sql += ` AND cs.student_id IN (${cleanIds.map(() => '?').join(',')})`;
    params.push(...cleanIds);
  }

  if (status) {
    sql += ' AND LOWER(cs.status) = LOWER(?)';
    params.push(String(status).trim());
  }

  if (college_id !== undefined && college_id !== null && String(college_id).trim() !== '') {
    sql += ' AND u.college_id = ?';
    params.push(parseInt(college_id, 10));
  }

  sql += ' ORDER BY cs.submitted_at DESC, cs.id DESC';

  const safeLimit = Math.min(Math.max(parseInt(limit, 10) || 100, 1), 500);
  const safePage = Math.max(parseInt(page, 10) || 1, 1);
  const offset = (safePage - 1) * safeLimit;

  sql += ' LIMIT ? OFFSET ?';
  params.push(safeLimit, offset);

  const rows = await query(sql, params);

  return rows.map((r) => {
    let execDetails = r.execution_details;
    if (typeof execDetails === 'string') {
      try {
        execDetails = JSON.parse(execDetails);
      } catch (e) {
        execDetails = null;
      }
    }

    const execTimeMs = execDetails?.execution_time_ms || 0;
    const formattedExecutionTime = execTimeMs > 0
      ? (execTimeMs >= 1000 ? `${(execTimeMs / 1000).toFixed(2)}s` : `${execTimeMs}ms`)
      : '0.12s';

    const memoryUsage = execDetails?.memory_kb
      ? `${(execDetails.memory_kb / 1024).toFixed(1)} MB`
      : '256 KB';

    let displayStatus = 'Accepted';
    const rawStatus = (r.status || '').toLowerCase();
    if (rawStatus === 'accepted' || rawStatus === 'passed' || (r.passed_test_cases === r.total_test_cases && r.total_test_cases > 0)) {
      displayStatus = 'Accepted';
    } else if (rawStatus.includes('wrong') || rawStatus === 'wrong_answer') {
      displayStatus = 'Wrong Answer';
    } else if (rawStatus.includes('runtime')) {
      displayStatus = 'Runtime Error';
    } else if (rawStatus.includes('time') || rawStatus === 'tle') {
      displayStatus = 'Time Limit Exceeded';
    } else if (rawStatus.includes('compil')) {
      displayStatus = 'Compilation Error';
    } else {
      displayStatus = r.status || 'Failed';
    }

    const submittedDate = r.submitted_at || r.created_at || Date.now();
    const formattedTime = formatISTDateTime(submittedDate);

    return {
      id: r.id,
      studentId: r.student_id,
      studentName: r.student_name,
      studentEmail: r.student_email,
      rollNo: r.roll_number || 'Roll N/A',
      department: r.department_name,
      problemId: r.problem_id,
      problemTitle: r.problem_title,
      problemDifficulty: r.problem_difficulty || 'Medium',
      language: r.language || 'code',
      passedTestCases: r.passed_test_cases || 0,
      totalTestCases: r.total_test_cases || 0,
      score: Math.round(Number(r.score || r.marks) || 0),
      rawStatus: r.status,
      status: displayStatus,
      executionTime: formattedExecutionTime,
      memory: memoryUsage,
      submittedAt: formattedTime,
      submittedDate: r.submitted_at,
      submittedCode: r.submitted_code,
      feedback: r.feedback || null,
      feedbackBy: r.feedback_by || null,
      feedbackAt: r.feedback_at ? formatISTDateTime(r.feedback_at) : null,
    };
  });
};

/**
 * Save optional mentor / admin code review feedback on a submission
 */
export const submitCodeFeedbackService = async ({ submission_id, feedback, feedback_by }) => {
  const numSubId = parseInt(submission_id, 10);
  if (isNaN(numSubId)) {
    const err = new Error('Invalid submission_id');
    err.statusCode = 400;
    throw err;
  }
  const cleanFeedback = feedback !== undefined && feedback !== null ? String(feedback).trim() : null;
  const reviewer = feedback_by || 'Mentor';

  await query(
    `UPDATE coding_submissions 
     SET feedback = ?, feedback_by = ?, feedback_at = NOW() 
     WHERE id = ?`,
    [cleanFeedback, reviewer, numSubId]
  );

  return {
    id: numSubId,
    feedback: cleanFeedback,
    feedbackBy: reviewer,
    feedbackAt: new Date().toISOString(),
  };
};

