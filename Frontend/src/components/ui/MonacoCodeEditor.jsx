import React, { useEffect, useRef, useState } from "react";
import Editor, { loader } from "@monaco-editor/react";
import * as monaco from "monaco-editor";
import editorWorker from "monaco-editor/editor/editor.worker?worker";
import jsonWorker from "monaco-editor/language/json/json.worker?worker";
import cssWorker from "monaco-editor/language/css/css.worker?worker";
import htmlWorker from "monaco-editor/language/html/html.worker?worker";
import tsWorker from "monaco-editor/language/typescript/ts.worker?worker";
import "./MonacoCodeEditor.css";

if (typeof window !== "undefined" && !window.MonacoEnvironment) {
  window.MonacoEnvironment = {
    getWorker(_, label) {
      if (label === "json") return new jsonWorker();
      if (label === "css" || label === "scss" || label === "less") return new cssWorker();
      if (label === "html" || label === "handlebars" || label === "razor") return new htmlWorker();
      if (label === "typescript" || label === "javascript") return new tsWorker();
      return new editorWorker();
    },
  };
}

loader.config({ monaco });

// Map custom language keys to standard Monaco language identifiers
const LANGUAGE_MAP = {
  react: "javascript",
  jsx: "javascript",
  node: "javascript",
  js: "javascript",
  javascript: "javascript",
  typescript: "typescript",
  ts: "typescript",
  python: "python",
  py: "python",
  java: "java",
  cpp: "cpp",
  "c++": "cpp",
  c: "c",
  sql: "sql",
  html: "html",
  css: "css",
  json: "json",
  php: "php",
  rust: "rust",
};

const DIAGNOSTIC_OWNER = "trainx-compiler";

/**
 * Parse line/column diagnostics from gcc, g++, javac (including arbitrary JAVA_MAIN_CLASS
 * filenames), python3, node, and sqlite3 stderr/compile output into Monaco markers.
 */
export function parseCompilerDiagnostics(language, errorText, sourceCode = "") {
  const text = String(errorText || "").replace(/\r\n/g, "\n").trim();
  if (!text) return [];
  const lines = String(sourceCode || "").split("\n");
  const maxLine = Math.max(1, lines.length);
  const clampLine = (n) => Math.min(Math.max(1, Number(n) || 1), maxLine);
  const clampCol = (lineNum, colNum) => {
    const len = (lines[lineNum - 1] || "").length;
    return Math.min(Math.max(1, Number(colNum) || 1), Math.max(1, len + 1));
  };
  const lang = String(language || "").toLowerCase();
  const markers = [];
  const seen = new Set();

  const pushMarker = (lineNum, colNum, message, severity = "error") => {
    const l = clampLine(lineNum);
    const c = clampCol(l, colNum);
    const endCol = Math.max(c + 1, (lines[l - 1] || "").length + 1);
    const msg = String(message || "Syntax or compilation error").trim();
    const key = `${l}:${c}:${severity}:${msg}`;
    if (seen.has(key)) return;
    seen.add(key);
    markers.push({
      startLineNumber: l,
      startColumn: c,
      endLineNumber: l,
      endColumn: endCol,
      message: msg,
      severity: severity === "warning" ? 4 : 8, // MarkerSeverity.Warning / MarkerSeverity.Error
    });
  };

  // Formatted LeetCode-style output: "Line N: error: msg"
  for (const m of text.matchAll(/^Line\s+(\d+):\s*(error|warning):\s*(.+)$/gim)) {
    pushMarker(m[1], 1, m[3], m[2].toLowerCase());
  }

  if (lang === "c" || lang === "cpp" || lang === "c++") {
    // gcc / g++: main.c:12:5: error: expected ';' before '}' token
    for (const m of text.matchAll(/(?:^|\n)(?:\/workspace\/)?[^:\n]+\.(?:c|cc|cpp|cxx|h|hpp):(\d+):(\d+):\s*(?:fatal\s+)?(error|warning):\s*(.+)/gi)) {
      pushMarker(m[1], m[2], m[4], m[3].toLowerCase());
    }
  } else if (lang === "java") {
    // javac: Main.java:12: error: ';' expected (supports any JAVA_MAIN_CLASS filename)
    for (const m of text.matchAll(/(?:^|\n)(?:\/workspace\/)?[A-Za-z_$][A-Za-z0-9_$]*\.java:(\d+):\s*(error|warning):\s*(.+)/gi)) {
      pushMarker(m[1], 1, m[3], m[2].toLowerCase());
    }
  } else if (lang === "python" || lang === "py") {
    // Python traceback / py_compile: File "main.py", line 7
    const fileMatches = [...text.matchAll(/File\s+"[^"]*\.py",\s+line\s+(\d+)/gi)];
    if (fileMatches.length > 0) {
      const lastLine = text.split("\n").map((s) => s.trim()).filter(Boolean).pop() || "Python error";
      pushMarker(fileMatches[fileMatches.length - 1][1], 1, lastLine, "error");
    }
  } else if (lang === "node" || lang === "js" || lang === "javascript") {
    // Node.js: main.js:5 or main.js:5:12
    const m = text.match(/(?:^|\n|at\s+[^\n]*\()(?:\/workspace\/)?[^:\n]+\.js:(\d+)(?::(\d+))?/i);
    if (m) {
      const errLine = text.split("\n").find((l) => /(SyntaxError|ReferenceError|TypeError|RangeError|Error):/.test(l)) || text.split("\n")[0];
      pushMarker(m[1], m[2] || 1, errLine, "error");
    }
  } else if (lang === "sql") {
    // sqlite3: Parse error near line 3: near "SELCT": syntax error / Error: near line 3: ...
    for (const m of text.matchAll(/(?:Parse\s+)?[Ee]rror(?:\s+near\s+line\s+|\s*:\s*near\s+line\s+)(\d+):\s*(.+)/g)) {
      pushMarker(m[1], 1, m[2], "error");
    }
  }

  return markers;
}

export default function MonacoCodeEditor({
  value = "",
  onChange,
  language = "javascript",
  height = "380px",
  readOnly = false,
  theme = "vibrant-dark",
  placeholder = "Write your code here...",
  options = {},
  className = "",
  onMount,
  preventCopyPaste = true,
  onClipboardBlocked,
  modelKey = "",
  diagnostics = "",
}) {
  const editorRef = useRef(null);
  const monacoRef = useRef(null);
  const [clipboardWarning, setClipboardWarning] = useState("");
  const monacoLang = LANGUAGE_MAP[String(language).toLowerCase()] || language || "javascript";
  const modelPath = modelKey ? `trainx://editor/${encodeURIComponent(modelKey)}` : undefined;

  const showBlockedWarning = (action = "paste") => {
    const msg = action === "paste"
      ? "⚠️ Pasting code is strictly disabled. You must type your solution manually."
      : "⚠️ Copying code is disabled in this coding environment.";
    setClipboardWarning(msg);
    setTimeout(() => {
      setClipboardWarning("");
    }, 3500);
    if (typeof onClipboardBlocked === "function") {
      onClipboardBlocked(action);
    }
  };

  const handleBeforeMount = (monaco) => {
    // Define the vibrant-dark theme with rich colorful syntax highlighting
    monaco.editor.defineTheme("vibrant-dark", {
      base: "vs-dark",
      inherit: true,
      rules: [
        { token: "", foreground: "e2e8f0", background: "0f172a" },
        { token: "comment", foreground: "64748b", fontStyle: "italic" },
        { token: "keyword", foreground: "f472b6", fontStyle: "bold" },
        { token: "keyword.control", foreground: "fb7185", fontStyle: "bold" },
        { token: "keyword.operator", foreground: "f43f5e" },
        { token: "string", foreground: "4ade80" },
        { token: "string.escape", foreground: "facc15" },
        { token: "number", foreground: "c084fc" },
        { token: "type", foreground: "38bdf8", fontStyle: "bold" },
        { token: "class", foreground: "38bdf8", fontStyle: "bold" },
        { token: "interface", foreground: "2dd4bf" },
        { token: "function", foreground: "60a5fa" },
        { token: "variable", foreground: "f1f5f9" },
        { token: "variable.parameter", foreground: "fbbf24" },
        { token: "constant", foreground: "fb923c" },
        { token: "tag", foreground: "f472b6", fontStyle: "bold" },
        { token: "tag.id", foreground: "a78bfa" },
        { token: "tag.class", foreground: "60a5fa" },
        { token: "attribute.name", foreground: "38bdf8" },
        { token: "attribute.value", foreground: "4ade80" },
        { token: "delimiter", foreground: "94a3b8" },
        { token: "delimiter.bracket", foreground: "fbbf24" },
        { token: "operator", foreground: "f472b6" },
        { token: "regexp", foreground: "fb923c" },
      ],
      colors: {
        "editor.background": "#0f172a",
        "editor.foreground": "#e2e8f0",
        "editorLineNumber.foreground": "#475569",
        "editorLineNumber.activeForeground": "#818cf8",
        "editorCursor.foreground": "#38bdf8",
        "editor.selectionBackground": "#33415580",
        "editor.inactiveSelectionBackground": "#1e293b80",
        "editor.lineHighlightBackground": "#1e293b50",
        "editorIndentGuide.background": "#1e293b",
        "editorIndentGuide.activeBackground": "#475569",
        "editorBracketMatch.background": "#818cf830",
        "editorBracketMatch.border": "#818cf8",
        "editorGutter.background": "#0f172a",
      },
    });

    // Define dracula vibrant theme
    monaco.editor.defineTheme("dracula-vibrant", {
      base: "vs-dark",
      inherit: true,
      rules: [
        { token: "", foreground: "f8f8f2", background: "181824" },
        { token: "comment", foreground: "6272a4", fontStyle: "italic" },
        { token: "keyword", foreground: "ff79c6", fontStyle: "bold" },
        { token: "string", foreground: "50fa7b" },
        { token: "number", foreground: "bd93f9" },
        { token: "type", foreground: "8be9fd", fontStyle: "bold" },
        { token: "function", foreground: "66d9ef" },
        { token: "variable", foreground: "f8f8f2" },
        { token: "constant", foreground: "ffb86c" },
        { token: "tag", foreground: "ff79c6" },
        { token: "attribute.name", foreground: "50fa7b" },
        { token: "delimiter.bracket", foreground: "ffb86c" },
      ],
      colors: {
        "editor.background": "#181824",
        "editor.foreground": "#f8f8f2",
        "editorLineNumber.foreground": "#6272a4",
        "editorLineNumber.activeForeground": "#ff79c6",
        "editorCursor.foreground": "#50fa7b",
        "editor.selectionBackground": "#44475a80",
        "editor.lineHighlightBackground": "#21222c80",
        "editorBracketMatch.background": "#ff79c630",
        "editorBracketMatch.border": "#ff79c6",
      },
    });
  };

  const handleEditorDidMount = (editor, monacoInstance) => {
    editorRef.current = editor;
    monacoRef.current = monacoInstance;

    if (preventCopyPaste) {
      // 1. Intercept keyboard shortcuts (Ctrl+V, Cmd+V, Shift+Insert, Ctrl+C, Cmd+C, Ctrl+X, Cmd+X)
      editor.onKeyDown((e) => {
        const evt = e.browserEvent || e;
        const isMod = evt.ctrlKey || evt.metaKey;
        const key = (evt.key || "").toLowerCase();
        const code = evt.code || "";

        if (
          (isMod && (key === "v" || code === "KeyV")) ||
          (evt.shiftKey && (key === "insert" || code === "Insert"))
        ) {
          e.preventDefault();
          e.stopPropagation();
          evt.preventDefault?.();
          evt.stopPropagation?.();
          showBlockedWarning("paste");
          return;
        }

        if (
          (isMod && (key === "c" || code === "KeyC")) ||
          (isMod && (key === "x" || code === "KeyX"))
        ) {
          e.preventDefault();
          e.stopPropagation();
          evt.preventDefault?.();
          evt.stopPropagation?.();
          showBlockedWarning(key === "c" ? "copy" : "cut");
          return;
        }
      });

      // 2. Override Monaco internal clipboard commands
      editor.addCommand(monacoInstance.KeyMod.CtrlCmd | monacoInstance.KeyCode.KeyV, () => {
        showBlockedWarning("paste");
      });
      editor.addCommand(monacoInstance.KeyMod.CtrlCmd | monacoInstance.KeyCode.KeyC, () => {
        showBlockedWarning("copy");
      });
      editor.addCommand(monacoInstance.KeyMod.CtrlCmd | monacoInstance.KeyCode.KeyX, () => {
        showBlockedWarning("cut");
      });
      editor.addCommand(monacoInstance.KeyMod.Shift | monacoInstance.KeyCode.Insert, () => {
        showBlockedWarning("paste");
      });

      // 3. Attach DOM-level capture listeners to editor container
      const domNode = editor.getDomNode();
      if (domNode) {
        const blockEvent = (e) => {
          e.preventDefault();
          e.stopPropagation();
          showBlockedWarning(e.type);
        };
        domNode.addEventListener("paste", blockEvent, true);
        domNode.addEventListener("copy", blockEvent, true);
        domNode.addEventListener("cut", blockEvent, true);
        domNode.addEventListener("drop", blockEvent, true);
        domNode.addEventListener("dragstart", blockEvent, true);
        domNode.addEventListener("dragover", (e) => { e.preventDefault(); e.stopPropagation(); }, true);
        domNode.addEventListener("contextmenu", (e) => {
          e.preventDefault();
          e.stopPropagation();
        }, true);
      }
    }

    if (typeof onMount === "function") {
      onMount(editor, monaco);
    }
  };

  const defaultOptions = {
    minimap: { enabled: false },
    fontSize: 13.5,
    fontFamily: "'Fira Code', 'JetBrains Mono', 'Consolas', 'Courier New', monospace",
    lineNumbers: "on",
    scrollBeyondLastLine: false,
    automaticLayout: true,
    tabSize: 2,
    wordWrap: "on",
    readOnly: Boolean(readOnly),
    padding: { top: 12, bottom: 12 },
    cursorBlinking: "smooth",
    cursorSmoothCaretAnimation: "on",
    renderLineHighlight: "all",
    smoothScrolling: true,
    suggestOnTriggerCharacters: true,
    acceptSuggestionOnEnter: "on",
    quickSuggestions: true,
    formatOnPaste: !preventCopyPaste,
    contextmenu: !preventCopyPaste,
    bracketPairColorization: { enabled: true },
    guides: {
      bracketPairs: false,
      bracketPairsHorizontal: false,
      indentation: true,
      highlightActiveBracketPair: false,
    },
    ...options,
  };

  // Clear prior markers and dispose unused Monaco models whenever problem/language changes
  useEffect(() => {
    const m = monacoRef.current || monaco;
    const editor = editorRef.current;
    if (!m || !editor) return;
    const activeModel = editor.getModel?.();
    if (activeModel) {
      m.editor.setModelMarkers(activeModel, DIAGNOSTIC_OWNER, []);
    }
    const allModels = m.editor.getModels?.() || [];
    for (const mdl of allModels) {
      if (activeModel && mdl !== activeModel && String(mdl.uri?.toString() || "").startsWith("trainx://editor/")) {
        m.editor.setModelMarkers(mdl, DIAGNOSTIC_OWNER, []);
        try { mdl.dispose(); } catch { /* ignore */ }
      }
    }
  }, [modelPath, monacoLang]);

  // Apply parsed compiler diagnostics inline on the active model
  useEffect(() => {
    const m = monacoRef.current || monaco;
    const editor = editorRef.current;
    if (!m || !editor) return;
    const activeModel = editor.getModel?.();
    if (!activeModel) return;
    if (!diagnostics || (typeof diagnostics === "string" && !diagnostics.trim())) {
      m.editor.setModelMarkers(activeModel, DIAGNOSTIC_OWNER, []);
      return;
    }
    const markers = Array.isArray(diagnostics)
      ? diagnostics
      : parseCompilerDiagnostics(language, diagnostics, value);
    m.editor.setModelMarkers(activeModel, DIAGNOSTIC_OWNER, markers);
  }, [diagnostics, language, value, modelPath]);

  // Dispose owned Monaco models on unmount
  useEffect(() => {
    return () => {
      const m = monacoRef.current || monaco;
      const allModels = m?.editor?.getModels?.() || [];
      for (const mdl of allModels) {
        if (String(mdl.uri?.toString() || "").startsWith("trainx://editor/")) {
          m.editor.setModelMarkers(mdl, DIAGNOSTIC_OWNER, []);
          try { mdl.dispose(); } catch { /* ignore */ }
        }
      }
    };
  }, []);

  return (
    <div className={`monaco-editor-shell ${className}`} style={{ height, position: "relative" }}>
      {clipboardWarning && (
        <div style={{
          position: "absolute",
          top: "12px",
          left: "50%",
          transform: "translateX(-50%)",
          zIndex: 1000,
          background: "linear-gradient(135deg, #ef4444 0%, #b91c1c 100%)",
          color: "#ffffff",
          padding: "8px 16px",
          borderRadius: "8px",
          fontSize: "12.5px",
          fontWeight: 700,
          boxShadow: "0 6px 20px rgba(0, 0, 0, 0.4)",
          display: "flex",
          alignItems: "center",
          gap: "8px",
          pointerEvents: "none",
          textAlign: "center"
        }}>
          <span>{clipboardWarning}</span>
        </div>
      )}
      <Editor
        height="100%"
        width="100%"
        path={modelPath}
        saveViewState={false}
        language={monacoLang}
        value={value}
        beforeMount={handleBeforeMount}
        onMount={handleEditorDidMount}
        onChange={(val) => {
          if (typeof onChange === "function") {
            onChange(val || "");
          }
        }}
        theme={theme}
        options={defaultOptions}
        loading={
          <div className="monaco-editor-loading-placeholder">
            <span>Loading Monaco Code Editor...</span>
          </div>
        }
      />
    </div>
  );
}
