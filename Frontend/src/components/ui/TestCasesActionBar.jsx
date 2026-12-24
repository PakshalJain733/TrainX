import React, { useState } from "react";
import { Sparkles, CheckCircle2, XCircle, Loader2 } from "lucide-react";
import { generateExpectedOutputForInput, validateReferenceAgainstCases } from "../../utils/testCaseActions";
import CustomSelect from "./CustomSelect";

export default function TestCasesActionBar({
  executionMode = "testcase",
  outputMatching = "flexible",
  onOutputMatchingChange,
  testCases = [],
  totalTaskPoints = 100,
  referenceSolution = "",
  referenceLanguage = "java",
  onUpdateTestCases,
}) {
  const [autoFilling, setAutoFilling] = useState(false);
  const [validating, setValidating] = useState(false);
  const [valResult, setValResult] = useState(null);
  const [actionError, setActionError] = useState("");

  const hasRef = Boolean(referenceSolution && String(referenceSolution).trim());
  const nonEmptyCases = (testCases || []).filter(
    (tc) =>
      String(tc.input ?? "").trim() !== "" ||
      String(tc.expectedOutput ?? tc.expected_output ?? tc.output ?? "").trim() !== ""
  );

  // Marks summary: sum of explicit marks, or equal share of totalTaskPoints
  const explicitSum = (testCases || []).reduce(
    (acc, tc) => acc + (Number(tc.weightage) > 0 ? Number(tc.weightage) : 0),
    0
  );
  const hasExplicit = (testCases || []).some((tc) => Number(tc.weightage) > 0);
  const perCaseDefault =
    testCases.length > 0 ? Math.round((Number(totalTaskPoints || 100) / testCases.length) * 10) / 10 : 0;

  const handleAutoFillAll = async () => {
    if (!hasRef || autoFilling) return;
    setAutoFilling(true);
    setActionError("");
    try {
      const updated = [...testCases];
      for (let i = 0; i < updated.length; i++) {
        const out = await generateExpectedOutputForInput({
          referenceSolution,
          referenceLanguage,
          input: updated[i].input || "",
        });
        updated[i] = {
          ...updated[i],
          expectedOutput: out,
          expected_output: out,
          output: out,
        };
      }
      onUpdateTestCases?.(updated);
    } catch (err) {
      setActionError(err.message || "Auto-fill failed");
    } finally {
      setAutoFilling(false);
    }
  };

  const handleValidateAll = async () => {
    if (!hasRef || validating || testCases.length === 0) return;
    setValidating(true);
    setActionError("");
    setValResult(null);
    try {
      const res = await validateReferenceAgainstCases({
        executionMode,
        outputMatching,
        referenceSolution,
        referenceLanguage,
        testCases,
      });
      setValResult(res);
    } catch (err) {
      setActionError(err.message || "Validation failed");
    } finally {
      setValidating(false);
    }
  };

  return (
    <div style={{ marginTop: "8px", display: "flex", flexDirection: "column", gap: "8px" }}>
      {executionMode === "interactive" && (
        <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
          <div style={{ fontSize: "11.5px", color: "#475569" }}>
            Input = exactly what the student would type, one entry per line, in the order the program reads it. Expected Output: Include prompts exactly as the program prints them, e.g. Enter two numbers: 15. Spaces and line breaks are ignored in Flexible mode.
          </div>
          {onOutputMatchingChange && (
            <div style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "12px", color: "#334155", flexWrap: "wrap" }}>
              <label style={{ fontWeight: 600 }}>Output matching:</label>
              <div style={{ minWidth: "280px" }}>
                <CustomSelect
                  value={outputMatching || "flexible"}
                  onChange={(val) => onOutputMatchingChange(val)}
                  options={[
                    { value: "flexible", label: "Flexible (ignore extra spaces & line breaks)" },
                    { value: "exact", label: "Exact (match exact line breaks & spaces)" },
                  ]}
                />
              </div>
            </div>
          )}
        </div>
      )}

      {executionMode === "interactive" && nonEmptyCases.length === 0 && (
        <div
          style={{
            padding: "8px 10px",
            borderRadius: "6px",
            background: "#fffbeb",
            border: "1px solid #fde68a",
            color: "#92400e",
            fontSize: "12px",
          }}
        >
          No test cases added. Submit will accept any program that compiles and runs without errors.
        </div>
      )}

      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "8px" }}>
        <div style={{ fontSize: "12px", color: "#475569" }}>
          Total Marks:{" "}
          <strong>{hasExplicit ? explicitSum : totalTaskPoints || 100}</strong>
          {!hasExplicit && testCases.length > 0 && (
            <span style={{ color: "#64748b" }}> ({perCaseDefault} pts/case default)</span>
          )}
        </div>

        <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
          <button
            type="button"
            disabled={!hasRef || autoFilling || testCases.length === 0}
            onClick={handleAutoFillAll}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "5px",
              padding: "5px 10px",
              borderRadius: "6px",
              border: "1px solid #cbd5e1",
              background: "#ffffff",
              color: "#0f172a",
              fontSize: "12px",
              fontWeight: 600,
              cursor: !hasRef || autoFilling || testCases.length === 0 ? "not-allowed" : "pointer",
              opacity: !hasRef || autoFilling || testCases.length === 0 ? 0.55 : 1,
            }}
          >
            {autoFilling ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} />}
            Auto-fill all
          </button>

          <button
            type="button"
            disabled={!hasRef || validating || testCases.length === 0}
            onClick={handleValidateAll}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "5px",
              padding: "5px 10px",
              borderRadius: "6px",
              border: "1px solid #16a34a",
              background: "#f0fdf4",
              color: "#15803d",
              fontSize: "12px",
              fontWeight: 600,
              cursor: !hasRef || validating || testCases.length === 0 ? "not-allowed" : "pointer",
              opacity: !hasRef || validating || testCases.length === 0 ? 0.55 : 1,
            }}
          >
            {validating ? <Loader2 size={12} className="animate-spin" /> : <CheckCircle2 size={12} />}
            Validate
          </button>
        </div>
      </div>

      {actionError && (
        <div style={{ padding: "8px 10px", borderRadius: "6px", background: "#fef2f2", border: "1px solid #fecaca", color: "#991b1b", fontSize: "12px" }}>
          {actionError}
        </div>
      )}

      {valResult && (
        <div
          style={{
            padding: "8px 10px",
            borderRadius: "6px",
            background: valResult.allPassed ? "#f0fdf4" : "#fef2f2",
            border: `1px solid ${valResult.allPassed ? "#bbf7d0" : "#fecaca"}`,
            fontSize: "12px",
            display: "flex",
            flexDirection: "column",
            gap: "6px",
          }}
        >
          <div style={{ fontWeight: 700, color: valResult.allPassed ? "#15803d" : "#dc2626", display: "flex", alignItems: "center", gap: "6px" }}>
            {valResult.allPassed ? <CheckCircle2 size={14} /> : <XCircle size={14} />}
            <span>
              Validation: {valResult.passedCount ?? 0} / {valResult.total ?? testCases.length} passed
            </span>
          </div>
          {(valResult.results || []).map((r, i) => (
            <div key={i} style={{ fontFamily: "Consolas, monospace", fontSize: "11.5px", color: r.passed ? "#166534" : "#991b1b" }}>
              Case {i + 1}: {r.passed ? "PASS" : "FAIL"}
              {!r.passed && (
                <div style={{ marginLeft: "10px", color: "#334155" }}>
                  <div>Input: {r.input || "(empty)"}</div>
                  <div>Got: {r.actualOutput || r.error || "(empty)"}</div>
                  <div>Expected: {r.expectedOutput || "(empty)"}</div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
