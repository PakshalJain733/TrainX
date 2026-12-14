import { sendSuccess, sendError } from '../utils/response.js';
import { runCodeInSandbox, isLanguageSupported, getCanonicalLanguage } from '../services/code.executor.service.js';
import { submitCodeAndSaveService, getStudentSubmissionsService, evaluateCodeInSandbox } from '../services/codingSubmission.service.js';
import { query } from '../config/db.js';
import { generateAllStarterTemplates, normalizeSignature, SUPPORTED_TYPES } from '../services/leetcodeSignature.service.js';

/**
 * POST /api/v1/code/run
 * Execute supplied code against user-provided stdin in an isolated container.
 */
export const runCodeController = async (req, res, next) => {
  try {
    const { language, code, stdin = '', function_name, functionName, problem_id, source, task_id, skipReference } = req.body || {};

    if (!language || !isLanguageSupported(language)) {
      return sendError(res, 'Unsupported or missing language', 400);
    }
    if (!code || typeof code !== 'string' || code.trim() === '') {
      return sendError(res, 'code is required', 400);
    }

    const isPractice = source === 'practice' || source === 'practice_problem' || String(task_id || '').toLowerCase().startsWith('practice');
    const isBatchTask = source === 'batch_task';
    const numericProblemId = parseInt(problem_id, 10);
    const cleanTaskId = parseInt(String(task_id || problem_id || '').replace(/[^0-9]/g, ''), 10);

    let refSolution = null;
    let refLanguage = null;

    if (!isNaN(numericProblemId) && isPractice) {
      try {
        const pRows = await query('SELECT language, reference_solution, reference_language FROM practice_problems WHERE id = ? LIMIT 1', [numericProblemId]);
        if (pRows && pRows.length > 0) {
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
    } else if (!skipReference && !isNaN(cleanTaskId) && cleanTaskId > 0) {
      try {
        if (isBatchTask) {
          const btRows = await query('SELECT language, reference_solution, reference_language FROM batch_tasks WHERE id = ? LIMIT 1', [cleanTaskId]);
          if (btRows && btRows.length > 0 && btRows[0].reference_solution && String(btRows[0].reference_solution).trim()) {
            refSolution = btRows[0].reference_solution;
            refLanguage = btRows[0].reference_language || btRows[0].language || language;
          }
        }
        if (!refSolution && !isNaN(numericProblemId)) {
          const cpRows = await query('SELECT reference_solution, reference_language FROM coding_problems WHERE id = ? LIMIT 1', [numericProblemId]);
          if (cpRows && cpRows.length > 0 && cpRows[0].reference_solution && String(cpRows[0].reference_solution).trim()) {
            refSolution = cpRows[0].reference_solution;
            refLanguage = cpRows[0].reference_language || language;
          }
        }
      } catch (err) {
        console.warn('[runCodeController] reference solution lookup warning:', err.message);
      }
    }

    const safeStdin = typeof stdin === 'string' ? stdin : String(stdin ?? '');
    const fnName = function_name || functionName;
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
    const { problem_id, language, code, source, task_id, function_name, functionName } = req.body || {};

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
    const { language, code, test_cases, testCases, function_name, functionName } = req.body || {};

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
      input: tc.input || '',
      expected_output: tc.expected_output || tc.output || '',
      is_hidden: Boolean(tc.is_hidden || tc.isHidden),
    }));

    const result = await evaluateCodeInSandbox({
      submittedCode: code,
      language,
      testCases: normalizedCases,
      function_name: function_name || functionName || null,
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
