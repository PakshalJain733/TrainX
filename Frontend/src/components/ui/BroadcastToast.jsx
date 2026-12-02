import React, { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { Megaphone, X, Bell, ChevronRight, Video } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { cleanSimpleTitle } from "../../utils/browserNotification";
import { parsePortalDate } from "../../utils/dateTime";
import "./BroadcastToast.css";

export default function BroadcastToast() {
  const [toast, setToast] = useState(null);
  const navigate = useNavigate();

  useEffect(() => {
    const shouldShow = (notif) => {
      if (!notif) return false;
      if (notif.is_self_sent) return false;

      let curRole = "";
      let curUserId = null;
      try {
        curRole = String(sessionStorage.getItem("role") || "").toLowerCase();
        const curUser = JSON.parse(sessionStorage.getItem("user") || "{}");
        curUserId = curUser.id || curUser.userId;
      } catch (_) {}

      // Do not display if the logged-in user themselves authored this notification
      const actorId = notif.actor_user_id || notif.created_by;
      if (curUserId && actorId && String(curUserId) === String(actorId)) {
        return false;
      }

      // 5-Hour Rule: Do not pop up if late by 5+ hours
      const rawDate = notif.created_at || notif.createdAt || notif.time;
      if (rawDate) {
        const parsedDate = parsePortalDate(rawDate);
        if (parsedDate) {
          const age = Date.now() - parsedDate.getTime();
          if (age > 5 * 60 * 60 * 1000) {
            return false;
          }
        }
      }

      return true;
    };

    const handleNewBroadcast = (event) => {
      if (event && event.detail && shouldShow(event.detail)) {
        setToast(event.detail);
      }
    };

    const handleStorageChange = (e) => {
      if (e.key === "app_broadcast_notifications" && e.newValue) {
        try {
          const list = JSON.parse(e.newValue);
          if (Array.isArray(list) && list.length > 0 && shouldShow(list[0])) {
            setToast(list[0]);
          }
        } catch (err) {}
      }
    };

    window.addEventListener("new_broadcast_notification", handleNewBroadcast);
    window.addEventListener("storage", handleStorageChange);

    return () => {
      window.removeEventListener("new_broadcast_notification", handleNewBroadcast);
      window.removeEventListener("storage", handleStorageChange);
    };
  }, []);

  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => {
        setToast(null);
      }, 8000);
      return () => clearTimeout(timer);
    }
  }, [toast]);

  if (!toast) return null;

  const handleToastClick = () => {
    setToast(null);
    const userRole = (sessionStorage.getItem("role") || localStorage.getItem("role") || "student").toLowerCase();
    let target = toast.actionUrl || toast.action_url;
    if (target) {
      if (target.includes('/academic-quiz') || target.includes('/academic-quizzes') || target === '/student/quizzes') {
        target = '/student/quiz';
      } else if (target.endsWith('/help') || target === '/super-admin/tickets') {
        const roleTicketRoute =
          userRole === "super_admin" || userRole === "superadmin" ? "/super-admin/tickets" :
          userRole === "admin" || userRole === "college_admin" ? "/admin/help" :
          userRole === "mentor" || userRole === "faculty" ? "/mentor/help" :
          userRole === "coordinator" ? "/coordinator/help" :
          userRole === "trainer" ? "/trainer/help" :
          "/student/help?tab=tickets";
        const rolePrefix = roleTicketRoute.split('/').slice(0, 2).join('/');
        if (!target.startsWith(rolePrefix)) target = roleTicketRoute;
      }
      navigate(target);
      return;
    }
    if (userRole === "student") {
      navigate("/student/notifications");
    } else if (userRole === "coordinator") {
      navigate("/coordinator/notifications");
    } else if (userRole === "admin" || userRole === "college_admin") {
      navigate("/admin/notifications");
    } else if (userRole === "mentor") {
      navigate("/mentor/notifications");
    }
  };

  const isMeetingCall = Boolean(
    (toast.title && (toast.title.toLowerCase().includes("meeting call") || toast.title.toLowerCase().includes("meeting scheduled") || toast.title.toLowerCase().includes("meeting"))) ||
    (toast.desc && (toast.desc.includes("meet.google.com") || toast.desc.includes("scheduled mentorship meeting")))
  );

  const isScheduledMeeting = Boolean(
    (toast.title && toast.title.toLowerCase().includes("scheduled")) ||
    (toast.desc && toast.desc.toLowerCase().includes("scheduled mentorship meeting"))
  );

  // Extract any meet link if present
  let meetUrl = null;
  if (isMeetingCall && toast.desc) {
    const match = toast.desc.match(/https?:\/\/[^\s)]+/);
    if (match) meetUrl = match[0];
  }

  const handleJoinCall = (e) => {
    e.stopPropagation();
    if (meetUrl) {
      window.open(meetUrl, "_blank", "noopener,noreferrer");
      setToast(null);
    } else {
      handleToastClick();
    }
  };

  return createPortal(
    <div className="broadcast-toast-container" role="alert" aria-live="assertive">
      <div className={`broadcast-toast-card ${isMeetingCall ? "broadcast-toast-meeting-card" : ""}`}>
        <div className="broadcast-toast-header">
          <div className={`broadcast-toast-badge ${isMeetingCall ? "broadcast-badge-meeting" : ""}`}>
            {isMeetingCall ? (
              <Video size={14} className="broadcast-toast-icon" />
            ) : (
              <Megaphone size={14} className="broadcast-toast-icon" />
            )}
            <span>
              {isScheduledMeeting 
                ? "Scheduled Meeting Alert" 
                : (isMeetingCall 
                    ? "Incoming Mentor Call" 
                    : (toast.category 
                        ? `${toast.category} Notice` 
                        : (toast.type === "quiz" ? "Quiz Notice" : (toast.type === "task" ? "Task Notice" : "New Notice"))))}
            </span>
          </div>
          <button 
            className="broadcast-toast-close"
            onClick={(e) => {
              e.stopPropagation();
              setToast(null);
            }}
            title="Dismiss"
          >
            <X size={16} />
          </button>
        </div>

        <div className="broadcast-toast-body" onClick={handleToastClick}>
          <h4 className="broadcast-toast-title">{cleanSimpleTitle(toast.title || "Announcement Alert")}</h4>
          <p className="broadcast-toast-desc">
            {cleanSimpleTitle(toast.desc || toast.body || toast.message)}
          </p>

          <div className="broadcast-toast-footer">
            {isMeetingCall && meetUrl ? (
              <button
                type="button"
                className="broadcast-join-meeting-btn"
                onClick={handleJoinCall}
              >
                <Video size={14} />
                <span>Join Meeting Now</span>
              </button>
            ) : (
              <>
                {toast.priority && (
                  <span className="broadcast-priority-tag">{toast.priority}</span>
                )}
                <span className="broadcast-view-link">
                  {toast.actionLabel || toast.action_label || "View Details"} <ChevronRight size={14} />
                </span>
              </>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
