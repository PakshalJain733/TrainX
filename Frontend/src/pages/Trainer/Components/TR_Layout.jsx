import React, { useState, useEffect, useRef, Suspense } from "react";
import { Outlet, useNavigate, useLocation } from "react-router-dom";
import {
  Bell,
  PanelLeft,
  LogOut,
  Calendar,
  AlertTriangle,
  CheckCircle2,
  FileText,
  Trash2,
  Key,
  Clock,
  User,
  Check,
  X
} from "lucide-react";
import { TrainerSidebar } from "./TR_Sidebar";
import GlobalHeaderSearch from "../../../components/Common/GlobalHeaderSearch";
import RouteLoadingFallback from "../../../components/Common/RouteLoadingFallback";
import { apiFetch, logoutAndClearAuth } from "../../../utils/api";
import { MOBILE_DRAWER_BREAKPOINT } from "../../../hooks/useMobileDrawer";
import ChangePasswordModal from "../../../components/ui/ChangePasswordModal";
import FullNotificationModal from "../../../components/ui/FullNotificationModal";
import NotificationDetailModal from "../../../components/ui/NotificationDetailModal";
import NotificationDropdown from "../../../components/ui/NotificationDropdown";
import BroadcastToast from "../../../components/ui/BroadcastToast";
import AppTooltip from "../../../components/ui/AppTooltip";
import "../Styles/TR_Layout.css";

export function TrainerLayout() {
  const navigate = useNavigate();
  const { pathname } = useLocation();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [fullNotifOpen, setFullNotifOpen] = useState(false);
  const [selectedNotifModal, setSelectedNotifModal] = useState(null);
  const [showPasswordModal, setShowPasswordModal] = useState(false);

  const headerRightRef = useRef(null);

  // User Profile Resolution
  const resolveUser = (rawUser) => {
    let localUser = {};
    try {
      localUser = JSON.parse(sessionStorage.getItem("user") || localStorage.getItem("user")) || {};
    } catch (_e) {}
    const u = rawUser || {};
    const rawName = localUser.name || localUser.fullName || u.name || u.fullName;
    const email = localUser.email || u.email || "trainer@pvppcoe.ac.in";
    let name = rawName;
    if (!name || name.includes("@")) {
      const src = (email && email.includes("@")) ? email.split("@")[0] : "";
      if (src) {
        name = src
          .replace(/[0-9_.-]+/g, " ")
          .trim()
          .split(" ")
          .filter(Boolean)
          .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
          .join(" ");
      }
    }
    return { ...localUser, ...u, name: name || "Trainer", email };
  };

  const [user, setUser] = useState(() => resolveUser(null));

  useEffect(() => {
    apiFetch("/auth/me")
      .then((res) => {
        if (res && res.data) {
          setUser(resolveUser(res.data));
        }
      })
      .catch(() => {});
  }, []);

  // Notifications State
  const [notifications, setNotifications] = useState([]);

  useEffect(() => {
    const loadTrainerNotifs = async () => {
      try {
        const [dbRes, broadcastRes] = await Promise.all([
          apiFetch("/notifications").catch(() => null),
          apiFetch("/shared-content?type=broadcast").catch(() => null),
        ]);
        const dbItems = Array.isArray(dbRes?.data) ? dbRes.data : [];
        const bItems = Array.isArray(broadcastRes?.data) ? broadcastRes.data : (Array.isArray(broadcastRes) ? broadcastRes : []);
        const rawItems = [...dbItems, ...bItems];
        const mapped = rawItems.map((b) => ({
          id: b.id || b.db_id || `notif_${String(b.title || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '_')}_${String(b.created_at || '').trim().replace(/[^a-z0-9]/g, '_')}`,
          title: b.title || "Announcement",
          desc: b.message || b.desc || "",
          message: b.message || b.desc || "",
          time: b.time || b.created_at || "Recent",
          created_at: b.created_at || b.time,
          unread: b.unread !== undefined ? Boolean(b.unread) : true,
          type: b.type || "broadcast",
          category: b.category || "Broadcast",
          target: b.target || "All Batches",
          priority: b.priority || "General Notice",
          created_by_name: b.created_by_name || "Admin",
          sender_role: b.sender_role || "Admin",
          actionUrl: b.actionUrl || b.action_url || undefined,
          actionLabel: b.actionLabel || b.action_label || undefined,
          actionColor: b.actionColor || b.action_color || undefined,
        }));
        const seen = new Set();
        const unique = mapped.filter((item) => {
          const k = String(item.id || item.title);
          if (seen.has(k)) return false;
          seen.add(k);
          return true;
        });
        setNotifications(unique);
      } catch (_e) {}
    };

    loadTrainerNotifs();
    const interval = setInterval(loadTrainerNotifs, 8000);
    window.addEventListener("portal_broadcast_updated", loadTrainerNotifs);
    window.addEventListener("new_broadcast_notification", loadTrainerNotifs);
    return () => {
      clearInterval(interval);
      window.removeEventListener("portal_broadcast_updated", loadTrainerNotifs);
      window.removeEventListener("new_broadcast_notification", loadTrainerNotifs);
    };
  }, []);

  const hasUnreadNotif = notifications.some((n) => n.unread);

  // Close menus on outside click & navigation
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

  useEffect(() => {
    setNotifOpen(false);
    setProfileOpen(false);
    setMobileOpen(false);
  }, [pathname]);

  const getInitials = (name) => {
    if (!name || typeof name !== "string") return "TR";
    const parts = name.trim().split(" ");
    if (parts.length >= 2) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    return name.slice(0, 2).toUpperCase();
  };

  const userInitials = getInitials(user?.name);

  const toggleSidebar = () => {
    if (window.innerWidth <= MOBILE_DRAWER_BREAKPOINT) {
      setMobileOpen((o) => !o);
    } else {
      setCollapsed((c) => !c);
    }
  };

  const handleLogout = () => {
    logoutAndClearAuth();
    navigate("/login", { replace: true });
  };

  return (
    <div className="trainer-layout">
      {/* Mobile Drawer Backdrop */}
      {mobileOpen && (
        <div className="sidebar-backdrop" onClick={() => setMobileOpen(false)} />
      )}

      {/* Sidebar */}
      <TrainerSidebar
        collapsed={collapsed}
        mobileOpen={mobileOpen}
        onClose={() => setMobileOpen(false)}
      />

      {/* Content Area */}
      <div className="trainer-content">
        <main className="trainer-main">
          {/* Main Integrated White Rounded Card */}
          <div className="trainer-page-card">
            {/* Header Bar */}
            <header className="trainer-header">
              <div className="trainer-header__left">
                <AppTooltip text="Toggle sidebar" position="bottom">
                  <button
                    type="button"
                    className="trainer-header__sidebar-toggle"
                    onClick={toggleSidebar}
                    aria-label="Toggle sidebar"
                  >
                    <PanelLeft size={20} />
                  </button>
                </AppTooltip>

                <GlobalHeaderSearch role="trainer" />
              </div>

              <div className="trainer-header__right" ref={headerRightRef}>
                {/* Notifications Bell */}
                <div className="trainer-header__notif-wrap">
                  <button
                    className="trainer-header__icon-btn"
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
                    <Bell size={21} className="trainer-header__bell-icon" />
                    {hasUnreadNotif && <span className="trainer-header__notification-dot"></span>}
                  </button>

                  {notifOpen && (
                    <NotificationDropdown
                      onClose={() => setNotifOpen(false)}
                      onUnreadChange={() => {}}
                      onOpenViewAll={() => {
                        setNotifOpen(false);
                        navigate("/trainer/notifications");
                      }}
                      defaultRoute="/trainer/notifications"
                      notifications={notifications}
                      setNotifications={setNotifications}
                      onSelectNotification={(n) => setSelectedNotifModal(n)}
                    />
                  )}
                </div>

                {/* Profile Pill with Dropdown */}
                <div className="trainer-header__user-wrap">
                  <button
                    className="trainer-header__user"
                    onClick={() => {
                      setNotifOpen(false);
                      setProfileOpen((o) => !o);
                    }}
                    aria-label="User menu"
                  >
                    <div className="trainer-header__avatar" aria-label={`User ${user?.name}`}>
                      {userInitials}
                    </div>
                    <div className="trainer-header__user-info">
                      <span className="trainer-header__name">{user?.name || "Trainer"}</span>
                    </div>
                  </button>

                  {profileOpen && (
                    <div className="trainer-header__profile-dropdown">
                      <div className="trainer-header__profile-top">
                        <div className="trainer-header__profile-avatar">{userInitials}</div>
                        <div className="trainer-header__profile-info">
                          <span className="trainer-header__profile-name">{user?.name}</span>
                          <span className="trainer-header__profile-sub">{user?.email}</span>
                        </div>
                      </div>
                      <div className="trainer-header__profile-divider" />
                      <button
                        className="trainer-header__profile-item"
                        onClick={() => {
                          setProfileOpen(false);
                          navigate("/trainer/profile");
                        }}
                      >
                        <User size={15} />
                        View Profile
                      </button>
                      <button
                        className="trainer-header__profile-item"
                        onClick={() => {
                          setProfileOpen(false);
                          setShowPasswordModal(true);
                        }}
                      >
                        <Key size={15} />
                        Change Password
                      </button>
                      <button
                        className="trainer-header__profile-item trainer-header__profile-item--danger"
                        onClick={() => {
                          setProfileOpen(false);
                          handleLogout();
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

            {/* Page Body */}
            <div className="trainer-card-body">
              <Suspense fallback={<RouteLoadingFallback />}>
                <Outlet />
              </Suspense>
            </div>
          </div>
        </main>
      </div>

      {/* Change Password Modal */}
      {showPasswordModal && (
        <ChangePasswordModal onClose={() => setShowPasswordModal(false)} />
      )}

      <BroadcastToast />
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
          setNotifications((prev) =>
            prev.map((n) => (n.id === id ? { ...n, unread: false } : n))
          );
          await apiFetch(`/notifications/${id}/read`, { method: "PUT" }).catch(() => {});
        }}
        onDelete={async (id) => {
          setNotifications((prev) => prev.filter((n) => n.id !== id));
          await apiFetch(`/notifications/${id}`, { method: "DELETE" }).catch(() => {});
        }}
        onNavigate={(path) => navigate(path)}
      />
    </div>
  );
}

export default TrainerLayout;
