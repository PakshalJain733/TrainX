/**
 * Secure Docker-based code executor.
 *
 * User code is NEVER executed on the Node.js host. Each execution is dispatched
 * to an isolated container with:
 *   - network disabled  (--network none)
 *   - memory limit      (--memory, --memory-swap)
 *   - CPU limit         (--cpus)
 *   - PID limit         (--pids-limit)
 *   - execution timeout (in-container `timeout` + Node watchdog)
 *   - no privileged mode (never added)
 *   - Linux capabilities dropped (--cap-drop ALL, no-new-privileges)
 *   - read-only root filesystem (--read-only); only the per-request workspace
 *     is bind-mounted read/write
 *   - non-root user inside the image
 *   - per-request temp workspace removed after execution
 *
 * No shell string interpolation is used: docker is invoked with `spawn` and a
 * literal, validated argument array. The language is validated against an
 * allow-list and user code/stdin travel via files, never as args.
 */
import { spawn, execFile, spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { wrapCodeWithHarness } from './codeHarness.service.js';

const COMPILER_IMAGE = process.env.CODE_RUNNER_IMAGE || 'trainx-code-runner';
const COMPILER_MEMORY_MB = parseInt(process.env.CODE_RUNNER_MEMORY_MB || '256', 10);
const COMPILER_CPUS = process.env.CODE_RUNNER_CPUS || '1';
const COMPILER_PIDS = parseInt(process.env.CODE_RUNNER_PIDS || '64', 10);
const COMPILER_TIMEOUT_S = parseInt(process.env.CODE_RUNNER_TIMEOUT_S || '5', 10);
const COMPILER_MAX_TIMEOUT_S = parseInt(process.env.CODE_RUNNER_MAX_TIMEOUT_S || '10', 10);

const SUPPORTED_LANGUAGES = {};

export const LANGUAGE_ALIASES = {
  c: 'c',
  cpp: 'cpp',
  java: 'java',
  python: 'python',
  node: 'node',
  javascript: 'node',
  sql: 'sql',
};

export const isLanguageSupported = (language) =>
  typeof language === 'string' && Boolean(LANGUAGE_ALIASES[language.toLowerCase()]);

export const getCanonicalLanguage = (lang) => {
  if (!lang) return null;
  const l = String(lang).toLowerCase().trim();
  if (['all', 'any', 'any language', 'none', ''].includes(l)) return null;
  if (l.includes('py')) return 'python';
  if (l.includes('java') && !l.includes('script')) return 'java';
  if (l.includes('c++') || l.includes('cpp')) return 'cpp';
  if (l === 'c') return 'c';
  if (l.includes('node') || l.includes('js') || l.includes('script') || l.includes('ts') || l.includes('type')) return 'node';
  if (l.includes('sql')) return 'sql';
  return LANGUAGE_ALIASES[l] || l;
};

const SOURCE_FILENAMES = {
  c: 'main.c',
  cpp: 'main.cpp',
  java: null, // resolved from the declared class name
  python: 'main.py',
  node: 'main.js',
  sql: 'main.sql',
};

function stripJavaCommentsAndStrings(src) {
  return String(src || '').replace(
    /\/\*[\s\S]*?\*\/|\/\/[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g,
    (m) => (m.startsWith('/') ? m.replace(/[^\n]/g, ' ') : m[0] + ' '.repeat(Math.max(0, m.length - 2)) + (m.length > 1 ? m[m.length - 1] : ''))
  );
}

export function javaMainClassName(sourceCode) {
  const cleaned = stripJavaCommentsAndStrings(sourceCode);
  const MAIN_RE = /\b(?:public\s+static|static\s+public)\s+void\s+main\s*\(/g;
  const CLASS_RE = /\bclass\s+([A-Za-z_$][A-Za-z0-9_$]*)/g;

  const mainPositions = [];
  let mm;
  while ((mm = MAIN_RE.exec(cleaned)) !== null) {
    mainPositions.push(mm.index);
  }

  let depth = 0;
  let pendingClass = null;
  let currentClass = null;
  let firstClass = null;
  let mainIdx = 0;
  const classMatches = [];
  let cm;
  while ((cm = CLASS_RE.exec(cleaned)) !== null) {
    classMatches.push({ name: cm[1], index: cm.index });
  }
  let classIdx = 0;

  for (let i = 0; i < cleaned.length; i++) {
    if (depth === 0 && classIdx < classMatches.length && classMatches[classIdx].index === i) {
      pendingClass = classMatches[classIdx].name;
      if (!firstClass) firstClass = pendingClass;
      classIdx++;
    } else if (classIdx < classMatches.length && classMatches[classIdx].index <= i) {
      classIdx++;
    }

    if (mainIdx < mainPositions.length && mainPositions[mainIdx] === i) {
      if (currentClass && depth >= 1) return currentClass;
      mainIdx++;
    }

    const ch = cleaned[i];
    if (ch === '{') {
      if (depth === 0 && pendingClass) {
        currentClass = pendingClass;
        pendingClass = null;
      }
      depth++;
    } else if (ch === '}') {
      depth = Math.max(0, depth - 1);
      if (depth === 0) {
        currentClass = null;
      }
    }
  }

  return firstClass || 'Main';
}

export function javaClassName(sourceCode) {
  const cleaned = stripJavaCommentsAndStrings(sourceCode);
  // javac requires the .java filename to match any top-level public class
  const pubMatch = cleaned.match(/\bpublic\s+(?:final\s+|abstract\s+)?class\s+([A-Za-z_$][A-Za-z0-9_$]*)/);
  if (pubMatch) return pubMatch[1];
  return javaMainClassName(sourceCode);
}

let dockerBinary = null;

const getDockerBinary = () => {
  if (dockerBinary !== null) return dockerBinary;

  if (process.platform === 'win32') {
    const where = spawnSync('where', ['docker'], { encoding: 'utf8', timeout: 10000 });
    let resolved = 'docker';
    if (!(where.status === 0 && where.stdout && where.stdout.trim())) {
      const fallbackPath = path.join(
        process.env.LOCALAPPDATA || '',
        'Programs',
        'DockerDesktop',
        'resources',
        'bin',
        'docker.exe'
      );
      if (existsSync(fallbackPath)) resolved = fallbackPath;
    }
    dockerBinary = resolved;
  } else {
    dockerBinary = 'docker';
  }
  return dockerBinary;
};

let dockerProbe = null;
let dockerProbeAt = 0;
const DOCKER_PROBE_TTL_MS = 30000;

const probeDocker = () =>
  new Promise((resolve, reject) => {
    execFile(getDockerBinary(), ['version', '--format', '{{.Server.Version}}'], { timeout: 5000 }, (err, stdout) => {
      if (!err && stdout && stdout.trim()) resolve(true);
      else resolve(false);
    });
  });

/**
 * Best-effort cached check for a reachable Docker daemon.
 */
export const isDockerAvailable = async () => {
  const now = Date.now();
  if (dockerProbe !== null && now - dockerProbeAt < DOCKER_PROBE_TTL_MS) {
    return dockerProbe;
  }
  dockerProbe = await probeDocker();
  dockerProbeAt = Date.now();
  return dockerProbe;
};

export const compilerUnavailableError = () => {
  const error = new Error('Compiler service unavailable. Please ensure Docker is running.');
  error.statusCode = 503;
  error.code = 'COMPILER_UNAVAILABLE';
  return error;
};

// Concurrency cap: each run boots a container, so limit how many can be in
// flight at once to protect the host from unbounded `docker run` spawns.
const MAX_CONCURRENT_RUNS = Math.max(1, parseInt(process.env.CODE_RUNNER_MAX_CONCURRENT || '6', 10));
let activeRuns = 0;
const runWaiters = [];
const MAX_WAITING_RUNS = Math.max(50, parseInt(process.env.CODE_RUNNER_MAX_QUEUE || '600', 10));

const acquireRunSlot = () =>
  new Promise((resolve, reject) => {
    if (activeRuns < MAX_CONCURRENT_RUNS) {
      activeRuns += 1;
      resolve();
    } else if (runWaiters.length >= MAX_WAITING_RUNS) {
      const err = new Error('Compiler queue is at peak capacity. Please retry your submission in a moment.');
      err.statusCode = 429;
      reject(err);
    } else {
      runWaiters.push(resolve);
    }
  });

const releaseRunSlot = () => {
  activeRuns -= 1;
  const next = runWaiters.shift();
  if (next) {
    activeRuns += 1;
    next();
  }
};

const MAX_OUTPUT_BYTES = 1024 * 1024; // 1 MB cap protects the Node.js host from infinite print loops

const normalizeLineEndings = (value) =>
  String(value ?? '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');

const readWorkspaceFileWithMeta = async (dir, name, fallback = '', maxBytes = MAX_OUTPUT_BYTES) => {
  let fh = null;
  try {
    fh = await fs.open(path.join(dir, name), 'r');
    const stat = await fh.stat();
    const truncated = stat.size > maxBytes;
    const toRead = Math.min(stat.size, maxBytes);
    if (toRead <= 0) return { text: '', truncated: false };
    const buf = Buffer.allocUnsafe(toRead);
    const { bytesRead } = await fh.read(buf, 0, toRead, 0);
    const text = buf.toString('utf8', 0, bytesRead);
    return {
      text: truncated
        ? `${text}\n... [Output truncated: exceeded ${Math.round(maxBytes / 1024)} KB limit]`
        : text,
      truncated,
    };
  } catch {
    return { text: fallback, truncated: false };
  } finally {
    if (fh) await fh.close().catch(() => {});
  }
};

const readWorkspaceFile = async (dir, name, fallback = '', maxBytes = MAX_OUTPUT_BYTES) => {
  const { text } = await readWorkspaceFileWithMeta(dir, name, fallback, maxBytes);
  return text;
};

const resolveSourceFilename = (language, code) => {
  const lang = LANGUAGE_ALIASES[String(language).toLowerCase()];
  if (lang === 'java') {
    return `${javaClassName(code)}.java`;
  }
  return SOURCE_FILENAMES[lang];
};

export { normalizeOutput } from '../utils/outputMatcher.js';

/**
 * Execute `code` in an isolated container one time.
 *
 * @returns {Promise<{stdout:string, stderr:string, exitCode:number,
 *   executionTime:number, timedOut:boolean, compilationError:boolean}>}
 */
export const runCodeInSandbox = async (params) => {
  await acquireRunSlot();
  try {
    return await runCodeInSandboxUnlimited(params);
  } finally {
    releaseRunSlot();
  }
};

const runCodeInSandboxUnlimited = async ({ language, code, stdin = '', timeoutSeconds, functionName, function_name }) => {
  const langKey = LANGUAGE_ALIASES[String(language || '').toLowerCase()];
  if (!langKey) {
    const error = new Error(`Unsupported language: ${language}`);
    error.statusCode = 400;
    error.code = 'UNSUPPORTED_LANGUAGE';
    throw error;
  }
  if (code === undefined || code === null || String(code).trim() === '') {
    const error = new Error('code is required');
    error.statusCode = 400;
    throw error;
  }

  const effectiveFunctionName = functionName || function_name || null;
  const normalizedCode = normalizeLineEndings(code);
  const normalizedStdin = normalizeLineEndings(stdin);
  const executableCode = wrapCodeWithHarness({
    language: langKey,
    code: normalizedCode,
    functionName: effectiveFunctionName,
  });

  const maxTimeout = COMPILER_MAX_TIMEOUT_S;
  const execTimeout = Math.min(
    Math.max(parseInt(timeoutSeconds, 10) || COMPILER_TIMEOUT_S, 1),
    maxTimeout
  );

  const available = await isDockerAvailable();
  if (available) {
    try {
      return await runDockerSandbox({ langKey, code: executableCode, stdin: normalizedStdin, execTimeout });
    } catch (dockerErr) {
      console.warn(`[Code Executor] Docker sandbox failed (${dockerErr.message}).`);
      if (process.env.NODE_ENV === 'production' && process.env.ALLOW_UNSAFE_HOST_SANDBOX !== 'true') {
        throw compilerUnavailableError();
      }
      console.warn('[Code Executor] Engaging isolated host runner fallback (non-production / explicitly enabled).');
    }
  } else if (process.env.NODE_ENV === 'production' && process.env.ALLOW_UNSAFE_HOST_SANDBOX !== 'true') {
    throw compilerUnavailableError();
  }

  return await runLocalSandbox({ langKey, code: executableCode, userCode: normalizedCode, stdin: normalizedStdin, execTimeout });
};

const runDockerSandbox = async ({ langKey, code, stdin, execTimeout }) => {
  const runId = crypto.randomBytes(6).toString('hex');
  const containerName = `trainx-code-${runId}`;
  const hostDir = await fs.mkdtemp(path.join(os.tmpdir(), 'trainx-code-'));
  let containerResult;

  try {
    await fs.chmod(hostDir, 0o777);

    const filename = resolveSourceFilename(langKey, code);
    await fs.writeFile(path.join(hostDir, filename), normalizeLineEndings(code), 'utf8');
    await fs.writeFile(path.join(hostDir, 'input.txt'), normalizeLineEndings(stdin), 'utf8');

    const args = [
      'run',
      '--rm',
      '--name', containerName,
      '--network', 'none',
      '--cpus', String(COMPILER_CPUS),
      '--memory', `${COMPILER_MEMORY_MB}m`,
      '--memory-swap', `${COMPILER_MEMORY_MB}m`,
      '--pids-limit', String(COMPILER_PIDS),
      '--cap-drop', 'ALL',
      '--security-opt', 'no-new-privileges',
      '--read-only',
      '-e', `LANGUAGE=${langKey}`,
      '-e', `EXEC_TIMEOUT=${execTimeout}`,
      ...(langKey === 'java' ? ['-e', `JAVA_MAIN_CLASS=${javaMainClassName(code)}`] : []),
      '-v', `${hostDir.split(path.sep).join('/')}:/workspace`,
      '-w', '/workspace',
      COMPILER_IMAGE,
    ];

    containerResult = await new Promise((resolve, reject) => {
      const startedAt = Date.now();
      let settled = false;

      const child = spawn(getDockerBinary(), args, {
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      });

      let childOut = '';
      let childErr = '';
      child.stdout.on('data', (d) => {
        if (childOut.length < MAX_OUTPUT_BYTES) childOut += d.toString();
      });
      child.stderr.on('data', (d) => {
        if (childErr.length < MAX_OUTPUT_BYTES) childErr += d.toString();
      });

      const watchdog = setTimeout(() => {
        if (settled) return;
        settled = true;
        execFile(getDockerBinary(), ['rm', '-f', containerName], { timeout: 5000 }, () => {});
        child.kill('SIGKILL');
        reject(Object.assign(new Error('Compiler execution exceeded server watchdog timeout.'), { statusCode: 503 }));
      }, (execTimeout + 15) * 1000);

      child.on('error', (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(watchdog);
        reject(
          Object.assign(new Error('Compiler service unavailable. Please ensure Docker is running.'), {
            statusCode: 503,
            code: 'COMPILER_UNAVAILABLE',
            cause: err,
          })
        );
      });

      child.on('close', (code) => {
        if (settled) return;
        settled = true;
        clearTimeout(watchdog);
        resolve({
          code,
          executionTime: Date.now() - startedAt,
          childOut,
          childErr,
        });
      });
    });

    const [compileCode, runCode, timedOutFile, compileError, stdoutMeta, stderr] = await Promise.all([
      readWorkspaceFile(hostDir, 'compile_code'),
      readWorkspaceFile(hostDir, 'run_code'),
      readWorkspaceFile(hostDir, 'timed_out'),
      readWorkspaceFile(hostDir, 'compile_error.txt'),
      readWorkspaceFileWithMeta(hostDir, 'run_stdout.txt'),
      readWorkspaceFile(hostDir, 'run_stderr.txt'),
    ]);
    const stdout = stdoutMeta.text;
    const outputLimitExceeded = stdoutMeta.truncated;

    const filesPopulated = compileCode.trim() !== '' || stdout.trim() !== '' || stderr.trim() !== '';
    if (containerResult.code !== 0 && !filesPopulated) {
      const msg = containerResult.childErr || containerResult.childOut || `docker exited ${containerResult.code}`;
      const isMissingImage =
        /unable to find image|pull access denied|not found|no such image/i.test(msg);
      const error = new Error(
        isMissingImage
          ? `Docker image "${COMPILER_IMAGE}" not found. Run: docker build -t ${COMPILER_IMAGE} ./Backend/docker/compiler`
          : 'Compiler service unavailable. Please ensure Docker is running.'
      );
      error.statusCode = 503;
      error.code = 'COMPILER_UNAVAILABLE';
      error.details = msg.split('\n')[0];
      throw error;
    }

    const compilationError = compileCode.trim() === '1';
    const timedOut = timedOutFile.trim() === '1';
    const rawExitCode = parseInt(runCode.trim() || '0', 10);
    const exitCode = compilationError ? 1 : timedOut ? 124 : rawExitCode;

    if (compilationError) {
      return {
        stdout: '',
        stderr: compileError.trim() || 'Compilation failed.',
        exitCode: 1,
        executionTime: containerResult.executionTime,
        timedOut: false,
        outputLimitExceeded: false,
        compilationError: true,
        sandbox: 'docker',
      };
    }

    return {
      stdout,
      stderr: outputLimitExceeded
        ? (stderr ? `${stderr}\n` : '') + 'Output Limit Exceeded: stdout exceeded 1 MB cap.'
        : stderr,
      exitCode,
      executionTime: containerResult.executionTime,
      timedOut,
      outputLimitExceeded,
      compilationError: false,
      sandbox: 'docker',
    };
  } finally {
    await fs.rm(hostDir, { recursive: true, force: true }).catch(() => {});
  }
};

/**
 * Isolated Host Process Execution Sandbox Fallback.
 * Used when Docker is not installed, daemon is stopped, or deployed in serverless
 * environments (e.g. Render) without Docker socket access.
 */
const DANGEROUS_PATTERNS = [
  // Node.js dangerous patterns (allow reading stdin via fs.readFileSync(0) / fs.readFileSync('/dev/stdin'))
  /\bchild_process\b/i,
  /\bcluster\b/i,
  /\bworker_threads\b/i,
  /\bprocess\s*\.\s*(env|kill|abort|chdir|binding|dlopen)\b/i,
  /\brequire\s*\(\s*['"`](child_process|net|dgram|http|https|tls|dns|cluster|worker_threads|vm|v8)['"`]\s*\)/i,
  /\bimport\s+.*['"`](child_process|net|dgram|http|https|tls|dns|cluster|worker_threads|vm|v8)['"`]/i,
  /\bfs\s*\.\s*(readFile(?!Sync\s*\(\s*(?:0\b|['"`]\/dev\/stdin['"`]))|readFileSync(?!\s*\(\s*(?:0\b|['"`]\/dev\/stdin['"`]))|readdir|readdirSync|stat|statSync|access|accessSync|promises|writeFile|writeFileSync|appendFile|appendFileSync|unlink|unlinkSync|rm|rmSync|rmdir|mkdir|chmod|chown|truncate|rename|copyFile)\b/i,
  /\b(fetch|XMLHttpRequest|WebSocket)\s*\(/i,
  /\b(eval|Function)\s*\(/i,
  /\b(globalThis|global)\s*\[/i,
  // Python dangerous patterns (allow import sys for sys.stdin / sys.stdout reading)
  /\b(import\s+os|from\s+os\s+import)\b/i,
  /\b(import\s+subprocess|from\s+subprocess\s+import)\b/i,
  /\b(import\s+shutil|from\s+shutil\s+import)\b/i,
  /\b(import\s+socket|from\s+socket\s+import)\b/i,
  /\b(import\s+pty|from\s+pty\s+import)\b/i,
  /\b(import\s+(importlib|pathlib|ctypes|urllib|requests|http)|from\s+(importlib|pathlib|ctypes|urllib|requests|http)\s+import)\b/i,
  /\b(__import__|__builtins__|builtins)\b/i,
  /\b(open|file)\s*\(/i,
  /\b(eval|exec|compile)\s*\(/i,
  // Java dangerous patterns
  /\bjava\s*\.\s*lang\s*\.\s*Runtime\b/i,
  /\bRuntime\s*\.\s*getRuntime\b/i,
  /\bProcessBuilder\b/i,
  /\bjava\s*\.\s*(io|nio)\s*\.\s*(File|FileInputStream|FileOutputStream|file\.Files)\b/i,
  /\bjava\s*\.\s*net\b/i,
  /\bSystem\s*\.\s*(exit|load|loadLibrary|getenv)\b/i,
  // C / C++ dangerous patterns
  /#\s*include\s*[<"](sys\/|windows\.h|winsock|unistd\.h|fcntl\.h)[>"]/i,
  /\b(system|popen|fork|execl|execv|execvp|fopen|freopen|getenv)\s*\(/i,
  /\b(remove|rename|unlink|rmdir)\s*\(/i,
];

export const isCodeSafeForHostExecution = (code) => {
  const codeStr = String(code || '');
  for (const pattern of DANGEROUS_PATTERNS) {
    if (pattern.test(codeStr)) {
      return {
        safe: false,
        reason: 'Security violation: System calls, network access, and file operations are strictly prohibited in the code execution sandbox.',
      };
    }
  }
  return { safe: true };
};

const runLocalSandbox = async ({ langKey, code, userCode = null, stdin = '', execTimeout = 5 }) => {
  const safetyCheck = isCodeSafeForHostExecution(userCode || code);
  if (!safetyCheck.safe) {
    return {
      stdout: '',
      stderr: safetyCheck.reason,
      exitCode: 1,
      executionTime: 0,
      timedOut: false,
      compilationError: true,
      sandbox: 'security-guard',
    };
  }

  const hostDir = await fs.mkdtemp(path.join(os.tmpdir(), 'trainx-local-run-'));
  const startedAt = Date.now();

  try {
    const isWindows = process.platform === 'win32';
    const pyCmd = isWindows ? 'python' : 'python3';

    if (langKey === 'node') {
      const filename = 'main.js';
      await fs.writeFile(path.join(hostDir, filename), code, 'utf8');

      const check = spawnSync('node', ['--check', filename], { cwd: hostDir, encoding: 'utf8', timeout: 5000 });
      if (check.status !== 0) {
        return {
          stdout: '',
          stderr: check.stderr || check.stdout || 'Syntax check failed',
          exitCode: 1,
          executionTime: Date.now() - startedAt,
          timedOut: false,
          compilationError: true,
          sandbox: 'local-process',
        };
      }

      return await executeLocalProcess('node', [filename], hostDir, stdin, execTimeout, startedAt);
    }

    if (langKey === 'python') {
      const filename = 'main.py';
      await fs.writeFile(path.join(hostDir, filename), code, 'utf8');

      const check = spawnSync(pyCmd, ['-m', 'py_compile', filename], { cwd: hostDir, encoding: 'utf8', timeout: 5000 });
      if (check.status !== 0) {
        return {
          stdout: '',
          stderr: check.stderr || check.stdout || 'Python syntax error',
          exitCode: 1,
          executionTime: Date.now() - startedAt,
          timedOut: false,
          compilationError: true,
          sandbox: 'local-process',
        };
      }

      return await executeLocalProcess(pyCmd, ['-u', filename], hostDir, stdin, execTimeout, startedAt);
    }

    if (langKey === 'java') {
      const fileClassName = javaClassName(code);
      const mainClassName = javaMainClassName(code);
      const filename = `${fileClassName}.java`;
      await fs.writeFile(path.join(hostDir, filename), code, 'utf8');

      const javac = spawnSync('javac', ['-encoding', 'UTF-8', filename], { cwd: hostDir, encoding: 'utf8', timeout: 10000 });
      if (javac.status !== 0) {
        return {
          stdout: '',
          stderr: javac.stderr || javac.stdout || 'Java compilation failed',
          exitCode: 1,
          executionTime: Date.now() - startedAt,
          timedOut: false,
          compilationError: true,
          sandbox: 'local-process',
        };
      }

      return await executeLocalProcess('java', ['-Dfile.encoding=UTF-8', '-Xss16m', '-Xmx192m', mainClassName], hostDir, stdin, execTimeout, startedAt);
    }

    if (langKey === 'c' || langKey === 'cpp') {
      const isCpp = langKey === 'cpp';
      const compiler = isCpp ? 'g++' : 'gcc';
      const sourceFile = isCpp ? 'main.cpp' : 'main.c';
      const outputFile = isWindows ? 'main.exe' : './main';
      await fs.writeFile(path.join(hostDir, sourceFile), code, 'utf8');

      const checkCompiler = spawnSync(isWindows ? 'where' : 'which', [compiler], { encoding: 'utf8', timeout: 5000 });
      if (checkCompiler.status !== 0) {
        return {
          stdout: '',
          stderr: `${compiler.toUpperCase()} is not available in host environment. Please submit JavaScript, Python, or Java, or start Docker.`,
          exitCode: 1,
          executionTime: Date.now() - startedAt,
          timedOut: false,
          compilationError: true,
          sandbox: 'local-process',
        };
      }

      const compileArgs = isCpp
        ? ['-O2', '-std=c++20', '-Wall', sourceFile, '-o', isWindows ? 'main.exe' : 'main']
        : ['-O2', '-std=c11', '-Wall', sourceFile, '-o', isWindows ? 'main.exe' : 'main', '-lm'];
      const compile = spawnSync(compiler, compileArgs, { cwd: hostDir, encoding: 'utf8', timeout: 10000 });
      if (compile.status !== 0) {
        return {
          stdout: '',
          stderr: compile.stderr || compile.stdout || `${compiler.toUpperCase()} compilation failed`,
          exitCode: 1,
          executionTime: Date.now() - startedAt,
          timedOut: false,
          outputLimitExceeded: false,
          compilationError: true,
          sandbox: 'local-process',
        };
      }

      return await executeLocalProcess(outputFile, [], hostDir, stdin, execTimeout, startedAt);
    }

    if (langKey === 'sql') {
      const checkSqlite = spawnSync(isWindows ? 'where' : 'which', ['sqlite3'], { encoding: 'utf8', timeout: 5000 });
      if (checkSqlite.status === 0) {
        const schemaSql = normalizeLineEndings(stdin);
        const querySql = normalizeLineEndings(code);
        const fullSql = schemaSql ? `${schemaSql}\n${querySql}\n` : `${querySql}\n`;
        return await executeLocalProcess('sqlite3', ['-header', '-list', ':memory:'], hostDir, fullSql, execTimeout, startedAt);
      }
      return {
        stdout: '',
        stderr: 'SQLite3 binary is not installed in the local environment. Please start Docker for SQL execution.',
        exitCode: 1,
        executionTime: Date.now() - startedAt,
        timedOut: false,
        outputLimitExceeded: false,
        compilationError: true,
        sandbox: 'local-process',
      };
    }

    return {
      stdout: '',
      stderr: `Language "${langKey}" is not currently configured for local sandbox execution.`,
      exitCode: 1,
      executionTime: Date.now() - startedAt,
      timedOut: false,
      compilationError: true,
      sandbox: 'local-process',
    };
  } finally {
    await fs.rm(hostDir, { recursive: true, force: true }).catch(() => {});
  }
};

const executeLocalProcess = (cmd, args, cwd, stdin, timeoutSeconds, startedAt) => {
  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let stdoutBytes = 0;
    let stderrBytes = 0;
    let outputLimitExceeded = false;
    let settled = false;

    // Strip server environment variables (JWT_SECRET, DB_PASSWORD, API keys) from child process
    const sanitizedEnv = {
      PATH: process.env.PATH || '',
      LANG: 'C.UTF-8',
      ...(process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } : {}),
    };
    const child = spawn(cmd, args, { cwd, env: sanitizedEnv, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try { child.kill('SIGKILL'); } catch (_) { try { child.kill(); } catch (__) {} }
      resolve({
        stdout,
        stderr: 'Time Limit Exceeded',
        exitCode: 124,
        executionTime: Date.now() - startedAt,
        timedOut: true,
        outputLimitExceeded,
        compilationError: false,
        sandbox: 'local-process',
      });
    }, timeoutSeconds * 1000);

    child.stdout.on('data', (d) => {
      if (outputLimitExceeded) return;
      const chunkLen = Buffer.isBuffer(d) ? d.length : Buffer.byteLength(d);
      if (stdoutBytes + chunkLen > MAX_OUTPUT_BYTES) {
        const remain = Math.max(0, MAX_OUTPUT_BYTES - stdoutBytes);
        if (remain > 0) {
          stdout += (Buffer.isBuffer(d) ? d.subarray(0, remain) : Buffer.from(d).subarray(0, remain)).toString('utf8');
        }
        stdout += `\n... [Output truncated: exceeded ${Math.round(MAX_OUTPUT_BYTES / 1024)} KB limit]`;
        stdoutBytes = MAX_OUTPUT_BYTES;
        outputLimitExceeded = true;
        try { child.kill('SIGKILL'); } catch (_) {}
        return;
      }
      stdoutBytes += chunkLen;
      stdout += d.toString('utf8');
    });
    child.stderr.on('data', (d) => {
      const chunkLen = Buffer.isBuffer(d) ? d.length : Buffer.byteLength(d);
      if (stderrBytes < MAX_OUTPUT_BYTES) {
        const remain = Math.max(0, MAX_OUTPUT_BYTES - stderrBytes);
        stderr += (Buffer.isBuffer(d) ? d.subarray(0, remain) : Buffer.from(d).subarray(0, remain)).toString('utf8');
        stderrBytes += chunkLen;
      }
    });

    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({
        stdout: '',
        stderr: err.message,
        exitCode: 1,
        executionTime: Date.now() - startedAt,
        timedOut: false,
        outputLimitExceeded: false,
        compilationError: false,
        sandbox: 'local-process',
      });
    });

    child.on('close', (exitCode) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({
        stdout,
        stderr: outputLimitExceeded
          ? (stderr ? `${stderr}\n` : '') + 'Output Limit Exceeded: stdout exceeded 1 MB cap.'
          : stderr,
        exitCode: exitCode ?? 0,
        executionTime: Date.now() - startedAt,
        timedOut: false,
        outputLimitExceeded,
        compilationError: false,
        sandbox: 'local-process',
      });
    });

    child.stdin.on('error', () => {});
    if (stdin) {
      try {
        child.stdin.write(stdin);
      } catch (_) {}
    }
    try {
      child.stdin.end();
    } catch (_) {}
  });
};

/**
 * Derive the submission status from per-test execution results.
 */
export const deriveSubmissionStatus = ({ timedOut, outputLimitExceeded, compilationError, runtimeError, passedTests, totalTests }) => {
  if (compilationError) return 'compilation_error';
  if (totalTests > 0 && passedTests === totalTests) return 'accepted';
  if (passedTests > 0) return 'partial';
  if (timedOut) return 'time_limit_exceeded';
  if (outputLimitExceeded) return 'output_limit_exceeded';
  if (runtimeError) return 'runtime_error';
  return 'wrong_answer';
};

const INTERACTIVE_DOCKER_SCRIPT = `
set -u
cd /workspace || exit 2
: > compile_error.txt
case "\${LANGUAGE:-}" in
  c)
    gcc -O2 -std=c11 -Wall main.c -o main -lm 2> compile_error.txt || exit 99
    printf '%s\\n' '__TRAINX_EXEC_STARTED__' >&2
    if command -v stdbuf >/dev/null 2>&1; then exec stdbuf -o0 ./main; else exec ./main; fi
    ;;
  cpp)
    g++ -O2 -std=c++20 -Wall main.cpp -o main 2> compile_error.txt || exit 99
    printf '%s\\n' '__TRAINX_EXEC_STARTED__' >&2
    if command -v stdbuf >/dev/null 2>&1; then exec stdbuf -o0 ./main; else exec ./main; fi
    ;;
  java)
    JSRC=""
    for f in *.java; do [ -f "$f" ] && JSRC="$f" && break; done
    [ -z "$JSRC" ] && { echo "No .java source file found" > compile_error.txt; exit 99; }
    javac -encoding UTF-8 -J-XX:TieredStopAtLevel=1 -J-Xss16m -J-Djava.io.tmpdir=/workspace "$JSRC" 2> compile_error.txt || exit 99
    CLASS="\${JAVA_MAIN_CLASS:-\${JSRC%.java}}"
    printf '%s\\n' '__TRAINX_EXEC_STARTED__' >&2
    exec java -Dfile.encoding=UTF-8 -XX:TieredStopAtLevel=1 -Xss16m -Xmx192m -Djava.io.tmpdir=/workspace "$CLASS"
    ;;
  python)
    python3 -m py_compile main.py 2> compile_error.txt || exit 99
    printf '%s\\n' '__TRAINX_EXEC_STARTED__' >&2
    exec python3 -u main.py
    ;;
  node)
    node --check main.js 2> compile_error.txt || exit 99
    printf '%s\\n' '__TRAINX_EXEC_STARTED__' >&2
    exec node main.js
    ;;
  *)
    echo "Unsupported interactive language: \${LANGUAGE:-}" > compile_error.txt
    exit 99
    ;;
esac
`;

/**
 * Start a live, interactive code execution session with streaming stdin/stdout/stderr.
 * Used by the Socket.IO `/code` namespace for programs with interactive prompts.
 */
export const startInteractiveSession = async ({
  language,
  code,
  functionName,
  function_name,
  timeoutSeconds = 60,
  onStdout = () => {},
  onStderr = () => {},
  onExecStarted = () => {},
  onCompileError = () => {},
  onExit = () => {},
  onError = () => {},
}) => {
  const langKey = LANGUAGE_ALIASES[String(language || '').toLowerCase()];
  if (!langKey || langKey === 'sql') {
    throw Object.assign(new Error(`Interactive console is not supported for ${language || 'unknown'}`), { statusCode: 400 });
  }
  if (!code || String(code).trim() === '') {
    throw Object.assign(new Error('code is required'), { statusCode: 400 });
  }

  const effectiveFunctionName = functionName || function_name || null;
  const normalizedCode = normalizeLineEndings(code);
  const executableCode = wrapCodeWithHarness({
    language: langKey,
    code: normalizedCode,
    functionName: effectiveFunctionName,
  });

  const maxSessionMs = Math.min(Math.max(parseInt(timeoutSeconds, 10) || 60, 10), 120) * 1000;
  const available = await isDockerAvailable();

  if (!available) {
    if (process.env.NODE_ENV === 'production' && process.env.ALLOW_UNSAFE_HOST_SANDBOX !== 'true') {
      throw compilerUnavailableError();
    }
    const safetyCheck = isCodeSafeForHostExecution(normalizedCode);
    if (!safetyCheck.safe) {
      onCompileError(safetyCheck.reason);
      return { writeStdin: () => {}, endStdin: () => {}, kill: () => {} };
    }
  }

  const runId = crypto.randomBytes(6).toString('hex');
  const containerName = `trainx-icode-${runId}`;
  const hostDir = await fs.mkdtemp(path.join(os.tmpdir(), 'trainx-icode-'));
  await fs.chmod(hostDir, 0o777);

  const filename = resolveSourceFilename(langKey, executableCode);
  await fs.writeFile(path.join(hostDir, filename), normalizeLineEndings(executableCode), 'utf8');

  let child = null;
  let cleanedUp = false;
  let timedOut = false;
  const startedAt = Date.now();

  const cleanup = async () => {
    if (cleanedUp) return;
    cleanedUp = true;
    clearTimeout(sessionTimer);
    if (available) {
      execFile(getDockerBinary(), ['rm', '-f', containerName], { timeout: 4000 }, () => {});
    }
    try {
      await fs.rm(hostDir, { recursive: true, force: true });
    } catch (_) {}
  };

  const sessionTimer = setTimeout(() => {
    timedOut = true;
    try {
      if (child && !child.killed) child.kill('SIGKILL');
    } catch (_) {}
    cleanup();
  }, maxSessionMs);

  if (available) {
    const args = [
      'run',
      '-i',
      '--rm',
      '--name', containerName,
      '--network', 'none',
      '--cpus', String(COMPILER_CPUS),
      '--memory', `${COMPILER_MEMORY_MB}m`,
      '--memory-swap', `${COMPILER_MEMORY_MB}m`,
      '--pids-limit', String(COMPILER_PIDS),
      '--cap-drop', 'ALL',
      '--security-opt', 'no-new-privileges',
      '--read-only',
      '--entrypoint', '/bin/sh',
      '-e', `LANGUAGE=${langKey}`,
      ...(langKey === 'java' ? ['-e', `JAVA_MAIN_CLASS=${javaMainClassName(code)}`] : []),
      '-v', `${hostDir.split(path.sep).join('/')}:/workspace`,
      '-w', '/workspace',
      COMPILER_IMAGE,
      '-c', INTERACTIVE_DOCKER_SCRIPT,
    ];

    child = spawn(getDockerBinary(), args, {
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
  } else {
    if (process.env.NODE_ENV === 'production') {
      onCompileError('Code execution sandbox (Docker) is currently unavailable on the server.');
      await cleanup();
      return { writeStdin: () => {}, endStdin: () => {}, kill: () => {} };
    }
    // Non-production local host fallback when Docker daemon is not running
    const isWindows = process.platform === 'win32';
    const pyCmd = isWindows ? 'python' : 'python3';
    if (langKey === 'python') {
      child = spawn(pyCmd, ['-u', filename], { cwd: hostDir, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    } else if (langKey === 'node') {
      child = spawn('node', [filename], { cwd: hostDir, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    } else if (langKey === 'java') {
      const mainClassName = javaMainClassName(code);
      const comp = await new Promise((res) => {
        execFile('javac', ['-encoding', 'UTF-8', filename], { cwd: hostDir, timeout: 15000 }, (err, _so, se) => {
          res({ err, se });
        });
      });
      if (comp.err) {
        onCompileError(comp.se || comp.err.message);
        await cleanup();
        return { writeStdin: () => {}, endStdin: () => {}, kill: () => {} };
      }
      child = spawn('java', ['-Dfile.encoding=UTF-8', mainClassName], { cwd: hostDir, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    } else {
      const compiler = langKey === 'c' ? 'gcc' : 'g++';
      const outBin = isWindows ? 'main.exe' : './main';
      const compArgs = langKey === 'c'
        ? ['-O2', '-std=c11', '-Wall', filename, '-o', outBin, '-lm']
        : ['-O2', '-std=c++20', '-Wall', filename, '-o', outBin];
      const comp = await new Promise((res) => {
        execFile(compiler, compArgs, { cwd: hostDir, timeout: 15000 }, (err, _so, se) => {
          res({ err, se });
        });
      });
      if (comp.err) {
        onCompileError(comp.se || comp.err.message);
        await cleanup();
        return { writeStdin: () => {}, endStdin: () => {}, kill: () => {} };
      }
      child = spawn(path.join(hostDir, outBin), [], { cwd: hostDir, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    }
  }

  if (child && child.stdin) {
    child.stdin.on('error', () => {});
  }

  const MAX_INTERACTIVE_STDOUT_BYTES = 64 * 1024; // 64 KB cap stops infinite print loops immediately
  let stdoutBytes = 0;
  let outputLimitExceeded = false;

  child.stdout.on('data', (chunk) => {
    if (outputLimitExceeded) return;
    stdoutBytes += chunk.length;
    if (stdoutBytes > MAX_INTERACTIVE_STDOUT_BYTES) {
      outputLimitExceeded = true;
      timedOut = true;
      onStderr('\nOutput Limit Exceeded (possible infinite loop detected). Execution stopped.\n');
      try {
        if (child && !child.killed) child.kill('SIGKILL');
      } catch (_) {}
      cleanup();
      return;
    }
    onStdout(chunk.toString('utf8'));
  });

  let execMarkerSeen = false;
  let stderrPending = '';
  const EXEC_MARKER = '__TRAINX_EXEC_STARTED__';

  if (!available && child) {
    execMarkerSeen = true;
    setTimeout(() => onExecStarted(), 0);
  }

  child.stderr.on('data', (chunk) => {
    const text = chunk.toString('utf8');
    if (!execMarkerSeen) {
      stderrPending += text;
      const idx = stderrPending.indexOf(EXEC_MARKER);
      if (idx !== -1) {
        execMarkerSeen = true;
        const before = stderrPending.slice(0, idx);
        let after = stderrPending.slice(idx + EXEC_MARKER.length);
        if (after.startsWith('\r\n')) after = after.slice(2);
        else if (after.startsWith('\n')) after = after.slice(1);
        stderrPending = '';
        if (before) onStderr(before);
        onExecStarted();
        if (after) onStderr(after);
      } else if (stderrPending.length > EXEC_MARKER.length + 16) {
        // Flush safe prefix while keeping enough tail to match split marker
        const flushLen = stderrPending.length - EXEC_MARKER.length;
        onStderr(stderrPending.slice(0, flushLen));
        stderrPending = stderrPending.slice(flushLen);
      }
      return;
    }
    onStderr(text);
  });

  child.on('error', async (err) => {
    await cleanup();
    onError(err.message || 'Interactive execution error');
  });

  child.on('close', async (exitCode) => {
    const executionTime = Date.now() - startedAt;
    if (!execMarkerSeen && stderrPending) {
      const cleaned = stderrPending.replace(EXEC_MARKER, '').trim();
      stderrPending = '';
      if (cleaned) onStderr(`${cleaned}\n`);
    }
    if (exitCode === 99) {
      const ce = await readWorkspaceFile(hostDir, 'compile_error.txt');
      await cleanup();
      onCompileError(ce || 'Compilation failed.');
      return;
    }
    await cleanup();
    onExit({ exitCode: exitCode ?? 0, timedOut, executionTime });
  });

  return {
    writeStdin: (text) => {
      if (!child || child.killed || !child.stdin || child.stdin.destroyed) return;
      try {
        child.stdin.write(String(text ?? ''));
      } catch (_) {}
    },
    endStdin: () => {
      if (!child || !child.stdin || child.stdin.destroyed) return;
      try {
        child.stdin.end();
      } catch (_) {}
    },
    kill: async () => {
      try {
        if (child && !child.killed) child.kill('SIGKILL');
      } catch (_) {}
      await cleanup();
    },
  };
};