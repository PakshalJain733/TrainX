import test from 'node:test';
import assert from 'node:assert/strict';
import {
  runCodeInSandbox,
  isDockerAvailable,
  normalizeOutput,
} from '../src/services/code.executor.service.js';

test('Milestone 4 Closure Task 1: Live Docker Sandbox Verification (trainx-code-runner:latest)', async () => {
  const available = await isDockerAvailable();
  assert.equal(available, true, 'Expected Docker sandbox engine to be available');

  // 1. Valid Java execution
  const javaOk = await runCodeInSandbox({
    language: 'java',
    code: 'import java.util.*; public class Main { public static void main(String[] args) { Scanner sc = new Scanner(System.in); int a = sc.nextInt(); int b = sc.nextInt(); System.out.println(a + b); } }',
    stdin: '17 25\n',
    timeoutSec: 5,
  });
  assert.equal(javaOk.compilationError, false, `Java should compile: ${javaOk.stderr}`);
  assert.equal(javaOk.exitCode, 0, `Java exitCode 0 expected: ${javaOk.stderr}`);
  assert.equal(normalizeOutput(javaOk.stdout), '42');

  // 2. Valid Python execution
  const pyOk = await runCodeInSandbox({
    language: 'python',
    code: 'a, b = map(int, input().split())\nprint(a * b)\n',
    stdin: '6 7\n',
    timeoutSec: 5,
  });
  assert.equal(pyOk.exitCode, 0, `Python exitCode 0 expected: ${pyOk.stderr}`);
  assert.equal(normalizeOutput(pyOk.stdout), '42');

  // 3. Valid C++ execution
  const cppOk = await runCodeInSandbox({
    language: 'cpp',
    code: '#include <iostream>\nusing namespace std;\nint main(){ int a,b; cin>>a>>b; cout<<a+b<<endl; return 0; }',
    stdin: '20 22\n',
    timeoutSec: 5,
  });
  assert.equal(cppOk.compilationError, false, `C++ should compile: ${cppOk.stderr}`);
  assert.equal(cppOk.exitCode, 0, `C++ exitCode 0 expected: ${cppOk.stderr}`);
  assert.equal(normalizeOutput(cppOk.stdout), '42');

  // 4. Compilation error (Java)
  const javaCompErr = await runCodeInSandbox({
    language: 'java',
    code: 'public class Main { public static void main(String[] args) { int x = ; } }',
    stdin: '',
    timeoutSec: 5,
  });
  assert.equal(javaCompErr.compilationError, true, 'Expected compilationError=true for broken Java');

  // 5. Runtime error (Python ZeroDivisionError)
  const pyRuntimeErr = await runCodeInSandbox({
    language: 'python',
    code: 'print(1 // 0)\n',
    stdin: '',
    timeoutSec: 5,
  });
  assert.notEqual(pyRuntimeErr.exitCode, 0, 'Expected non-zero exitCode on ZeroDivisionError');

  // 6. Incorrect output detection
  const wrongOut = await runCodeInSandbox({
    language: 'python',
    code: 'print(999)\n',
    stdin: '',
    timeoutSec: 5,
  });
  assert.notEqual(normalizeOutput(wrongOut.stdout), '42', 'Wrong output must not match expected 42');

  // 7. Infinite loop & timeout handling
  const loopTimeout = await runCodeInSandbox({
    language: 'python',
    code: 'while True:\n  pass\n',
    stdin: '',
    timeoutSec: 2,
  });
  assert.equal(loopTimeout.timedOut, true, 'Infinite loop must trigger timedOut=true');

  // 8. Sandbox network isolation (--network none)
  const netCheck = await runCodeInSandbox({
    language: 'python',
    code: 'import urllib.request\ntry:\n  urllib.request.urlopen("http://1.1.1.1", timeout=1)\n  print("NETWORK_OPEN")\nexcept Exception:\n  print("NETWORK_BLOCKED")\n',
    stdin: '',
    timeoutSec: 4,
  });
  assert.equal(normalizeOutput(netCheck.stdout), 'NETWORK_BLOCKED', 'Container must have network disabled');
});
