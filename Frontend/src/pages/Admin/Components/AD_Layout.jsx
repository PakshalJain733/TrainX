import { useState, useEffect, useRef, Suspense } from "react";
import { Outlet, useNavigate, useLocation, Link } from "react-router-dom";
import { Bell, PanelLeft, UserCog, LogOut, CheckCheck, Trash2, Calendar, AlertTriangle, CheckCircle2, FileText, Check, Key, Clock, User } from "lucide-react";
import { AdminSidebar } from "./AD_Sidebar";
import GlobalHeaderSearch from "../../../components/Common/GlobalHeaderSearch";
import RouteLoadingFallback from "../../../components/Common/RouteLoadingFallback";
import "../Styles/AD_Layout.css";
import ChangePasswordModal from "../../../components/ui/ChangePasswordModal";
import BroadcastToast from "../../../components/ui/BroadcastToast";
import FullNotificationModal from "../../../components/ui/FullNotificationModal";
import NotificationDetailModal from "../../../components/ui/NotificationDetailModal";
import DesktopNotificationToggle from "../../../components/Common/DesktopNotificationToggle";
import AppTooltip from "../../../components/ui/AppTooltip";
import { apiFetch, getApiBaseUrl, getAuthToken } from "../../../utils/api";

function NotificationDropdown({ onClose, onUnreadChange, onOpenViewAll, notifications, setNotifications, onNavigate, onSelectNotification }) {
  const [activeTab, setActiveTab] = useState("all");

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

  const handleMarkAllRead = async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, unread: false })));
    await apiFetch("/notifications/read-all", { method: "PUT" }).catch(() => {});
  };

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

  const visibleNotifications = notifications.filter((n) => {
    if (activeTab === "unread") return n.unread;
    return true;
  });

  const getIcon = (n) => {
    const type = (n.type || "").toLowerCase();
    const titleLower = (n.title || "").toLowerCase();

    if (titleLower.includes("placement") || titleLower.includes("drive") || titleLower.includes("goldman") || type === "calendar") {
      return (
        <div className="notif-colorful-icon-box notif-icon-rose">
          <Calendar size={18} />
        </div>
      );
    }
    if (titleLower.includes("quiz") || titleLower.includes("test") || titleLower.includes("ia-") || type === "quiz" || type === "document") {
      return (
        <div className="notif-colorful-icon-box notif-icon-blue">
          <FileText size={18} />
        </div>
      );
    }
    if (type === "success" || titleLower.includes("success") || titleLower.includes("completed")) {
      return (
        <div className="notif-colorful-icon-box notif-icon-emerald">
          <CheckCircle2 size={18} />
        </div>
      );
    }
    return (
      <div className="notif-colorful-icon-box notif-icon-amber">
        <AlertTriangle size={18} />
      </div>
    );
  };

  const renderTitle = (n) => {
    const title = n.title || "";
    const titleLower = title.toLowerCase();
    const isBroadcast = titleLower.includes("broadcast") || n.type === "broadcast";

    if (isBroadcast) {
      let cleanTitle = title
        .replace(/📢/g, "")
        .replace(/\[Broadcast\]/gi, "")
        .replace(/\[Notice\]/gi, "")
        .trim();

      return (
        <div className="notif-card-title-text">
          <span className="notif-broadcast-badge">
            📢 [Broadcast]
          </span>{" "}
          <span className="notif-title-main">{cleanTitle}</span>
        </div>
      );
    }
    return <div className="notif-card-title-text">{title}</div>;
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
            <div className="notif-header-subtitle">
              {unreadCount > 0 ? `${unreadCount} unread alert${unreadCount > 1 ? "s" : ""}` : "No unread alerts"}
            </div>
          </div>
        </div>
        <div className="notif-header-actions-right" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <DesktopNotificationToggle compact />
          <button
            className="notif-mark-read-btn"
            onClick={handleMarkAllRead}
            disabled={unreadCount === 0}
            style={{ opacity: unreadCount === 0 ? 0.5 : 1, cursor: unreadCount === 0 ? "default" : "pointer" }}
          >
            <Check size={14} className="notif-check-icon" /> Mark read
          </button>
        </div>
      </div>

      {/* Pill Tabs */}
      <div className="notif-tabs-pills">
        <button
          className={`notif-tab-pill ${activeTab === "all" ? "active" : ""}`}
          onClick={() => setActiveTab("all")}
        >
          All ({totalCount})
        </button>
        <button
          className={`notif-tab-pill ${activeTab === "unread" ? "active" : ""}`}
          onClick={() => setActiveTab("unread")}
        >
          Unread ({unreadCount})
        </button>
      </div>

      {/* List - Small Form Preview Cards */}
      <div className="notif-list-wrap">
        {visibleNotifications.length === 0 ? (
          <div style={{ padding: "24px", textAlign: "center", color: "#64748b", fontSize: "0.875rem" }}>
            No notifications to display
          </div>
        ) : (
          visibleNotifications.slice(0, 5).map((n) => {
            return (
              <div
                key={n.id}
                className={`notif-list-card ${n.unread ? "unread" : ""}`}
                onClick={() => {
                  if (n.unread) toggleSingleRead(n.id);
                  if (n.actionUrl) {
                    if (onClose) onClose();
                    if (onNavigate) onNavigate(n.actionUrl);
                    return;
                  }
                  if (onClose) onClose();
                  if (onSelectNotification) {
                    onSelectNotification(n);
                  }
                }}
              >
                {getIcon(n)}

                <div className="notif-card-main-content">
                  <div className="notif-card-title-row">
                    {renderTitle(n)}
                  </div>

                  <div className="notif-card-time-row">
                    <Clock size={11} className="notif-time-icon" />
                    <span>{n.time}</span>
                  </div>

                  {n.actionUrl && (
                    <div style={{ marginTop: '6px' }}>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (n.unread) toggleSingleRead(n.id);
                          if (onClose) onClose();
                          if (onNavigate) onNavigate(n.actionUrl);
                        }}
                        style={{
                          background: n.actionColor || '#2563eb',
                          color: '#ffffff',
                          border: 'none',
                          borderRadius: '6px',
                          padding: '4px 10px',
                          fontSize: '11px',
                          fontWeight: 700,
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px'
                        }}
                      >
                        {n.actionLabel || 'Review & Approve →'}
                      </button>
                    </div>
                  )}
                </div>

                <button
                  className="notif-delete-top-right"
                  onClick={(e) => { e.stopPropagation(); handleDeleteItem(e, n.id); }}
                  title="Delete notification"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            );
          })
        )}
      </div>

      {/* Footer */}
      <div className="notif-footer-wrap">
        <button
          className="notif-view-all-btn"
          onClick={() => {
            if (onClose) onClose();
            if (onOpenViewAll) onOpenViewAll();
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

const defaultNotificationsList = [];

export default function AdminLayout() {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [fullNotifOpen, setFullNotifOpen] = useState(false);
  const [selectedNotifModal, setSelectedNotifModal] = useState(null);
  const [isChangePasswordOpen, setIsChangePasswordOpen] = useState(false);
  const [notifications, setNotifications] = useState(defaultNotificationsList);
  const hasUnreadNotif = notifications.some((n) => n.unread);

  useEffect(() => {
    const loadNotifications = async () => {
      try {
        const dbNotifsRes = await apiFetch("/notifications").catch(() => null);
        if (dbNotifsRes && Array.isArray(dbNotifsRes.data) && dbNotifsRes.data.length > 0) {
          setNotifications(dbNotifsRes.data);
          return;
        }

        const [broadcastRes, pendingUsersRes, c2cRes] = await Promise.all([
          apiFetch("/admin/broadcast").catch(() => null),
          apiFetch("/admin/pending-users").catch(() => null),
          apiFetch("/trainings/enrollments?approval_status=pending").catch(() => null),
        ]);

        const notifItems = [];

        // 1. Live Pending User Approvals (Students, Mentors, Coordinators)
        const pendingUsers = Array.isArray(pendingUsersRes?.data)
          ? pendingUsersRes.data
          : (Array.isArray(pendingUsersRes) ? pendingUsersRes : []);

        if (pendingUsers.length > 0) {
          pendingUsers.forEach((u) => {
            const roleStr = String(u.role || 'student').toUpperCase();
            const deptStr = u.department ? ` · ${u.department}` : '';
            const yearStr = u.year ? ` (${u.year}${u.division ? ` Div ${u.division}` : ''})` : '';
            notifItems.push({
              id: `pending-user-${u.id}`,
              title: `👤 Approval Needed: ${u.name} (${roleStr})`,
              desc: `${u.name}${deptStr}${yearStr} has completed registration and is awaiting account approval.`,
              message: `${u.name} (${u.email || u.mobile_number || 'N/A'}) registered as ${roleStr} in ${u.department || 'General'}${yearStr}. Action required: Review and approve or reject this user account.`,
              time: u.created_at ? new Date(u.created_at).toLocaleString() : 'Action Required',
              unread: true,
              type: 'alert',
              target: u.department || 'Campus Users',
              priority: 'High Priority',
              created_by_name: u.name,
              actionUrl: '/admin/approve-users',
              actionLabel: 'Review & Approve →',
              actionColor: '#2563eb'
            });
          });
        }

        // 2. Live Pending Training / C2C Course Registrations
        const c2cPending = Array.isArray(c2cRes?.data)
          ? c2cRes.data
          : (Array.isArray(c2cRes?.enrollments) ? c2cRes.enrollments : (Array.isArray(c2cRes) ? c2cRes : []));
        const pendingC2CList = c2cPending.filter(
          (e) => String(e.approval_status || e.approvalStatus || '').toLowerCase() === 'pending'
        );
        if (pendingC2CList.length > 0) {
          notifItems.push({
            id: 'pending-c2c-enrollments',
            title: `🎓 ${pendingC2CList.length} Training Registration(s) Pending Approval`,
            desc: `${pendingC2CList.length} student course application(s) have submitted verification/payment proof and are waiting for your approval.`,
            message: `${pendingC2CList.length} training enrollment(s) are awaiting approval. Review fee receipts and approve students.`,
            time: 'Action Required',
            unread: true,
            type: 'calendar',
            target: 'Trainings / C2C',
            priority: 'Action Required',
            created_by_name: 'Training Desk',
            actionUrl: '/admin/c2c-enrollments',
            actionLabel: 'Review Enrollments →',
            actionColor: '#059669'
          });
        }

        // 3. Real Broadcasts / Announcements
        const rawBroadcasts = Array.isArray(broadcastRes?.data)
          ? broadcastRes.data
          : (Array.isArray(broadcastRes) ? broadcastRes : []);

        const serverBroadcasts = rawBroadcasts
          .filter((b) => {
            const role = String(b.sender_role || "").toLowerCase();
            const creator = String(b.created_by_name || "").toLowerCase();
            // Do not notify admin of announcements that admin himself created
            if (role.includes("admin") || creator.includes("admin")) {
              return false;
            }
            return true;
          })
          .map((b) => ({
            id: b.id || `notif-${Math.random()}`,
            title: b.title || "Announcement",
            desc: b.message || b.desc || b.description || "",
            message: b.message || b.desc || "",
            time: b.time || (b.created_at ? new Date(b.created_at).toLocaleString() : "Today"),
            unread: b.unread !== undefined ? Boolean(b.unread) : true,
            type: b.type || (b.title?.toLowerCase().includes("broadcast") ? "broadcast" : "alert"),
            target: b.target || "All Batches",
            priority: b.priority || "General Notice",
            created_by_name: b.created_by_name || "Admin",
          }));

        notifItems.push(...serverBroadcasts);

        // De-duplicate items by id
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
        console.warn("[AD_Layout] Notification load notice:", err);
      }
    };

    loadNotifications();
    const interval = setInterval(loadNotifications, 8000);
    window.addEventListener("adminNotifPrefsUpdated", loadNotifications);
    window.addEventListener("userProfileUpdated", loadNotifications);

    return () => {
      clearInterval(interval);
      window.removeEventListener("adminNotifPrefsUpdated", loadNotifications);
      window.removeEventListener("userProfileUpdated", loadNotifications);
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

  const getInitials = (name) => {
    if (!name || typeof name !== "string") return "AD";
    const parts = name.trim().split(" ").filter(Boolean);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    }
    return parts[0] ? parts[0].slice(0, 2).toUpperCase() : "AD";
  };

  const formatDisplayName = (rawName, email) => {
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
    return "Administrator";
  };

  const resolveAdminUser = (freshData = null) => {
    try {
      let stored = {};
      try {
        stored = JSON.parse(sessionStorage.getItem("user") || localStorage.getItem("user") || "{}");
      } catch (_) {}

      // Clean up stale adminProfile if it doesn't match the active session user
      let adminProf = {};
      try {
        const parsed = JSON.parse(sessionStorage.getItem("adminProfile") || localStorage.getItem("adminProfile") || "{}");
        if (parsed && ((stored.id && parsed.id === stored.id) || (stored.email && parsed.email === stored.email))) {
          adminProf = parsed;
        } else {
          sessionStorage.removeItem("adminProfile");
          localStorage.removeItem("adminProfile");
        }
      } catch (_) {}

      const u = freshData || {};
      const rawName = u.name || u.fullName || u.full_name || stored.name || stored.fullName || stored.full_name || adminProf.name;
      const email = u.email || stored.email || adminProf.email || "";
      const name = formatDisplayName(rawName, email);
      const role = u.role || stored.role || adminProf.role || "College Administrator";
      const avatar = u.avatar || u.avatar_url || u.profile_pic || stored.avatar || stored.avatar_url || stored.profile_pic || adminProf.avatar || null;

      return {
        ...stored,
        ...u,
        name,
        email,
        role,
        avatar,
        initials: getInitials(name),
      };
    } catch (_) {
      return {
        name: "Administrator",
        email: "",
        role: "College Administrator",
        avatar: null,
        initials: "AD",
      };
    }
  };

  const [user, setUser] = useState(() => resolveAdminUser(null));

  const fetchUser = async () => {
    try {
      const token = getAuthToken();
      if (!token) return;

      let freshData = null;
      try {
        const meRes = await apiFetch("/auth/me");
        if (meRes && (meRes.data || meRes.user)) {
          freshData = meRes.data || meRes.user;
        }
      } catch (_) {}

      if (!freshData) {
        try {
          const profRes = await apiFetch("/admin/profile");
          if (profRes && (profRes.data || profRes.user)) {
            freshData = profRes.data || profRes.user;
          }
        } catch (_) {}
      }

      if (freshData) {
        const resolved = resolveAdminUser(freshData);
        setUser(resolved);
        try {
          const currentStored = JSON.parse(sessionStorage.getItem("user") || localStorage.getItem("user") || "{}");
          const merged = { ...currentStored, ...freshData, name: resolved.name };
          sessionStorage.setItem("user", JSON.stringify(merged));
          if (localStorage.getItem("user")) {
            localStorage.setItem("user", JSON.stringify(merged));
          }
        } catch (_) {}
      }
    } catch (err) {
      console.warn("Could not fetch admin profile for header:", err);
    }
  };

  useEffect(() => {
    fetchUser();
    const handleProfileUpdate = () => {
      setUser(resolveAdminUser(null));
      fetchUser();
    };
    window.addEventListener("userProfileUpdated", handleProfileUpdate);
    window.addEventListener("storage", handleProfileUpdate);
    return () => {
      window.removeEventListener("userProfileUpdated", handleProfileUpdate);
      window.removeEventListener("storage", handleProfileUpdate);
    };
  }, []);

  const navigate = useNavigate();
  const { pathname } = useLocation();

  useEffect(() => {
    setNotifOpen(false);
    setProfileOpen(false);
    setMobileOpen(false);
  }, [pathname]);

  const toggleSidebar = () => {
    if (window.innerWidth <= 768) {
      setMobileOpen((o) => !o);
    } else {
      setCollapsed((c) => !c);
    }
  };

  return (
    <div className="admin-layout">
      {mobileOpen && (
        <div className="sidebar-backdrop" onClick={() => setMobileOpen(false)} />
      )}
      <AdminSidebar
        collapsed={collapsed}
        mobileOpen={mobileOpen}
        onClose={() => setMobileOpen(false)}
      />

      <div className="admin-content">
        <main className="admin-main">
          {/* ONE BIG ROUNDED CORNER CARD CONTAINING HEADER & CONTENT */}
          <div className="admin-page-card">

            {/* Integrated Header Bar Inside the Card */}
            <header className="admin-header">
              <div className="admin-header__left">
                <AppTooltip text="Toggle sidebar" position="bottom">
                  <button
                    className="admin-header__sidebar-toggle"
                    onClick={toggleSidebar}
                    aria-label="Toggle sidebar"
                  >
                    <PanelLeft size={20} />
                  </button>
                </AppTooltip>


                <GlobalHeaderSearch role="admin" />
              </div>

              <div className="admin-header__right" ref={headerRightRef}>

                {/* Notification Bell Dropdown Wrap */}
                <div className="admin-header__notif-wrap">
                  <button
                    className="admin-header__icon-btn"
                    aria-label="Notifications"
                    onClick={() => {
                      setProfileOpen(false);
                      setNotifOpen((o) => !o);
                    }}
                    title="Notifications"
                  >
                    <Bell size={21} className="admin-header__bell-icon" />
                    {hasUnreadNotif && <span className="admin-header__notification-dot"></span>}
                  </button>

                  {notifOpen && (
                    <NotificationDropdown
                      onClose={() => setNotifOpen(false)}
                      onUnreadChange={() => { }}
                      onOpenViewAll={() => setFullNotifOpen(true)}
                      notifications={notifications}
                      setNotifications={setNotifications}
                      onSelectNotification={(n) => setSelectedNotifModal(n)}
                      onNavigate={(path) => {
                        setNotifOpen(false);
                        navigate(path);
                      }}
                    />
                  )}
                </div>

                {/* Profile section with dropdown */}
                <div className="admin-header__user-wrap">
                  <button
                    className="admin-header__user"
                    onClick={() => {
                      setNotifOpen(false);
                      setProfileOpen((o) => !o);
                    }}
                    aria-label="User menu"
                  >
                    <div className="admin-header__avatar" aria-label={`User profile ${user.name}`}>
                      {user.avatar ? (
                        <img src={user.avatar} alt={user.name} style={{ width: "100%", height: "100%", borderRadius: "50%", objectFit: "cover" }} />
                      ) : (
                        user.initials || getInitials(user.name)
                      )}
                    </div>
                    <div className="admin-header__user-info">
                      <span className="admin-header__name">{user.name || "Administrator"}</span>
                    </div>
                  </button>

                  {profileOpen && (
                    <>
                      <div className="admin-header__profile-dropdown">
                        <div className="admin-header__profile-top">
                          <div className="admin-header__profile-avatar">
                            {user.avatar ? (
                              <img src={user.avatar} alt={user.name} style={{ width: "100%", height: "100%", borderRadius: "50%", objectFit: "cover" }} />
                            ) : (
                              user.initials || getInitials(user.name)
                            )}
                          </div>
                          <div className="admin-header__profile-info">
                            <span className="admin-header__profile-name">{user.name}</span>
                            <span className="admin-header__profile-sub">{user.email || user.role || "College Administrator"}</span>
                          </div>
                        </div>
                        <div className="admin-header__profile-divider" />
                        <button
                          className="admin-header__profile-item"
                          onClick={() => {
                            setProfileOpen(false);
                            navigate("/admin/profile");
                          }}
                        >
                          <User size={15} />
                          View Profile
                        </button>
                        <button
                          className="admin-header__profile-item"
                          onClick={() => {
                            setProfileOpen(false);
                            setIsChangePasswordOpen(true);
                          }}
                        >
                          <Key size={15} />
                          Change Password
                        </button>
                        <button
                          className="admin-header__profile-item admin-header__profile-item--danger"
                          onClick={() => {
                            setProfileOpen(false);
                            navigate("/");
                          }}
                        >
                          <LogOut size={15} />
                          Logout
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </header>

            {/* Page Content Body */}
            <div className="admin-card-body">
              <Suspense fallback={<RouteLoadingFallback />}>
                <Outlet />
              </Suspense>
            </div>

          </div>
        </main>
      </div>
      <BroadcastToast />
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
      <FullNotificationModal
        isOpen={fullNotifOpen}
        onClose={() => setFullNotifOpen(false)}
        notifications={notifications}
        setNotifications={setNotifications}
        onNavigate={(path) => navigate(path)}
      />
      <ChangePasswordModal
        isOpen={isChangePasswordOpen}
        onClose={() => setIsChangePasswordOpen(false)}
      />
    </div>
  );
}
