import { useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import {
  Bell, Trash2, Calendar, AlertTriangle, CheckCircle2,
  FileText, Clock, Video, ClipboardList, Code2
} from "lucide-react";
import { apiFetch } from "../../utils/api";
import { cleanSimpleTitle, formatNotificationTime } from "../../utils/browserNotification";

export default function NotificationDropdown({
  onClose,
  onUnreadChange,
  onOpenViewAll,
  notifications = [],
  setNotifications,
  onSelectNotification,
  defaultRoute = "/student/notifications"
}) {
  const navigate = useNavigate();
  const autoCloseTimerRef = useRef(null);

  const startAutoCloseTimer = () => {
    if (autoCloseTimerRef.current) clearTimeout(autoCloseTimerRef.current);
    autoCloseTimerRef.current = setTimeout(() => {
      if (onClose) onClose();
    }, 5000);
  };

  const clearAutoCloseTimer = () => {
    if (autoCloseTimerRef.current) clearTimeout(autoCloseTimerRef.current);
  };

  useEffect(() => {
    startAutoCloseTimer();
    return () => clearAutoCloseTimer();
  }, []);

  const unreadCount = notifications.filter((n) => n.unread).length;
  const totalCount = notifications.length;

  useEffect(() => {
    if (onUnreadChange) {
      onUnreadChange(unreadCount > 0);
    }
  }, [unreadCount, onUnreadChange]);

  const handleDeleteItem = async (e, id) => {
    e.stopPropagation();
    setNotifications((prev) => prev.filter((n) => n.id !== id));
    await apiFetch(`/notifications/${id}`, { method: "DELETE" }).catch(() => {});
  };

  const handleClearAll = async () => {
    const ids = notifications.map((n) => n.id);
    setNotifications([]);
    await apiFetch("/notifications/clear-all", {
      method: "DELETE",
      body: JSON.stringify({ ids }),
    }).catch(() => {});
  };

  const toggleSingleRead = async (id) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, unread: false } : n))
    );
    await apiFetch(`/notifications/${id}/read`, { method: "PUT" }).catch(() => {});
  };

  const getIcon = (n) => {
    const type = (n.type || "").toLowerCase();
    const titleLower = (n.title || "").toLowerCase();
    const catLower = (n.category || "").toLowerCase();

    if (titleLower.includes("meeting") || titleLower.includes("session") || titleLower.includes("call") || type === "video" || type === "meeting") {
      return (
        <div className="notif-colorful-icon-box notif-icon-emerald">
          <Video size={17} />
        </div>
      );
    }
    if (titleLower.includes("practice") || titleLower.includes("coding") || titleLower.includes("problem") || catLower.includes("coding")) {
      return (
        <div className="notif-colorful-icon-box notif-icon-blue">
          <Code2 size={17} />
        </div>
      );
    }
    if (titleLower.includes("task") || titleLower.includes("assignment") || catLower === "task" || type === "task") {
      return (
        <div className="notif-colorful-icon-box notif-icon-blue">
          <ClipboardList size={17} />
        </div>
      );
    }
    if (titleLower.includes("quiz") || titleLower.includes("test") || titleLower.includes("assessment") || type === "quiz" || type === "document") {
      return (
        <div className="notif-colorful-icon-box notif-icon-amber">
          <FileText size={17} />
        </div>
      );
    }
    if (titleLower.includes("placement") || titleLower.includes("drive") || type === "calendar") {
      return (
        <div className="notif-colorful-icon-box notif-icon-rose">
          <Calendar size={17} />
        </div>
      );
    }
    if (type === "success" || titleLower.includes("success") || titleLower.includes("completed")) {
      return (
        <div className="notif-colorful-icon-box notif-icon-emerald">
          <CheckCircle2 size={17} />
        </div>
      );
    }
    if (type === "alert" || titleLower.includes("warning") || titleLower.includes("urgent")) {
      return (
        <div className="notif-colorful-icon-box notif-icon-amber">
          <AlertTriangle size={17} />
        </div>
      );
    }
    return (
      <div className="notif-colorful-icon-box notif-icon-blue">
        <Bell size={17} />
      </div>
    );
  };

  return (
    <div
      className="notif-dropdown-box"
      onMouseEnter={clearAutoCloseTimer}
      onMouseLeave={startAutoCloseTimer}
    >
      {/* Header */}
      <div className="notif-header">
        <div className="notif-header-left">
          <div className="notif-header-icon-wrap">
            <Bell size={20} className="notif-header-bell" />
            {unreadCount > 0 && <span className="notif-header-dot"></span>}
          </div>
          <div className="notif-header-text">
            <div className="notif-header-title">Notifications</div>
          </div>
        </div>
      </div>

      {/* List - Small Form Preview Cards */}
      <div className="notif-list-wrap">
        {notifications.length === 0 ? (
          <div style={{ padding: "24px", textAlign: "center", color: "#64748b", fontSize: "0.875rem" }}>
            No notifications to display
          </div>
        ) : (
          notifications.slice(0, 5).map((n) => (
            <div
              key={n.id}
              className={`notif-list-card ${n.unread ? "unread" : ""}`}
              onClick={() => {
                if (n.unread) toggleSingleRead(n.id);
                if (onClose) onClose();
                if (onSelectNotification) onSelectNotification(n);
              }}
            >
              {getIcon(n)}

              <div className="notif-card-main-content">
                <div className="notif-card-title-row">
                  <div className="notif-card-title-text">
                    <span className="notif-title-main">{cleanSimpleTitle(n.title || "")}</span>
                  </div>
                </div>

                <div className="notif-card-time-row">
                  <Clock size={11} className="notif-time-icon" />
                  <span>{formatNotificationTime(n.created_at || n.time)}</span>
                </div>
              </div>

              <button
                className="notif-delete-top-right"
                onClick={(e) => { e.stopPropagation(); handleDeleteItem(e, n.id); }}
                title="Delete notification"
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))
        )}
      </div>

      {/* Footer */}
      <div className="notif-footer-wrap">
        <button
          className="notif-view-all-btn"
          onClick={() => {
            if (onClose) onClose();
            if (onOpenViewAll) {
              onOpenViewAll();
            } else {
              navigate(defaultRoute);
            }
          }}
        >
          View all
        </button>
        <button
          className="notif-clear-all-btn"
          onClick={handleClearAll}
          disabled={totalCount === 0}
          style={{ opacity: totalCount === 0 ? 0.5 : 1, cursor: totalCount === 0 ? "default" : "pointer" }}
        >
          Clear all
        </button>
      </div>
    </div>
  );
}
