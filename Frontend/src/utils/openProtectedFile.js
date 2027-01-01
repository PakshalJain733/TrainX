import { getApiBaseUrl, getAuthToken } from "./api";

/**
 * Open a protected backend /uploads/* file in a new browser tab using the user's JWT token.
 * Falls back directly to window.open for external http(s) URLs.
 */
export async function openProtectedFile(rawUrl) {
  if (!rawUrl || typeof rawUrl !== "string") return;

  if (/^https?:\/\//i.test(rawUrl)) {
    window.open(rawUrl, "_blank", "noopener,noreferrer");
    return;
  }

  const baseOrigin = getApiBaseUrl().replace(/\/api(?:\/v\d+)?\/?$/i, "");
  const fullUrl = rawUrl.startsWith("/") ? `${baseOrigin}${rawUrl}` : `${baseOrigin}/${rawUrl}`;
  const token = getAuthToken();

  try {
    const res = await fetch(fullUrl, {
      method: "GET",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) {
      let message = "Unable to open file.";
      try {
        const err = await res.json();
        if (err?.message) message = err.message;
      } catch {
        // ignore JSON parse errors
      }
      alert(message);
      return;
    }
    const blob = await res.blob();
    const blobUrl = URL.createObjectURL(blob);
    window.open(blobUrl, "_blank", "noopener,noreferrer");
    setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
  } catch {
    alert("Failed to load the requested file.");
  }
}
