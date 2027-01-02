import crypto from 'node:crypto';
import { startInteractiveSession, runCodeInSandbox, isLanguageSupported, getCanonicalLanguage } from '../services/code.executor.service.js';
import { query } from '../config/db.js';
import { getDisallowedJavaScannerError, getMissingCodeRequirementError, usesJavaScanner, JAVA_SCANNER_DISALLOWED_MSG, formatProgramCompileError } from '../services/codingSubmission.service.js';
import {
  matchesExpectedOutput,
  normalizeBooleanFlag,
  parseTestCasesField,
  resolveTaskSource,
} from '../utils/outputMatcher.js';

export const matchesInteractiveExpected = matchesExpectedOutput;

function extractSampleFromDescription(desc) {
  if (!desc || typeof desc !== 'string') return { input: null, expected: null };
  const inMatch = desc.match(/Sample Input:\s*\r?\n([\s\S]*?)(?:\r?\n\s*\r?\n|Sample Output:|$)/i);
  const outMatch = desc.match(/Sample Output:\s*\r?\n([\s\S]*?)(?:\r?\n\s*\r?\n|SAMPLE TEST CASES|$)/i);
  const expected = outMatch && outMatch[1] ? outMatch[1].trim() : '';
  if (!expected) return { input: null, expected: null };
  const input = inMatch && inMatch[1] ? inMatch[1].trim() : null;
  return { input, expected };
}

async function fetchInteractiveProblemMeta({ language, problem_id, source, task_id }) {
  const { isExplicitPractice: isPractice, isExplicitBatch: isBatchTask, numericProblemId, cleanTaskId } =
    resolveTaskSource({ source, task_id, problem_id });

  let refSolution = null;
  let refLanguage = null;
  let sampleInput = null;
  let sampleExpected = null;
  let problemDescription = null;
  let visibleCases = [];
  let allCases = [];
  let hasAnyTestCases = false;
  let outputMatching = 'flexible';
  let timeLimitMs = 5000;

  try {
    if (!isNaN(numericProblemId) && isPractice) {
      const pRows = await query('SELECT language, description, reference_solution, reference_language, output_matching, time_limit_ms FROM practice_problems WHERE id = ? LIMIT 1', [numericProblemId]);
      if (pRows && pRows.length > 0) {
        problemDescription = pRows[0].description || null;
        if (pRows[0].output_matching === 'exact') outputMatching = 'exact';
        if (pRows[0].time_limit_ms) timeLimitMs = parseInt(pRows[0].time_limit_ms, 10) || 5000;
        if (pRows[0].reference_solution && String(pRows[0].reference_solution).trim()) {
          refSolution = pRows[0].reference_solution;
          refLanguage = pRows[0].reference_language || pRows[0].language || language;
        }
      }
      const allTcRows = await query(
        'SELECT input, expected_output, is_hidden FROM coding_test_cases WHERE problem_id = ? ORDER BY id ASC',
        [numericProblemId]
      );
      if (allTcRows && allTcRows.length > 0) {
        hasAnyTestCases = true;
        allCases = allTcRows;
        visibleCases = allTcRows.filter((tc) => !normalizeBooleanFlag(tc.is_hidden));
        if (visibleCases.length > 0) {
          const trimmedTcIn = visibleCases[0].input != null ? String(visibleCases[0].input).trim() : '';
          sampleInput = trimmedTcIn !== '' ? String(visibleCases[0].input) : null;
          const trimmedTcExp = visibleCases[0].expected_output != null ? String(visibleCases[0].expected_output).trim() : '';
          sampleExpected = trimmedTcExp !== '' ? trimmedTcExp : null;
        }
      }
    } else if (!isNaN(cleanTaskId) && cleanTaskId > 0) {
      if (isBatchTask) {
        const btRows = await query('SELECT language, description, test_cases, reference_solution, reference_language, output_matching, time_limit_ms FROM batch_tasks WHERE id = ? LIMIT 1', [cleanTaskId]);
        if (btRows && btRows.length > 0) {
          problemDescription = btRows[0].description || null;
          if (btRows[0].output_matching === 'exact') outputMatching = 'exact';
          if (btRows[0].time_limit_ms) timeLimitMs = parseInt(btRows[0].time_limit_ms, 10) || 5000;
          if (btRows[0].reference_solution && String(btRows[0].reference_solution).trim()) {
            refSolution = btRows[0].reference_solution;
            refLanguage = btRows[0].reference_language || btRows[0].language || language;
          }
          const parsed = parseTestCasesField(btRows[0].test_cases);
          if (parsed.length > 0) {
            hasAnyTestCases = true;
            allCases = parsed;
            visibleCases = parsed.filter((tc) => !normalizeBooleanFlag(tc.is_hidden ?? tc.isHidden));
            const pub = visibleCases[0] || null;
            if (pub) {
              const trimmedIn = pub.input != null ? String(pub.input).trim() : '';
              sampleInput = trimmedIn !== '' ? String(pub.input) : null;
              const exp = pub.expected_output ?? pub.expectedOutput ?? pub.output;
              const cleanExp = exp != null ? String(exp).replace(/\r\n/g, '\n').replace(/^\n+|\s+$/g, '') : '';
              sampleExpected = cleanExp.trim() !== '' ? cleanExp : null;
            }
          }
        }
      }
      if (!refSolution && !isNaN(numericProblemId)) {
        const cpRows = await query('SELECT reference_solution, reference_language FROM coding_problems WHERE id = ? LIMIT 1', [numericProblemId]);
        if (cpRows && cpRows.length > 0 && cpRows[0].reference_solution && String(cpRows[0].reference_solution).trim()) {
          refSolution = cpRows[0].reference_solution;
          refLanguage = cpRows[0].reference_language || language;
        }
      }
    }
  } catch (err) {
    console.warn('[CodeSocket] Problem metadata lookup warning:', err.message);
  }

  return { refSolution, refLanguage, sampleInput, sampleExpected, problemDescription, visibleCases, allCases, hasAnyTestCases, outputMatching, timeLimitMs };
}

async function evaluateInteractiveOutcome({ language, code, functionName, problem_id, source, task_id, stdinText, stdoutText, preloadedMeta = null }) {
  const meta = preloadedMeta || await fetchInteractiveProblemMeta({ language, problem_id, source, task_id });
  const {
    refSolution,
    refLanguage,
    problemDescription,
    visibleCases,
    allCases = [],
    hasAnyTestCases,
    outputMatching,
    timeLimitMs = 5000,
  } = meta;
  let sampleInput = meta.sampleInput;
  let sampleExpected = meta.sampleExpected;
  const timeoutSeconds = Math.min(Math.max(Math.round((Number(timeLimitMs) || 5000) / 1000), 5), 10);

  const casesToEvaluate = allCases.length > 0 ? allCases : visibleCases;

  if (hasAnyTestCases && casesToEvaluate.length > 0) {
    const typedNorm = String(stdinText ?? '').replace(/\r\n/g, '\n').replace(/\s+$/, '');
    const matchedIdx = casesToEvaluate.findIndex((tc) => {
      const tcIn = String(tc.input ?? '').replace(/\r\n/g, '\n').replace(/\s+$/, '');
      return tcIn === typedNorm;
    });

    const evalResults = await Promise.all(
      casesToEvaluate.map(async (tc, i) => {
        const tcIn = String(tc.input ?? '');
        const isHiddenTc = normalizeBooleanFlag(tc.is_hidden ?? tc.isHidden);
        const exp = String(tc.expected_output ?? tc.expectedOutput ?? tc.output ?? '').replace(/\r\n/g, '\n').replace(/^\n+|\s+$/g, '');
        if (i === matchedIdx) {
          const passed = matchesExpectedOutput(stdoutText, exp, outputMatching);
          return {
            test_case_number: i + 1,
            passed,
            reason: passed ? null : 'Output did not match expected output',
            outputLimitExceeded: false,
            isHiddenTc,
            input: tcIn,
            actualOutput: String(stdoutText ?? ''),
            stderr: '',
            exp,
          };
        }
        try {
          const tcRes = await runCodeInSandbox({
            language,
            code,
            stdin: tcIn,
            timeoutSeconds,
            function_name: functionName,
          });
          const isOle = Boolean(tcRes?.outputLimitExceeded);
          const okExec = Boolean(tcRes && !tcRes.compilationError && !tcRes.timedOut && !isOle && tcRes.exitCode === 0);
          const actualOut = String(tcRes?.stdout ?? '');
          const passed = okExec && matchesExpectedOutput(actualOut, exp, outputMatching);
          let reason = null;
          if (!passed) {
            if (isOle) {
              reason = 'Output Limit Exceeded';
            } else if (tcRes?.compilationError) {
              reason = 'Compilation Error';
            } else if (tcRes?.timedOut) {
              reason = 'Time Limit Exceeded';
            } else if (!okExec) {
              reason = `Runtime Error (exit code ${tcRes?.exitCode ?? 1})`;
            } else {
              reason = 'Output did not match expected output';
            }
          }
          return {
            test_case_number: i + 1,
            passed,
            reason,
            outputLimitExceeded: isOle,
            isHiddenTc,
            input: tcIn,
            actualOutput: actualOut,
            stderr: String(tcRes?.stderr ?? ''),
            exp,
          };
        } catch {
          return {
            test_case_number: i + 1,
            passed: false,
            reason: 'Runtime Error',
            outputLimitExceeded: false,
            isHiddenTc,
            input: tcIn,
            actualOutput: '',
            stderr: '',
            exp,
          };
        }
      })
    );

    let passedCount = 0;
    let anyOle = false;
    let firstPublicFailExp = null;
    let firstPublicFailCase = null;
    let firstHiddenFailExp = null;
    let firstHiddenFailCase = null;
    const caseResults = [];
    for (const r of evalResults) {
      if (r.outputLimitExceeded) anyOle = true;
      if (r.passed) {
        passedCount += 1;
      } else if (!r.isHiddenTc && firstPublicFailExp === null) {
        firstPublicFailExp = r.exp;
        firstPublicFailCase = {
          caseNumber: r.test_case_number,
          isHidden: false,
          input: r.input,
          actualOutput: r.actualOutput,
          expectedOutput: r.exp,
          stderr: r.stderr,
        };
      } else if (r.isHiddenTc && firstHiddenFailExp === null) {
        firstHiddenFailExp = r.exp;
        firstHiddenFailCase = {
          caseNumber: r.test_case_number,
          isHidden: true,
          input: r.input,
          actualOutput: r.actualOutput,
          expectedOutput: r.exp,
          stderr: r.stderr,
        };
      }
      caseResults.push({
        test_case_number: r.test_case_number,
        is_hidden: r.isHiddenTc,
        passed: r.passed,
        reason: r.reason,
      });
    }

    const chosenFailCase = firstPublicFailCase || firstHiddenFailCase;
    const chosenFailExp = firstPublicFailExp ?? firstHiddenFailExp;
    const totalCount = casesToEvaluate.length;
    const allPassed = passedCount === totalCount;
    const failVerdict = anyOle ? 'Output Limit Exceeded' : 'Wrong Answer';
    return {
      verdict: allPassed ? 'Accepted' : failVerdict,
      expectedOutput: anyOle ? null : chosenFailExp,
      failedCase: anyOle ? null : chosenFailCase,
      hiddenFailed: false,
      errorDetail: allPassed
        ? null
        : anyOle
          ? 'Output Limit Exceeded: stdout exceeded 1 MB cap.'
          : (chosenFailExp ? `Expected Output: ${chosenFailExp}` : `${totalCount - passedCount} test case(s) failed`),
      testCasesRan: totalCount,
      passedCount,
      totalCount,
      caseResults,
      summary: `${passedCount}/${totalCount} Test Case${totalCount === 1 ? '' : 's'} Passed`,
      sampleMatchMessage: allPassed
        ? `All ${totalCount}/${totalCount} Test Cases Passed!`
        : `${passedCount}/${totalCount} Test Cases Passed — ${anyOle ? 'Output Limit Exceeded' : `${totalCount - passedCount} test case(s) failed`}`,
    };
  }

  if (refSolution && isLanguageSupported(refLanguage || language)) {
    try {
      const refRes = await runCodeInSandbox({
        language: refLanguage || language,
        code: refSolution,
        stdin: stdinText,
        timeoutSeconds,
        function_name: functionName,
      });
      if (refRes && !refRes.compilationError && !refRes.timedOut && refRes.exitCode === 0) {
        const expectedOutput = String(refRes.stdout ?? '').replace(/\r\n/g, '\n').replace(/^\n+|\s+$/g, '');
        const isMatch = matchesExpectedOutput(stdoutText, expectedOutput, outputMatching);
        return {
          verdict: isMatch ? 'Accepted' : 'Wrong Answer',
          expectedOutput,
          errorDetail: isMatch ? null : `Expected Output: ${expectedOutput}`,
          testCasesRan: 1,
          passedCount: isMatch ? 1 : 0,
          totalCount: 1,
          summary: `${isMatch ? 1 : 0}/1 Test Case Passed (1 ran)`,
          sampleMatchMessage: isMatch
            ? 'Sample Passed (Matches Expected Output — Hidden test cases are checked on Submit)'
            : `Wrong Answer, expected:${expectedOutput.includes('\n') ? '\n' : ' '}${expectedOutput}`,
        };
      }
    } catch (err) {
      console.warn('[CodeSocket] Reference evaluation error:', err.message);
    }
  }

  if (sampleExpected === null && problemDescription) {
    const extracted = extractSampleFromDescription(problemDescription);
    if (extracted.expected) {
      sampleExpected = extracted.expected;
      if (sampleInput === null && extracted.input !== null) {
        sampleInput = extracted.input;
      }
    }
  }

  // Reject hardcoded solutions that exit without reading any interactive user input (only when problem expects input)
  const problemExpectsInput =
    sampleInput !== null ||
    (refSolution !== null && /\b(Scanner|BufferedReader|System\.in|input\s*\(|sys\.stdin|cin\s*>>|scanf|gets|fgets|readline)\b/.test(refSolution));
  if (problemExpectsInput && String(stdinText ?? '').trim() === '') {
    return {
      verdict: 'Wrong Answer',
      expectedOutput: null,
      errorDetail: 'No user input was read. Your program must read input from the user instead of hardcoding values.',
    };
  }

  if (sampleExpected !== null) {
    const customMatched = matchesExpectedOutput(stdoutText, sampleExpected, outputMatching);
    if (!customMatched) {
      return {
        verdict: 'Wrong Answer',
        expectedOutput: sampleExpected,
        errorDetail: `Expected Output: ${sampleExpected}`,
      };
    }
    const normStdin = stdinText.replace(/\r\n/g, '\n').trim();
    const normSampleIn = sampleInput !== null ? String(sampleInput).replace(/\r\n/g, '\n').trim() : null;
    if (normSampleIn !== null && normStdin !== normSampleIn) {
      try {
        const sampleRes = await runCodeInSandbox({
          language,
          code,
          stdin: String(sampleInput),
          timeoutSeconds,
          function_name: functionName,
        });
        const sampleOut = String(sampleRes?.stdout ?? '').trim();
        if (!sampleRes || sampleRes.exitCode !== 0 || !matchesExpectedOutput(sampleOut, sampleExpected, outputMatching)) {
          return {
            verdict: 'Wrong Answer',
            expectedOutput: null,
            errorDetail: '0 / 1 sample test case passed — Your output did not match the expected result. Check your logic and try again.',
          };
        }
      } catch (_) {}
    }
    return { verdict: 'Accepted', expectedOutput: sampleExpected, errorDetail: null };
  }

  return { verdict: null, expectedOutput: null, errorDetail: null };
}

/**
 * Register Socket.IO handlers on the `/code` namespace for live interactive
 * console execution (streaming stdout/stderr + live stdin input).
 */
export function registerCodeSocketHandlers(codeNs) {
  codeNs.on('connection', (socket) => {
    let activeSession = null;
    let activeSessionId = null;
    let activeStdinChunks = [];
    let activeStdoutChunks = [];
    let pendingStdin = [];
    const killedSessionIds = new Set();

    const killActiveSession = async () => {
      pendingStdin = [];
      if (activeSession) {
        const s = activeSession;
        if (activeSessionId) killedSessionIds.add(activeSessionId);
        activeSession = null;
        activeSessionId = null;
        activeStdinChunks = [];
        activeStdoutChunks = [];
        try {
          await Promise.resolve(s?.kill?.());
        } catch (_) {}
      }
    };

    socket.on('code:interactive:start', async (payload = {}) => {
      await killActiveSession();

      const { language, code, functionName, function_name, problem_id, source, task_id } = payload || {};
      const sessionId = crypto.randomBytes(6).toString('hex');
      const stdinChunks = [];
      const stdoutChunks = [];
      activeSessionId = sessionId;
      activeStdinChunks = stdinChunks;
      activeStdoutChunks = stdoutChunks;

      // Validate Java Scanner and OOP/language requirements so Interactive Run matches Submit
      if (getCanonicalLanguage(language) === 'java') {
        try {
          const { isExplicitPractice: isPractice, isExplicitBatch: isBatchTask, numericProblemId, cleanTaskId } =
            resolveTaskSource({ source, task_id, problem_id });
          let tcList = [];
          let reqMeta = { title: '', description: '', topic: '' };

          if (!isNaN(numericProblemId) && isPractice) {
            const pRows = await query('SELECT title, description, category AS topic FROM practice_problems WHERE id = ? LIMIT 1', [numericProblemId]);
            if (pRows?.[0]) reqMeta = pRows[0];
            if (usesJavaScanner(code)) {
              const rows = await query('SELECT input FROM coding_test_cases WHERE problem_id = ?', [numericProblemId]);
              if (Array.isArray(rows)) tcList = rows;
            }
          } else if (isBatchTask && !isNaN(cleanTaskId) && cleanTaskId > 0) {
            const btRows = await query('SELECT title, description, topic, test_cases FROM batch_tasks WHERE id = ? LIMIT 1', [cleanTaskId]);
            if (btRows?.[0]) {
              reqMeta = {
                title: btRows[0].title || '',
                description: btRows[0].description || '',
                topic: btRows[0].topic || '',
              };
              if (btRows[0].test_cases && usesJavaScanner(code)) {
                tcList = parseTestCasesField(btRows[0].test_cases);
              }
            }
          } else if (!isNaN(numericProblemId) && numericProblemId > 0) {
            const cpRows = await query('SELECT title, description, category AS topic FROM coding_problems WHERE id = ? LIMIT 1', [numericProblemId]);
            if (cpRows?.[0]) reqMeta = cpRows[0];
            if (usesJavaScanner(code)) {
              const rows = await query('SELECT input FROM coding_test_cases WHERE problem_id = ?', [numericProblemId]);
              if (Array.isArray(rows)) tcList = rows;
            }
          }

          if (usesJavaScanner(code)) {
            const scannerErr = getDisallowedJavaScannerError({ language, code, testCases: tcList });
            if (scannerErr) {
              activeSession = null;
              activeSessionId = null;
              socket.emit('code:interactive:compile_error', { sessionId, error: scannerErr || JAVA_SCANNER_DISALLOWED_MSG });
              return;
            }
          }

          const reqErr = getMissingCodeRequirementError({
            language,
            code,
            title: reqMeta.title || '',
            description: reqMeta.description || '',
            topic: reqMeta.topic || '',
          });
          if (reqErr) {
            activeSession = null;
            activeSessionId = null;
            socket.emit('code:interactive:compile_error', { sessionId, error: reqErr });
            return;
          }
        } catch (chkErr) {
          console.warn('[CodeSocket] Java validation warning:', chkErr.message);
        }
      }

      const metaPromise = fetchInteractiveProblemMeta({ language, problem_id, source, task_id }).catch(() => null);

      let session = null;
      try {
        session = await startInteractiveSession({
          language,
          code,
          functionName,
          function_name,
          timeoutSeconds: 120,
          onStdout: (data) => {
            if (killedSessionIds.has(sessionId)) return;
            if (data) stdoutChunks.push(data);
            socket.emit('code:interactive:stdout', { sessionId, data });
          },
          onStderr: (data) => {
            if (killedSessionIds.has(sessionId)) return;
            socket.emit('code:interactive:stderr', { sessionId, data });
          },
          onCompileError: (error) => {
            if (killedSessionIds.has(sessionId)) return;
            if (activeSessionId === sessionId) {
              activeSession = null;
              activeSessionId = null;
            }
            const canonicalLang = getCanonicalLanguage(language) || String(language || '').toLowerCase();
            const formattedError = formatProgramCompileError(canonicalLang, error, code);
            socket.emit('code:interactive:compile_error', { sessionId, error: formattedError || error });
          },
          onExit: async ({ exitCode, timedOut, executionTime }) => {
            if (killedSessionIds.has(sessionId)) {
              killedSessionIds.delete(sessionId);
              return;
            }
            if (activeSessionId === sessionId) {
              activeSession = null;
              activeSessionId = null;
            }
            const stdinText = stdinChunks.join('');
            // Preserve leading spaces on line 1 (critical for centered/hollow patterns);
            // only strip leading blank newlines and trailing whitespace.
            const stdoutText = stdoutChunks.join('').replace(/\r\n/g, '\n').replace(/^\n+|\s+$/g, '');
            const meta = await metaPromise;

            if (exitCode === 0 && !timedOut) {
              try {
                const typedNorm = String(stdinText ?? '').replace(/\r\n/g, '\n').replace(/\s+$/, '');
                const matchedVisible = meta?.hasAnyTestCases && meta.visibleCases.some((tc) => {
                  const tcIn = String(tc.input ?? '').replace(/\r\n/g, '\n').replace(/\s+$/, '');
                  return tcIn === typedNorm;
                });

                if (!matchedVisible && meta?.refSolution) {
                  socket.emit('code:interactive:evaluating', { sessionId });
                }

                const evalRes = await evaluateInteractiveOutcome({
                  language,
                  code,
                  functionName: functionName || function_name,
                  problem_id,
                  source,
                  task_id,
                  stdinText,
                  stdoutText,
                  preloadedMeta: meta,
                });
                socket.emit('code:interactive:exit', {
                  sessionId,
                  exitCode,
                  timedOut,
                  executionTime,
                  verdict: evalRes.verdict,
                  expectedOutput: evalRes.expectedOutput,
                  failedCase: evalRes.failedCase || null,
                  hiddenFailed: Boolean(evalRes.hiddenFailed),
                  errorDetail: evalRes.errorDetail,
                  sampleMatchMessage: evalRes.sampleMatchMessage || null,
                  summary: evalRes.summary || null,
                  testCasesRan: evalRes.testCasesRan ?? null,
                  passedCount: evalRes.passedCount ?? null,
                  totalCount: evalRes.totalCount ?? null,
                  caseResults: evalRes.caseResults || null,
                });
              } catch (evalErr) {
                console.error('[CodeSocket] Interactive evaluation error:', evalErr);
                socket.emit('code:interactive:exit', {
                  sessionId,
                  exitCode,
                  timedOut,
                  executionTime,
                  verdict: null,
                  expectedOutput: null,
                  errorDetail: evalErr?.message || 'Evaluation failed unexpectedly.',
                  sampleMatchMessage: null,
                });
              }
            } else {
              socket.emit('code:interactive:exit', {
                sessionId,
                exitCode,
                timedOut,
                executionTime,
                verdict: null,
                expectedOutput: null,
                errorDetail: null,
                sampleMatchMessage: null,
              });
            }
          },
          onError: (message) => {
            if (activeSessionId === sessionId) {
              activeSession = null;
              activeSessionId = null;
            }
            socket.emit('code:interactive:error', { sessionId, message });
          },
          onExecStarted: () => {
            if (activeSessionId === sessionId) {
              socket.emit('code:interactive:exec_started', { sessionId });
            }
          },
        });

        if (activeSessionId === sessionId) {
          activeSession = session;
          if (pendingStdin.length > 0) {
            for (const chunk of pendingStdin) {
              activeStdinChunks.push(chunk);
              activeSession.writeStdin(chunk);
            }
            pendingStdin = [];
          }
          socket.emit('code:interactive:started', { sessionId });
        } else {
          await Promise.resolve(session?.kill?.()).catch(() => {});
        }
      } catch (err) {
        if (activeSessionId === sessionId) {
          activeSession = null;
          activeSessionId = null;
        }
        socket.emit('code:interactive:error', {
          sessionId,
          message: err.message || 'Failed to start interactive session',
        });
      }
    });

    socket.on('code:interactive:stdin', (payload = {}) => {
      const text = typeof payload === 'string' ? payload : (payload?.data ?? '');
      if (!activeSession) {
        if (activeSessionId && text) {
          pendingStdin.push(text);
        }
        return;
      }
      activeStdinChunks.push(text);
      activeSession.writeStdin(text);
    });

    socket.on('code:interactive:eof', () => {
      if (!activeSession) return;
      activeSession.endStdin();
    });

    socket.on('code:interactive:stop', async () => {
      await killActiveSession();
      socket.emit('code:interactive:stopped');
    });

    socket.on('disconnect', () => {
      killActiveSession();
    });
  });
}
