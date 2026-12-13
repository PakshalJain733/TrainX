import React, { useState, useEffect, useRef, Suspense } from 'react';
import { Outlet, useNavigate, useLocation, Link } from 'react-router-dom';
import { PanelLeft, Bell, Search, UserCog, LogOut, Check, Calendar, AlertTriangle, CheckCircle2, FileText, Trash2, Key, Clock, User } from "lucide-react";
import SuperAdminSidebar from "./SA_Sidebar";
import GlobalHeaderSearch from '../../../components/Common/GlobalHeaderSearch';
import RouteLoadingFallback from "../../../components/Common/RouteLoadingFallback";
import FullNotificationModal from "../../../components/ui/FullNotificationModal";
import NotificationDetailModal from "../../../components/ui/NotificationDetailModal";
import BroadcastToast from "../../../components/ui/BroadcastToast";
import ChangePasswordModal from '../../../components/ui/ChangePasswordModal';
import NotificationDropdown from '../../../components/ui/NotificationDropdown';
import AppTooltip from "../../../components/ui/AppTooltip";
import "../Styles/SA_Layout.css";
import { apiFetch, getApiBaseUrl, getAuthToken, logoutAndClearAuth } from "../../../utils/api";
import { MOBILE_DRAWER_BREAKPOINT } from "../../../hooks/useMobileDrawer";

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
        title: `Secure Code Request: ${req.name || req.email}`,
        desc: `College Administrator registration request: ${req.name || 'User'} (${req.email}) has requested a Secure Authorization Code for self-registration${req.college_name ? ` at ${req.college_name}` : ''}.`,
        message: `College Administrator registration request: ${req.name || 'User'} (${req.email}) has requested a Secure Authorization Code for self-registration${req.college_name ? ` at ${req.college_name}` : ''}. Please generate an Admin secure code and provide it to them.`,
        time: req.created_at || 'Pending Request',
        created_at: req.created_at,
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

    // 2. Pending Admin user registrations alert (only verified/activated accounts)
    const rawPendingList = pendingRes && pendingRes.data && Array.isArray(pendingRes.data)
      ? pendingRes.data
      : (Array.isArray(pendingRes) ? pendingRes : []);
    const rawPending = rawPendingList.filter(
      (u) => u.is_verified === 1 || u.is_verified === true || String(u.is_verified) === '1'
    );

    rawPending.forEach((u) => {
      notifItems.push({
        id: `pending-admin-user-${u.id}`,
        title: `Admin Approval Needed: ${u.name}`,
        desc: `${u.name} (${u.college_name || 'College Admin'}) has completed registration and awaits account approval.`,
        message: `${u.name} (${u.email || u.mobile_number || 'N/A'}) registered as ${String(u.role || '').toUpperCase()} at ${u.college_name || 'Institution'}. Action required: Review and approve or reject this administrator.`,
        time: u.created_at || 'Action Required',
        created_at: u.created_at,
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

export default function SuperAdminLayout() {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState(defaultNotificationsList);
  const [fullNotifOpen, setFullNotifOpen] = useState(false);
  const [selectedNotifModal, setSelectedNotifModal] = useState(null);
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
    if (window.innerWidth <= MOBILE_DRAWER_BREAKPOINT) {
      setMobileOpen((o) => !o);
    } else {
      setCollapsed((c) => !c);
    }
  };

  const handleLogout = () => {
    logoutAndClearAuth();
    navigate('/login', { replace: true });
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
                      const willOpen = !notifOpen;
                      setNotifOpen(willOpen);
                      if (willOpen && hasUnreadNotif) {
                        setNotifications((prev) => prev.map((n) => ({ ...n, unread: false })));
                        apiFetch("/notifications/read-all", { method: "PUT" }).catch(() => {});
                      }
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
                      onOpenViewAll={() => {
                        setNotifOpen(false);
                        navigate("/super-admin/notifications");
                      }}
                      defaultRoute="/super-admin/notifications"
                      notifications={notifications}
                      setNotifications={setNotifications}
                      onSelectNotification={(n) => setSelectedNotifModal(n)}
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
      <NotificationDetailModal
        notification={selectedNotifModal}
        onClose={() => setSelectedNotifModal(null)}
        onMarkRead={async (id) => {
          setNotifications((prev) =>
            prev.map((n) => (n.id === id ? { ...n, unread: !n.unread } : n))
          );
          await apiFetch(`/notifications/${id}/read`, { method: "PUT" }).catch(() => {});
        }}
        onDelete={async (id) => {
          setNotifications((prev) => prev.filter((n) => n.id !== id));
          await apiFetch(`/notifications/${id}`, { method: "DELETE" }).catch(() => {});
        }}
        onNavigate={(path) => navigate(path)}
      />
      <BroadcastToast />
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

