/**
 * Shared single-source-of-truth helpers for coding task source resolution,
 * test case normalization, and output comparison across:
 *   - POST /api/v1/code/run
 *   - POST /api/v1/code/evaluate
 *   - POST /api/v1/code/validate
 *   - POST /api/v1/code/submit
 *   - Socket.IO /code interactive sessions
 */

function escapeRegExp(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Safely convert boolean/numeric/string flags (e.g. "false", "0", 0) to boolean.
 * Fixes the classic `Boolean("false") === true` bug when parsing JSON test cases.
 */
export function normalizeBooleanFlag(val) {
  if (val === true || val === 1) return true;
  if (val === false || val === 0 || val === null || val === undefined) return false;
  const s = String(val).trim().toLowerCase();
  return s === 'true' || s === '1' || s === 'yes';
}

/**
 * Safely parse a `test_cases` DB field (JSON string or array).
 */
export function parseTestCasesField(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

/**
 * Normalize a test case object from any table (coding_test_cases, batch_tasks.test_cases, request body).
 */
export function normalizeTestCase(tc = {}, idx = 0, totalCount = 1, problemId = null) {
  const inputRaw = tc.input ?? '';
  const expRaw = tc.expected_output ?? tc.expectedOutput ?? tc.output ?? '';
  const isHidden = normalizeBooleanFlag(tc.is_hidden ?? tc.isHidden);
  const isSecret = normalizeBooleanFlag(tc.is_secret ?? tc.isSecret);
  return {
    id: tc.id ?? idx + 1,
    ...(problemId !== null ? { problem_id: problemId } : {}),
    input: inputRaw === null || inputRaw === undefined ? '' : String(inputRaw),
    expected_output: expRaw === null || expRaw === undefined ? '' : String(expRaw),
    is_hidden: isHidden,
    is_secret: isSecret,
    weightage: Number(tc.weightage) > 0 ? Number(tc.weightage) : Math.max(1, Math.round(100 / Math.max(1, totalCount))),
  };
}

/**
 * Consistently classify a coding request as practice vs batch task across all endpoints.
 */
export function resolveTaskSource({ source, task_id, problem_id } = {}) {
  const srcLower = String(source || '').trim().toLowerCase();
  const taskIdStr = String(task_id || '').trim();
  const taskIdLower = taskIdStr.toLowerCase();

  const isExplicitPractice =
    srcLower === 'practice' ||
    srcLower === 'practice_problem' ||
    taskIdLower.startsWith('practice');

  const isExplicitBatch =
    srcLower === 'batch_task' ||
    srcLower === 'batch' ||
    taskIdLower.startsWith('task-') ||
    /^task\d+$/i.test(taskIdStr);

  const numericProblemId = parseInt(problem_id, 10);
  const cleanTaskId = parseInt(taskIdStr.replace(/[^0-9]/g, ''), 10);
  const fallbackTaskId = parseInt(String(task_id || problem_id || '').replace(/[^0-9]/g, ''), 10);

  return {
    isExplicitPractice,
    isExplicitBatch,
    numericProblemId: Number.isNaN(numericProblemId) ? NaN : numericProblemId,
    numericTaskId: Number.isNaN(cleanTaskId) ? NaN : cleanTaskId,
    cleanTaskId: Number.isNaN(fallbackTaskId) ? NaN : fallbackTaskId,
  };
}

/**
 * Strip invisible zero-width chars, normalize NBSP & line endings,
 * strip leading blank newlines (preserving leading spaces on line 1 for patterns),
 * and trim trailing whitespace.
 */
export function sanitizeOutputText(text) {
  return String(text ?? '')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/\u00A0/g, ' ')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/^\n+/g, '')
    .replace(/\s+$/g, '');
}

/**
 * Canonical output normalizer (including JSON array/object whitespace normalization).
 */
export function normalizeOutput(text = '') {
  const clean = String(text ?? '')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/\u00A0/g, ' ')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .trim();

  if ((clean.startsWith('[') && clean.endsWith(']')) || (clean.startsWith('{') && clean.endsWith('}'))) {
    try {
      return JSON.stringify(JSON.parse(clean));
    } catch {
      // Fall through to plain-text normalization
    }
  }

  const lines = clean.split('\n').map((line) => line.trimEnd());
  while (lines.length > 0 && lines[lines.length - 1] === '') {
    lines.pop();
  }
  return lines.join('\n');
}

/**
 * Single source of truth for comparing actual program stdout against expected output.
 * Used identically across Run, Interactive Run, Validate, Evaluate, and Submit.
 */
export function matchesExpectedOutput(stdoutText, expectedOutput, matchingMode = 'flexible') {
  const rawActual = sanitizeOutputText(stdoutText);
  const rawExpected = sanitizeOutputText(expectedOutput);
  if (!rawExpected.trim()) return rawActual.trim() === rawExpected.trim();
  if (rawActual === rawExpected) return true;

  // Structured JSON output (arrays/objects): compare canonical JSON so "[0, 1]" matches "[0,1]"
  const normExp = normalizeOutput(expectedOutput);
  const isJsonOutput =
    (normExp.startsWith('[') && normExp.endsWith(']')) ||
    (normExp.startsWith('{') && normExp.endsWith('}'));
  if (isJsonOutput) {
    try {
      JSON.parse(normExp);
      return normalizeOutput(stdoutText) === normExp;
    } catch {
      // Not valid JSON — fall through to text comparison
    }
  }

  if (matchingMode === 'exact') {
    return rawActual === rawExpected;
  }

  const isMultiLine = rawExpected.includes('\n');

  // Multi-line outputs (e.g. pattern printing, formatted details, tables)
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
        if (idx === 0 && expLine === expLine.trimStart() && actLine.trimStart() === expLine) return true;
        return false;
      });
    };

    const actLines = stripEmptyEdgeLines(rawActual.split('\n'));
    const expLines = stripEmptyEdgeLines(rawExpected.split('\n'));
    if (compareLines(actLines, expLines)) return true;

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

    // Special flexible matcher for "Random Numbers:" tasks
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
      return false;
    }

    if (actBodyLines.length > 0 && expBodyLines.length > 0) {
      if (compareLines(actBodyLines, expBodyLines)) return true;
      if (compareFlexibleMultiLine(actBodyLines, expBodyLines)) return true;

      const stripInlinePrompts = (line) => {
        let cur = String(line ?? '');
        while (PROMPT_PREFIX_RE.test(cur)) {
          const next = cur.replace(PROMPT_PREFIX_RE, '');
          if (next === cur) break;
          cur = next;
        }
        return cur;
      };

      const actStrippedFirst = [...actBodyLines];
      const expStrippedFirst = [...expBodyLines];
      const actRem = stripInlinePrompts(actStrippedFirst[0]);
      const expRem = stripInlinePrompts(expStrippedFirst[0]);
      if (actRem.trim() !== '' && expRem.trim() !== '') {
        actStrippedFirst[0] = actRem;
        expStrippedFirst[0] = expRem;
        if (compareLines(actStrippedFirst, expStrippedFirst)) return true;
        if (compareFlexibleMultiLine(actStrippedFirst, expStrippedFirst)) return true;
      }
    }

    return false;
  }

  // Single-line flexible matching
  const actual = rawActual.trim();
  const expected = rawExpected.trim();
  if (actual === expected) return true;
  if (actual.replace(/\s+/g, '') === expected.replace(/\s+/g, '')) return true;

  const lines = actual.split('\n').map((l) => l.trim()).filter(Boolean);
  const lastLine = lines.length > 0 ? lines[lines.length - 1] : actual;
  if (lastLine === expected) return true;
  const trailingRe = new RegExp(`(?:^|[\\s:=])${escapeRegExp(expected)}$`);
  return trailingRe.test(lastLine);
}
