import { sendSuccess, sendError } from '../utils/response.js';
import { runCodeInSandbox, isLanguageSupported, getCanonicalLanguage } from '../services/code.executor.service.js';
import {
  matchesExpectedOutput,
  normalizeBooleanFlag,
  parseTestCasesField,
  resolveTaskSource,
} from '../utils/outputMatcher.js';
import { submitCodeAndSaveService, getStudentSubmissionsService, evaluateCodeInSandbox, getDisallowedJavaScannerError, getMissingCodeRequirementError, usesJavaScanner, JAVA_SCANNER_DISALLOWED_MSG } from '../services/codingSubmission.service.js';
import { query } from '../config/db.js';
import { generateAllStarterTemplates, normalizeSignature, SUPPORTED_TYPES } from '../services/leetcodeSignature.service.js';
import { runLeetCodeCasesInSandbox, compareLeetCodeValues } from '../services/leetcodeDriver.service.js';

/**
 * POST /api/v1/code/run
 * Execute supplied code against user-provided stdin in an isolated container.
 */
export const runCodeController = async (req, res, next) => {
  try {
    const { language, code, stdin = '', function_name, functionName, problem_id, source, task_id, skipReference, execution_mode, executionMode, testCases: reqCases, function_signature: reqSig, run_problem_cases } = req.body || {};

    if (!language || !isLanguageSupported(language)) {
      return sendError(res, 'Unsupported or missing language', 400);
    }
    if (!code || typeof code !== 'string' || code.trim() === '') {
      return sendError(res, 'code is required', 400);
    }

    const { isExplicitPractice: isPractice, isExplicitBatch: isBatchTask, numericProblemId, cleanTaskId } =
      resolveTaskSource({ source, task_id, problem_id });

    const userRole = String(req.user?.role || '').toLowerCase();
    const isSuperAdmin = userRole.includes('super');
    const userCollegeId = req.user?.college_id || req.user?.collegeId ? Number(req.user.college_id || req.user.collegeId) : null;

    let refSolution = null;
    let refLanguage = null;
    let dbMeta = null;

    if (!isNaN(numericProblemId) && isPractice) {
      try {
        const pRows = await query('SELECT college_id, title, description, category AS topic, language, reference_solution, reference_language, execution_mode, function_signature, any_order, float_tolerance, time_limit_ms, memory_limit_mb FROM practice_problems WHERE id = ? LIMIT 1', [numericProblemId]);
        if (pRows && pRows.length > 0) {
          if (!isSuperAdmin && userCollegeId && pRows[0].college_id && Number(pRows[0].college_id) !== userCollegeId) {
            return sendError(res, 'Access denied: this practice problem belongs to another college.', 403);
          }
          dbMeta = pRows[0];
          if (pRows[0].language) {
            const canonicalRequired = getCanonicalLanguage(pRows[0].language);
            if (canonicalRequired) {
              const canonicalRun = getCanonicalLanguage(language);
              if (canonicalRun !== canonicalRequired) {
                return sendError(res, `This problem is restricted to ${pRows[0].language}. Code execution in ${language} is not permitted.`, 400);
              }
            }
          }
          if (pRows[0].reference_solution && String(pRows[0].reference_solution).trim()) {
            refSolution = pRows[0].reference_solution;
            refLanguage = pRows[0].reference_language || pRows[0].language || language;
          }
        }
      } catch (err) {
        console.warn('[runCodeController] practice problem lookup warning:', err.message);
      }
    } else if (!isNaN(cleanTaskId) && cleanTaskId > 0) {
      try {
        if (isBatchTask) {
          const btRows = await query(
            `SELECT bt.title, bt.description, bt.topic, bt.language, bt.reference_solution, bt.reference_language, bt.execution_mode, bt.function_signature, bt.any_order, bt.float_tolerance, bt.time_limit_ms, bt.memory_limit_mb, b.college_id
             FROM batch_tasks bt
             LEFT JOIN batches b ON bt.batch_id = b.id
             WHERE bt.id = ? LIMIT 1`,
            [cleanTaskId]
          );
          if (btRows && btRows.length > 0) {
            if (!isSuperAdmin && userCollegeId && btRows[0].college_id && Number(btRows[0].college_id) !== userCollegeId) {
              return sendError(res, 'Access denied: this task belongs to another college.', 403);
            }
            dbMeta = btRows[0];
            if (!skipReference && btRows[0].reference_solution && String(btRows[0].reference_solution).trim()) {
              refSolution = btRows[0].reference_solution;
              refLanguage = btRows[0].reference_language || btRows[0].language || language;
            }
          }
        }
        if (!skipReference && !refSolution && !isNaN(numericProblemId)) {
          const cpRows = await query('SELECT title, description, category AS topic, reference_solution, reference_language, execution_mode, function_signature, any_order, float_tolerance, time_limit_ms, memory_limit_mb FROM coding_problems WHERE id = ? LIMIT 1', [numericProblemId]);
          if (cpRows && cpRows.length > 0) {
            if (!dbMeta) dbMeta = cpRows[0];
            if (cpRows[0].reference_solution && String(cpRows[0].reference_solution).trim()) {
              refSolution = cpRows[0].reference_solution;
              refLanguage = cpRows[0].reference_language || language;
            }
          }
        }
      } catch (err) {
        console.warn('[runCodeController] reference solution lookup warning:', err.message);
      }
    }

    const effectiveExecMode = dbMeta?.execution_mode || execution_mode || executionMode || 'testcase';
    if (effectiveExecMode === 'leetcode') {
      let sig = dbMeta?.function_signature || reqSig;
      if (typeof sig === 'string') {
        try { sig = JSON.parse(sig); } catch { sig = null; }
      }
      const normSig = normalizeSignature(sig || {});
      const casesToRun = Array.isArray(reqCases) ? reqCases : [];
      const lcRes = await runLeetCodeCasesInSandbox({
        language,
        code,
        functionSignature: normSig,
        cases: casesToRun,
        anyOrder: Boolean(dbMeta?.any_order),
        floatTolerance: Number(dbMeta?.float_tolerance) || 1e-6,
        timeLimitMs: Number(dbMeta?.time_limit_ms) || 2000,
        memoryLimitMb: Number(dbMeta?.memory_limit_mb) || 256,
        stopOnFail: false,
      });

      // Compute expected output via reference_solution for custom cases lacking expectedOutput
      if (refSolution && lcRes.results && lcRes.results.length > 0) {
        const missingIdxs = casesToRun
          .map((c, idx) => ((c.expectedOutput === null || c.expectedOutput === undefined || String(c.expectedOutput).trim() === '') ? idx : -1))
          .filter((idx) => idx >= 0);
        if (missingIdxs.length > 0) {
          try {
            const refCases = missingIdxs.map((idx) => casesToRun[idx]);
            const refRes = await runLeetCodeCasesInSandbox({
              language: refLanguage || language,
              code: refSolution,
              functionSignature: normSig,
              cases: refCases,
              timeLimitMs: Number(dbMeta?.time_limit_ms) || 2000,
              memoryLimitMb: Number(dbMeta?.memory_limit_mb) || 256,
              stopOnFail: false,
            });
            if (refRes.results) {
              missingIdxs.forEach((origIdx, k) => {
                const rr = refRes.results[k];
                const sr = lcRes.results[origIdx];
                if (rr && sr && rr.actualOutput !== undefined) {
                  sr.expectedOutput = rr.actualOutput;
                  if (!sr.error) {
                    sr.passed = compareLeetCodeValues(sr.actualOutput, rr.actualOutput, normSig.returnType, {
                      anyOrder: Boolean(dbMeta?.any_order),
                      floatTolerance: Number(dbMeta?.float_tolerance) || 1e-6,
                    });
                  }
                }
              });
              const anyFail = lcRes.results.some((r) => !r.passed);
              lcRes.allPassed = !anyFail && !lcRes.compileError && !lcRes.runtimeError && !lcRes.timedOut;
              lcRes.passedCount = lcRes.results.filter((r) => r.passed).length;
              if (!lcRes.compileError && !lcRes.runtimeError && !lcRes.timedOut) {
                lcRes.verdict = lcRes.allPassed ? 'Accepted' : 'Wrong Answer';
              }
            }
          } catch (refErr) {
            console.warn('[runCodeController] LeetCode reference custom case warning:', refErr.message);
          }
        }
      }

      return sendSuccess(res, 'LeetCode execution completed', lcRes);
    }

    const safeStdin = typeof stdin === 'string' ? stdin : String(stdin ?? '');
    const fnName = function_name || functionName;

    // Reject Java Scanner when running against a problem/task whose test cases require no input
    if (safeStdin.trim() === '' && getCanonicalLanguage(language) === 'java' && usesJavaScanner(code)) {
      let problemTestCases = Array.isArray(reqCases) ? reqCases : [];
      if (problemTestCases.length === 0) {
        try {
          if (isBatchTask && !isNaN(cleanTaskId) && cleanTaskId > 0) {
            const btRows = await query(
              `SELECT bt.test_cases, b.college_id
               FROM batch_tasks bt
               JOIN batches b ON b.id = bt.batch_id
               WHERE bt.id = ? LIMIT 1`,
              [cleanTaskId]
            );
            if (btRows?.[0]) {
              if (!isSuperAdmin && userCollegeId && btRows[0].college_id && Number(btRows[0].college_id) !== userCollegeId) {
                return sendError(res, 'Access denied for this task.', 403);
              }
              if (btRows[0].test_cases) {
                problemTestCases = parseTestCasesField(btRows[0].test_cases);
              }
            }
          } else if (!isNaN(numericProblemId) && numericProblemId > 0) {
            const pCheck = await query('SELECT college_id FROM practice_problems WHERE id = ? LIMIT 1', [numericProblemId]);
            if (pCheck?.[0] && !isSuperAdmin && userCollegeId && pCheck[0].college_id && Number(pCheck[0].college_id) !== userCollegeId) {
              return sendError(res, 'Access denied for this problem.', 403);
            }
            const tcRows = await query('SELECT input FROM coding_test_cases WHERE problem_id = ?', [numericProblemId]);
            if (Array.isArray(tcRows)) problemTestCases = tcRows;
          }
        } catch (tcErr) {
          console.warn('[runCodeController] test cases lookup warning:', tcErr.message);
        }
      }
      if (problemTestCases.length > 0 && !problemTestCases.some((tc) => String(tc?.input ?? '').trim() !== '')) {
        return sendSuccess(res, 'Code executed successfully', {
          stdout: '',
          stderr: JAVA_SCANNER_DISALLOWED_MSG,
          exitCode: 1,
          compilationError: true,
          timedOut: false,
          executionTime: 0,
        });
      }
    }

    if (dbMeta && getCanonicalLanguage(language) === 'java') {
      const reqErr = getMissingCodeRequirementError({
        language,
        code,
        title: dbMeta.title || '',
        description: dbMeta.description || '',
        topic: dbMeta.topic || '',
      });
      if (reqErr) {
        return sendSuccess(res, 'Code executed successfully', {
          stdout: '',
          stderr: reqErr,
          exitCode: 1,
          compilationError: true,
          timedOut: false,
          executionTime: 0,
        });
      }
    }

    if (run_problem_cases) {
      let dbCases = [];
      try {
        if (isBatchTask && !isNaN(cleanTaskId) && cleanTaskId > 0) {
          const btRows = await query('SELECT test_cases FROM batch_tasks WHERE id = ? LIMIT 1', [cleanTaskId]);
          if (btRows && btRows[0]?.test_cases) {
            const parsed = typeof btRows[0].test_cases === 'string' ? JSON.parse(btRows[0].test_cases) : btRows[0].test_cases;
            if (Array.isArray(parsed)) dbCases = parsed;
          }
        } else if (!isNaN(numericProblemId) && numericProblemId > 0) {
          const tcRows = await query('SELECT id, input, expected_output, is_hidden FROM coding_test_cases WHERE problem_id = ? ORDER BY id ASC', [numericProblemId]);
          if (Array.isArray(tcRows)) dbCases = tcRows;
        }
      } catch (tcErr) {
        console.warn('[runCodeController] run_problem_cases lookup warning:', tcErr.message);
      }

      if (dbCases.length > 0) {
        const normalizedCases = dbCases.map((tc, idx) => ({
          id: tc.id || idx + 1,
          input: tc.input || '',
          expected_output: tc.expected_output ?? tc.expectedOutput ?? tc.output ?? '',
          is_hidden: Boolean(tc.is_hidden === true || tc.is_hidden === 1 || String(tc.is_hidden).toLowerCase() === 'true' || tc.isHidden === true || String(tc.isHidden) === 'true'),
        }));
        const evalRes = await evaluateCodeInSandbox({
          submittedCode: code,
          language,
          testCases: normalizedCases,
          function_name: fnName,
        });
        return sendSuccess(res, 'Test cases evaluated successfully', {
          run_problem_cases: true,
          passed_test_cases: evalRes.passed_test_cases || 0,
          total_test_cases: evalRes.total_test_cases || normalizedCases.length,
          compilation_error: evalRes.compilation_error || null,
          timed_out: Boolean(evalRes.timed_out),
          runtime_error: evalRes.runtime_error || null,
          results: Array.isArray(evalRes.results) ? evalRes.results : [],
        });
      }
    }

    const shouldRunRef = Boolean(!skipReference && refSolution && isLanguageSupported(refLanguage || language));

    const [result, refResult] = await Promise.all([
      runCodeInSandbox({
        language,
        code,
        stdin: safeStdin,
        timeoutSeconds: req.body.timeoutSeconds,
        function_name: fnName,
      }),
      shouldRunRef
        ? runCodeInSandbox({
            language: refLanguage || language,
            code: refSolution,
            stdin: safeStdin,
            timeoutSeconds: req.body.timeoutSeconds,
            function_name: fnName,
          }).catch((e) => {
            console.warn('[runCodeController] reference solution execution error:', e.message);
            return null;
          })
        : Promise.resolve(null),
    ]);

    if (
      result &&
      !result.compilationError &&
      !result.timedOut &&
      result.exitCode === 0 &&
      refResult &&
      !refResult.compilationError &&
      !refResult.timedOut &&
      refResult.exitCode === 0
    ) {
      result.expectedOutput = refResult.stdout != null ? String(refResult.stdout).trim() : null;
      result.hasReferenceSolution = true;
    }

    return sendSuccess(res, 'Code executed successfully', result);
  } catch (error) {
    if (error.statusCode) {
      return sendError(res, error.message, error.statusCode);
    }
    next(error);
  }
};

/**
 * POST /api/v1/code/submit
 * Score the authenticated student's solution against the problem's stored
 * test cases inside the Docker sandbox and persist the submission in MySQL.
 */
export const submitCodeController = async (req, res, next) => {
  try {
    const {
      problem_id,
      language,
      code,
      source,
      task_id,
      function_name,
      functionName,
      time_spent_seconds,
      auto_submitted,
      violation_reason,
      violation_description,
    } = req.body || {};

    if (!problem_id) {
      return sendError(res, 'problem_id is required', 400);
    }
    if (!language || !isLanguageSupported(language)) {
      return sendError(res, 'Unsupported or missing language', 400);
    }
    if (!code || typeof code !== 'string' || code.trim() === '') {
      return sendError(res, 'code is required', 400);
    }

    // Student identity ALWAYS comes from the authenticated JWT — never from the
    // client-supplied body.
    const studentId = req.user?.userId || req.user?.id;
    if (!studentId) {
      return sendError(res, 'Authenticated user not found', 401);
    }

    const result = await submitCodeAndSaveService({
      student_id: studentId,
      problem_id,
      code,
      language,
      source,
      task_id,
      function_name: function_name || functionName,
      time_spent_seconds,
      auto_submitted: Boolean(auto_submitted),
      violation_reason: violation_reason ? String(violation_reason).slice(0, 120) : null,
      violation_description: violation_description ? String(violation_description).slice(0, 300) : null,
    });

    return sendSuccess(res, 'Submission evaluated and saved successfully', result, 201);
  } catch (error) {
    if (error.statusCode) {
      return sendError(res, error.message, error.statusCode);
    }
    next(error);
  }
};

/**
 * GET /api/v1/code/submissions/my
 * Return all coding submissions for the authenticated student.
 */
export const mySubmissionsController = async (req, res, next) => {
  try {
    const studentId = req.user?.userId || req.user?.id;
    if (!studentId) {
      return sendError(res, 'Authenticated user not found', 401);
    }

    const result = await getStudentSubmissionsService(studentId);
    return sendSuccess(res, 'Submissions retrieved successfully', result);
  } catch (error) {
    if (error.statusCode) {
      return sendError(res, error.message, error.statusCode);
    }
    next(error);
  }
};

/**
 * POST /api/v1/code/evaluate
 * Unified evaluation endpoint for arbitrary/generated test cases (e.g. AI Roadmap Practice).
 * Runs test cases in the shared sandbox, masks hidden cases, and returns structured verdict.
 */
export const evaluateCodeController = async (req, res, next) => {
  try {
    const { language, code, test_cases, testCases, function_name, functionName, output_matching = 'flexible' } = req.body || {};

    if (!language || !isLanguageSupported(language)) {
      return sendError(res, 'Unsupported or missing language', 400);
    }
    if (!code || typeof code !== 'string' || code.trim() === '') {
      return sendError(res, 'code is required', 400);
    }

    const rawCases = Array.isArray(test_cases) ? test_cases : (Array.isArray(testCases) ? testCases : []);
    if (rawCases.length === 0) {
      return sendError(res, 'At least one testcase is required for evaluation', 400);
    }

    const normalizedCases = rawCases.map((tc, idx) => ({
      id: tc.id || idx + 1,
      input: tc.input ?? '',
      expected_output: tc.expected_output ?? tc.expectedOutput ?? tc.output ?? '',
      is_hidden: normalizeBooleanFlag(tc.is_hidden ?? tc.isHidden),
    }));

    const result = await evaluateCodeInSandbox({
      submittedCode: code,
      language,
      testCases: normalizedCases,
      function_name: function_name || functionName || null,
      output_matching: output_matching === 'exact' ? 'exact' : 'flexible',
    });

    const passed = result.passed_test_cases || 0;
    const total = result.total_test_cases || normalizedCases.length;
    const percentage = total > 0 ? Number(((passed / total) * 100).toFixed(2)) : 0.0;
    const status = passed === total
      ? 'accepted'
      : (result.compilation_error
          ? 'compilation_error'
          : (result.timed_out
              ? 'time_limit_exceeded'
              : (result.runtime_error ? 'runtime_error' : 'wrong_answer')));

    return sendSuccess(res, 'Evaluation completed', {
      passed_test_cases: passed,
      total_test_cases: total,
      percentage,
      status,
      compilation_error: Boolean(result.compilation_error),
      timed_out: Boolean(result.timed_out),
      runtime_error: Boolean(result.runtime_error),
      execution_time_ms: result.execution_time_ms || 0,
      results: result.results,
    });
  } catch (error) {
    if (error.statusCode) {
      return sendError(res, error.message, error.statusCode);
    }
    next(error);
  }
};

/**
 * POST /api/v1/code/starter-templates
 * Single backend source of truth for generating 5-language starter templates from function_signature.
 */
export const starterTemplatesController = async (req, res, next) => {
  try {
    const signature = normalizeSignature(req.body?.function_signature || req.body || {});
    const templates = generateAllStarterTemplates(signature);
    return sendSuccess(res, 'Starter templates generated', {
      function_signature: signature,
      starter_code: templates,
      supported_types: SUPPORTED_TYPES,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/v1/code/validate
 * Admin/Trainer validation of reference_solution against all LeetCode test cases before saving.
 */
export const validateCodeController = async (req, res, next) => {
  try {
    const {
      execution_mode = 'leetcode',
      output_matching = 'flexible',
      language,
      reference_language,
      code,
      reference_solution,
      function_signature,
      testCases = [],
      any_order = false,
      float_tolerance = 1e-6,
      time_limit_ms = 5000,
      memory_limit_mb = 256,
    } = req.body || {};

    const effectiveLanguage = reference_language || language;
    const effectiveCode = reference_solution ?? code;

    if (!effectiveLanguage || !isLanguageSupported(effectiveLanguage)) {
      return sendError(res, 'Unsupported or missing language', 400);
    }
    if (!effectiveCode || !String(effectiveCode).trim()) {
      return sendError(res, 'Reference solution code is required', 400);
    }

    if (execution_mode !== 'leetcode') {
      const rawCases = Array.isArray(testCases) ? testCases : [];
      const scannerErr = getDisallowedJavaScannerError({ language: effectiveLanguage, code: effectiveCode, testCases: rawCases });
      if (scannerErr) {
        const results = rawCases.map((tc, idx) => ({
          index: idx,
          passed: false,
          isHidden: normalizeBooleanFlag(tc.isHidden ?? tc.is_hidden),
          input: tc.input || '',
          actualOutput: scannerErr,
          expectedOutput: String(tc.expectedOutput ?? tc.expected_output ?? tc.output ?? '').trim(),
          error: scannerErr,
        }));
        return res.status(422).json({
          success: false,
          message: 'Validation failed',
          data: {
            allPassed: false,
            total: rawCases.length,
            passedCount: 0,
            results,
          },
        });
      }
      const timeoutSeconds = Math.min(Math.max(Math.round((parseInt(time_limit_ms, 10) || 5000) / 1000), 5), 10);
      const runs = await Promise.all(
        rawCases.map((tc) =>
          runCodeInSandbox({ language: effectiveLanguage, code: effectiveCode, stdin: tc.input ?? '', timeoutSeconds })
        )
      );
      const matchMode = output_matching === 'exact' ? 'exact' : 'flexible';
      const results = runs.map((r, idx) => {
        const tc = rawCases[idx] || {};
        const rawExpected = String(tc.expectedOutput ?? tc.expected_output ?? tc.output ?? '').replace(/\r\n/g, '\n').replace(/^\n+|\s+$/g, '');
        const isOle = Boolean(r.outputLimitExceeded);
        const hasErr = Boolean(r.compilationError || r.timedOut || isOle || r.exitCode !== 0);
        const passed = !hasErr && matchesExpectedOutput(r.stdout, rawExpected, matchMode);
        return {
          index: idx,
          passed,
          isHidden: normalizeBooleanFlag(tc.isHidden ?? tc.is_hidden),
          outputLimitExceeded: isOle,
          input: tc.input ?? '',
          actualOutput: r.compilationError ? (r.stderr || 'Compile Error') : (r.timedOut ? 'Time Limit Exceeded' : String(r.stdout ?? '').replace(/\r\n/g, '\n').replace(/^\n+|\s+$/g, '')),
          expectedOutput: rawExpected,
          error: r.compilationError
            ? 'Compile Error'
            : r.timedOut
              ? 'Time Limit Exceeded'
              : isOle
                ? 'Output Limit Exceeded'
                : (r.exitCode !== 0 ? (r.stderr || 'Runtime Error') : null),
        };
      });
      const allPassed = results.every((r) => r.passed);
      const payload = {
        allPassed,
        output_matching: matchMode,
        total: rawCases.length,
        passedCount: results.filter((r) => r.passed).length,
        results,
      };
      if (!allPassed) {
        return res.status(422).json({
          success: false,
          message: `Validation failed: ${payload.passedCount}/${payload.total} test cases passed`,
          data: payload,
        });
      }
      return sendSuccess(res, 'Validation completed', payload);
    }

    const normCases = (Array.isArray(testCases) ? testCases : []).map((tc) => ({
      input: tc.input || '{}',
      expectedOutput: tc.expectedOutput ?? tc.expected_output ?? '',
      isHidden: normalizeBooleanFlag(tc.isHidden ?? tc.is_hidden),
      isSecret: normalizeBooleanFlag(tc.isSecret ?? tc.is_secret),
    }));

    const result = await runLeetCodeCasesInSandbox({
      language: effectiveLanguage,
      code: effectiveCode,
      functionSignature: function_signature || {},
      cases: normCases,
      anyOrder: Boolean(any_order),
      floatTolerance: Number(float_tolerance) || 1e-6,
      timeLimitMs: Number(time_limit_ms) || 2000,
      memoryLimitMb: Number(memory_limit_mb) || 256,
      stopOnFail: true,
    });

    const payload = {
      ...result,
      total: normCases.length,
    };
    if (!result.allPassed) {
      return res.status(422).json({
        success: false,
        message: `Validation failed: ${result.passedCount ?? 0}/${normCases.length} test cases passed`,
        data: payload,
      });
    }
    return sendSuccess(res, 'Validation completed', payload);
  } catch (error) {
    next(error);
  }
};
