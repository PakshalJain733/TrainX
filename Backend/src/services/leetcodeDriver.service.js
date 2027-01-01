import crypto from 'crypto';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { execFile, spawn } from 'child_process';
import { normalizeSignature, TYPE_MAP } from './leetcodeSignature.service.js';
import { getCanonicalLanguage, isDockerAvailable } from './code.executor.service.js';

const COMPILER_IMAGE = process.env.COMPILER_IMAGE || 'trainx-code-runner';
const COMPILER_CPUS = process.env.COMPILER_CPUS || '0.5';
const COMPILER_PIDS = parseInt(process.env.COMPILER_PIDS || '64', 10);
const COMPILER_MAX_TIMEOUT_S = parseInt(process.env.COMPILER_MAX_TIMEOUT_S || '30', 10);

function getDockerBinary() {
  if (process.env.DOCKER_BIN) return process.env.DOCKER_BIN;
  return 'docker';
}

/**
 * Format compiler / runtime errors to match LeetCode's exact format:
 *   Line N: error: <message>
 *       <offending source line>
 *       ^
 */
export function formatLeetCodeError(language, rawStderr, studentCode) {
  const stderr = String(rawStderr || '').replace(/\r\n/g, '\n').trim();
  if (!stderr) return '';
  const codeLines = String(studentCode || '').split('\n');
  const cleanMsg = (s) =>
    s
      .replace(/\/workspace\//g, '')
      .replace(/\b(Solution|Main)\.(java|cpp|c|py|js):/gi, '')
      .replace(/\bsolution\.(cpp|c|py|js):/gi, '')
      .trim();

  const blocks = [];
  const rawLines = stderr.split('\n');

  if (language === 'java') {
    // javac format: Solution.java:10: error: ';' expected
    for (let i = 0; i < rawLines.length; i++) {
      const m = rawLines[i].match(/(?:\/workspace\/)?Solution\.java:(\d+):\s*(error|warning):\s*(.+)$/i);
      if (m) {
        const lineNum = parseInt(m[1], 10);
        const msg = cleanMsg(m[3]);
        const srcLine = codeLines[lineNum - 1] ?? '';
        let caretLine = '';
        // Look ahead for javac's caret line
        if (i + 2 < rawLines.length && /^\s*\^\s*$/.test(rawLines[i + 2])) {
          caretLine = rawLines[i + 2];
          i += 2;
        } else if (srcLine) {
          caretLine = ' '.repeat(srcLine.length) + '^';
        }
        blocks.push(`Line ${lineNum}: ${m[2].toLowerCase()}: ${msg}\n    ${srcLine}\n    ${caretLine}`);
      }
    }
  } else if (language === 'cpp' || language === 'c') {
    // gcc/g++ format: solution.cpp:10:30: error: expected ';' before '}' token
    for (let i = 0; i < rawLines.length; i++) {
      const m = rawLines[i].match(/(?:\/workspace\/)?solution\.(?:cpp|c):(\d+):(\d+):\s*(?:fatal\s+)?(error):\s*(.+)$/i);
      if (m) {
        const lineNum = parseInt(m[1], 10);
        const colNum = Math.max(1, parseInt(m[2], 10));
        const msg = cleanMsg(m[4]);
        const srcLine = codeLines[lineNum - 1] ?? '';
        const caret = ' '.repeat(Math.max(0, colNum - 1)) + '^';
        blocks.push(`Line ${lineNum}: error: ${msg}\n    ${srcLine}\n    ${caret}`);
      }
    }
  } else if (language === 'python') {
    // Python SyntaxError / IndentationError or Traceback
    const lineMatches = [...stderr.matchAll(/File\s+"[^"]*solution\.py",\s+line\s+(\d+)/g)];
    if (lineMatches.length > 0) {
      const last = lineMatches[lineMatches.length - 1];
      const lineNum = parseInt(last[1], 10);
      const srcLine = codeLines[lineNum - 1] ?? '';
      const lastErrLine = rawLines[rawLines.length - 1] || 'Error';
      const caretRow = rawLines.find((l) => /^\s*\^+\s*$/.test(l)) || '';
      blocks.push(
        `Line ${lineNum}: error: ${cleanMsg(lastErrLine)}\n    ${srcLine}${caretRow ? `\n    ${caretRow.trimStart()}` : ''}`
      );
    }
  } else if (language === 'javascript' || language === 'node') {
    const m = stderr.match(/solution\.js:(\d+)(?::(\d+))?/);
    if (m) {
      const lineNum = parseInt(m[1], 10);
      const srcLine = codeLines[lineNum - 1] ?? '';
      const errLine = rawLines.find((l) => /(SyntaxError|ReferenceError|TypeError|Error):/.test(l)) || rawLines[0];
      const caretRow = rawLines.find((l) => /^\s*\^+\s*$/.test(l));
      const colNum = m[2] ? Math.max(1, parseInt(m[2], 10)) : 1;
      const caret = caretRow ? caretRow : ' '.repeat(Math.max(0, colNum - 1)) + '^';
      blocks.push(`Line ${lineNum}: error: ${cleanMsg(errLine)}\n    ${srcLine}\n    ${caret}`);
    }
  }

  if (blocks.length > 0) return blocks.join('\n\n');
  return cleanMsg(stderr);
}

/**
 * Normalize student code with same-line imports so line numbers never shift.
 */
function prepareStudentFile(language, code) {
  const src = String(code || '');
  if (language === 'java') {
    const hasUtil = /\bimport\s+java\.util\.\*\s*;/.test(src);
    if (hasUtil) return src;
    if (/^\s*package\s+[\w.]+\s*;/m.test(src)) {
      return src.replace(/^(\s*package\s+[\w.]+\s*;)/m, '$1 import java.util.*;');
    }
    return `import java.util.*; ${src}`;
  }
  return src;
}

/* ───────────────────────── Driver Generators ───────────────────────── */

function generatePythonDriver(sig, delimiter, workDir = '/workspace') {
  const paramExtract = sig.params
    .map((p, i) => `args_${i} = c["params"][${i}]`)
    .join('\n        ');
  const callArgs = sig.params.map((_, i) => `args_${i}`).join(', ');
  return `import json, time, io, contextlib, traceback, builtins
from typing import List, Optional, Dict, Tuple, Set, Any
builtins.List = List
builtins.Optional = Optional
builtins.Dict = Dict
builtins.Tuple = Tuple
builtins.Set = Set
builtins.Any = Any
try:
    import resource
except ImportError:
    resource = None

def main():
    with open(${JSON.stringify(workDir + '/cases.json')}, "r", encoding="utf-8") as f:
        cases = json.load(f)
    import solution
    sol = solution.Solution()
    fn = getattr(sol, ${JSON.stringify(sig.functionName)})
    out = []
    for idx, c in enumerate(cases):
        ${paramExtract || 'pass'}
        buf = io.StringIO()
        t0 = time.perf_counter()
        err = None
        res = None
        try:
            with contextlib.redirect_stdout(buf):
                res = fn(${callArgs})
        except MemoryError:
            err = ("MLE", "Memory Limit Exceeded")
        except Exception:
            err = ("RE", traceback.format_exc())
        dt_ms = max(0, int(round((time.perf_counter() - t0) * 1000)))
        mem_kb = int(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss) if resource else 0
        limit_ms = int(c.get("timeLimitMs", 2000))
        if err is None and dt_ms > limit_ms:
            err = ("TLE", f"Time Limit Exceeded ({dt_ms} ms > {limit_ms} ms)")
        out.append({
            "index": idx,
            "ok": err is None,
            "errType": err[0] if err else None,
            "errMsg": err[1] if err else None,
            "resultJson": json.dumps(res) if err is None else None,
            "stdout": buf.getvalue(),
            "runtimeMs": dt_ms,
            "memoryKb": mem_kb,
        })
        if err is not None and c.get("stopOnFail"):
            break
    print("${delimiter}")
    print(json.dumps(out))
    print("${delimiter}")

if __name__ == "__main__":
    main()
`;
}

function generateJsDriver(sig, delimiter, workDir = '/workspace') {
  const callArgs = sig.params.map((_, i) => `c.params[${i}]`).join(', ');
  return `const fs = require('fs');
const vm = require('vm');
const { performance } = require('perf_hooks');

const cases = JSON.parse(fs.readFileSync(${JSON.stringify(workDir + '/cases.json')}, 'utf8'));
const userCode = fs.readFileSync(${JSON.stringify(workDir + '/solution.js')}, 'utf8');

let stdoutBuf = '';
const origWrite = process.stdout.write.bind(process.stdout);
const sandboxConsole = {
  log: (...args) => { stdoutBuf += args.map(a => typeof a === 'string' ? a : JSON.stringify(a)).join(' ') + '\\n'; },
  error: (...args) => { stdoutBuf += args.map(a => typeof a === 'string' ? a : JSON.stringify(a)).join(' ') + '\\n'; },
  warn: (...args) => { stdoutBuf += args.map(a => typeof a === 'string' ? a : JSON.stringify(a)).join(' ') + '\\n'; },
};
const ctx = vm.createContext({ console: sandboxConsole, Math, JSON, Array, Object, Map, Set, Number, String, Boolean, RegExp, BigInt, Error, TypeError, RangeError, SyntaxError, parseInt, parseFloat, isNaN, isFinite, Infinity, NaN });
try {
  vm.runInContext(userCode + '\\n;globalThis.__fn = typeof ${sig.functionName} === "function" ? ${sig.functionName} : null;', ctx, { filename: 'solution.js' });
} catch (e) {
  process.stderr.write((e && e.stack) ? e.stack : String(e));
  process.exit(2);
}

const fn = ctx.__fn;
if (typeof fn !== 'function') {
  process.stderr.write('solution.js:1:1: ReferenceError: ${sig.functionName} is not defined');
  process.exit(2);
}

const results = [];
for (let idx = 0; idx < cases.length; idx++) {
  const c = cases[idx];
  stdoutBuf = '';
  const t0 = performance.now();
  let err = null;
  let res = null;
  try {
    res = fn(${callArgs});
  } catch (e) {
    err = { type: 'RE', msg: e && e.stack ? e.stack : String(e) };
  }
  const dtMs = Math.max(0, Math.round(performance.now() - t0));
  const memKb = Math.round(process.memoryUsage().rss / 1024);
  const limitMs = c.timeLimitMs || 2000;
  if (!err && dtMs > limitMs) {
    err = { type: 'TLE', msg: 'Time Limit Exceeded (' + dtMs + ' ms > ' + limitMs + ' ms)' };
  }
  results.push({
    index: idx,
    ok: !err,
    errType: err ? err.type : null,
    errMsg: err ? err.msg : null,
    resultJson: err ? null : JSON.stringify(res === undefined ? null : res),
    stdout: stdoutBuf,
    runtimeMs: dtMs,
    memoryKb: memKb,
  });
  if (err && c.stopOnFail) break;
}

origWrite('${delimiter}\\n' + JSON.stringify(results) + '\\n${delimiter}\\n');
`;
}

function generateJavaDriver(sig, delimiter, workDir = '/workspace') {
  const javaParseType = (type, expr) => {
    switch (type) {
      case 'int': return `((Number)(${expr})).intValue()`;
      case 'long': return `((Number)(${expr})).longValue()`;
      case 'double': return `((Number)(${expr})).doubleValue()`;
      case 'bool': return `((Boolean)(${expr})).booleanValue()`;
      case 'string': return `String.valueOf(${expr})`;
      case 'char': return `String.valueOf(${expr}).charAt(0)`;
      case 'int[]': return `toIntArr((List<?>)(${expr}))`;
      case 'long[]': return `toLongArr((List<?>)(${expr}))`;
      case 'double[]': return `toDoubleArr((List<?>)(${expr}))`;
      case 'string[]': return `toStrArr((List<?>)(${expr}))`;
      case 'int[][]': return `toInt2D((List<?>)(${expr}))`;
      case 'string[][]': return `toStr2D((List<?>)(${expr}))`;
      default: return `(${expr})`;
    }
  };

  const javaSerialize = (type, v) => {
    switch (type) {
      case 'int':
      case 'long':
      case 'double':
      case 'bool': return `String.valueOf(${v})`;
      case 'string': return `jsonStr(${v})`;
      case 'char': return `jsonStr(String.valueOf(${v}))`;
      case 'int[]': return `arrToJson(${v})`;
      case 'long[]': return `arrToJson(${v})`;
      case 'double[]': return `arrToJson(${v})`;
      case 'string[]': return `arrToJson(${v})`;
      case 'int[][]': return `arr2DToJson(${v})`;
      case 'string[][]': return `arr2DToJson(${v})`;
      default: return `String.valueOf(${v})`;
    }
  };

  const paramDecls = sig.params
    .map((p, i) => `            ${TYPE_MAP[p.type].java} a${i} = ${javaParseType(p.type, `paramsList.get(${i})`)};`)
    .join('\n');
  const callArgs = sig.params.map((_, i) => `a${i}`).join(', ');
  const retJava = TYPE_MAP[sig.returnType].java;

  return `import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.*;

public class Main {
    static class JP {
        final String s; int i = 0;
        JP(String s) { this.s = s; }
        void ws() { while (i < s.length() && Character.isWhitespace(s.charAt(i))) i++; }
        Object parse() {
            ws();
            if (i >= s.length()) return null;
            char c = s.charAt(i);
            if (c == '{') return obj();
            if (c == '[') return arr();
            if (c == '"') return str();
            if (c == 't') { i += 4; return Boolean.TRUE; }
            if (c == 'f') { i += 5; return Boolean.FALSE; }
            if (c == 'n') { i += 4; return null; }
            int start = i;
            if (s.charAt(i) == '-') i++;
            boolean isFloat = false;
            while (i < s.length()) {
                char ch = s.charAt(i);
                if (ch == '.' || ch == 'e' || ch == 'E') isFloat = true;
                if (Character.isDigit(ch) || ch == '.' || ch == 'e' || ch == 'E' || ch == '+' || ch == '-') i++;
                else break;
            }
            String num = s.substring(start, i);
            return isFloat ? Double.parseDouble(num) : Long.parseLong(num);
        }
        Map<String, Object> obj() {
            Map<String, Object> m = new LinkedHashMap<>();
            i++; ws();
            if (i < s.length() && s.charAt(i) == '}') { i++; return m; }
            while (i < s.length()) {
                ws(); String k = str(); ws(); i++; // ':'
                Object v = parse(); m.put(k, v); ws();
                if (i < s.length() && s.charAt(i) == ',') { i++; continue; }
                if (i < s.length() && s.charAt(i) == '}') { i++; break; }
                break;
            }
            return m;
        }
        List<Object> arr() {
            List<Object> l = new ArrayList<>();
            i++; ws();
            if (i < s.length() && s.charAt(i) == ']') { i++; return l; }
            while (i < s.length()) {
                l.add(parse()); ws();
                if (i < s.length() && s.charAt(i) == ',') { i++; continue; }
                if (i < s.length() && s.charAt(i) == ']') { i++; break; }
                break;
            }
            return l;
        }
        String str() {
            i++; StringBuilder sb = new StringBuilder();
            while (i < s.length()) {
                char c = s.charAt(i++);
                if (c == '"') break;
                if (c == '\\\\' && i < s.length()) {
                    char e = s.charAt(i++);
                    if (e == 'n') sb.append('\\n');
                    else if (e == 'r') sb.append('\\r');
                    else if (e == 't') sb.append('\\t');
                    else sb.append(e);
                } else sb.append(c);
            }
            return sb.toString();
        }
    }

    static int[] toIntArr(List<?> l) { int[] a = new int[l.size()]; for (int i=0;i<l.size();i++) a[i]=((Number)l.get(i)).intValue(); return a; }
    static long[] toLongArr(List<?> l) { long[] a = new long[l.size()]; for (int i=0;i<l.size();i++) a[i]=((Number)l.get(i)).longValue(); return a; }
    static double[] toDoubleArr(List<?> l) { double[] a = new double[l.size()]; for (int i=0;i<l.size();i++) a[i]=((Number)l.get(i)).doubleValue(); return a; }
    static String[] toStrArr(List<?> l) { String[] a = new String[l.size()]; for (int i=0;i<l.size();i++) a[i]=String.valueOf(l.get(i)); return a; }
    static int[][] toInt2D(List<?> l) { int[][] a = new int[l.size()][]; for (int i=0;i<l.size();i++) a[i]=toIntArr((List<?>)l.get(i)); return a; }
    static String[][] toStr2D(List<?> l) { String[][] a = new String[l.size()][]; for (int i=0;i<l.size();i++) a[i]=toStrArr((List<?>)l.get(i)); return a; }

    static String jsonStr(String s) {
        if (s == null) return "null";
        StringBuilder sb = new StringBuilder("\\"");
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (c == '"') sb.append("\\\\\\"");
            else if (c == '\\\\') sb.append("\\\\\\\\");
            else if (c == '\\n') sb.append("\\\\n");
            else if (c == '\\r') sb.append("\\\\r");
            else if (c == '\\t') sb.append("\\\\t");
            else sb.append(c);
        }
        return sb.append('"').toString();
    }
    static String arrToJson(int[] a) { if (a==null) return "null"; StringBuilder sb=new StringBuilder("["); for(int i=0;i<a.length;i++){if(i>0)sb.append(',');sb.append(a[i]);} return sb.append(']').toString(); }
    static String arrToJson(long[] a) { if (a==null) return "null"; StringBuilder sb=new StringBuilder("["); for(int i=0;i<a.length;i++){if(i>0)sb.append(',');sb.append(a[i]);} return sb.append(']').toString(); }
    static String arrToJson(double[] a) { if (a==null) return "null"; StringBuilder sb=new StringBuilder("["); for(int i=0;i<a.length;i++){if(i>0)sb.append(',');sb.append(a[i]);} return sb.append(']').toString(); }
    static String arrToJson(String[] a) { if (a==null) return "null"; StringBuilder sb=new StringBuilder("["); for(int i=0;i<a.length;i++){if(i>0)sb.append(',');sb.append(jsonStr(a[i]));} return sb.append(']').toString(); }
    static String arr2DToJson(int[][] a) { if (a==null) return "null"; StringBuilder sb=new StringBuilder("["); for(int i=0;i<a.length;i++){if(i>0)sb.append(',');sb.append(arrToJson(a[i]));} return sb.append(']').toString(); }
    static String arr2DToJson(String[][] a) { if (a==null) return "null"; StringBuilder sb=new StringBuilder("["); for(int i=0;i<a.length;i++){if(i>0)sb.append(',');sb.append(arrToJson(a[i]));} return sb.append(']').toString(); }

    public static void main(String[] args) throws Exception {
        String raw = new String(Files.readAllBytes(Paths.get(${JSON.stringify(workDir + '/cases.json')})), StandardCharsets.UTF_8);
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> cases = (List<Map<String, Object>>) new JP(raw).parse();
        PrintStream origOut = System.out;
        Solution sol = new Solution();
        StringBuilder outJson = new StringBuilder("[");
        for (int idx = 0; idx < cases.size(); idx++) {
            Map<String, Object> c = cases.get(idx);
            List<?> paramsList = (List<?>) c.get("params");
${paramDecls}
            ByteArrayOutputStream baos = new ByteArrayOutputStream();
            System.setOut(new PrintStream(baos, true, "UTF-8"));
            long t0 = System.nanoTime();
            String errType = null, errMsg = null, resJson = "null";
            try {
                ${retJava} res = sol.${sig.functionName}(${callArgs});
                resJson = ${javaSerialize(sig.returnType, 'res')};
            } catch (OutOfMemoryError oom) {
                errType = "MLE"; errMsg = "Memory Limit Exceeded";
            } catch (Throwable t) {
                errType = "RE";
                StringWriter sw = new StringWriter();
                t.printStackTrace(new PrintWriter(sw));
                errMsg = sw.toString();
            } finally {
                System.setOut(origOut);
            }
            long dtMs = Math.max(0L, (System.nanoTime() - t0) / 1_000_000L);
            long memKb = (Runtime.getRuntime().totalMemory() - Runtime.getRuntime().freeMemory()) / 1024L;
            long limitMs = c.get("timeLimitMs") != null ? ((Number) c.get("timeLimitMs")).longValue() : 2000L;
            if (errType == null && dtMs > limitMs) {
                errType = "TLE"; errMsg = "Time Limit Exceeded (" + dtMs + " ms > " + limitMs + " ms)";
            }
            if (idx > 0) outJson.append(',');
            outJson.append("{\\"index\\":").append(idx)
                   .append(",\\"ok\\":").append(errType == null)
                   .append(",\\"errType\\":").append(jsonStr(errType))
                   .append(",\\"errMsg\\":").append(jsonStr(errMsg))
                   .append(",\\"resultJson\\":").append(errType == null ? jsonStr(resJson) : "null")
                   .append(",\\"stdout\\":").append(jsonStr(baos.toString("UTF-8")))
                   .append(",\\"runtimeMs\\":").append(dtMs)
                   .append(",\\"memoryKb\\":").append(memKb).append('}');
            if (errType != null && Boolean.TRUE.equals(c.get("stopOnFail"))) break;
        }
        outJson.append(']');
        origOut.println("${delimiter}");
        origOut.println(outJson.toString());
        origOut.println("${delimiter}");
    }
}
`;
}

function generateCppDriver(sig, delimiter) {
  const cppConvert = (type, expr) => {
    switch (type) {
      case 'int': return `(int)(${expr}).num`;
      case 'long': return `(long long)(${expr}).num`;
      case 'double': return `(${expr}).num`;
      case 'bool': return `(${expr}).b`;
      case 'string': return `(${expr}).s`;
      case 'char': return `(${expr}).s.empty() ? ' ' : (${expr}).s[0]`;
      case 'int[]': return `toIntVec(${expr})`;
      case 'long[]': return `toLongVec(${expr})`;
      case 'double[]': return `toDoubleVec(${expr})`;
      case 'string[]': return `toStrVec(${expr})`;
      case 'int[][]': return `toInt2D(${expr})`;
      case 'string[][]': return `toStr2D(${expr})`;
      default: return `(${expr})`;
    }
  };

  const cppSerialize = (type, v) => {
    switch (type) {
      case 'int':
      case 'long': return `std::to_string(${v})`;
      case 'double': return `doubleToJson(${v})`;
      case 'bool': return `(${v} ? "true" : "false")`;
      case 'string': return `jsonStr(${v})`;
      case 'char': return `jsonStr(std::string(1, ${v}))`;
      case 'int[]':
      case 'long[]':
      case 'double[]':
      case 'string[]': return `vecToJson(${v})`;
      case 'int[][]':
      case 'string[][]': return `vec2DToJson(${v})`;
      default: return `""`;
    }
  };

  const paramDecls = sig.params
    .map((p, i) => `        auto a${i} = ${cppConvert(p.type, `c["params"][${i}]`)};`)
    .join('\n');
  const callArgs = sig.params.map((_, i) => `a${i}`).join(', ');

  return `#include <iostream>
#include <fstream>
#include <sstream>
#include <string>
#include <vector>
#include <map>
#include <chrono>
#include <unistd.h>
#include <fcntl.h>
#include <sys/resource.h>
using namespace std;

#line 1 "solution.cpp"
#include "solution.cpp"

struct JV {
    int type = 0; // 0:null,1:bool,2:num,3:str,4:arr,5:obj
    bool b = false;
    double num = 0;
    string s;
    vector<JV> arr;
    map<string, JV> obj;
    const JV& operator[](const string& k) const { static JV empty; auto it = obj.find(k); return it == obj.end() ? empty : it->second; }
    const JV& operator[](size_t i) const { static JV empty; return i < arr.size() ? arr[i] : empty; }
};

struct JP {
    const string& s; size_t i = 0;
    void ws() { while (i < s.size() && isspace((unsigned char)s[i])) i++; }
    JV parse() {
        ws();
        if (i >= s.size()) return {};
        char c = s[i];
        if (c == '{') return obj();
        if (c == '[') return arr();
        if (c == '"') { JV v; v.type = 3; v.s = str(); return v; }
        if (c == 't') { i += 4; JV v; v.type = 1; v.b = true; return v; }
        if (c == 'f') { i += 5; JV v; v.type = 1; v.b = false; return v; }
        if (c == 'n') { i += 4; return {}; }
        size_t start = i;
        while (i < s.size() && (isdigit((unsigned char)s[i]) || s[i]=='.' || s[i]=='-' || s[i]=='+' || s[i]=='e' || s[i]=='E')) i++;
        JV v; v.type = 2; v.num = stod(s.substr(start, i - start)); return v;
    }
    string str() {
        i++; string out;
        while (i < s.size()) {
            char c = s[i++];
            if (c == '"') break;
            if (c == '\\\\' && i < s.size()) {
                char e = s[i++];
                if (e == 'n') out.push_back('\\n');
                else if (e == 'r') out.push_back('\\r');
                else if (e == 't') out.push_back('\\t');
                else out.push_back(e);
            } else out.push_back(c);
        }
        return out;
    }
    JV arr() {
        JV v; v.type = 4; i++; ws();
        if (i < s.size() && s[i] == ']') { i++; return v; }
        while (i < s.size()) {
            v.arr.push_back(parse()); ws();
            if (i < s.size() && s[i] == ',') { i++; continue; }
            if (i < s.size() && s[i] == ']') { i++; break; }
            break;
        }
        return v;
    }
    JV obj() {
        JV v; v.type = 5; i++; ws();
        if (i < s.size() && s[i] == '}') { i++; return v; }
        while (i < s.size()) {
            ws(); string k = str(); ws(); i++;
            v.obj[k] = parse(); ws();
            if (i < s.size() && s[i] == ',') { i++; continue; }
            if (i < s.size() && s[i] == '}') { i++; break; }
            break;
        }
        return v;
    }
};

static vector<int> toIntVec(const JV& v) { vector<int> r; for (auto& x : v.arr) r.push_back((int)x.num); return r; }
static vector<long long> toLongVec(const JV& v) { vector<long long> r; for (auto& x : v.arr) r.push_back((long long)x.num); return r; }
static vector<double> toDoubleVec(const JV& v) { vector<double> r; for (auto& x : v.arr) r.push_back(x.num); return r; }
static vector<string> toStrVec(const JV& v) { vector<string> r; for (auto& x : v.arr) r.push_back(x.s); return r; }
static vector<vector<int>> toInt2D(const JV& v) { vector<vector<int>> r; for (auto& x : v.arr) r.push_back(toIntVec(x)); return r; }
static vector<vector<string>> toStr2D(const JV& v) { vector<vector<string>> r; for (auto& x : v.arr) r.push_back(toStrVec(x)); return r; }

static string jsonStr(const string& s) {
    string o = "\\"";
    for (char c : s) {
        if (c == '"') o += "\\\\\\"";
        else if (c == '\\\\') o += "\\\\\\\\";
        else if (c == '\\n') o += "\\\\n";
        else if (c == '\\r') o += "\\\\r";
        else if (c == '\\t') o += "\\\\t";
        else o.push_back(c);
    }
    return o + "\\"";
}
static string doubleToJson(double d) { ostringstream ss; ss << d; return ss.str(); }
static string vecToJson(const vector<int>& a) { string s="["; for(size_t i=0;i<a.size();i++){if(i)s+=',';s+=to_string(a[i]);} return s+"]"; }
static string vecToJson(const vector<long long>& a) { string s="["; for(size_t i=0;i<a.size();i++){if(i)s+=',';s+=to_string(a[i]);} return s+"]"; }
static string vecToJson(const vector<double>& a) { string s="["; for(size_t i=0;i<a.size();i++){if(i)s+=',';s+=doubleToJson(a[i]);} return s+"]"; }
static string vecToJson(const vector<string>& a) { string s="["; for(size_t i=0;i<a.size();i++){if(i)s+=',';s+=jsonStr(a[i]);} return s+"]"; }
template<typename T> static string vec2DToJson(const vector<vector<T>>& a) { string s="["; for(size_t i=0;i<a.size();i++){if(i)s+=',';s+=vecToJson(a[i]);} return s+"]"; }

int main() {
    ifstream f("/workspace/cases.json");
    stringstream buf; buf << f.rdbuf();
    string raw = buf.str();
    JV cases = JP{raw}.parse();
    Solution sol;
    string outJson = "[";
    for (size_t idx = 0; idx < cases.arr.size(); idx++) {
        const JV& c = cases.arr[idx];
${paramDecls}
        int savedFd = dup(1);
        int tmpFd = open("/tmp/tx_out.txt", O_CREAT | O_WRONLY | O_TRUNC, 0644);
        dup2(tmpFd, 1); close(tmpFd);
        auto t0 = chrono::steady_clock::now();
        string errType, errMsg, resJson;
        try {
            auto res = sol.${sig.functionName}(${callArgs});
            resJson = ${cppSerialize(sig.returnType, 'res')};
        } catch (const bad_alloc&) {
            errType = "MLE"; errMsg = "Memory Limit Exceeded";
        } catch (const exception& e) {
            errType = "RE"; errMsg = e.what();
        } catch (...) {
            errType = "RE"; errMsg = "Runtime Exception";
        }
        cout.flush(); fflush(stdout);
        dup2(savedFd, 1); close(savedFd);
        long dtMs = chrono::duration_cast<chrono::milliseconds>(chrono::steady_clock::now() - t0).count();
        struct rusage ru; getrusage(RUSAGE_SELF, &ru);
        long memKb = ru.ru_maxrss;
        long limitMs = c["timeLimitMs"].type == 2 ? (long)c["timeLimitMs"].num : 2000;
        if (errType.empty() && dtMs > limitMs) {
            errType = "TLE"; errMsg = "Time Limit Exceeded";
        }
        ifstream sf("/tmp/tx_out.txt"); stringstream sbuf; sbuf << sf.rdbuf();
        if (idx > 0) outJson += ',';
        outJson += "{\\"index\\":" + to_string(idx)
                 + ",\\"ok\\":" + (errType.empty() ? "true" : "false")
                 + ",\\"errType\\":" + (errType.empty() ? "null" : jsonStr(errType))
                 + ",\\"errMsg\\":" + (errMsg.empty() ? "null" : jsonStr(errMsg))
                 + ",\\"resultJson\\":" + (errType.empty() ? jsonStr(resJson) : "null")
                 + ",\\"stdout\\":" + jsonStr(sbuf.str())
                 + ",\\"runtimeMs\\":" + to_string(dtMs)
                 + ",\\"memoryKb\\":" + to_string(memKb) + "}";
        if (!errType.empty() && c["stopOnFail"].b) break;
    }
    outJson += "]";
    cout << "${delimiter}\\n" << outJson << "\\n${delimiter}\\n";
    return 0;
}
`;
}

function generateCDriver(sig, delimiter) {
  // Forward declare the C function using LeetCode C signature conventions
  const retMeta = TYPE_MAP[sig.returnType];
  const cParams = [];
  sig.params.forEach((p) => {
    const meta = TYPE_MAP[p.type];
    cParams.push(`${meta.c} ${p.name}`);
    if (meta.cArrayDim === 1) cParams.push(`int ${p.name}Size`);
    else if (meta.cArrayDim === 2) {
      cParams.push(`int ${p.name}Size`);
      cParams.push(`int* ${p.name}ColSize`);
    }
  });
  if (retMeta.cArrayDim === 1) cParams.push('int* returnSize');
  else if (retMeta.cArrayDim === 2) {
    cParams.push('int* returnSize');
    cParams.push('int** returnColumnSizes');
  }
  const forwardDecl = `${retMeta.c} ${sig.functionName}(${cParams.join(', ')});`;

  const paramSetupLines = [];
  const callArgs = [];
  sig.params.forEach((p, idx) => {
    const pExpr = `case_params[${idx}]`;
    if (p.type === 'int') {
      paramSetupLines.push(`        int a${idx} = (int)jv_num(${pExpr});`);
      callArgs.push(`a${idx}`);
    } else if (p.type === 'long') {
      paramSetupLines.push(`        long long a${idx} = (long long)jv_num(${pExpr});`);
      callArgs.push(`a${idx}`);
    } else if (p.type === 'double') {
      paramSetupLines.push(`        double a${idx} = jv_num(${pExpr});`);
      callArgs.push(`a${idx}`);
    } else if (p.type === 'bool') {
      paramSetupLines.push(`        bool a${idx} = jv_bool(${pExpr});`);
      callArgs.push(`a${idx}`);
    } else if (p.type === 'string') {
      paramSetupLines.push(`        char* a${idx} = jv_str(${pExpr});`);
      callArgs.push(`a${idx}`);
    } else if (p.type === 'char') {
      paramSetupLines.push(`        char a${idx} = jv_str(${pExpr})[0];`);
      callArgs.push(`a${idx}`);
    } else if (p.type === 'int[]') {
      paramSetupLines.push(`        int a${idx}Size = 0; int* a${idx} = jv_int_arr(${pExpr}, &a${idx}Size);`);
      callArgs.push(`a${idx}`, `a${idx}Size`);
    } else if (p.type === 'long[]') {
      paramSetupLines.push(`        int a${idx}Size = 0; long long* a${idx} = jv_long_arr(${pExpr}, &a${idx}Size);`);
      callArgs.push(`a${idx}`, `a${idx}Size`);
    } else if (p.type === 'double[]') {
      paramSetupLines.push(`        int a${idx}Size = 0; double* a${idx} = jv_double_arr(${pExpr}, &a${idx}Size);`);
      callArgs.push(`a${idx}`, `a${idx}Size`);
    } else if (p.type === 'string[]') {
      paramSetupLines.push(`        int a${idx}Size = 0; char** a${idx} = jv_str_arr(${pExpr}, &a${idx}Size);`);
      callArgs.push(`a${idx}`, `a${idx}Size`);
    } else if (p.type === 'int[][]') {
      paramSetupLines.push(`        int a${idx}Size = 0; int* a${idx}Col = NULL; int** a${idx} = jv_int_2d(${pExpr}, &a${idx}Size, &a${idx}Col);`);
      callArgs.push(`a${idx}`, `a${idx}Size`, `a${idx}Col`);
    } else if (p.type === 'string[][]') {
      paramSetupLines.push(`        int a${idx}Size = 0; int* a${idx}Col = NULL; char*** a${idx} = jv_str_2d(${pExpr}, &a${idx}Size, &a${idx}Col);`);
      callArgs.push(`a${idx}`, `a${idx}Size`, `a${idx}Col`);
    }
  });

  if (retMeta.cArrayDim === 1) {
    paramSetupLines.push('        int retSize = 0;');
    callArgs.push('&retSize');
  } else if (retMeta.cArrayDim === 2) {
    paramSetupLines.push('        int retSize = 0; int* retColSizes = NULL;');
    callArgs.push('&retSize', '&retColSizes');
  }

  let serSnippet = '';
  switch (sig.returnType) {
    case 'int': serSnippet = `snprintf(resBuf, sizeof(resBuf), "%d", res);`; break;
    case 'long': serSnippet = `snprintf(resBuf, sizeof(resBuf), "%lld", res);`; break;
    case 'double': serSnippet = `snprintf(resBuf, sizeof(resBuf), "%g", res);`; break;
    case 'bool': serSnippet = `snprintf(resBuf, sizeof(resBuf), "%s", res ? "true" : "false");`; break;
    case 'string': serSnippet = `write_json_str(resFp, res);`; break;
    case 'char': serSnippet = `char tmp[2] = {res, 0}; write_json_str(resFp, tmp);`; break;
    case 'int[]': serSnippet = `write_int_arr(resFp, res, retSize);`; break;
    case 'long[]': serSnippet = `write_long_arr(resFp, res, retSize);`; break;
    case 'double[]': serSnippet = `write_double_arr(resFp, res, retSize);`; break;
    case 'string[]': serSnippet = `write_str_arr(resFp, res, retSize);`; break;
    case 'int[][]': serSnippet = `write_int_2d(resFp, res, retSize, retColSizes);`; break;
    case 'string[][]': serSnippet = `write_str_2d(resFp, res, retSize, retColSizes);`; break;
  }

  return `#include <stdio.h>
#include <stdlib.h>
#include <stdbool.h>
#include <string.h>
#include <ctype.h>
#include <time.h>
#include <unistd.h>
#include <fcntl.h>
#include <sys/resource.h>

${forwardDecl}

typedef struct JV {
    int type; /* 0:null 1:bool 2:num 3:str 4:arr 5:obj */
    bool b;
    double num;
    char* s;
    struct JV* items;
    char** keys;
    int len;
} JV;

static const char* jp_p;
static void jp_ws(void) { while (*jp_p && isspace((unsigned char)*jp_p)) jp_p++; }
static JV jp_parse(void);
static char* jp_str(void) {
    jp_p++;
    size_t cap = 64, len = 0; char* out = malloc(cap);
    while (*jp_p && *jp_p != '"') {
        char c = *jp_p++;
        if (c == '\\\\' && *jp_p) {
            char e = *jp_p++;
            if (e == 'n') c = '\\n'; else if (e == 'r') c = '\\r'; else if (e == 't') c = '\\t'; else c = e;
        }
        if (len + 2 >= cap) { cap *= 2; out = realloc(out, cap); }
        out[len++] = c;
    }
    if (*jp_p == '"') jp_p++;
    out[len] = '\\0';
    return out;
}
static JV jp_parse(void) {
    jp_ws();
    JV v = {0};
    char c = *jp_p;
    if (!c) return v;
    if (c == '"') { v.type = 3; v.s = jp_str(); return v; }
    if (c == 't') { jp_p += 4; v.type = 1; v.b = true; return v; }
    if (c == 'f') { jp_p += 5; v.type = 1; v.b = false; return v; }
    if (c == 'n') { jp_p += 4; return v; }
    if (c == '[') {
        v.type = 4; jp_p++; jp_ws();
        int cap = 8; v.items = malloc(sizeof(JV) * cap);
        if (*jp_p == ']') { jp_p++; return v; }
        while (*jp_p) {
            if (v.len >= cap) { cap *= 2; v.items = realloc(v.items, sizeof(JV) * cap); }
            v.items[v.len++] = jp_parse(); jp_ws();
            if (*jp_p == ',') { jp_p++; continue; }
            if (*jp_p == ']') { jp_p++; break; }
            break;
        }
        return v;
    }
    if (c == '{') {
        v.type = 5; jp_p++; jp_ws();
        int cap = 8; v.items = malloc(sizeof(JV) * cap); v.keys = malloc(sizeof(char*) * cap);
        if (*jp_p == '}') { jp_p++; return v; }
        while (*jp_p) {
            jp_ws();
            if (v.len >= cap) { cap *= 2; v.items = realloc(v.items, sizeof(JV) * cap); v.keys = realloc(v.keys, sizeof(char*) * cap); }
            v.keys[v.len] = jp_str(); jp_ws(); if (*jp_p == ':') jp_p++;
            v.items[v.len] = jp_parse(); v.len++; jp_ws();
            if (*jp_p == ',') { jp_p++; continue; }
            if (*jp_p == '}') { jp_p++; break; }
            break;
        }
        return v;
    }
    char* endp = NULL;
    v.type = 2; v.num = strtod(jp_p, &endp); jp_p = endp;
    return v;
}
static JV jv_get(JV obj, const char* key) {
    for (int i = 0; i < obj.len; i++) if (strcmp(obj.keys[i], key) == 0) return obj.items[i];
    JV z = {0}; return z;
}
static double jv_num(JV v) { return v.num; }
static bool jv_bool(JV v) { return v.b; }
static char* jv_str(JV v) { return v.s ? v.s : ""; }
static int* jv_int_arr(JV v, int* sz) { *sz = v.len; int* a = malloc(sizeof(int) * (v.len ? v.len : 1)); for (int i=0;i<v.len;i++) a[i]=(int)v.items[i].num; return a; }
static long long* jv_long_arr(JV v, int* sz) { *sz = v.len; long long* a = malloc(sizeof(long long) * (v.len ? v.len : 1)); for (int i=0;i<v.len;i++) a[i]=(long long)v.items[i].num; return a; }
static double* jv_double_arr(JV v, int* sz) { *sz = v.len; double* a = malloc(sizeof(double) * (v.len ? v.len : 1)); for (int i=0;i<v.len;i++) a[i]=v.items[i].num; return a; }
static char** jv_str_arr(JV v, int* sz) { *sz = v.len; char** a = malloc(sizeof(char*) * (v.len ? v.len : 1)); for (int i=0;i<v.len;i++) a[i]=jv_str(v.items[i]); return a; }
static int** jv_int_2d(JV v, int* sz, int** cols) { *sz = v.len; *cols = malloc(sizeof(int)*(v.len?v.len:1)); int** a = malloc(sizeof(int*)*(v.len?v.len:1)); for(int i=0;i<v.len;i++) a[i]=jv_int_arr(v.items[i], &(*cols)[i]); return a; }
static char*** jv_str_2d(JV v, int* sz, int** cols) { *sz = v.len; *cols = malloc(sizeof(int)*(v.len?v.len:1)); char*** a = malloc(sizeof(char**)*(v.len?v.len:1)); for(int i=0;i<v.len;i++) a[i]=jv_str_arr(v.items[i], &(*cols)[i]); return a; }

static void write_json_str(FILE* fp, const char* s) {
    if (!s) { fputs("null", fp); return; }
    fputc('"', fp);
    for (const char* p = s; *p; p++) {
        if (*p == '"') fputs("\\\\\\"", fp);
        else if (*p == '\\\\') fputs("\\\\\\\\", fp);
        else if (*p == '\\n') fputs("\\\\n", fp);
        else if (*p == '\\r') fputs("\\\\r", fp);
        else if (*p == '\\t') fputs("\\\\t", fp);
        else fputc(*p, fp);
    }
    fputc('"', fp);
}
static void write_int_arr(FILE* fp, int* a, int n) { if(!a&&n){fputs("null",fp);return;} fputc('[',fp); for(int i=0;i<n;i++){if(i)fputc(',',fp);fprintf(fp,"%d",a[i]);} fputc(']',fp); }
static void write_long_arr(FILE* fp, long long* a, int n) { if(!a&&n){fputs("null",fp);return;} fputc('[',fp); for(int i=0;i<n;i++){if(i)fputc(',',fp);fprintf(fp,"%lld",a[i]);} fputc(']',fp); }
static void write_double_arr(FILE* fp, double* a, int n) { if(!a&&n){fputs("null",fp);return;} fputc('[',fp); for(int i=0;i<n;i++){if(i)fputc(',',fp);fprintf(fp,"%g",a[i]);} fputc(']',fp); }
static void write_str_arr(FILE* fp, char** a, int n) { if(!a&&n){fputs("null",fp);return;} fputc('[',fp); for(int i=0;i<n;i++){if(i)fputc(',',fp);write_json_str(fp,a[i]);} fputc(']',fp); }
static void write_int_2d(FILE* fp, int** a, int n, int* c) { if(!a&&n){fputs("null",fp);return;} fputc('[',fp); for(int i=0;i<n;i++){if(i)fputc(',',fp);write_int_arr(fp,a[i],c?c[i]:0);} fputc(']',fp); }
static void write_str_2d(FILE* fp, char*** a, int n, int* c) { if(!a&&n){fputs("null",fp);return;} fputc('[',fp); for(int i=0;i<n;i++){if(i)fputc(',',fp);write_str_arr(fp,a[i],c?c[i]:0);} fputc(']',fp); }

int main(void) {
    FILE* cf = fopen("/workspace/cases.json", "rb");
    fseek(cf, 0, SEEK_END); long fsz = ftell(cf); fseek(cf, 0, SEEK_SET);
    char* raw = malloc(fsz + 1); fread(raw, 1, fsz, cf); raw[fsz] = '\\0'; fclose(cf);
    jp_p = raw; JV cases = jp_parse();

    printf("${delimiter}\\n[");
    fflush(stdout);
    for (int idx = 0; idx < cases.len; idx++) {
        JV c = cases.items[idx];
        JV* case_params = jv_get(c, "params").items;
${paramSetupLines.join('\n')}
        int savedFd = dup(1);
        int tmpFd = open("/tmp/tx_out.txt", O_CREAT | O_WRONLY | O_TRUNC, 0644);
        dup2(tmpFd, 1); close(tmpFd);
        struct timespec t0, t1; clock_gettime(CLOCK_MONOTONIC, &t0);
        ${retMeta.c} res = ${sig.functionName}(${callArgs.join(', ')});
        clock_gettime(CLOCK_MONOTONIC, &t1);
        fflush(stdout);
        dup2(savedFd, 1); close(savedFd);

        long dtMs = (t1.tv_sec - t0.tv_sec) * 1000L + (t1.tv_nsec - t0.tv_nsec) / 1000000L;
        if (dtMs < 0) dtMs = 0;
        struct rusage ru; getrusage(RUSAGE_SELF, &ru);
        long memKb = ru.ru_maxrss;
        long limitMs = (long)jv_num(jv_get(c, "timeLimitMs"));
        if (limitMs <= 0) limitMs = 2000;
        bool tle = dtMs > limitMs;

        FILE* resFp = fopen("/tmp/tx_res.txt", "wb");
        char resBuf[128] = {0};
        ${serSnippet}
        if (resBuf[0]) fputs(resBuf, resFp);
        fclose(resFp);

        FILE* rf = fopen("/tmp/tx_res.txt", "rb");
        fseek(rf, 0, SEEK_END); long rsz = ftell(rf); fseek(rf, 0, SEEK_SET);
        char* rstr = malloc(rsz + 1); fread(rstr, 1, rsz, rf); rstr[rsz] = '\\0'; fclose(rf);

        FILE* sf = fopen("/tmp/tx_out.txt", "rb");
        fseek(sf, 0, SEEK_END); long ssz = ftell(sf); fseek(sf, 0, SEEK_SET);
        char* sstr = malloc(ssz + 1); fread(sstr, 1, ssz, sf); sstr[ssz] = '\\0'; fclose(sf);

        if (idx > 0) putchar(',');
        printf("{\\"index\\":%d,\\"ok\\":%s,\\"errType\\":%s,\\"errMsg\\":%s,\\"resultJson\\":",
            idx, tle ? "false" : "true",
            tle ? "\\"TLE\\"" : "null",
            tle ? "\\"Time Limit Exceeded\\"" : "null");
        if (tle) fputs("null", stdout); else write_json_str(stdout, rstr);
        fputs(",\\"stdout\\":", stdout); write_json_str(stdout, sstr);
        printf(",\\"runtimeMs\\":%ld,\\"memoryKb\\":%ld}", dtMs, memKb);
        free(rstr); free(sstr);
        fflush(stdout);
        if (tle && jv_bool(jv_get(c, "stopOnFail"))) break;
    }
    printf("]\\n${delimiter}\\n");
    return 0;
}
`;
}

/* ───────────────────────── Value Comparison ───────────────────────── */

function parseJsonStrict(val) {
  if (val === null || val === undefined) return { ok: false, val: null };
  if (typeof val !== 'string') return { ok: true, val };
  const s = val.trim();
  if (!s) return { ok: false, val: null };
  try {
    return { ok: true, val: JSON.parse(s) };
  } catch {
    return { ok: false, val: s };
  }
}

export function compareLeetCodeValues(actualJsonStr, expectedRaw, returnType, { anyOrder = false, floatTolerance = 1e-6 } = {}) {
  const act = parseJsonStrict(actualJsonStr);
  const exp = parseJsonStrict(expectedRaw);
  if (!act.ok || !exp.ok) {
    return String(actualJsonStr ?? '').trim() === String(expectedRaw ?? '').trim();
  }
  const a = act.val;
  const e = exp.val;

  if (returnType === 'double') {
    return typeof a === 'number' && typeof e === 'number' && Math.abs(a - e) <= floatTolerance;
  }
  if (returnType === 'double[]') {
    if (!Array.isArray(a) || !Array.isArray(e) || a.length !== e.length) return false;
    const aa = anyOrder ? [...a].sort((x, y) => x - y) : a;
    const ee = anyOrder ? [...e].sort((x, y) => x - y) : e;
    return aa.every((v, i) => typeof v === 'number' && typeof ee[i] === 'number' && Math.abs(v - ee[i]) <= floatTolerance);
  }
  if (anyOrder && Array.isArray(a) && Array.isArray(e)) {
    if (a.length !== e.length) return false;
    const norm = (arr) => arr.map((x) => JSON.stringify(x)).sort();
    const na = norm(a);
    const ne = norm(e);
    return na.every((v, i) => v === ne[i]);
  }
  return JSON.stringify(a) === JSON.stringify(e);
}

/* ───────────────────────── Single-Container Execution ───────────────────────── */

export async function runLeetCodeCasesInSandbox({
  language,
  code,
  functionSignature,
  cases = [], // [{ input, params, expectedOutput, isHidden, isSecret }]
  anyOrder = false,
  floatTolerance = 1e-6,
  timeLimitMs = 2000,
  memoryLimitMb = 256,
  stopOnFail = false,
}) {
  const langKey = getCanonicalLanguage(language);
  if (!code || !String(code).trim()) {
    return {
      verdict: 'Compile Error',
      allPassed: false,
      compileError: true,
      formattedError: 'Line 1: error: Code cannot be empty.',
      results: [],
      passedCount: 0,
      totalCount: cases.length,
    };
  }
  const sig = normalizeSignature(functionSignature);
  const delimiter = `__TX_RES_${crypto.randomBytes(8).toString('hex')}__`;
  const runId = crypto.randomBytes(6).toString('hex');
  const containerName = `trainx-lc-${runId}`;
  const hostDir = await fs.mkdtemp(path.join(os.tmpdir(), 'trainx-lc-'));

  try {
    await fs.chmod(hostDir, 0o777);

    // Prepare ordered parameter arrays for cases.json
    const driverCases = cases.map((tc) => {
      let parsedObj = tc.params;
      if (!parsedObj && tc.input) {
        try {
          parsedObj = typeof tc.input === 'string' ? JSON.parse(tc.input) : tc.input;
        } catch {
          parsedObj = {};
        }
      }
      const orderedParams = sig.params.map((p, pIdx) => {
        if (Array.isArray(parsedObj)) return parsedObj[pIdx];
        if (parsedObj && typeof parsedObj === 'object') return parsedObj[p.name];
        return null;
      });
      return {
        params: orderedParams,
        timeLimitMs: Number(timeLimitMs) || 2000,
        stopOnFail: Boolean(stopOnFail),
      };
    });

    await fs.writeFile(path.join(hostDir, 'cases.json'), JSON.stringify(driverCases), 'utf8');
    const studentCodePrepared = prepareStudentFile(langKey, code);
    const useDocker = await isDockerAvailable();
    if (!useDocker && process.env.NODE_ENV === 'production' && process.env.ALLOW_UNSAFE_HOST_SANDBOX !== 'true') {
      throw Object.assign(new Error('Code execution sandbox is unavailable.'), { statusCode: 503 });
    }
    const workDir = useDocker ? '/workspace' : hostDir.split(path.sep).join('/');

    let shellCmd = '';
    let localSteps = [];
    if (langKey === 'java') {
      await fs.writeFile(path.join(hostDir, 'Solution.java'), studentCodePrepared, 'utf8');
      await fs.writeFile(path.join(hostDir, 'Main.java'), generateJavaDriver(sig, delimiter, workDir), 'utf8');
      shellCmd = 'javac -encoding UTF-8 -d /tmp /workspace/Solution.java /workspace/Main.java && exec java -Dfile.encoding=UTF-8 -cp /tmp Main';
      localSteps = [
        { cmd: 'javac', args: ['-encoding', 'UTF-8', '-d', hostDir, path.join(hostDir, 'Solution.java'), path.join(hostDir, 'Main.java')] },
        { cmd: 'java', args: ['-Dfile.encoding=UTF-8', '-cp', hostDir, 'Main'] },
      ];
    } else if (langKey === 'python') {
      await fs.writeFile(path.join(hostDir, 'solution.py'), studentCodePrepared, 'utf8');
      await fs.writeFile(path.join(hostDir, 'driver.py'), generatePythonDriver(sig, delimiter, workDir), 'utf8');
      shellCmd = 'exec python3 -B /workspace/driver.py';
      localSteps = [{ cmd: process.platform === 'win32' ? 'python' : 'python3', args: ['-B', path.join(hostDir, 'driver.py')] }];
    } else if (langKey === 'javascript' || langKey === 'node') {
      await fs.writeFile(path.join(hostDir, 'solution.js'), studentCodePrepared, 'utf8');
      await fs.writeFile(path.join(hostDir, 'driver.js'), generateJsDriver(sig, delimiter, workDir), 'utf8');
      shellCmd = 'exec node /workspace/driver.js';
      localSteps = [{ cmd: 'node', args: [path.join(hostDir, 'driver.js')] }];
    } else if (langKey === 'cpp') {
      await fs.writeFile(path.join(hostDir, 'solution.cpp'), studentCodePrepared, 'utf8');
      await fs.writeFile(path.join(hostDir, 'preinclude.hpp'), '#include <bits/stdc++.h>\nusing namespace std;\n', 'utf8');
      await fs.writeFile(path.join(hostDir, 'driver.cpp'), generateCppDriver(sig, delimiter), 'utf8');
      shellCmd = 'g++ -O2 -std=c++20 -include /workspace/preinclude.hpp -I/workspace /workspace/driver.cpp -o /tmp/main && exec /tmp/main';
      localSteps = [
        { cmd: 'g++', args: ['-O2', '-std=c++20', '-include', path.join(hostDir, 'preinclude.hpp'), `-I${hostDir}`, path.join(hostDir, 'driver.cpp'), '-o', path.join(hostDir, 'main')] },
        { cmd: path.join(hostDir, 'main'), args: [] },
      ];
    } else if (langKey === 'c') {
      await fs.writeFile(path.join(hostDir, 'solution.c'), studentCodePrepared, 'utf8');
      await fs.writeFile(path.join(hostDir, 'preinclude.h'), '#include <stdio.h>\n#include <stdlib.h>\n#include <stdbool.h>\n#include <string.h>\n', 'utf8');
      await fs.writeFile(path.join(hostDir, 'driver.c'), generateCDriver(sig, delimiter), 'utf8');
      shellCmd = 'gcc -O2 -include /workspace/preinclude.h /workspace/solution.c /workspace/driver.c -o /tmp/main -lm && exec /tmp/main';
      localSteps = [
        { cmd: 'gcc', args: ['-O2', '-include', path.join(hostDir, 'preinclude.h'), path.join(hostDir, 'solution.c'), path.join(hostDir, 'driver.c'), '-o', path.join(hostDir, 'main'), '-lm'] },
        { cmd: path.join(hostDir, 'main'), args: [] },
      ];
    } else {
      throw Object.assign(new Error(`Unsupported language: ${language}`), { statusCode: 400 });
    }

    const totalTimeoutS = Math.min(
      COMPILER_MAX_TIMEOUT_S,
      Math.max(8, Math.ceil((Math.max(1, cases.length) * (Number(timeLimitMs) || 2000)) / 1000) + 8)
    );
    const memMb = Math.min(512, Math.max(64, Number(memoryLimitMb) || 256));
    const MAX_LC_BUF_BYTES = 1024 * 1024;

    let containerRes;
    if (useDocker) {
      const args = [
        'run', '--rm',
        '--name', containerName,
        '--network', 'none',
        '--cpus', String(COMPILER_CPUS),
        '--memory', `${memMb}m`,
        '--memory-swap', `${memMb}m`,
        '--pids-limit', String(COMPILER_PIDS),
        '--cap-drop', 'ALL',
        '--security-opt', 'no-new-privileges',
        '--read-only',
        '--tmpfs', '/tmp:rw,exec,nosuid,size=64m',
        '-v', `${hostDir.split(path.sep).join('/')}:/workspace:ro`,
        '-w', '/workspace',
        '--entrypoint', '/bin/sh',
        COMPILER_IMAGE,
        '-c', shellCmd,
      ];

      containerRes = await new Promise((resolve, reject) => {
        const startedAt = Date.now();
        let settled = false;
        const child = spawn(getDockerBinary(), args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
        let out = '';
        let err = '';
        child.stdout.on('data', (d) => { if (out.length < MAX_LC_BUF_BYTES) out += d.toString(); });
        child.stderr.on('data', (d) => { if (err.length < MAX_LC_BUF_BYTES) err += d.toString(); });

        const killTimer = setTimeout(() => {
          if (settled) return;
          settled = true;
          execFile(getDockerBinary(), ['rm', '-f', containerName], { timeout: 5000 }, () => {});
          child.kill('SIGKILL');
          resolve({ stdout: out, stderr: err, exitCode: 124, timedOut: true, durationMs: Date.now() - startedAt });
        }, totalTimeoutS * 1000);

        child.on('error', (e) => {
          if (settled) return;
          settled = true;
          clearTimeout(killTimer);
          reject(e);
        });
        child.on('close', (exitCode) => {
          if (settled) return;
          settled = true;
          clearTimeout(killTimer);
          resolve({ stdout: out, stderr: err, exitCode: exitCode ?? 1, timedOut: false, durationMs: Date.now() - startedAt });
        });
      });
    } else {
      // Local host fallback (non-production when Docker daemon is not running)
      containerRes = { stdout: '', stderr: '', exitCode: 0, timedOut: false, durationMs: 0 };
      const startedAt = Date.now();
      for (const step of localSteps) {
        const stepRes = await new Promise((resolve) => {
          let settled = false;
          const child = spawn(step.cmd, step.args, { cwd: hostDir, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
          let out = '';
          let err = '';
          child.stdout.on('data', (d) => { if (out.length < MAX_LC_BUF_BYTES) out += d.toString(); });
          child.stderr.on('data', (d) => { if (err.length < MAX_LC_BUF_BYTES) err += d.toString(); });
          const kt = setTimeout(() => {
            if (settled) return;
            settled = true;
            child.kill('SIGKILL');
            resolve({ stdout: out, stderr: err, exitCode: 124, timedOut: true });
          }, totalTimeoutS * 1000);
          child.on('error', (e) => {
            if (settled) return;
            settled = true;
            clearTimeout(kt);
            resolve({ stdout: out, stderr: e.message, exitCode: 1, timedOut: false });
          });
          child.on('close', (codeExit) => {
            if (settled) return;
            settled = true;
            clearTimeout(kt);
            resolve({ stdout: out, stderr: err, exitCode: codeExit ?? 1, timedOut: false });
          });
        });
        containerRes.stdout += stepRes.stdout;
        containerRes.stderr += stepRes.stderr;
        containerRes.exitCode = stepRes.exitCode;
        containerRes.timedOut = stepRes.timedOut;
        if (stepRes.timedOut || stepRes.exitCode !== 0) break;
      }
      containerRes.durationMs = Date.now() - startedAt;
    }

    if (containerRes.timedOut) {
      return {
        verdict: 'Time Limit Exceeded',
        allPassed: false,
        timedOut: true,
        formattedError: `Time Limit Exceeded (exceeded ${timeLimitMs} ms limit)`,
        results: [],
        passedCount: 0,
        totalCount: cases.length,
      };
    }

    if (containerRes.exitCode === 137) {
      return {
        verdict: 'Memory Limit Exceeded',
        allPassed: false,
        formattedError: `Memory Limit Exceeded (exceeded ${memMb} MB limit)`,
        results: [],
        passedCount: 0,
        totalCount: cases.length,
      };
    }

    // Parse delimited result payload
    const startIdx = containerRes.stdout.indexOf(delimiter);
    const endIdx = startIdx >= 0 ? containerRes.stdout.indexOf(delimiter, startIdx + delimiter.length) : -1;

    if (startIdx < 0 || endIdx < 0) {
      const formatted = formatLeetCodeError(langKey, containerRes.stderr || containerRes.stdout, code);
      const isRuntime = langKey === 'python' || langKey === 'javascript'
        ? !/(SyntaxError|IndentationError)/.test(containerRes.stderr || '')
        : false;
      return {
        verdict: isRuntime ? 'Runtime Error' : 'Compile Error',
        allPassed: false,
        compileError: !isRuntime,
        runtimeError: isRuntime,
        formattedError: formatted || 'Compilation failed.',
        results: [],
        passedCount: 0,
        totalCount: cases.length,
      };
    }

    const payloadJson = containerRes.stdout.slice(startIdx + delimiter.length, endIdx).trim();
    const rawResults = JSON.parse(payloadJson);

    let passedCount = 0;
    let firstFailureVerdict = null;
    let firstFailureError = null;
    let failedCaseIndex = null;
    let maxRuntimeMs = 0;
    let maxMemoryKb = 0;

    const mappedResults = rawResults.map((r, i) => {
      const tc = cases[i] || {};
      maxRuntimeMs = Math.max(maxRuntimeMs, r.runtimeMs || 0);
      maxMemoryKb = Math.max(maxMemoryKb, r.memoryKb || 0);

      if (!r.ok) {
        if (failedCaseIndex === null) {
          failedCaseIndex = i;
          firstFailureVerdict = r.errType === 'TLE' ? 'Time Limit Exceeded' : r.errType === 'MLE' ? 'Memory Limit Exceeded' : 'Runtime Error';
          firstFailureError = r.errType === 'RE' ? formatLeetCodeError(langKey, r.errMsg, code) : r.errMsg;
        }
        return {
          index: i,
          passed: false,
          input: tc.input || JSON.stringify(tc.params || {}),
          actualOutput: '',
          expectedOutput: tc.expectedOutput ?? '',
          stdout: r.stdout || '',
          runtimeMs: r.runtimeMs || 0,
          memoryKb: r.memoryKb || 0,
          isHidden: Boolean(tc.isHidden),
          isSecret: Boolean(tc.isSecret),
          error: r.errMsg,
        };
      }

      const hasExpected = tc.expectedOutput !== null && tc.expectedOutput !== undefined && String(tc.expectedOutput).trim() !== '';
      const passed = hasExpected
        ? compareLeetCodeValues(r.resultJson, tc.expectedOutput, sig.returnType, { anyOrder, floatTolerance })
        : true;
      if (passed) {
        passedCount++;
      } else if (failedCaseIndex === null) {
        failedCaseIndex = i;
        firstFailureVerdict = 'Wrong Answer';
      }

      return {
        index: i,
        passed,
        input: tc.input || JSON.stringify(tc.params || {}),
        actualOutput: r.resultJson ?? '',
        expectedOutput: hasExpected ? String(tc.expectedOutput) : null,
        stdout: r.stdout || '',
        runtimeMs: r.runtimeMs || 0,
        memoryKb: r.memoryKb || 0,
        isHidden: Boolean(tc.isHidden),
        isSecret: Boolean(tc.isSecret),
      };
    });

    const allPassed = !firstFailureVerdict && passedCount === cases.length;
    return {
      verdict: allPassed ? 'Accepted' : (firstFailureVerdict || 'Wrong Answer'),
      allPassed,
      formattedError: firstFailureError || undefined,
      runtimeMs: maxRuntimeMs,
      memoryKb: maxMemoryKb,
      passedCount,
      totalCount: cases.length,
      failedCaseIndex,
      results: mappedResults,
    };
  } finally {
    await fs.rm(hostDir, { recursive: true, force: true }).catch(() => {});
  }
}
