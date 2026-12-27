import React, { useEffect, useState } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { getAuthToken } from "../../utils/api";
import { roleFromAccessToken, getRoleFlags } from "../../utils/authRole";

/**
 * Enterprise Production-Ready Protected Route Guard.
 * Enforces authenticated tokens and validates role-based access control (RBAC).
 * Also reacts to cross-tab login/logout changes in localStorage so a tab can
 * never display one role's UI while authenticated as another role.
 */
export default function ProtectedRoute({ allowedRoles = [], children }) {
  const location = useLocation();
  const [, setAuthTick] = useState(0);

  useEffect(() => {
    const syncAndRecheck = () => {
      try {
        const lsToken = localStorage.getItem("token") || localStorage.getItem("authToken") || localStorage.getItem("auth_token");
        const lsUser = localStorage.getItem("user");
        if (lsToken) {
          sessionStorage.setItem("token", lsToken);
        }
        if (lsUser) {
          sessionStorage.setItem("user", lsUser);
        }
      } catch (_e) {
        // Storage access handled gracefully
      }
      setAuthTick((t) => t + 1);
    };

    const onStorage = (e) => {
      if (!e.key || ["token", "authToken", "auth_token", "user", "role"].includes(e.key)) {
        syncAndRecheck();
      }
    };

    const onVisible = () => {
      if (document.visibilityState === "visible") {
        syncAndRecheck();
      }
    };

    window.addEventListener("storage", onStorage);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("storage", onStorage);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  // Prefer active token from localStorage so cross-tab role switches stay consistent
  const token =
    localStorage.getItem("token") ||
    localStorage.getItem("authToken") ||
    localStorage.getItem("auth_token") ||
    getAuthToken();

  // Retrieve authenticated user object (prefer localStorage to stay aligned with the active token)
  let user = null;
  try {
    const rawUser = localStorage.getItem("user") || sessionStorage.getItem("user");
    if (rawUser) user = JSON.parse(rawUser);
  } catch (_e) {
    user = null;
  }

  // Always trust the role encoded in the active JWT token when present
  const jwtRole = token ? roleFromAccessToken(token) : null;
  if (token && jwtRole) {
    user = { ...(user || {}), role: jwtRole };
  }

  // If unauthenticated or token is missing, redirect to login
  if (!token || !user || !user.role) {
    return <Navigate to="/" state={{ from: location }} replace />;
  }

  const { userRole, isSuperAdmin, isAdmin, isCoordinator, isTrainer, isMentor, isStudent } = getRoleFlags(user.role);

  // Check if role is authorized
  let isAllowed = false;
  if (!allowedRoles || allowedRoles.length === 0) {
    isAllowed = true;
  } else {
    for (const reqRole of allowedRoles) {
      const canonical = String(reqRole).toLowerCase();
      if ((canonical === "superadmin" || canonical === "super_admin") && isSuperAdmin) isAllowed = true;
      if ((canonical === "admin" || canonical === "college_admin" || canonical === "hod") && (isAdmin || isSuperAdmin)) isAllowed = true;
      if (canonical === "coordinator" && (isCoordinator || isSuperAdmin)) isAllowed = true;
      if ((canonical === "trainer" || canonical === "instructor") && (isTrainer || isSuperAdmin)) isAllowed = true;
      if ((canonical === "mentor" || canonical === "faculty") && (isMentor || isSuperAdmin)) isAllowed = true;
      if (canonical === "student" && (isStudent || isSuperAdmin)) isAllowed = true;
      if (userRole === canonical) isAllowed = true;
    }
  }

  if (!isAllowed) {
    // Redirect immediately to the active user's real dashboard
    if (isSuperAdmin) return <Navigate to="/super-admin" replace />;
    if (isAdmin) return <Navigate to="/admin" replace />;
    if (isCoordinator) return <Navigate to="/coordinator" replace />;
    if (isTrainer) return <Navigate to="/trainer" replace />;
    if (isMentor) return <Navigate to="/mentor" replace />;
    return <Navigate to="/student" replace />;
  }

  return children;
}
