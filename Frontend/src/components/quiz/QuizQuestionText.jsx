import React from "react";

function prettyFormatCode(raw) {
  let code = String(raw || "").trim();
  // If already multi-line, keep existing formatting cleanly
  if (code.includes("\n")) return code;

  // Add newlines around braces and semicolons for readability
  code = code
    .replace(/\{\s*/g, "{\n")
    .replace(/;\s*/g, ";\n")
    .replace(/\s*\}/g, "\n}")
    .replace(/\n{2,}/g, "\n")
    .trim();

  // Simple brace-based indentation
  let indent = 0;
  return code
    .split("\n")
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return "";
      if (trimmed.startsWith("}")) indent = Math.max(0, indent - 1);
      const out = "  ".repeat(indent) + trimmed;
      if (trimmed.endsWith("{")) indent += 1;
      return out;
    })
    .filter(Boolean)
    .join("\n");
}

function splitPromptAndCode(text) {
  const s = String(text || "").trim();
  if (!s) return { prompt: "", code: "" };

  // Case 1: Markdown fenced code block ```...```
  const fenceMatch = s.match(/([\s\S]*?)```(?:\w+)?\s*([\s\S]*?)```([\s\S]*)/);
  if (fenceMatch) {
    const prompt = [fenceMatch[1].trim(), fenceMatch[3].trim()].filter(Boolean).join(" ");
    return { prompt, code: fenceMatch[2].trim() };
  }

  // Case 2: Question ends with `?` or `:` followed by inline Java/C++/JS/Python code
  const inlineCodeMatch = s.match(
    /^([\s\S]*?[?:])\s+((?:public\s+|private\s+|protected\s+|abstract\s+|final\s+)?(?:class|interface|void|int|double|float|String|static|def|function|#include|import|System\.out|cout|printf|try\s*\{)[\s\S]*)$/
  );
  if (inlineCodeMatch && inlineCodeMatch[2].length >= 16) {
    return { prompt: inlineCodeMatch[1].trim(), code: prettyFormatCode(inlineCodeMatch[2]) };
  }

  return { prompt: s, code: "" };
}

export default function QuizQuestionText({ text, codeMaxHeight = "260px" }) {
  const { prompt, code } = splitPromptAndCode(text);

  if (!code) {
    return <span>{prompt}</span>;
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "14px", width: "100%" }}>
      {prompt && (
        <div style={{ fontSize: "clamp(18px, 2.2vw, 26px)", fontWeight: 900, lineHeight: 1.35, textAlign: "center" }}>
          {prompt}
        </div>
      )}
      <pre
        style={{
          margin: 0,
          width: "100%",
          maxWidth: "860px",
          maxHeight: codeMaxHeight,
          overflow: "auto",
          padding: "16px 20px",
          borderRadius: "14px",
          background: "#0b1120",
          border: "1px solid rgba(148, 163, 184, 0.28)",
          color: "#e2e8f0",
          fontFamily: "'Fira Code', 'JetBrains Mono', Consolas, 'Courier New', monospace",
          fontSize: "clamp(13px, 1.25vw, 16px)",
          fontWeight: 500,
          lineHeight: 1.6,
          textAlign: "left",
          whiteSpace: "pre",
          boxSizing: "border-box",
          boxShadow: "inset 0 2px 10px rgba(0, 0, 0, 0.35)",
        }}
      >
        <code>{code}</code>
      </pre>
    </div>
  );
}
