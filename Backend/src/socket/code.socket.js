import crypto from 'node:crypto';
import { startInteractiveSession, runCodeInSandbox, isLanguageSupported } from '../services/code.executor.service.js';
import { query } from '../config/db.js';

function escapeRegExp(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchesInteractiveExpected(stdoutText, expectedOutput) {
  const actual = String(stdoutText ?? '').trim();
  const expected = String(expectedOutput ?? '').trim();
  if (!expected) return actual === expected;
  if (actual === expected) return true;
  const lines = actual.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const lastLine = lines.length > 0 ? lines[lines.length - 1] : actual;
  if (lastLine === expected) return true;
  const trailingRe = new RegExp(`(?:^|[\\s:=])${escapeRegExp(expected)}$`);
  return trailingRe.test(lastLine);
}

async function evaluateInteractiveOutcome({ language, code, functionName, problem_id, source, task_id, stdinText, stdoutText }) {
  const isPractice = source === 'practice' || source === 'practice_problem' || String(task_id || '').toLowerCase().startsWith('practice');
  const isBatchTask = source === 'batch_task';
  const numericProblemId = parseInt(problem_id, 10);
  const cleanTaskId = parseInt(String(task_id || problem_id || '').replace(/[^0-9]/g, ''), 10);

  let refSolution = null;
  let refLanguage = null;
  let sampleInput = null;
  let sampleExpected = null;

  try {
    if (!isNaN(numericProblemId) && isPractice) {
      const pRows = await query('SELECT language, reference_solution, reference_language FROM practice_problems WHERE id = ? LIMIT 1', [numericProblemId]);
      if (pRows && pRows.length > 0 && pRows[0].reference_solution && String(pRows[0].reference_solution).trim()) {
        refSolution = pRows[0].reference_solution;
        refLanguage = pRows[0].reference_language || pRows[0].language || language;
      }
      const tcRows = await query(
        'SELECT input, expected_output FROM coding_test_cases WHERE problem_id = ? AND COALESCE(is_hidden, 0) = 0 ORDER BY id ASC LIMIT 1',
        [numericProblemId]
      );
      if (tcRows && tcRows.length > 0) {
        sampleInput = tcRows[0].input ?? '';
        sampleExpected = tcRows[0].expected_output != null ? String(tcRows[0].expected_output).trim() : null;
      }
    } else if (!isNaN(cleanTaskId) && cleanTaskId > 0) {
      if (isBatchTask) {
        const btRows = await query('SELECT language, test_cases, reference_solution, reference_language FROM batch_tasks WHERE id = ? LIMIT 1', [cleanTaskId]);
        if (btRows && btRows.length > 0) {
          if (btRows[0].reference_solution && String(btRows[0].reference_solution).trim()) {
            refSolution = btRows[0].reference_solution;
            refLanguage = btRows[0].reference_language || btRows[0].language || language;
          }
          if (btRows[0].test_cases) {
            try {
              const parsed = typeof btRows[0].test_cases === 'string' ? JSON.parse(btRows[0].test_cases) : btRows[0].test_cases;
              const pub = Array.isArray(parsed)
                ? parsed.find((tc) => !(tc.is_hidden === true || tc.is_hidden === 1 || String(tc.is_hidden).toLowerCase() === 'true' || tc.isHidden === true || String(tc.isHidden) === 'true'))
                : null;
              if (pub) {
                sampleInput = pub.input ?? '';
                const exp = pub.expected_output ?? pub.expectedOutput ?? pub.output;
                sampleExpected = exp != null ? String(exp).trim() : null;
              }
            } catch (_) {}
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

  if (refSolution && isLanguageSupported(refLanguage || language)) {
    try {
      const refRes = await runCodeInSandbox({
        language: refLanguage || language,
        code: refSolution,
        stdin: stdinText,
        function_name: functionName,
      });
      if (refRes && !refRes.compilationError && !refRes.timedOut && refRes.exitCode === 0) {
        const expectedOutput = String(refRes.stdout ?? '').trim();
        const isMatch = matchesInteractiveExpected(stdoutText, expectedOutput);
        return {
          verdict: isMatch ? 'Accepted' : 'Wrong Answer',
          expectedOutput,
          errorDetail: isMatch ? null : `Expected Output: ${expectedOutput}`,
        };
      }
    } catch (err) {
      console.warn('[CodeSocket] Reference evaluation error:', err.message);
    }
  }

  if (sampleExpected !== null) {
    const customMatched = matchesInteractiveExpected(stdoutText, sampleExpected);
    if (!customMatched) {
      return {
        verdict: 'Wrong Answer',
        expectedOutput: sampleExpected,
        errorDetail: `Expected Output: ${sampleExpected}`,
      };
    }
    if (sampleInput !== null && stdinText.trim() !== String(sampleInput).trim()) {
      try {
        const sampleRes = await runCodeInSandbox({
          language,
          code,
          stdin: String(sampleInput),
          function_name: functionName,
        });
        const sampleOut = String(sampleRes?.stdout ?? '').trim();
        if (!sampleRes || sampleRes.exitCode !== 0 || !matchesInteractiveExpected(sampleOut, sampleExpected)) {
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

    const killActiveSession = async () => {
      if (activeSession) {
        const s = activeSession;
        activeSession = null;
        activeSessionId = null;
        activeStdinChunks = [];
        activeStdoutChunks = [];
        try {
          await s.kill();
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

      let session = null;
      try {
        session = await startInteractiveSession({
          language,
          code,
          functionName,
          function_name,
          timeoutSeconds: 120,
          onStdout: (data) => {
            if (data) stdoutChunks.push(data);
            socket.emit('code:interactive:stdout', { sessionId, data });
          },
          onStderr: (data) => {
            socket.emit('code:interactive:stderr', { sessionId, data });
          },
          onCompileError: (error) => {
            if (activeSessionId === sessionId) {
              activeSession = null;
              activeSessionId = null;
            }
            socket.emit('code:interactive:compile_error', { sessionId, error });
          },
          onExit: async ({ exitCode, timedOut, executionTime }) => {
            if (activeSessionId === sessionId) {
              activeSession = null;
              activeSessionId = null;
            }
            let verdict = null;
            let expectedOutput = null;
            let errorDetail = null;
            if (exitCode === 0 && !timedOut) {
              const evalRes = await evaluateInteractiveOutcome({
                language,
                code,
                functionName: functionName || function_name,
                problem_id,
                source,
                task_id,
                stdinText: stdinChunks.join(''),
                stdoutText: stdoutChunks.join('').trim(),
              });
              verdict = evalRes.verdict;
              expectedOutput = evalRes.expectedOutput;
              errorDetail = evalRes.errorDetail;
            }
            socket.emit('code:interactive:exit', { sessionId, exitCode, timedOut, executionTime, verdict, expectedOutput, errorDetail });
          },
          onError: (message) => {
            if (activeSessionId === sessionId) {
              activeSession = null;
              activeSessionId = null;
            }
            socket.emit('code:interactive:error', { sessionId, message });
          },
        });

        if (activeSessionId === sessionId) {
          activeSession = session;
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
      if (!activeSession) return;
      const text = typeof payload === 'string' ? payload : (payload?.data ?? '');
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
