import React, { useState, useEffect, useCallback } from "react";
import {
  Wifi,
  Globe,
  Monitor,
  ShieldCheck,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Loader2,
  RefreshCw,
  ArrowRight,
  ArrowLeft,
} from "lucide-react";

const detectBrowser = () => {
  if (typeof navigator === "undefined") return { name: "Unknown", supported: false };
  const ua = navigator.userAgent || "";
  if (/Edg\//i.test(ua)) return { name: "Microsoft Edge", supported: true };
  if (/OPR\//i.test(ua) || /Opera/i.test(ua)) return { name: "Opera", supported: true };
  if (/Chrome\//i.test(ua)) return { name: "Google Chrome", supported: true };
  if (/Firefox\//i.test(ua)) return { name: "Mozilla Firefox", supported: true };
  if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) return { name: "Safari", supported: true };
  return { name: "Browser", supported: typeof window !== "undefined" && "fetch" in window && "WebSocket" in window };
};

export default function PreTaskSystemCheckModal({
  taskTitle = "Coding Task",
  isBatchCoursework = false,
  isProctoredSession = false,
  onPass,
  onCancel,
}) {
  const [checks, setChecks] = useState({
    internet: { status: "checking", detail: "Testing connection & server latency..." },
    browser: { status: "checking", detail: "Checking browser compatibility..." },
    screen: { status: "checking", detail: "Checking screen size & fullscreen support..." },
    proctoring: { status: "checking", detail: "Verifying tab focus & anti-cheat readiness..." },
  });
  const [isRunning, setIsRunning] = useState(false);

  const getScreenCheck = useCallback(() => {
    const width = typeof window !== "undefined" ? window.innerWidth : 0;
    const height = typeof window !== "undefined" ? window.innerHeight : 0;
    const fsSupported = Boolean(
      typeof document !== "undefined" &&
        (document.documentElement?.requestFullscreen ||
          document.documentElement?.webkitRequestFullscreen ||
          document.documentElement?.mozRequestFullScreen ||
          document.documentElement?.msRequestFullscreen)
    );
    const isDomFullscreen = Boolean(
      typeof document !== "undefined" &&
        (document.fullscreenElement ||
          document.webkitFullscreenElement ||
          document.mozFullScreenElement ||
          document.msFullscreenElement)
    );
    const isBrowserFullscreen = Boolean(
      typeof window !== "undefined" &&
        ((window.matchMedia && window.matchMedia("(display-mode: fullscreen)").matches) ||
          (window.screen?.width &&
            window.screen?.height &&
            window.innerWidth >= window.screen.width - 2 &&
            window.innerHeight >= window.screen.height - 2))
    );
    const isCurrentlyFullscreen = isDomFullscreen || isBrowserFullscreen;

    if (!fsSupported) {
      return {
        status: "fail",
        detail: `Fullscreen API unavailable (${width}×${height}). Please use a desktop browser.`,
      };
    }
    if (!isCurrentlyFullscreen) {
      return {
        status: "fail",
        detail: `Full-screen mode is OFF (${width}×${height}). Click "Enable Full-Screen" to continue.`,
      };
    }
    if (width < 768) {
      return {
        status: "warn",
        detail: `Full-screen active, but viewport is small (${width}×${height}). Desktop width (≥ 768px) recommended.`,
      };
    }
    return {
      status: "pass",
      detail: `Full-screen active (${width}×${height}) • Ready`,
    };
  }, []);

  const handleEnableFullscreen = async () => {
    try {
      const el = document.documentElement;
      if (el.requestFullscreen) await el.requestFullscreen();
      else if (el.webkitRequestFullscreen) await el.webkitRequestFullscreen();
      else if (el.mozRequestFullScreen) await el.mozRequestFullScreen();
      else if (el.msRequestFullscreen) await el.msRequestFullscreen();
    } catch (_) {}
    setChecks((prev) => ({ ...prev, screen: getScreenCheck() }));
  };

  const runChecks = useCallback(async () => {
    setIsRunning(true);
    const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

    setChecks({
      internet: { status: "checking", detail: "Testing connection & server latency..." },
      browser: { status: "checking", detail: "Checking browser compatibility..." },
      screen: { status: "checking", detail: "Checking screen size & fullscreen mode..." },
      proctoring: { status: "checking", detail: "Verifying tab focus & anti-cheat readiness..." },
    });

    // 1. Internet & Server connectivity check
    let internetStatus;
    const internetStart = performance.now();
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      internetStatus = {
        status: "fail",
        detail: "You appear to be offline. Check your internet connection and re-run.",
      };
    } else {
      const apiBase = (import.meta?.env?.VITE_API_URL || "").replace(/\/+$/, "");
      const healthUrl = apiBase ? `${apiBase}/api/v1/health` : "/api/v1/health";
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 6000);
      const started = performance.now();
      try {
        const res = await fetch(`${healthUrl}?_t=${Date.now()}`, {
          method: "GET",
          cache: "no-store",
          signal: controller.signal,
        });
        clearTimeout(timeoutId);
        const ms = Math.round(performance.now() - started);
        if (res.ok) {
          internetStatus =
            ms > 2000
              ? { status: "warn", detail: `Connected, but latency is high (${ms} ms).` }
              : { status: "pass", detail: `Connected to server (${ms} ms latency)` };
        } else {
          internetStatus = {
            status: "fail",
            detail: `Server responded with status ${res.status}. Please retry.`,
          };
        }
      } catch (err) {
        clearTimeout(timeoutId);
        internetStatus = {
          status: "fail",
          detail:
            err?.name === "AbortError"
              ? "Connection timed out while reaching the server."
              : "Unable to reach the server. Check your internet connection.",
        };
      }
    }
    const elapsedInternet = performance.now() - internetStart;
    if (elapsedInternet < 350) await delay(350 - elapsedInternet);
    setChecks((prev) => ({ ...prev, internet: internetStatus }));

    // 2. Browser check
    await delay(260);
    const browserInfo = detectBrowser();
    const hasCoreApis =
      typeof window !== "undefined" &&
      "fetch" in window &&
      "WebSocket" in window &&
      "localStorage" in window;
    const browserStatus =
      browserInfo.supported && hasCoreApis
        ? { status: "pass", detail: `${browserInfo.name} detected (supported)` }
        : { status: "fail", detail: `${browserInfo.name} is missing required APIs. Please use Chrome, Edge, or Firefox.` };
    setChecks((prev) => ({ ...prev, browser: browserStatus }));

    // 3. Screen & active Fullscreen check
    await delay(260);
    setChecks((prev) => ({ ...prev, screen: getScreenCheck() }));

    // 4. Proctoring / Tab-focus check
    await delay(260);
    const isVisible = typeof document !== "undefined" ? document.visibilityState === "visible" : true;
    const isFocused = typeof document !== "undefined" && document.hasFocus ? document.hasFocus() : true;
    const proctoringStatus =
      isVisible && isFocused
        ? {
            status: "pass",
            detail: isProctoredSession
              ? "Tab active & focused • Ready for proctored mode"
              : "Tab active & focused • Anti-cheat readiness verified",
          }
        : {
            status: "warn",
            detail: "Please keep this browser tab active and in focus before starting.",
          };
    setChecks((prev) => ({ ...prev, proctoring: proctoringStatus }));
    setIsRunning(false);
  }, [isProctoredSession, getScreenCheck]);

  useEffect(() => {
    runChecks();
  }, [runChecks]);

  // Auto-update tab focus & online/offline status without forcing manual re-run
  useEffect(() => {
    const onFocusOrVisible = () => {
      const isVisible = document.visibilityState === "visible";
      const isFocused = document.hasFocus ? document.hasFocus() : true;
      setChecks((prev) => ({
        ...prev,
        proctoring:
          isVisible && isFocused
            ? {
                status: "pass",
                detail: isProctoredSession
                  ? "Tab active & focused • Ready for proctored mode"
                  : "Tab active & focused • Anti-cheat readiness verified",
              }
            : {
                status: "warn",
                detail: "Please keep this browser tab active and in focus before starting.",
              },
      }));
    };
    const onResizeOrFullscreen = () => {
      setChecks((prev) => ({
        ...prev,
        screen: getScreenCheck(),
      }));
    };
    const onOffline = () => {
      setChecks((prev) => ({
        ...prev,
        internet: { status: "fail", detail: "Internet connection lost. Reconnect and re-run checks." },
      }));
    };
    const onOnline = () => runChecks();

    window.addEventListener("focus", onFocusOrVisible);
    window.addEventListener("blur", onFocusOrVisible);
    document.addEventListener("visibilitychange", onFocusOrVisible);
    document.addEventListener("fullscreenchange", onResizeOrFullscreen);
    document.addEventListener("webkitfullscreenchange", onResizeOrFullscreen);
    window.addEventListener("resize", onResizeOrFullscreen);
    window.addEventListener("offline", onOffline);
    window.addEventListener("online", onOnline);
    return () => {
      window.removeEventListener("focus", onFocusOrVisible);
      window.removeEventListener("blur", onFocusOrVisible);
      document.removeEventListener("visibilitychange", onFocusOrVisible);
      document.removeEventListener("fullscreenchange", onResizeOrFullscreen);
      document.removeEventListener("webkitfullscreenchange", onResizeOrFullscreen);
      window.removeEventListener("resize", onResizeOrFullscreen);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
    };
  }, [isProctoredSession, runChecks, getScreenCheck]);

  const items = [
    { key: "internet", label: "Internet & Server Connection", Icon: Wifi, ...checks.internet },
    { key: "browser", label: "Browser Compatibility", Icon: Globe, ...checks.browser },
    { key: "screen", label: "Screen & Fullscreen Readiness", Icon: Monitor, ...checks.screen },
    { key: "proctoring", label: "Tab Focus & Anti-Cheat Readiness", Icon: ShieldCheck, ...checks.proctoring },
  ];

  const hasChecking = items.some((i) => i.status === "checking");
  const hasBlockingFail = items.some((i) => i.status === "fail");
  const canProceed = !isRunning && !hasChecking && !hasBlockingFail;

  const renderBadge = (status) => {
    if (status === "checking") {
      return (
        <span style={{ display: "inline-flex", alignItems: "center", gap: "5px", color: "#4f46e5", fontSize: "12px", fontWeight: 700 }}>
          <Loader2 size={15} className="animate-spin" style={{ animation: "spin 1s linear infinite" }} /> Checking
        </span>
      );
    }
    if (status === "pass") {
      return (
        <span style={{ display: "inline-flex", alignItems: "center", gap: "5px", color: "#15803d", fontSize: "12px", fontWeight: 700 }}>
          <CheckCircle2 size={15} /> Passed
        </span>
      );
    }
    if (status === "warn") {
      return (
        <span style={{ display: "inline-flex", alignItems: "center", gap: "5px", color: "#b45309", fontSize: "12px", fontWeight: 700 }}>
          <AlertTriangle size={15} /> Warning
        </span>
      );
    }
    return (
      <span style={{ display: "inline-flex", alignItems: "center", gap: "5px", color: "#dc2626", fontSize: "12px", fontWeight: 700 }}>
        <XCircle size={15} /> Failed
      </span>
    );
  };

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 999999,
        backgroundColor: "rgba(15, 23, 42, 0.72)",
        backdropFilter: "blur(8px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "16px",
      }}
    >
      <style>{"@keyframes spin { to { transform: rotate(360deg); } }"}</style>
      <div
        style={{
          background: "#ffffff",
          borderRadius: "18px",
          width: "min(560px, calc(100vw - 32px))",
          boxShadow: "0 25px 60px -12px rgba(15, 23, 42, 0.35)",
          border: "1px solid #e2e8f0",
          overflow: "hidden",
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: "20px 24px 16px",
            borderBottom: "1px solid #e2e8f0",
            background: "linear-gradient(135deg, #eef2ff 0%, #f8fafc 100%)",
          }}
        >
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              fontSize: "11px",
              fontWeight: 800,
              letterSpacing: "0.06em",
              color: "#4338ca",
              background: "#e0e7ff",
              padding: "4px 10px",
              borderRadius: "999px",
              marginBottom: "10px",
            }}
          >
            <ShieldCheck size={13} />
            <span>PRE-TASK SYSTEM CHECK</span>
          </div>
          <h2 style={{ margin: 0, fontSize: "19px", fontWeight: 800, color: "#0f172a" }}>
            Ready to start?
          </h2>
          <p style={{ margin: "4px 0 0", fontSize: "13px", color: "#475569" }}>
            {taskTitle} • Running quick checks before opening the{" "}
            {isBatchCoursework ? "task" : "practice problem"}.
          </p>
        </div>

        {/* Checklist */}
        <div style={{ padding: "18px 24px", display: "flex", flexDirection: "column", gap: "10px" }}>
          {items.map(({ key, label, Icon, status, detail }) => {
            const borderColor =
              status === "pass"
                ? "#bbf7d0"
                : status === "fail"
                ? "#fecaca"
                : status === "warn"
                ? "#fde68a"
                : "#e2e8f0";
            const bgColor =
              status === "pass"
                ? "#f0fdf4"
                : status === "fail"
                ? "#fef2f2"
                : status === "warn"
                ? "#fffbeb"
                : "#f8fafc";
            const iconColor =
              status === "pass"
                ? "#16a34a"
                : status === "fail"
                ? "#dc2626"
                : status === "warn"
                ? "#d97706"
                : "#4f46e5";

            return (
              <div
                key={key}
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "10px 12px",
                  padding: "12px 14px",
                  borderRadius: "12px",
                  border: `1px solid ${borderColor}`,
                  background: bgColor,
                  transition: "all 0.2s ease",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "12px", minWidth: "180px", flex: "1 1 180px" }}>
                  <div
                    style={{
                      width: "34px",
                      height: "34px",
                      borderRadius: "10px",
                      background: "#ffffff",
                      border: `1px solid ${borderColor}`,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      flexShrink: 0,
                      color: iconColor,
                    }}
                  >
                    <Icon size={17} />
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: "13.5px", fontWeight: 700, color: "#0f172a" }}>
                      {label}
                    </div>
                    <div style={{ fontSize: "12px", color: "#475569", marginTop: "2px" }}>
                      {detail}
                    </div>
                  </div>
                </div>
                <div style={{ flexShrink: 0, display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "flex-end", gap: "8px", marginLeft: "auto" }}>
                  {key === "screen" && status === "fail" && (
                    <button
                      type="button"
                      onClick={handleEnableFullscreen}
                      style={{
                        padding: "5px 10px",
                        borderRadius: "7px",
                        border: "1px solid #4f46e5",
                        background: "#4f46e5",
                        color: "#ffffff",
                        fontSize: "11.5px",
                        fontWeight: 700,
                        cursor: "pointer",
                        whiteSpace: "nowrap",
                      }}
                    >
                      Enable Full-Screen
                    </button>
                  )}
                  {renderBadge(status)}
                </div>
              </div>
            );
          })}

          {hasBlockingFail && (
            <div
              style={{
                marginTop: "4px",
                padding: "10px 12px",
                borderRadius: "10px",
                background: "#fef2f2",
                border: "1px solid #fecaca",
                color: "#991b1b",
                fontSize: "12.5px",
                fontWeight: 600,
              }}
            >
              Please resolve the failed check(s) above and click <strong>Re-run Checks</strong> to continue.
            </div>
          )}
        </div>

        {/* Footer */}
        <div
          style={{
            padding: "14px 24px",
            borderTop: "1px solid #e2e8f0",
            background: "#f8fafc",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "10px",
            flexWrap: "wrap",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <button
              type="button"
              onClick={onCancel}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                padding: "9px 14px",
                borderRadius: "10px",
                border: "1px solid #cbd5e1",
                background: "#ffffff",
                color: "#334155",
                fontSize: "13px",
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              <ArrowLeft size={14} />
              <span>Back</span>
            </button>
            <button
              type="button"
              onClick={runChecks}
              disabled={isRunning}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                padding: "9px 14px",
                borderRadius: "10px",
                border: "1px solid #c7d2fe",
                background: "#eef2ff",
                color: "#4338ca",
                fontSize: "13px",
                fontWeight: 700,
                cursor: isRunning ? "not-allowed" : "pointer",
                opacity: isRunning ? 0.65 : 1,
              }}
            >
              <RefreshCw size={14} style={isRunning ? { animation: "spin 0.9s linear infinite" } : undefined} />
              <span>{isRunning ? "Re-checking..." : "Re-run Checks"}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onPass}
            disabled={!canProceed}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "8px",
              padding: "10px 18px",
              borderRadius: "10px",
              border: "none",
              background: canProceed
                ? "linear-gradient(135deg, #4f46e5 0%, #4338ca 100%)"
                : "#cbd5e1",
              color: "#ffffff",
              fontSize: "13.5px",
              fontWeight: 700,
              cursor: canProceed ? "pointer" : "not-allowed",
              boxShadow: canProceed ? "0 4px 12px rgba(79, 70, 229, 0.25)" : "none",
              transition: "all 0.15s ease",
            }}
          >
            <span>
              {isProctoredSession
                ? isBatchCoursework
                  ? "Proceed to Full-Screen & Start Task"
                  : "Proceed to Full-Screen & Start Practice"
                : isBatchCoursework
                ? "Continue to Task"
                : "Continue to Practice"}
            </span>
            <ArrowRight size={15} />
          </button>
        </div>
      </div>
    </div>
  );
}
