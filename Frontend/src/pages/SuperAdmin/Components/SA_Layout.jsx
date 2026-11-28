import React, { useState, useEffect, useRef, Suspense } from 'react';
import { Outlet, useNavigate, useLocation, Link } from 'react-router-dom';
import { PanelLeft, Bell, Search, UserCog, LogOut, Check, Calendar, AlertTriangle, CheckCircle2, FileText, Trash2, Key, Clock, User } from "lucide-react";
import SuperAdminSidebar from "./SA_Sidebar";
import GlobalHeaderSearch from '../../../components/Common/GlobalHeaderSearch';
import RouteLoadingFallback from "../../../components/Common/RouteLoadingFallback";
import FullNotificationModal from "../../../components/ui/FullNotificationModal";
import ChangePasswordModal from '../../../components/ui/ChangePasswordModal';
import DesktopNotificationToggle from '../../../components/Common/DesktopNotificationToggle';
import AppTooltip from "../../../components/ui/AppTooltip";
import "../Styles/SA_Layout.css";
import { apiFetch, getApiBaseUrl, getAuthToken } from "../../../utils/api";

const defaultNotificationsList = [];

export const fetchSuperAdminNotifications = async () => {
  try {
    const [broadcastRes, pendingRes, secureCodeRes] = await Promise.all([
      apiFetch("/admin/broadcast").catch(() => null),
      apiFetch("/admin/pending-users").catch(() => null),
      apiFetch("/auth/secure-code-requests").catch(() => null),
    ]);

    const notifItems = [];

    // 1. Pending secure code requests from College Admins
    const rawCodeReqs = secureCodeRes && secureCodeRes.data && Array.isArray(secureCodeRes.data)
      ? secureCodeRes.data
      : (Array.isArray(secureCodeRes) ? secureCodeRes : []);
    const pendingCodes = rawCodeReqs.filter(r => r.status === 'Pending' || !r.status);
    pendingCodes.forEach(req => {
      notifItems.push({
        id: `secure-code-req-${req.id}`,
        title: `🔑 Secure Code Request: ${req.name || req.email}`,
        desc: `College Administrator registration request: ${req.name || 'User'} (${req.email}) has requested a Secure Authorization Code for self-registration${req.college_name ? ` at ${req.college_name}` : ''}.`,
        message: `College Administrator registration request: ${req.name || 'User'} (${req.email}) has requested a Secure Authorization Code for self-registration${req.college_name ? ` at ${req.college_name}` : ''}. Please generate an Admin secure code and provide it to them.`,
        time: req.created_at ? new Date(req.created_at).toLocaleDateString() : 'Pending Request',
        unread: true,
        type: 'key',
        target: 'Super Admin',
        priority: 'Urgent',
        created_by_name: req.name || 'Admin Requester',
        actionUrl: '/super-admin/users',
        actionLabel: 'Generate Secure Code →',
        actionColor: '#2563eb',
      });
    });

    // 2. Pending Admin user registrations alert
    const rawPending = pendingRes && pendingRes.data && Array.isArray(pendingRes.data)
      ? pendingRes.data
      : (Array.isArray(pendingRes) ? pendingRes : []);

    rawPending.forEach((u) => {
      notifItems.push({
        id: `pending-admin-user-${u.id}`,
        title: `👤 Admin Approval Needed: ${u.name}`,
        desc: `${u.name} (${u.college_name || 'College Admin'}) has completed registration and awaits account approval.`,
        message: `${u.name} (${u.email || u.mobile_number || 'N/A'}) registered as ${String(u.role || '').toUpperCase()} at ${u.college_name || 'Institution'}. Action required: Review and approve or reject this administrator.`,
        time: u.created_at ? new Date(u.created_at).toLocaleString() : 'Action Required',
        unread: true,
        type: 'alert',
        target: 'Super Admin',
        priority: 'High Priority',
        created_by_name: u.name,
        actionUrl: '/super-admin/approve-users',
        actionLabel: 'Review & Approve →',
        actionColor: '#d97706',
      });
    });

    // 3. Broadcast announcements
    if (broadcastRes && broadcastRes.data && Array.isArray(broadcastRes.data) && broadcastRes.data.length > 0) {
      const serverItems = broadcastRes.data.map((b) => ({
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
      notifItems.push(...serverItems);
    }

    const unique = [];
    const seenKeys = new Set();
    for (const item of notifItems) {
      const key = item.id || item.title.trim().toLowerCase();
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        unique.push(item);
      }
    }
    return unique;
  } catch (err) {
    console.error('[fetchSuperAdminNotifications error]', err);
    return [];
  }
};

function NotificationDropdown({ onClose, onUnreadChange, onOpenViewAll, notifications, setNotifications }) {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState("all");
  const [expandedId, setExpandedId] = useState(null);

  useEffect(() => {
    fetchSuperAdminNotifications().then((items) => {
      if (items && items.length > 0) {
        setNotifications(items);
      }
    });
  }, []);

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

  const handleMarkAllRead = () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, unread: false })));
  };

  const handleDeleteItem = (e, id) => {
    e.stopPropagation();
    setNotifications((prev) => prev.filter((n) => n.id !== id));
  };

  const handleClearAll = () => {
    setNotifications([]);
  };

  const toggleSingleRead = (id) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, unread: false } : n))
    );
  };

  const visibleNotifications = notifications.filter((n) => {
    if (activeTab === "unread") return n.unread;
    return true;
  });

  const getIcon = (n) => {
    const type = (n.type || "").toLowerCase();
    const titleLower = (n.title || "").toLowerCase();

    if (titleLower.includes("secure code") || titleLower.includes("code request") || type === "key") {
      return (
        <div className="notif-colorful-icon-box notif-icon-blue">
          <Key size={18} />
        </div>
      );
    }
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

      {/* List */}
      <div className="notif-list-wrap">
        {visibleNotifications.length === 0 ? (
          <div style={{ padding: "24px", textAlign: "center", color: "#64748b", fontSize: "0.875rem" }}>
            No notifications to display
          </div>
        ) : (
          visibleNotifications.slice(0, 5).map((n) => {
            const isExpanded = expandedId === n.id;
            return (
              <div
                key={n.id}
                className={`notif-list-card ${n.unread ? "unread" : ""}`}
                onClick={() => {
                  if (n.unread) toggleSingleRead(n.id);
                  if (n.actionUrl) {
                    if (onClose) onClose();
                    navigate(n.actionUrl);
                    return;
                  }
                  setExpandedId(isExpanded ? null : n.id);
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
                          if (onClose) onClose();
                          navigate(n.actionUrl);
                        }}
                        style={{
                          background: n.actionColor || '#d97706',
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
                        {n.actionLabel || 'Review & Approve Users →'}
                      </button>
                    </div>
                  )}

                  {isExpanded && (
                    <div className="notif-expanded-desc">
                      {(n.target || n.created_by_name || n.priority) && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '6px', fontSize: '11px', fontWeight: '700' }}>
                          {n.target && <span style={{ background: '#e0f2fe', color: '#0369a1', padding: '2px 8px', borderRadius: '6px' }}>🎯 For: {n.target}</span>}
                          {n.created_by_name && <span style={{ background: '#f3e8ff', color: '#7e22ce', padding: '2px 8px', borderRadius: '6px' }}>👤 By: {n.created_by_name}</span>}
                          {n.priority && <span style={{ background: '#fef3c7', color: '#b45309', padding: '2px 8px', borderRadius: '6px' }}>⚡ {n.priority}</span>}
                        </div>
                      )}
                      <div>
                        {n.message || n.desc || "No additional details available."}
                      </div>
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

export default function SuperAdminLayout() {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState(defaultNotificationsList);
  const [fullNotifOpen, setFullNotifOpen] = useState(false);
  const hasUnreadNotif = notifications.some((n) => n.unread);

  useEffect(() => {
    fetchSuperAdminNotifications().then((items) => {
      if (items && items.length > 0) {
        setNotifications(items);
      }
    });

    const handleFocus = () => {
      fetchSuperAdminNotifications().then((items) => {
        if (items && items.length > 0) {
          setNotifications(items);
        }
      });
    };
    window.addEventListener("focus", handleFocus);
    return () => window.removeEventListener("focus", handleFocus);
  }, []);
  const headerRightRef = useRef(null);

  const navigate = useNavigate();
  const { pathname } = useLocation();

  const loadProfile = () => {
    try {
      const stored = JSON.parse(sessionStorage.getItem('user') || '{}');
      const name = (typeof stored.name === 'string' && stored.name) || (typeof stored.email === 'string' && stored.email) || "Super Admin";
      const initials = typeof name === 'string' && name.trim()
        ? name.trim().split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase()
        : "SA";
      return {
        name,
        email: stored.email || "admin@trainingportal.com",
        initials: initials || "SA"
      };
    } catch (e) {
      return { name: "Super Admin", email: "admin@trainingportal.com", initials: "SA" };
    }
  };

  const [userProfile, setUserProfile] = useState(loadProfile);
  const [isChangePasswordOpen, setIsChangePasswordOpen] = useState(false);

  const fetchUser = async () => {
    try {
      const token = getAuthToken();
      if (!token) return;
      const res = await fetch(`${getApiBaseUrl()}/auth/me`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        const userObj = data.data || data.user;
        if (userObj) {
          const name = (typeof userObj.name === 'string' && userObj.name) || (typeof userObj.email === 'string' && userObj.email) || "Super Admin";
          const initials = typeof name === 'string' && name.trim()
            ? name.trim()
                .split(' ')
                .map(n => n[0])
                .join('')
                .substring(0, 2)
                .toUpperCase()
            : "SA";
          setUserProfile({
            name,
            email: userObj.email || "admin@trainingportal.com",
            initials: initials || "SA"
          });
          const curStored = JSON.parse(sessionStorage.getItem('user') || localStorage.getItem('user') || '{}');
          const merged = { ...curStored, ...userObj, name };
          sessionStorage.setItem('user', JSON.stringify(merged));
          if (localStorage.getItem('user')) localStorage.setItem('user', JSON.stringify(merged));
        }
      }
    } catch (err) {
      console.error("Error fetching SuperAdmin profile:", err);
    }
  };

  useEffect(() => {
    fetchUser();
    const handleProfileUpdate = () => {
      setUserProfile(loadProfile());
      fetchUser();
    };
    window.addEventListener("userProfileUpdated", handleProfileUpdate);
    return () => window.removeEventListener("userProfileUpdated", handleProfileUpdate);
  }, []);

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

  const toggleSidebar = () => {
    if (window.innerWidth <= 768) {
      setMobileOpen((o) => !o);
    } else {
      setCollapsed((c) => !c);
    }
  };

  const handleLogout = () => {
    sessionStorage.removeItem('token');
    sessionStorage.removeItem('authToken');
    sessionStorage.removeItem('user');
    sessionStorage.removeItem('role');
    navigate('/login');
  };

  return (
    <div className="sa-layout">
      {mobileOpen && (
        <div className="sidebar-backdrop" onClick={() => setMobileOpen(false)} />
      )}
      <SuperAdminSidebar
        collapsed={collapsed}
        mobileOpen={mobileOpen}
        onClose={() => setMobileOpen(false)}
      />

      <div className="sa-content">
        <main className="sa-main">
          {/* ONE BIG ROUNDED CORNER CARD CONTAINING HEADER & CONTENT */}
          <div className="sa-page-card">

            {/* Integrated Header Bar Inside the Card */}
            <header className="sa-header">
              <div className="sa-header__left">
                <AppTooltip text="Toggle sidebar" position="bottom">
                  <button
                    className="sa-header__sidebar-toggle"
                    onClick={toggleSidebar}
                    aria-label="Toggle sidebar"
                  >
                    <PanelLeft size={20} />
                  </button>
                </AppTooltip>

                <GlobalHeaderSearch role="superadmin" />
              </div>

              <div className="sa-header__right" ref={headerRightRef}>
                {/* Notification Bell */}
                <div className="sa-header__notif-wrap">
                  <button
                    className="sa-header__icon-btn"
                    aria-label="Notifications"
                    onClick={() => {
                      setProfileOpen(false);
                      setNotifOpen((o) => !o);
                    }}
                    title="Notifications"
                  >
                    <Bell size={20} className="sa-header__bell-icon" />
                    {hasUnreadNotif && <span className="sa-header__notification-dot"></span>}
                  </button>

                  {notifOpen && (
                    <NotificationDropdown
                      onClose={() => setNotifOpen(false)}
                      onUnreadChange={() => { }}
                      onOpenViewAll={() => setFullNotifOpen(true)}
                      notifications={notifications}
                      setNotifications={setNotifications}
                    />
                  )}
                </div>

                {/* Profile section with dropdown */}
                <div className="sa-header__user-wrap">
                  <button
                    className="sa-header__user"
                    onClick={() => {
                      setNotifOpen(false);
                      setProfileOpen((o) => !o);
                    }}
                    aria-label="User menu"
                  >
                    <div className="sa-header__avatar" aria-label={userProfile.name}>
                      {userProfile.initials}
                    </div>
                    <div className="sa-header__user-info">
                      <span className="sa-header__name">{userProfile.name}</span>
                    </div>
                  </button>

                  {profileOpen && (
                    <div className="sa-header__profile-dropdown">
                      <div className="sa-header__profile-top">
                        <div className="sa-header__profile-avatar">{userProfile.initials}</div>
                        <div className="sa-header__profile-info">
                          <span className="sa-header__profile-name">{userProfile.name}</span>
                          <span className="sa-header__profile-sub">{userProfile.email}</span>
                        </div>
                      </div>
                      <div className="sa-header__profile-divider" />
                      <Link
                        to="/super-admin/profile"
                        className="sa-header__profile-item"
                        onClick={() => setProfileOpen(false)}
                      >
                        <User size={15} />
                        View Profile
                      </Link>
                      <button
                        type="button"
                        className="sa-header__profile-item"
                        onClick={() => {
                          setProfileOpen(false);
                          setIsChangePasswordOpen(true);
                        }}
                      >
                        <Key size={15} />
                        Change Password
                      </button>
                      <button
                        className="sa-header__profile-item sa-header__profile-item--danger"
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

            {/* Page Content Body */}
            <div className="sa-card-body">
              <Suspense fallback={<RouteLoadingFallback />}>
                <Outlet />
              </Suspense>
            </div>

          </div>
        </main>
      </div>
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

