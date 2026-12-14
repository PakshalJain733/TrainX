/**
 * Canonical type system & starter-code generator for LeetCode-style execution.
 * Single backend source of truth (called by /api/v1/code/starter-templates and drivers).
 *
 * Supported types (extensible for ListNode / TreeNode):
 *   int, long, double, bool, string, char,
 *   int[], long[], double[], string[], int[][], string[][]
 */

export const SUPPORTED_TYPES = [
  'int',
  'long',
  'double',
  'bool',
  'string',
  'char',
  'int[]',
  'long[]',
  'double[]',
  'string[]',
  'int[][]',
  'string[][]',
];

export const TYPE_MAP = {
  int: {
    java: 'int',
    python: 'int',
    cpp: 'int',
    c: 'int',
    js: 'number',
    javaDefault: '0',
    cppDefault: '0',
    cDefault: '0',
  },
  long: {
    java: 'long',
    python: 'int',
    cpp: 'long long',
    c: 'long long',
    js: 'number',
    javaDefault: '0L',
    cppDefault: '0LL',
    cDefault: '0LL',
  },
  double: {
    java: 'double',
    python: 'float',
    cpp: 'double',
    c: 'double',
    js: 'number',
    javaDefault: '0.0',
    cppDefault: '0.0',
    cDefault: '0.0',
  },
  bool: {
    java: 'boolean',
    python: 'bool',
    cpp: 'bool',
    c: 'bool',
    js: 'boolean',
    javaDefault: 'false',
    cppDefault: 'false',
    cDefault: 'false',
  },
  string: {
    java: 'String',
    python: 'str',
    cpp: 'string',
    cppParam: 'string',
    c: 'char*',
    js: 'string',
    javaDefault: '""',
    cppDefault: '""',
    cDefault: 'NULL',
  },
  char: {
    java: 'char',
    python: 'str',
    cpp: 'char',
    c: 'char',
    js: 'string',
    javaDefault: "' '",
    cppDefault: "' '",
    cDefault: "' '",
  },
  'int[]': {
    java: 'int[]',
    python: 'List[int]',
    cpp: 'vector<int>',
    cppParam: 'vector<int>&',
    c: 'int*',
    cArrayDim: 1,
    js: 'number[]',
    javaDefault: 'new int[]{}',
    cppDefault: '{}',
    cDefault: 'NULL',
  },
  'long[]': {
    java: 'long[]',
    python: 'List[int]',
    cpp: 'vector<long long>',
    cppParam: 'vector<long long>&',
    c: 'long long*',
    cArrayDim: 1,
    js: 'number[]',
    javaDefault: 'new long[]{}',
    cppDefault: '{}',
    cDefault: 'NULL',
  },
  'double[]': {
    java: 'double[]',
    python: 'List[float]',
    cpp: 'vector<double>',
    cppParam: 'vector<double>&',
    c: 'double*',
    cArrayDim: 1,
    js: 'number[]',
    javaDefault: 'new double[]{}',
    cppDefault: '{}',
    cDefault: 'NULL',
  },
  'string[]': {
    java: 'String[]',
    python: 'List[str]',
    cpp: 'vector<string>',
    cppParam: 'vector<string>&',
    c: 'char**',
    cArrayDim: 1,
    js: 'string[]',
    javaDefault: 'new String[]{}',
    cppDefault: '{}',
    cDefault: 'NULL',
  },
  'int[][]': {
    java: 'int[][]',
    python: 'List[List[int]]',
    cpp: 'vector<vector<int>>',
    cppParam: 'vector<vector<int>>&',
    c: 'int**',
    cArrayDim: 2,
    js: 'number[][]',
    javaDefault: 'new int[][]{}',
    cppDefault: '{}',
    cDefault: 'NULL',
  },
  'string[][]': {
    java: 'String[][]',
    python: 'List[List[str]]',
    cpp: 'vector<vector<string>>',
    cppParam: 'vector<vector<string>>&',
    c: 'char***',
    cArrayDim: 2,
    js: 'string[][]',
    javaDefault: 'new String[][]{}',
    cppDefault: '{}',
    cDefault: 'NULL',
  },
};

export function normalizeSignature(sig = {}) {
  const fnName = String(sig.functionName || sig.function_name || 'solve')
    .replace(/[^a-zA-Z0-9_]/g, '') || 'solve';
  const returnType = TYPE_MAP[sig.returnType] ? sig.returnType : 'int[]';
  const rawParams = Array.isArray(sig.params) ? sig.params : [];
  const params = rawParams
    .filter((p) => p && String(p.name || '').trim())
    .map((p, idx) => ({
      name: String(p.name).replace(/[^a-zA-Z0-9_]/g, '') || `arg${idx}`,
      type: TYPE_MAP[p.type] ? p.type : 'int',
    }));
  return { functionName: fnName, returnType, params };
}

export function generateStarterCode(language, rawSig) {
  const sig = normalizeSignature(rawSig);
  const ret = TYPE_MAP[sig.returnType];

  switch (language) {
    case 'java': {
      const paramStr = sig.params
        .map((p) => `${TYPE_MAP[p.type].java} ${p.name}`)
        .join(', ');
      return [
        'class Solution {',
        `    public ${ret.java} ${sig.functionName}(${paramStr}) {`,
        `        return ${ret.javaDefault};`,
        '    }',
        '}',
      ].join('\n');
    }

    case 'python': {
      const paramStr = sig.params
        .map((p) => `${p.name}: ${TYPE_MAP[p.type].python}`)
        .join(', ');
      const args = paramStr ? `self, ${paramStr}` : 'self';
      return [
        'class Solution:',
        `    def ${sig.functionName}(${args}) -> ${ret.python}:`,
        '        pass',
      ].join('\n');
    }

    case 'cpp': {
      const paramStr = sig.params
        .map((p) => `${TYPE_MAP[p.type].cppParam || TYPE_MAP[p.type].cpp} ${p.name}`)
        .join(', ');
      return [
        'class Solution {',
        'public:',
        `    ${ret.cpp} ${sig.functionName}(${paramStr}) {`,
        `        return ${ret.cppDefault};`,
        '    }',
        '};',
      ].join('\n');
    }

    case 'c': {
      const cParams = [];
      sig.params.forEach((p) => {
        const meta = TYPE_MAP[p.type];
        cParams.push(`${meta.c} ${p.name}`);
        if (meta.cArrayDim === 1) {
          cParams.push(`int ${p.name}Size`);
        } else if (meta.cArrayDim === 2) {
          cParams.push(`int ${p.name}Size`);
          cParams.push(`int* ${p.name}ColSize`);
        }
      });
      if (ret.cArrayDim === 1) {
        cParams.push('int* returnSize');
      } else if (ret.cArrayDim === 2) {
        cParams.push('int* returnSize');
        cParams.push('int** returnColumnSizes');
      }
      const lines = [
        `${ret.c} ${sig.functionName}(${cParams.join(', ')}) {`,
      ];
      if (ret.cArrayDim === 1 || ret.cArrayDim === 2) {
        lines.push('    *returnSize = 0;');
      }
      lines.push(`    return ${ret.cDefault};`);
      lines.push('}');
      return lines.join('\n');
    }

    case 'javascript': {
      const jsDoc = sig.params.map(
        (p) => ` * @param {${TYPE_MAP[p.type].js}} ${p.name}`
      );
      jsDoc.push(` * @return {${ret.js}}`);
      const paramNames = sig.params.map((p) => p.name).join(', ');
      return [
        '/**',
        ...jsDoc,
        ' */',
        `var ${sig.functionName} = function(${paramNames}) {`,
        '    ',
        '};',
      ].join('\n');
    }

    default:
      return '';
  }
}

export function generateAllStarterTemplates(rawSig) {
  const sig = normalizeSignature(rawSig);
  return {
    java: generateStarterCode('java', sig),
    python: generateStarterCode('python', sig),
    cpp: generateStarterCode('cpp', sig),
    c: generateStarterCode('c', sig),
    javascript: generateStarterCode('javascript', sig),
  };
}
