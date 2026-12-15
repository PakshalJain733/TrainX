export function parseJsonSafe(val, fallback) {
  if (val == null) return fallback;
  if (typeof val !== "string") return val;
  try {
    return JSON.parse(val);
  } catch {
    return fallback;
  }
}

export function formatParamValue(val) {
  if (val === undefined || val === null) return "";
  if (typeof val === "string") return val;
  try {
    return JSON.stringify(val);
  } catch {
    return String(val);
  }
}

export function parseCaseInputsToParams(rawInput, params = []) {
  const parsed = parseJsonSafe(rawInput, null);
  const result = {};
  if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
    params.forEach((p) => {
      result[p.name] = parsed[p.name] !== undefined ? formatParamValue(parsed[p.name]) : "";
    });
    return result;
  }
  if (Array.isArray(parsed)) {
    params.forEach((p, idx) => {
      result[p.name] = parsed[idx] !== undefined ? formatParamValue(parsed[idx]) : "";
    });
    return result;
  }
  const lines = String(rawInput ?? "").split(/\r?\n/);
  params.forEach((p, idx) => {
    result[p.name] = lines[idx] !== undefined ? lines[idx] : "";
  });
  return result;
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function renderInlineMarkdown(text) {
  let html = escapeHtml(text);
  html = html.replace(/`([^`]+)`/g, '<code class="cp-lc-inline-code">$1</code>');
  html = html.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  html = html.replace(/(^|[^*])\*([^*]+)\*/g, "$1<em>$2</em>");
  html = html.replace(/\^(-?\d+)/g, "<sup>$1</sup>");
  return html;
}
