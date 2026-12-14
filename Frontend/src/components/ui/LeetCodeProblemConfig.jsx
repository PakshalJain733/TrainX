import React, { useState } from "react";
import { Plus, Trash2, Sparkles, CheckCircle2, XCircle, Loader2, Code2 } from "lucide-react";
import { getApiBaseUrl, getAuthToken } from "../../utils/api";

const API_BASE = getApiBaseUrl();

const SUPPORTED_TYPES = [
  "int",
  "long",
  "double",
  "bool",
  "string",
  "char",
  "int[]",
  "long[]",
  "double[]",
  "string[]",
  "int[][]",
  "string[][]",
];

const LANG_KEYS = ["java", "python", "cpp", "c", "javascript"];

export default function LeetCodeProblemConfig({
  config,
  onChange,
  testCases = [],
  onTestCasesChange,
  referenceSolution = "",
  referenceLanguage = "java",
  onValidate,
}) {
  const [activeStarterLang, setActiveStarterLang] = useState("java");
  const [generatingStarter, setGeneratingStarter] = useState(false);
  const [validating, setValidating] = useState(false);
  const [validateResult, setValidateResult] = useState(null);

  const sig = config.function_signature || {
    functionName: "solve",
    returnType: "int[]",
    params: [
      { name: "nums", type: "int[]" },
      { name: "target", type: "int" },
    ],
  };

  const starterMap = config.starter_code || {};
  const hints = Array.isArray(config.hints) ? config.hints : [];
  const examples = Array.isArray(config.examples_list) ? config.examples_list : [];
  const constraints = Array.isArray(config.constraints_list) ? config.constraints_list : [];

  const updateSig = (patch) => {
    onChange({
      ...config,
      function_signature: { ...sig, ...patch },
    });
  };

  const handleGenerateStarters = async () => {
    setGeneratingStarter(true);
    try {
      const token = getAuthToken();
      const res = await fetch(`${API_BASE}/code/starter-templates`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ function_signature: sig }),
      });
      const json = await res.json();
      if (json?.success && json.data?.starter_code) {
        onChange({
          ...config,
          function_signature: json.data.function_signature || sig,
          starter_code: json.data.starter_code,
        });
      }
    } catch {
      /* ignore */
    } finally {
      setGeneratingStarter(false);
    }
  };

  const handleValidateClick = async () => {
    if (onValidate) {
      await onValidate();
      return;
    }
    setValidating(true);
    setValidateResult(null);
    try {
      const token = getAuthToken();
      const res = await fetch(`${API_BASE}/code/validate`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          execution_mode: "leetcode",
          language: referenceLanguage || "java",
          code: referenceSolution,
          function_signature: sig,
          testCases,
          any_order: Boolean(config.any_order),
          float_tolerance: Number(config.float_tolerance) || 1e-6,
          time_limit_ms: Number(config.time_limit_ms) || 2000,
          memory_limit_mb: Number(config.memory_limit_mb) || 256,
        }),
      });
      const json = await res.json();
      setValidateResult(json?.data || { allPassed: false, error: json?.message || "Validation failed" });
    } catch (err) {
      setValidateResult({ allPassed: false, error: err.message });
    } finally {
      setValidating(false);
    }
  };

  const parseCaseParams = (tc) => {
    try {
      const obj = typeof tc.input === "string" ? JSON.parse(tc.input) : tc.input;
      if (obj && typeof obj === "object" && !Array.isArray(obj)) return obj;
    } catch {
      /* fallback */
    }
    return {};
  };

  const updateCaseParam = (idx, paramName, rawVal) => {
    const next = [...testCases];
    const current = next[idx] || { input: "{}", expected_output: "", is_hidden: false, is_secret: false };
    const obj = parseCaseParams(current);
    let parsedVal = rawVal;
    try {
      parsedVal = JSON.parse(rawVal);
    } catch {
      parsedVal = rawVal;
    }
    obj[paramName] = parsedVal;
    next[idx] = { ...current, input: JSON.stringify(obj) };
    onTestCasesChange?.(next);
  };

  return (
    <div
      style={{
        marginTop: 12,
        padding: 14,
        borderRadius: 10,
        border: "1px solid #cbd5e1",
        background: "#f8fafc",
        display: "flex",
        flexDirection: "column",
        gap: 14,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <strong style={{ fontSize: 13, color: "#0f172a", display: "flex", alignItems: "center", gap: 6 }}>
          <Code2 size={15} color="#16a34a" />
          LeetCode Function Signature & Metadata
        </strong>
        <button
          type="button"
          onClick={handleGenerateStarters}
          disabled={generatingStarter}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            padding: "6px 12px",
            borderRadius: 6,
            border: "none",
            background: "#0f172a",
            color: "#ffffff",
            fontSize: 12,
            fontWeight: 600,
            cursor: "pointer",
          }}
        >
          {generatingStarter ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
          Auto-generate Starter Code
        </button>
      </div>

      {/* Function Name & Return Type */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
        <div>
          <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: "#475569", marginBottom: 4 }}>
            Function Name
          </label>
          <input
            type="text"
            value={sig.functionName || ""}
            onChange={(e) => updateSig({ functionName: e.target.value })}
            placeholder="twoSum"
            style={{ width: "100%", padding: "7px 10px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 13 }}
          />
        </div>
        <div>
          <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: "#475569", marginBottom: 4 }}>
            Return Type
          </label>
          <select
            value={sig.returnType || "int[]"}
            onChange={(e) => updateSig({ returnType: e.target.value })}
            style={{ width: "100%", padding: "7px 10px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 13 }}
          >
            {SUPPORTED_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Ordered Parameters */}
      <div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
          <label style={{ fontSize: 11, fontWeight: 600, color: "#475569" }}>Parameters (ordered)</label>
          <button
            type="button"
            onClick={() =>
              updateSig({
                params: [...(sig.params || []), { name: `arg${(sig.params || []).length}`, type: "int" }],
              })
            }
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
              fontSize: 11,
              fontWeight: 600,
              color: "#2563eb",
              background: "transparent",
              border: "none",
              cursor: "pointer",
            }}
          >
            <Plus size={13} /> Add Parameter
          </button>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {(sig.params || []).map((p, idx) => (
            <div key={idx} style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <input
                type="text"
                value={p.name}
                placeholder="param name"
                onChange={(e) => {
                  const next = [...sig.params];
                  next[idx] = { ...next[idx], name: e.target.value };
                  updateSig({ params: next });
                }}
                style={{ flex: 1, padding: "6px 8px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 12 }}
              />
              <select
                value={p.type}
                onChange={(e) => {
                  const next = [...sig.params];
                  next[idx] = { ...next[idx], type: e.target.value };
                  updateSig({ params: next });
                }}
                style={{ width: 130, padding: "6px 8px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 12 }}
              >
                {SUPPORTED_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => updateSig({ params: sig.params.filter((_, i) => i !== idx) })}
                style={{ background: "none", border: "none", color: "#ef4444", cursor: "pointer" }}
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Starter Code Tabs */}
      <div>
        <div style={{ display: "flex", gap: 6, marginBottom: 6 }}>
          {LANG_KEYS.map((lk) => (
            <button
              key={lk}
              type="button"
              onClick={() => setActiveStarterLang(lk)}
              style={{
                padding: "4px 10px",
                borderRadius: 6,
                border: "1px solid #cbd5e1",
                background: activeStarterLang === lk ? "#0f172a" : "#ffffff",
                color: activeStarterLang === lk ? "#ffffff" : "#334155",
                fontSize: 11,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              {lk.toUpperCase()}
            </button>
          ))}
        </div>
        <textarea
          rows={5}
          value={starterMap[activeStarterLang] || ""}
          onChange={(e) =>
            onChange({
              ...config,
              starter_code: { ...starterMap, [activeStarterLang]: e.target.value },
            })
          }
          placeholder={`Starter code for ${activeStarterLang}... (click Auto-generate Starter Code above)`}
          style={{
            width: "100%",
            padding: 8,
            borderRadius: 6,
            border: "1px solid #cbd5e1",
            fontFamily: "monospace",
            fontSize: 12,
            background: "#0f172a",
            color: "#e2e8f0",
          }}
        />
      </div>

      {/* Limits & Comparison Flags */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 8, alignItems: "end" }}>
        <div>
          <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: "#475569", marginBottom: 4 }}>
            Time Limit (ms)
          </label>
          <input
            type="number"
            value={config.time_limit_ms ?? 2000}
            onChange={(e) => onChange({ ...config, time_limit_ms: Number(e.target.value) })}
            style={{ width: "100%", padding: "6px 8px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 12 }}
          />
        </div>
        <div>
          <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: "#475569", marginBottom: 4 }}>
            Memory Limit (MB)
          </label>
          <input
            type="number"
            value={config.memory_limit_mb ?? 256}
            onChange={(e) => onChange({ ...config, memory_limit_mb: Number(e.target.value) })}
            style={{ width: "100%", padding: "6px 8px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 12 }}
          />
        </div>
        <div>
          <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: "#475569", marginBottom: 4 }}>
            Float Tolerance
          </label>
          <input
            type="number"
            step="any"
            value={config.float_tolerance ?? 1e-6}
            onChange={(e) => onChange({ ...config, float_tolerance: Number(e.target.value) })}
            style={{ width: "100%", padding: "6px 8px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 12 }}
          />
        </div>
        <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 600, color: "#334155", paddingBottom: 6 }}>
          <input
            type="checkbox"
            checked={Boolean(config.any_order)}
            onChange={(e) => onChange({ ...config, any_order: e.target.checked })}
          />
          Any Order
        </label>
      </div>

      {/* Hints & Constraints */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
        <div>
          <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: "#475569", marginBottom: 4 }}>
            Hints (one per line)
          </label>
          <textarea
            rows={2}
            value={hints.join("\n")}
            onChange={(e) =>
              onChange({ ...config, hints: e.target.value.split("\n").filter((s) => s.trim()) })
            }
            placeholder="Use a hash map for O(n) lookup..."
            style={{ width: "100%", padding: 6, borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 12 }}
          />
        </div>
        <div>
          <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: "#475569", marginBottom: 4 }}>
            Constraints (one per line, supports `code` & 10^4)
          </label>
          <textarea
            rows={2}
            value={constraints.join("\n")}
            onChange={(e) =>
              onChange({ ...config, constraints_list: e.target.value.split("\n").filter((s) => s.trim()) })
            }
            placeholder="`2 <= nums.length <= 10^4`"
            style={{ width: "100%", padding: 6, borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 12 }}
          />
        </div>
      </div>

      {/* Examples */}
      <div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 4 }}>
          <label style={{ fontSize: 11, fontWeight: 600, color: "#475569" }}>Examples</label>
          <button
            type="button"
            onClick={() =>
              onChange({ ...config, examples_list: [...examples, { input: "", output: "", explanation: "" }] })
            }
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
              fontSize: 11,
              fontWeight: 600,
              color: "#2563eb",
              background: "transparent",
              border: "none",
              cursor: "pointer",
            }}
          >
            <Plus size={13} /> Add Example
          </button>
        </div>
        {examples.map((ex, i) => (
          <div key={i} style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr auto", gap: 6, marginBottom: 6 }}>
            <input
              placeholder="nums = [2,7,11,15], target = 9"
              value={ex.input}
              onChange={(e) => {
                const next = [...examples];
                next[i] = { ...next[i], input: e.target.value };
                onChange({ ...config, examples_list: next });
              }}
              style={{ padding: 6, borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 11 }}
            />
            <input
              placeholder="[0,1]"
              value={ex.output}
              onChange={(e) => {
                const next = [...examples];
                next[i] = { ...next[i], output: e.target.value };
                onChange({ ...config, examples_list: next });
              }}
              style={{ padding: 6, borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 11 }}
            />
            <input
              placeholder="Explanation (optional)"
              value={ex.explanation || ""}
              onChange={(e) => {
                const next = [...examples];
                next[i] = { ...next[i], explanation: e.target.value };
                onChange({ ...config, examples_list: next });
              }}
              style={{ padding: 6, borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 11 }}
            />
            <button
              type="button"
              onClick={() => onChange({ ...config, examples_list: examples.filter((_, idx) => idx !== i) })}
              style={{ background: "none", border: "none", color: "#ef4444", cursor: "pointer" }}
            >
              <Trash2 size={13} />
            </button>
          </div>
        ))}
      </div>

      {/* Per-Parameter JSON Test Case Editor + Validate Button */}
      {onTestCasesChange && (
        <div>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
            <label style={{ fontSize: 11, fontWeight: 600, color: "#475569" }}>
              JSON Parameter Test Cases ({testCases.length})
            </label>
            <div style={{ display: "flex", gap: 8 }}>
              <button
                type="button"
                onClick={() =>
                  onTestCasesChange([
                    ...testCases,
                    { input: "{}", expected_output: "", is_hidden: false, is_secret: false },
                  ])
                }
                style={{
                  padding: "4px 10px",
                  borderRadius: 6,
                  border: "1px solid #cbd5e1",
                  background: "#ffffff",
                  fontSize: 11,
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                + Add Case
              </button>
              <button
                type="button"
                onClick={handleValidateClick}
                disabled={validating || !referenceSolution?.trim()}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 5,
                  padding: "4px 12px",
                  borderRadius: 6,
                  border: "none",
                  background: "#16a34a",
                  color: "#ffffff",
                  fontSize: 11,
                  fontWeight: 600,
                  cursor: "pointer",
                  opacity: validating || !referenceSolution?.trim() ? 0.6 : 1,
                }}
              >
                {validating ? <Loader2 size={12} className="animate-spin" /> : <CheckCircle2 size={12} />}
                Validate Reference Solution
              </button>
            </div>
          </div>

          {testCases.map((tc, idx) => {
            const obj = parseCaseParams(tc);
            return (
              <div
                key={idx}
                style={{
                  padding: 8,
                  borderRadius: 8,
                  background: "#ffffff",
                  border: "1px solid #e2e8f0",
                  marginBottom: 6,
                  display: "flex",
                  flexDirection: "column",
                  gap: 6,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ fontSize: 11, fontWeight: 700, color: "#334155" }}>Case {idx + 1}</span>
                  <div style={{ display: "flex", gap: 10, alignItems: "center", fontSize: 11 }}>
                    <label style={{ display: "flex", alignItems: "center", gap: 4 }}>
                      <input
                        type="checkbox"
                        checked={Boolean(tc.is_hidden || tc.isHidden)}
                        onChange={(e) => {
                          const next = [...testCases];
                          next[idx] = { ...tc, is_hidden: e.target.checked, isHidden: e.target.checked };
                          onTestCasesChange(next);
                        }}
                      />
                      Hidden
                    </label>
                    <label style={{ display: "flex", alignItems: "center", gap: 4 }}>
                      <input
                        type="checkbox"
                        checked={Boolean(tc.is_secret || tc.isSecret)}
                        onChange={(e) => {
                          const next = [...testCases];
                          next[idx] = { ...tc, is_secret: e.target.checked, isSecret: e.target.checked };
                          onTestCasesChange(next);
                        }}
                      />
                      Secret
                    </label>
                    <button
                      type="button"
                      onClick={() => onTestCasesChange(testCases.filter((_, i) => i !== idx))}
                      style={{ background: "none", border: "none", color: "#ef4444", cursor: "pointer" }}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 6 }}>
                  {(sig.params || []).map((p) => (
                    <input
                      key={p.name}
                      placeholder={`${p.name} (${p.type}) JSON`}
                      value={
                        obj[p.name] !== undefined
                          ? typeof obj[p.name] === "string"
                            ? obj[p.name]
                            : JSON.stringify(obj[p.name])
                          : ""
                      }
                      onChange={(e) => updateCaseParam(idx, p.name, e.target.value)}
                      style={{ padding: 5, borderRadius: 5, border: "1px solid #cbd5e1", fontFamily: "monospace", fontSize: 11 }}
                    />
                  ))}
                  <input
                    placeholder="Expected JSON"
                    value={tc.expected_output ?? tc.expectedOutput ?? ""}
                    onChange={(e) => {
                      const next = [...testCases];
                      next[idx] = { ...tc, expected_output: e.target.value, expectedOutput: e.target.value };
                      onTestCasesChange(next);
                    }}
                    style={{ padding: 5, borderRadius: 5, border: "1px solid #86efac", fontFamily: "monospace", fontSize: 11 }}
                  />
                </div>
              </div>
            );
          })}

          {validateResult && (
            <div
              style={{
                padding: 8,
                borderRadius: 6,
                background: validateResult.allPassed ? "#dcfce7" : "#fee2e2",
                color: validateResult.allPassed ? "#166534" : "#991b1b",
                fontSize: 12,
                display: "flex",
                alignItems: "center",
                gap: 6,
              }}
            >
              {validateResult.allPassed ? <CheckCircle2 size={14} /> : <XCircle size={14} />}
              <span>
                {validateResult.allPassed
                  ? `Reference solution passed all ${validateResult.total || testCases.length} test cases!`
                  : validateResult.formattedError || validateResult.error || "Reference solution failed validation."}
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
