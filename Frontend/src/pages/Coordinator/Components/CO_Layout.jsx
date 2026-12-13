import { useState, useEffect, useRef, Suspense } from "react";
import { Outlet, useNavigate, useLocation, Link } from "react-router-dom";
import { Bell, PanelLeft, UserCog, LogOut, Check, Calendar, AlertTriangle, CheckCircle2, FileText, Trash2, Key, Clock, User } from "lucide-react";
import { CoordinatorSidebar } from "./CO_Sidebar";
import GlobalHeaderSearch from "../../../components/Common/GlobalHeaderSearch";
import RouteLoadingFallback from "../../../components/Common/RouteLoadingFallback";
import { apiFetch, logoutAndClearAuth } from "../../../utils/api";
import { MOBILE_DRAWER_BREAKPOINT } from "../../../hooks/useMobileDrawer";
import ChangePasswordModal from "../../../components/ui/ChangePasswordModal";
import BroadcastToast from "../../../components/ui/BroadcastToast";
import FullNotificationModal from "../../../components/ui/FullNotificationModal";
import NotificationDetailModal from "../../../components/ui/NotificationDetailModal";
import NotificationDropdown from "../../../components/ui/NotificationDropdown";
import AppTooltip from "../../../components/ui/AppTooltip";
import "../Styles/CO_Layout.css";

const defaultNotificationsList = [];

export default function CoordinatorLayout() {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [fullNotifOpen, setFullNotifOpen] = useState(false);
  const [selectedNotifModal, setSelectedNotifModal] = useState(null);
  const [isChangePasswordOpen, setIsChangePasswordOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const hasUnreadNotif = notifications.some((n) => n.unread);

  useEffect(() => {
    const loadCoordinatorNotifs = async () => {
      try {
        const [notifRes, leaveRes] = await Promise.all([
          apiFetch("/coordinator/notifications").catch(() => null),
          apiFetch("/attendance/leave-requests").catch(() => null),
        ]);

        const notifItems = [];

        // 1. Pending Student Leave Requests Awaiting Coordinator Approval
        const leaves = Array.isArray(leaveRes?.data)
          ? leaveRes.data
          : (Array.isArray(leaveRes) ? leaveRes : []);
        const pendingLeaves = leaves.filter(
          (l) => String(l.status || '').toLowerCase() === 'pending'
        );
        pendingLeaves.forEach((l) => {
          const studentName = l.student_name || l.name || 'Student';
          notifItems.push({
            id: `pending-leave-${l.id}`,
            title: `📋 Leave Request: ${studentName}`,
            desc: `${studentName} requested ${l.days || 1} day(s) ${l.category || 'Leave'} (${l.start_date || 'Date'}): ${l.reason || 'Pending review'}`,
            message: `${studentName} has submitted a leave application for ${l.days || 1} day(s) (${l.start_date || ''} to ${l.end_date || l.start_date || ''}). Reason: ${l.reason || 'Personal'}. Please review and approve or reject.`,
            time: l.created_at || 'Action Required',
            created_at: l.created_at,
            unread: true,
            type: 'calendar',
            target: 'Attendance Desk',
            priority: 'High Priority',
            created_by_name: studentName,
            actionUrl: '/coordinator/requests',
            actionLabel: 'Review Request →',
            actionColor: '#059669',
          });
        });

        // 2. Announcements & Broadcasts
        const rawItems = Array.isArray(notifRes?.data) ? notifRes.data : (Array.isArray(notifRes) ? notifRes : []);
        const serverItems = rawItems.map((b) => ({
          id: b.id || b.db_id || `notif_${String(b.title || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '_')}_${String(b.created_at || '').trim().replace(/[^a-z0-9]/g, '_')}`,
          title: b.title || "Announcement",
          desc: b.message || b.desc || b.description || "",
          message: b.message || b.desc || "",
          time: b.time || b.created_at || "Today",
          created_at: b.created_at || b.time,
          unread: b.unread !== undefined ? Boolean(b.unread) : true,
          type: b.type || (b.title?.toLowerCase().includes("broadcast") ? "broadcast" : "alert"),
          target: b.target || "All Batches",
          priority: b.priority || "General Notice",
          created_by_name: b.created_by_name || "Admin",
          sender_role: b.sender_role || "Admin",
          actionUrl: b.actionUrl || b.action_url || undefined,
          actionLabel: b.actionLabel || b.action_label || undefined,
          actionColor: b.actionColor || b.action_color || undefined,
        }));

        notifItems.push(...serverItems);

        // De-duplicate by id
        const unique = [];
        const seenIds = new Set();
        for (const item of notifItems) {
          const key = String(item.id || item.title);
          if (!seenIds.has(key)) {
            seenIds.add(key);
            unique.push(item);
          }
        }

        setNotifications(unique);
      } catch (err) {
        console.warn("[CO_Layout] Error loading notifications:", err);
      }
    };

    loadCoordinatorNotifs();
    const interval = setInterval(loadCoordinatorNotifs, 8000);
    window.addEventListener("portal_broadcast_updated", loadCoordinatorNotifs);
    window.addEventListener("new_broadcast_notification", loadCoordinatorNotifs);

    return () => {
      clearInterval(interval);
      window.removeEventListener("portal_broadcast_updated", loadCoordinatorNotifs);
      window.removeEventListener("new_broadcast_notification", loadCoordinatorNotifs);
    };
  }, []);

  const headerRightRef = useRef(null);

  useEffect(() => {
    function handleClickOutside(event) {
      if (headerRightRef.current && !headerRightRef.current.contains(event.target)) {
        setNotifOpen(false);
        setProfileOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const formatDisplayName = (rawName, email, fallback = "Department Coordinator") => {
    if (typeof rawName === "string" && rawName.trim()) {
      const trimmed = rawName.trim();
      if (!trimmed.includes("@") && !/^[0-9a-f]{8,}$/i.test(trimmed)) {
        return trimmed;
      }
    }
    const source = (typeof email === "string" && email.includes("@")) ? email.split("@")[0] : "";
    if (source) {
      const cleaned = source.replace(/[0-9_.-]+/g, " ").trim();
      if (cleaned.length > 0) {
        return cleaned
          .split(" ")
          .filter(Boolean)
          .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
          .join(" ");
      }
    }
    return fallback;
  };

  const resolveUser = (rawUser) => {
    let localUser = {};
    let coordProf = {};
    try { localUser = JSON.parse(sessionStorage.getItem("user") || localStorage.getItem("user")) || {}; } catch { }
    try { coordProf = JSON.parse(sessionStorage.getItem("coordinatorProfile") || localStorage.getItem("coordinatorProfile")) || {}; } catch { }
    const u = rawUser || {};
    const rawName = coordProf.name || localUser.name || localUser.fullName || localUser.full_name || u.name || u.fullName || u.full_name;
    const email = coordProf.email || localUser.email || u.email || "coordinator@pvppcoe.ac.in";
    const name = formatDisplayName(rawName, email, "Department Coordinator");
    return { ...localUser, ...u, name, email };
  };

  const [user, setUser] = useState(() => resolveUser(null));

  useEffect(() => {
    apiFetch("/auth/me")
      .then((res) => {
        if (res && res.data) {
          setUser(resolveUser(res.data));
        }
      })
      .catch(() => { });
  }, []);

  useEffect(() => {
    const handleUpdate = () => {
      setUser(resolveUser(null));
      apiFetch("/auth/me")
        .then((res) => {
          if (res && res.data) setUser(resolveUser(res.data));
        })
        .catch(() => { });
    };
    window.addEventListener("userProfileUpdated", handleUpdate);
    window.addEventListener("storage", handleUpdate);
    return () => {
      window.removeEventListener("userProfileUpdated", handleUpdate);
      window.removeEventListener("storage", handleUpdate);
    };
  }, []);

  const navigate = useNavigate();
  const { pathname } = useLocation();

  useEffect(() => {
    setNotifOpen(false);
    setProfileOpen(false);
    setMobileOpen(false);
  }, [pathname]);

  const getInitials = (name) => {
    if (!name || typeof name !== "string") return "DC";
    const parts = name.trim().split(" ");
    if (parts.length >= 2) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    return name.slice(0, 2).toUpperCase();
  };

  const userInitials = getInitials(user.name);

  const toggleSidebar = () => {
    if (window.innerWidth <= MOBILE_DRAWER_BREAKPOINT) {
      setMobileOpen((o) => !o);
    } else {
      setCollapsed((c) => !c);
    }
  };

  return (
    <div className="coordinator-layout">
      {mobileOpen && (
        <div className="sidebar-backdrop" onClick={() => setMobileOpen(false)} />
      )}
      <CoordinatorSidebar
        collapsed={collapsed}
        mobileOpen={mobileOpen}
        onClose={() => setMobileOpen(false)}
      />

      <div className="coordinator-content">
        <main className="coordinator-main">
          <div className="coordinator-page-card">
            {/* Header */}
            <header className="coordinator-header">
              <div className="coordinator-header__left">
                <AppTooltip text="Toggle sidebar" position="bottom">
                  <button
                    className="coordinator-header__sidebar-toggle"
                    onClick={toggleSidebar}
                    aria-label="Toggle sidebar"
                  >
                    <PanelLeft size={20} />
                  </button>
                </AppTooltip>

                <GlobalHeaderSearch role="coordinator" />
              </div>

              <div className="coordinator-header__right" ref={headerRightRef}>
                <div className="coordinator-header__notif-wrap">
                  <button
                    className="coordinator-header__icon-btn"
                    aria-label="Notifications"
                    onClick={() => {
                      setProfileOpen(false);
                      const willOpen = !notifOpen;
                      setNotifOpen(willOpen);
                      if (willOpen && hasUnreadNotif) {
                        setNotifications((prev) => prev.map((n) => ({ ...n, unread: false })));
                        apiFetch("/notifications/read-all", { method: "PUT" }).catch(() => {});
                      }
                    }}
                    title="Notifications"
                  >
                    <Bell size={21} className="coordinator-header__bell-icon" />
                    {hasUnreadNotif && <span className="coordinator-header__notification-dot"></span>}
                  </button>

                  {notifOpen && (
                    <NotificationDropdown
                      onClose={() => setNotifOpen(false)}
                      onUnreadChange={() => { }}
                      onOpenViewAll={() => {
                        setNotifOpen(false);
                        navigate("/coordinator/notifications");
                      }}
                      defaultRoute="/coordinator/notifications"
                      notifications={notifications}
                      setNotifications={setNotifications}
                      onSelectNotification={(n) => setSelectedNotifModal(n)}
                    />
                  )}
                </div>

                <div className="coordinator-header__user-wrap">
                  <button
                    className="coordinator-header__user"
                    onClick={() => {
                      setNotifOpen(false);
                      setProfileOpen((o) => !o);
                    }}
                    aria-label="User menu"
                  >
                    <div className="coordinator-header__avatar">
                      {userInitials}
                    </div>
                    <div className="coordinator-header__user-info">
                      <span className="coordinator-header__name">{user.name || "Coordinator"}</span>
                    </div>
                  </button>

                  {profileOpen && (
                    <div className="coordinator-header__profile-dropdown">
                      <div className="coordinator-header__profile-top">
                        <div className="coordinator-header__profile-avatar">
                          {userInitials}
                        </div>
                        <div className="coordinator-header__profile-info">
                          <span className="coordinator-header__profile-name">{user.name}</span>
                          <span className="coordinator-header__profile-sub">{user.email}</span>
                        </div>
                      </div>
                      <div className="coordinator-header__profile-divider" />
                      <button
                        className="coordinator-header__profile-item"
                        onClick={() => {
                          setProfileOpen(false);
                          navigate("/coordinator/profile");
                        }}
                      >
                        <User size={15} />
                        View Profile
                      </button>
                      <button
                        className="coordinator-header__profile-item"
                        onClick={() => {
                          setProfileOpen(false);
                          setIsChangePasswordOpen(true);
                        }}
                      >
                        <Key size={15} />
                        Change Password
                      </button>
                      <button
                        className="coordinator-header__profile-item coordinator-header__profile-item--danger"
                        onClick={() => {
                          setProfileOpen(false);
                          logoutAndClearAuth();
                          navigate("/login", { replace: true });
                        }}
                      >
                        <LogOut size={15} />
                        Logout
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </header>

            {/* Main Content Body */}
            <div className="coordinator-card-body">
              <Suspense fallback={<RouteLoadingFallback />}>
                <Outlet />
              </Suspense>
            </div>
          </div>
        </main>
      </div>

      <ChangePasswordModal
        isOpen={isChangePasswordOpen}
        onClose={() => setIsChangePasswordOpen(false)}
      />
      <FullNotificationModal
        isOpen={fullNotifOpen}
        onClose={() => setFullNotifOpen(false)}
        notifications={notifications}
        setNotifications={setNotifications}
        onNavigate={(path) => navigate(path)}
      />
      <NotificationDetailModal
        notification={selectedNotifModal}
        onClose={() => setSelectedNotifModal(null)}
        onMarkRead={async (id) => {
          setNotifications((prev) => prev.map((n) => n.id === id ? { ...n, unread: !n.unread } : n));
          await apiFetch(`/notifications/${id}/read`, { method: "PUT" }).catch(() => {});
        }}
        onDelete={async (id) => {
          setNotifications((prev) => prev.filter((n) => n.id !== id));
          await apiFetch(`/notifications/${id}`, { method: "DELETE" }).catch(() => {});
        }}
        onNavigate={(path) => navigate(path)}
      />
      <BroadcastToast />
    </div>
  );
}
