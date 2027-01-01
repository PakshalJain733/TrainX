import crypto from 'node:crypto';
import { startInteractiveSession, runCodeInSandbox, isLanguageSupported, getCanonicalLanguage } from '../services/code.executor.service.js';
import { query } from '../config/db.js';
import { getDisallowedJavaScannerError, getMissingCodeRequirementError, usesJavaScanner, JAVA_SCANNER_DISALLOWED_MSG, formatProgramCompileError } from '../services/codingSubmission.service.js';

function escapeRegExp(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function sanitizeOutputText(text) {
  return String(text ?? '')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/\u00A0/g, ' ')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/^\n+/g, '') // strip leading blank newlines only; preserve leading spaces on line 1
    .replace(/\s+$/g, '');
}

export function matchesInteractiveExpected(stdoutText, expectedOutput, matchingMode = 'flexible') {
  const rawActual = sanitizeOutputText(stdoutText);
  const rawExpected = sanitizeOutputText(expectedOutput);
  if (!rawExpected.trim()) return rawActual.trim() === rawExpected.trim();
  if (rawActual === rawExpected) return true;

  const isMultiLine = rawExpected.includes('\n');

  if (matchingMode === 'exact') {
    return rawActual === rawExpected;
  }

  // Multi-line outputs (e.g. pattern printing, tables): compare line-by-line so
  // different shapes (left triangle vs centered pyramid) never match.
  if (isMultiLine) {
    const stripEmptyEdgeLines = (lines) => {
      let start = 0;
      while (start < lines.length && lines[start].trim() === '') start++;
      let end = lines.length - 1;
      while (end >= start && lines[end].trim() === '') end--;
      return lines.slice(start, end + 1).map((l) => l.replace(/\s+$/g, ''));
    };

    const PROMPT_LINE_RE = /^(?:please\s+)?(?:enter|input|type|provide|give)\b[^:\n]*:\s*$/i;
    const PROMPT_PREFIX_RE = /^(?:please\s+)?(?:enter|input|type|provide|give)\b[^:\n]*:\s*/i;

    const stripLeadingPrompts = (lines) => {
      let idx = 0;
      while (idx < lines.length && (lines[idx].trim() === '' || PROMPT_LINE_RE.test(lines[idx].trim()))) {
        idx++;
      }
      return lines.slice(idx);
    };

    const compareLines = (aLines, eLines) => {
      if (aLines.length !== eLines.length) return false;
      return eLines.every((expLine, idx) => {
        const actLine = aLines[idx];
        if (actLine === expLine) return true;
        // Allow line 0 leading spaces/prompt tolerance if expected line 0 was trimmed on save
        if (idx === 0 && expLine === expLine.trimStart() && actLine.trimStart() === expLine) return true;
        return false;
      });
    };

    const actLines = stripEmptyEdgeLines(rawActual.split('\n'));
    const expLines = stripEmptyEdgeLines(rawExpected.split('\n'));
    if (compareLines(actLines, expLines)) return true;

    // Flexible multi-line spacing normalization:
    // - Ignores blank/empty lines between sections
    // - Preserves leading indentation (so star patterns/pyramids remain distinct)
    // - Strips trailing spaces and collapses multiple internal spaces/tabs
    // - Normalizes optional spaces adjacent to punctuation (e.g. "position(1-9):" vs "position (1-9):")
    const normalizeFlexibleLine = (line) => {
      const m = String(line ?? '').match(/^([ \t]*)(.*)$/);
      const leading = m ? m[1] : '';
      const body = (m ? m[2] : '')
        .replace(/\s+$/g, '')
        .replace(/[ \t]+/g, ' ')
        .replace(/[ \t]*([(),:;])[ \t]*/g, '$1');
      return leading + body;
    };

    const compareFlexibleMultiLine = (aLines, eLines) => {
      const aNonEmpty = aLines.filter((l) => l.trim() !== '').map(normalizeFlexibleLine);
      const eNonEmpty = eLines.filter((l) => l.trim() !== '').map(normalizeFlexibleLine);
      if (aNonEmpty.length !== eNonEmpty.length) return false;
      return eNonEmpty.every((expLine, idx) => {
        const actLine = aNonEmpty[idx];
        if (actLine === expLine) return true;
        if (idx === 0 && expLine === expLine.trimStart() && actLine.trimStart() === expLine) return true;
        return false;
      });
    };

    if (compareFlexibleMultiLine(actLines, expLines)) return true;

    // Special flexible matcher for "Random Numbers:" tasks (e.g. Java Random class):
    // Accept any valid sequence of N integers in [1, 100] regardless of seed,
    // header wording, or whether printed one-per-line vs space-separated.
    // STRICTLY rejects header-only output (0 numbers), wrong count, non-integers,
    // or out-of-range values (< 1 or > 100).
    const RANDOM_HEADER_RE = /^(?:here\s+are\s+|generated\s+|the\s+)?(?:\d+\s+|five\s+)?random\s+numbers?(?:\s+(?:are|generated|between\s+1\s+and\s+100))?\s*:?\s*/i;
    const RANDOM_HEADER_LINE_RE = /^(?:here\s+are\s+|generated\s+|the\s+)?(?:\d+\s+|five\s+)?random\s+numbers?(?:\s+(?:are|generated|between\s+1\s+and\s+100))?\s*:?\s*$/i;

    const extractRandomNumbers = (lines) => {
      if (!lines || lines.length === 0) return null;
      const tokens = [];
      let foundHeader = false;
      for (let i = 0; i < lines.length; i++) {
        let trimmed = lines[i].trim();
        if (!trimmed) continue;
        if (i === 0 && RANDOM_HEADER_LINE_RE.test(trimmed)) {
          foundHeader = true;
          continue;
        }
        if (i === 0 && RANDOM_HEADER_RE.test(trimmed)) {
          foundHeader = true;
          trimmed = trimmed.replace(RANDOM_HEADER_RE, '').trim();
          if (!trimmed) continue;
        }
        const parts = trimmed.split(/[\s,]+/).filter(Boolean);
        for (const p of parts) {
          if (!/^-?\d+$/.test(p)) return null;
          const n = parseInt(p, 10);
          if (n < 1 || n > 100) return null;
          tokens.push(n);
        }
      }
      if (tokens.length === 0) return null;
      return { foundHeader, tokens };
    };

    const actBodyLines = stripEmptyEdgeLines(stripLeadingPrompts(actLines));
    const expBodyLines = stripEmptyEdgeLines(stripLeadingPrompts(expLines));
    const expParsedRandom = extractRandomNumbers(expBodyLines);
    if (expParsedRandom && expParsedRandom.foundHeader) {
      const actParsedRandom = extractRandomNumbers(actBodyLines);
      if (actParsedRandom && actParsedRandom.tokens.length === expParsedRandom.tokens.length) {
        return true;
      }
      // Do not fall through to accept header-only or wrong-count random outputs
      return false;
    }

    // In flexible mode, treat leading input prompt lines (e.g. "Enter 8 elements:")
    // as optional on both sides so students pass whether or not they print them.
    const actNoPrompt = actBodyLines;
    const expNoPrompt = expBodyLines;
    if (actNoPrompt.length > 0 && expNoPrompt.length > 0) {
      if (compareLines(actNoPrompt, expNoPrompt)) return true;
      if (compareFlexibleMultiLine(actNoPrompt, expNoPrompt)) return true;

      // Also handle one or more inline prompts like:
      // System.out.print("Enter rows: "); System.out.print("Enter columns: "); ...
      const stripInlinePrompts = (line) => {
        let cur = String(line ?? '');
        while (PROMPT_PREFIX_RE.test(cur)) {
          const next = cur.replace(PROMPT_PREFIX_RE, '');
          if (next === cur) break;
          cur = next;
        }
        return cur;
      };

      const actStrippedFirst = [...actNoPrompt];
      const expStrippedFirst = [...expNoPrompt];
      const actRem = stripInlinePrompts(actStrippedFirst[0]);
      const expRem = stripInlinePrompts(expStrippedFirst[0]);
      if (actRem.trim() !== '' && expRem.trim() !== '') {
        actStrippedFirst[0] = actRem;
        expStrippedFirst[0] = expRem;
        if (compareLines(actStrippedFirst, expStrippedFirst)) return true;
      }
    }

    return false;
  }

  // Single-line flexible matching
  const actual = rawActual.trim();
  const expected = rawExpected.trim();
  if (actual === expected) return true;
  const flexActual = actual.replace(/\s+/g, '');
  const flexExpected = expected.replace(/\s+/g, '');
  if (flexActual === flexExpected) return true;

  const lines = actual.split('\n').map((l) => l.trim()).filter(Boolean);
  const lastLine = lines.length > 0 ? lines[lines.length - 1] : actual;
  if (lastLine === expected) return true;
  const trailingRe = new RegExp(`(?:^|[\\s:=])${escapeRegExp(expected)}$`);
  return trailingRe.test(lastLine);
}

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
  const isPractice = source === 'practice' || source === 'practice_problem' || String(task_id || '').toLowerCase().startsWith('practice');
  const isBatchTask = source === 'batch_task' || String(task_id || '').toLowerCase().startsWith('task');
  const numericProblemId = parseInt(problem_id, 10);
  const cleanTaskId = parseInt(String(task_id || problem_id || '').replace(/[^0-9]/g, ''), 10);

  let refSolution = null;
  let refLanguage = null;
  let sampleInput = null;
  let sampleExpected = null;
  let problemDescription = null;
  let visibleCases = [];
  let allCases = [];
  let hasAnyTestCases = false;
  let outputMatching = 'flexible';

  try {
    if (!isNaN(numericProblemId) && isPractice) {
      const pRows = await query('SELECT language, description, reference_solution, reference_language, output_matching FROM practice_problems WHERE id = ? LIMIT 1', [numericProblemId]);
      if (pRows && pRows.length > 0) {
        problemDescription = pRows[0].description || null;
        if (pRows[0].output_matching === 'exact') outputMatching = 'exact';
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
        visibleCases = allTcRows.filter((tc) => !tc.is_hidden);
        if (visibleCases.length > 0) {
          const trimmedTcIn = visibleCases[0].input != null ? String(visibleCases[0].input).trim() : '';
          sampleInput = trimmedTcIn !== '' ? String(visibleCases[0].input) : null;
          const trimmedTcExp = visibleCases[0].expected_output != null ? String(visibleCases[0].expected_output).trim() : '';
          sampleExpected = trimmedTcExp !== '' ? trimmedTcExp : null;
        }
      }
    } else if (!isNaN(cleanTaskId) && cleanTaskId > 0) {
      if (isBatchTask) {
        const btRows = await query('SELECT language, description, test_cases, reference_solution, reference_language, output_matching FROM batch_tasks WHERE id = ? LIMIT 1', [cleanTaskId]);
        if (btRows && btRows.length > 0) {
          problemDescription = btRows[0].description || null;
          if (btRows[0].output_matching === 'exact') outputMatching = 'exact';
          if (btRows[0].reference_solution && String(btRows[0].reference_solution).trim()) {
            refSolution = btRows[0].reference_solution;
            refLanguage = btRows[0].reference_language || btRows[0].language || language;
          }
          if (btRows[0].test_cases) {
            try {
              const parsed = typeof btRows[0].test_cases === 'string' ? JSON.parse(btRows[0].test_cases) : btRows[0].test_cases;
              if (Array.isArray(parsed) && parsed.length > 0) {
                hasAnyTestCases = true;
                allCases = parsed;
                visibleCases = parsed.filter((tc) => !(tc.is_hidden === true || tc.is_hidden === 1 || String(tc.is_hidden).toLowerCase() === 'true' || tc.isHidden === true || String(tc.isHidden) === 'true'));
              }
              const pub = visibleCases[0] || null;
              if (pub) {
                const trimmedIn = pub.input != null ? String(pub.input).trim() : '';
                sampleInput = trimmedIn !== '' ? String(pub.input) : null;
                const exp = pub.expected_output ?? pub.expectedOutput ?? pub.output;
                const cleanExp = exp != null ? String(exp).replace(/\r\n/g, '\n').replace(/^\n+|\s+$/g, '') : '';
                sampleExpected = cleanExp.trim() !== '' ? cleanExp : null;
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

  return { refSolution, refLanguage, sampleInput, sampleExpected, problemDescription, visibleCases, allCases, hasAnyTestCases, outputMatching };
}

async function evaluateInteractiveOutcome({ language, code, functionName, problem_id, source, task_id, stdinText, stdoutText, preloadedMeta = null }) {
  const {
    refSolution,
    refLanguage,
    sampleInput,
    sampleExpected,
    problemDescription,
    visibleCases,
    allCases = [],
    hasAnyTestCases,
    outputMatching,
  } = preloadedMeta || await fetchInteractiveProblemMeta({ language, problem_id, source, task_id });

  const casesToEvaluate = allCases.length > 0 ? allCases : visibleCases;

  if (hasAnyTestCases && casesToEvaluate.length > 0) {
    const typedNorm = String(stdinText ?? '').replace(/\r\n/g, '\n').replace(/\s+$/, '');
    const matchedIdx = casesToEvaluate.findIndex((tc) => {
      const tcIn = String(tc.input ?? '').replace(/\r\n/g, '\n').replace(/\s+$/, '');
      return tcIn === typedNorm;
    });

    let passedCount = 0;
    let firstPublicFailExp = null;
    const caseResults = [];
    for (let i = 0; i < casesToEvaluate.length; i++) {
      const tc = casesToEvaluate[i];
      const tcIn = String(tc.input ?? '');
      const isHiddenTc = Boolean(tc.is_hidden === true || tc.is_hidden === 1 || String(tc.is_hidden).toLowerCase() === 'true' || tc.isHidden === true || String(tc.isHidden) === 'true');
      const exp = String(tc.expected_output ?? tc.expectedOutput ?? tc.output ?? '').replace(/\r\n/g, '\n').replace(/^\n+|\s+$/g, '');
      let actualOut = '';
      let okExec = true;
      let tcRes = null;
      if (i === matchedIdx) {
        actualOut = stdoutText;
      } else {
        try {
          tcRes = await runCodeInSandbox({
            language,
            code,
            stdin: tcIn,
            function_name: functionName,
          });
          okExec = Boolean(tcRes && !tcRes.compilationError && !tcRes.timedOut && tcRes.exitCode === 0);
          actualOut = String(tcRes?.stdout ?? '');
        } catch {
          okExec = false;
        }
      }
      const casePassed = okExec && matchesInteractiveExpected(actualOut, exp, outputMatching);
      let failReason = null;
      if (!casePassed) {
        if (tcRes?.compilationError) {
          failReason = 'Compilation Error';
        } else if (tcRes?.timedOut) {
          failReason = 'Time Limit Exceeded';
        } else if (!okExec) {
          failReason = `Runtime Error (exit code ${tcRes?.exitCode ?? 1})`;
        } else {
          failReason = 'Output did not match expected output';
        }
      }
      if (casePassed) {
        passedCount += 1;
      } else if (!isHiddenTc && firstPublicFailExp === null) {
        firstPublicFailExp = exp;
      }
      caseResults.push({
        test_case_number: i + 1,
        is_hidden: isHiddenTc,
        passed: casePassed,
        reason: failReason,
      });
    }

    const totalCount = casesToEvaluate.length;
    const allPassed = passedCount === totalCount;
    return {
      verdict: allPassed ? 'Accepted' : 'Wrong Answer',
      expectedOutput: firstPublicFailExp,
      errorDetail: allPassed ? null : (firstPublicFailExp ? `Expected Output: ${firstPublicFailExp}` : `${totalCount - passedCount} hidden test case(s) failed`),
      testCasesRan: totalCount,
      passedCount,
      totalCount,
      caseResults,
      summary: `${passedCount}/${totalCount} Test Case${totalCount === 1 ? '' : 's'} Passed`,
      sampleMatchMessage: allPassed
        ? `All ${totalCount}/${totalCount} Test Cases Passed!`
        : `${passedCount}/${totalCount} Test Cases Passed — ${totalCount - passedCount} test case(s) failed`,
    };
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
        const expectedOutput = String(refRes.stdout ?? '').replace(/\r\n/g, '\n').replace(/^\n+|\s+$/g, '');
        const isMatch = matchesInteractiveExpected(stdoutText, expectedOutput, outputMatching);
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
    const customMatched = matchesInteractiveExpected(stdoutText, sampleExpected, outputMatching);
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
          const isPractice = source === 'practice' || source === 'practice_problem' || String(task_id || '').toLowerCase().startsWith('practice');
          const isBatchTask = source === 'batch_task' || String(task_id || '').toLowerCase().startsWith('task');
          const numericProblemId = parseInt(problem_id, 10);
          const cleanTaskId = parseInt(String(task_id || problem_id || '').replace(/[^0-9]/g, ''), 10);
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
                const parsed = typeof btRows[0].test_cases === 'string' ? JSON.parse(btRows[0].test_cases) : btRows[0].test_cases;
                if (Array.isArray(parsed)) tcList = parsed;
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
            let verdict = null;
            let expectedOutput = null;
            let errorDetail = null;
            let sampleMatchMessage = null;
            const stdinText = stdinChunks.join('');
            // Preserve leading spaces on line 1 (critical for centered/hollow patterns);
            // only strip leading blank newlines and trailing whitespace.
            const stdoutText = stdoutChunks.join('').replace(/\r\n/g, '\n').replace(/^\n+|\s+$/g, '');
            const meta = await metaPromise;

            if (exitCode === 0 && !timedOut) {
              const typedNorm = String(stdinText ?? '').replace(/\r\n/g, '\n').replace(/\s+$/, '');
              const matchedVisible = meta?.hasAnyTestCases && meta.visibleCases.some((tc) => {
                const tcIn = String(tc.input ?? '').replace(/\r\n/g, '\n').replace(/\s+$/, '');
                return tcIn === typedNorm;
              });

              if (matchedVisible || !meta?.refSolution) {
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
                verdict = evalRes.verdict;
                expectedOutput = evalRes.expectedOutput;
                errorDetail = evalRes.errorDetail;
                sampleMatchMessage = evalRes.sampleMatchMessage || null;
                socket.emit('code:interactive:exit', {
                  sessionId,
                  exitCode,
                  timedOut,
                  executionTime,
                  verdict,
                  expectedOutput,
                  errorDetail,
                  sampleMatchMessage,
                  summary: evalRes.summary || null,
                  testCasesRan: evalRes.testCasesRan ?? null,
                  passedCount: evalRes.passedCount ?? null,
                  totalCount: evalRes.totalCount ?? null,
                  caseResults: evalRes.caseResults || null,
                });
              } else {
                socket.emit('code:interactive:evaluating', { sessionId });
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
                verdict = evalRes.verdict;
                expectedOutput = evalRes.expectedOutput;
                errorDetail = evalRes.errorDetail;
                sampleMatchMessage = evalRes.sampleMatchMessage || null;
                socket.emit('code:interactive:exit', {
                  sessionId,
                  exitCode,
                  timedOut,
                  executionTime,
                  verdict,
                  expectedOutput,
                  errorDetail,
                  sampleMatchMessage,
                  summary: evalRes.summary || null,
                  testCasesRan: evalRes.testCasesRan ?? null,
                  passedCount: evalRes.passedCount ?? null,
                  totalCount: evalRes.totalCount ?? null,
                  caseResults: evalRes.caseResults || null,
                });
              }
            } else {
              socket.emit('code:interactive:exit', { sessionId, exitCode, timedOut, executionTime, verdict, expectedOutput, errorDetail, sampleMatchMessage });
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
