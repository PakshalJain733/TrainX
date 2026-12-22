import { getApiBaseUrl, getAuthToken } from "./api";

const API_BASE = getApiBaseUrl();

export async function generateExpectedOutputForInput({ referenceSolution, referenceLanguage, input }) {
  const token = getAuthToken();
  const res = await fetch(`${API_BASE}/code/run`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({
      language: (referenceLanguage || "java").toLowerCase(),
      code: referenceSolution,
      stdin: input || "",
      skipReference: true,
    }),
  });
  const json = await res.json();
  if (!res.ok) {
    throw new Error(json?.message || "Failed to execute reference solution");
  }
  const d = json?.data || json;
  if (d.compilationError) {
    throw new Error(d.stderr || "Reference solution compile error");
  }
  if (d.timedOut) {
    throw new Error("Reference solution timed out");
  }
  if (d.exitCode !== 0) {
    throw new Error(d.stderr || `Exited with code ${d.exitCode}`);
  }
  return String(d.stdout ?? "").replace(/\r\n/g, "\n").replace(/^\n+|\s+$/g, "");
}

export async function validateReferenceAgainstCases({
  executionMode = "interactive",
  outputMatching = "flexible",
  referenceSolution,
  referenceLanguage,
  testCases = [],
}) {
  const token = getAuthToken();
  const res = await fetch(`${API_BASE}/code/validate`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({
      execution_mode: executionMode,
      output_matching: outputMatching,
      language: (referenceLanguage || "java").toLowerCase(),
      code: referenceSolution,
      testCases: testCases.map((tc) => ({
        input: tc.input || "",
        expectedOutput: tc.expectedOutput ?? tc.expected_output ?? tc.output ?? "",
        isHidden: Boolean(tc.isHidden ?? tc.is_hidden),
      })),
    }),
  });
  const json = await res.json();
  if (!res.ok) {
    throw new Error(json?.message || "Validation request failed");
  }
  return json?.data || json;
}
