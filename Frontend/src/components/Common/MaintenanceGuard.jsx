import React from "react";
import { Link, Navigate } from "react-router-dom";
import { Wrench, ArrowLeft, ShieldCheck, Activity, Zap } from "lucide-react";
import { useSystemMaintenance } from "../../context/SystemMaintenanceContext";
import "./MaintenanceGuard.css";

export default function MaintenanceGuard({ moduleKey, children }) {
  const { config, isModuleActive, isModuleEnabled, getModuleConfig } = useSystemMaintenance();

  const active = isModuleActive(moduleKey);

  if (active) {
    return <>{children}</>;
  }

  const moduleConfig = getModuleConfig(moduleKey);
  const isSwitchedOff = !config?.globalEmergencyMode && !isModuleEnabled(moduleKey);

  let homeRoute = "/";
  try {
    const raw = sessionStorage.getItem("user") || localStorage.getItem("user");
    if (raw) {
      const user = JSON.parse(raw);
      const role = String(user?.role || "").toLowerCase();
      if (role.includes("super")) homeRoute = "/super-admin";
      else if (role.includes("admin")) homeRoute = "/admin";
      else if (role.includes("mentor")) homeRoute = "/mentor";
      else if (role.includes("coord")) homeRoute = "/coordinator";
      else if (role.includes("trainer")) homeRoute = "/trainer";
      else if (role.includes("student")) homeRoute = "/student";
    }
  } catch (e) {
    homeRoute = "/";
  }

  if (isSwitchedOff) {
    return <Navigate to={homeRoute} replace />;
  }

  return (
    <div className="mg-wrapper">
      <div className="mg-card">
        <div className="mg-card-banner">
          <div className="mg-icon-box">
            <Wrench size={26} strokeWidth={2} />
          </div>
          <div className="mg-status-badge">
            <span className="mg-status-dot" />
            <span>Scheduled Maintenance</span>
          </div>
        </div>

        <div className="mg-card-body">
          <h1 className="mg-title">
            {moduleConfig.name || "Module Under Maintenance"}
          </h1>

          <p className="mg-subtitle">
            {moduleConfig.message || "We are performing routine maintenance on this module. Please check back shortly."}
          </p>

          <div className="mg-tiles">
            <div className="mg-tile">
              <div className="mg-tile-icon mg-tile-icon--amber">
                <Activity size={16} />
              </div>
              <div className="mg-tile-label">Service Status</div>
              <div className="mg-tile-value">In Progress</div>
            </div>

            <div className="mg-tile">
              <div className="mg-tile-icon mg-tile-icon--green">
                <ShieldCheck size={16} />
              </div>
              <div className="mg-tile-label">Your Data</div>
              <div className="mg-tile-value">Safe &amp; Saved</div>
            </div>

            <div className="mg-tile">
              <div className="mg-tile-icon mg-tile-icon--blue">
                <Zap size={16} />
              </div>
              <div className="mg-tile-label">Availability</div>
              <div className="mg-tile-value">Restores Soon</div>
            </div>
          </div>

          <div className="mg-actions-row">
            <Link to={homeRoute} className="mg-btn-home">
              <ArrowLeft size={15} />
              <span>Back to Dashboard</span>
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
