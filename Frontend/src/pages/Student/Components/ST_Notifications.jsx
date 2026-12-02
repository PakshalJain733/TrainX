import React, { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { Bell, CheckCheck, Sparkles, Award, Bot, Terminal, CalendarCheck, Clock, Trash2, Filter, ExternalLink, Info, CheckCircle2, Search, X } from "lucide-react";
import { Badge } from "../../../components/ui/Badge";
import { apiFetch } from "../../../utils/api";
import { getSharedBroadcasts, EVENTS } from "../../../utils/sharedStore";
import NotificationDetailModal from "../../../components/ui/NotificationDetailModal";
import { cleanSimpleTitle, formatNotificationTime } from "../../../utils/browserNotification";
import "../Styles/ST_Notifications.css";

const defaultNotifications = [];

export default function Notifications() {
  const [notifications, setNotifications] = useState(defaultNotifications);
  const [filter, setFilter] = useState("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedNotifModal, setSelectedNotifModal] = useState(null);

  useEffect(() => {
    const loadBroadcasts = async () => {
      const shared = await getSharedBroadcasts([]);
      const sharedMapped = shared.map((s) => ({
        id: `shared-${s.id}`,
        title: s.title,
        body: s.data?.message || s.description || '',
        desc: s.data?.message || s.description || '',
        message: s.data?.message || s.description || '',
        time: s.created_at || new Date().toISOString(),
        created_at: s.created_at || new Date().toISOString(),
        category: "Broadcast",
        icon: Bell,
        iconColor: "#7c3aed",
        iconBg: "#f5f3ff",
        unread: true,
        actionUrl: s.data?.action_url || s.action_url || s.actionUrl,
        actionLabel: s.data?.action_label || s.action_label || s.actionLabel,
      }));

      try {
        const res = await apiFetch("/student/notifications");
        if (res && res.data && Array.isArray(res.data)) {
          const broadcastMapped = res.data.map((b) => ({
            id: b.id || `broadcast-${b.db_id || b.title}`,
            title: b.title || 'Announcement',
            body: b.body || b.message || b.desc || '',
            desc: b.body || b.message || b.desc || '',
            message: b.body || b.message || b.desc || '',
            target: b.target || 'All Batches',
            priority: b.priority || 'General Announcement',
            created_by_name: b.created_by_name || 'Admin',
            sender_role: b.sender_role || 'Admin',
            time: b.time || b.created_at || "Recently",
            created_at: b.created_at || b.time,
            category: b.category || "Broadcast",
            icon: Bell,
            iconColor: "#7c3aed",
            iconBg: "#f5f3ff",
            unread: b.unread !== undefined ? Boolean(b.unread) : true,
            actionUrl: b.action_url || b.actionUrl,
            actionLabel: b.action_label || b.actionLabel,
          }));
          setNotifications(broadcastMapped);
          return;
        }
      } catch (err) {
        console.warn("[Notifications] Failed to load server notifications:", err);
      }

      if (sharedMapped.length > 0) {
        setNotifications((prev) => {
          const existingIds = new Set(prev.map((p) => p.id));
          const newNotifs = sharedMapped.filter((n) => !existingIds.has(n.id));
          return [...newNotifs, ...prev];
        });
      }
    };

    loadBroadcasts();

    const handleNewBroadcast = () => loadBroadcasts();
    window.addEventListener("new_broadcast_notification", handleNewBroadcast);
    window.addEventListener(EVENTS.BROADCAST_UPDATED, handleNewBroadcast);
    return () => {
      window.removeEventListener("new_broadcast_notification", handleNewBroadcast);
      window.removeEventListener(EVENTS.BROADCAST_UPDATED, handleNewBroadcast);
    };
  }, []);

  const markAllRead = async () => {
    setNotifications((prev) => prev.map((item) => ({ ...item, unread: false })));
    await apiFetch("/notifications/read-all", { method: "PUT" }).catch(() => {});
  };

  const deleteNotif = async (id) => {
    setNotifications((prev) => prev.filter((item) => item.id !== id));
    await apiFetch(`/notifications/${id}`, { method: "DELETE" }).catch(() => {});
  };

  const markSingleRead = async (id) => {
    setNotifications((prev) =>
      prev.map((item) => (item.id === id ? { ...item, unread: false } : item))
    );
    await apiFetch(`/notifications/${id}/read`, { method: "PUT" }).catch(() => {});
  };

  const unreadCount = notifications.filter((n) => n.unread).length;

  const categories = ["All", "Unread", "Broadcast", "Important"];

  const filteredNotifs = notifications.filter((n) => {
    // 1. Tab filter
    if (filter === "Unread" && !n.unread) return false;
    if (filter === "Broadcast" && n.category !== "Broadcast" && !n.title?.toLowerCase().includes("broadcast")) return false;
    if (filter === "Important" && !n.unread && n.category !== "Broadcast" && n.type !== "alert" && n.priority !== "Urgent Notice") return false;

    // 2. Search filter
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      const matchTitle = String(n.title || "").toLowerCase().includes(q);
      const matchBody = String(n.body || n.message || n.desc || "").toLowerCase().includes(q);
      const matchCategory = String(n.category || "").toLowerCase().includes(q);
      const matchTarget = String(n.target || "").toLowerCase().includes(q);
      const matchSender = String(n.created_by_name || "").toLowerCase().includes(q);
      return matchTitle || matchBody || matchCategory || matchTarget || matchSender;
    }

    return true;
  });

  return (
    <div className="student-page-inner notif-page-container">
      <div className="student-header-box" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <h2 className="student-header-title">
            <Bell size={24} style={{ color: "var(--primary-color, #4f46e5)", flexShrink: 0, marginRight: "10px" }} />
            <span>Notifications</span>
          </h2>
          <p className="student-header-desc">Stay updated with milestone progression, mentor scorecard dossiers, mock interview drill alerts, and system announcements.</p>
        </div>
        <div className="notif-header-actions">
          {unreadCount > 0 && (
            <button className="notif-mark-all-btn" onClick={markAllRead}>
              <CheckCheck size={16} /> Mark all read
            </button>
          )}
        </div>
      </div>

      {/* Search and Filters Bar */}
      <div className="notif-search-filter-container">
        <div className="notif-search-bar-wrap">
          <Search size={18} className="notif-search-icon" />
          <input
            type="text"
            className="notif-search-input"
            placeholder="Search notifications by title, message, batch, sender..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          {searchQuery && (
            <button
              type="button"
              className="notif-search-clear-btn"
              onClick={() => setSearchQuery("")}
              title="Clear search"
            >
              <X size={15} />
            </button>
          )}
        </div>

        {/* Filter Tabs Pills */}
        <div className="notif-filter-pills-bar">
          {categories.map((c) => {
            const count = c === "Unread" ? unreadCount : notifications.filter((n) => n.category === c).length;
            return (
              <button
                key={c}
                className={`notif-filter-pill ${filter === c ? "notif-filter-pill--active" : ""}`}
                onClick={() => setFilter(c)}
              >
                <span>{c}</span>
                {c === "Unread" && unreadCount > 0 && (
                  <span className="notif-pill-counter notif-pill-counter--unread">{unreadCount}</span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Notifications List Card */}
      <div className="notif-list-container">
        {filteredNotifs.length === 0 ? (
          <div className="notif-empty-state">
            <div className="notif-empty-icon-wrap">
              <CheckCircle2 size={36} />
            </div>
            <h3 className="notif-empty-title">
              {searchQuery ? "No matching notifications" : "All Caught Up!"}
            </h3>
            <p className="notif-empty-desc">
              {searchQuery
                ? `No notifications found matching "${searchQuery}". Try a different keyword.`
                : `There are no ${filter !== "All" ? `"${filter}"` : ""} notifications pending your review.`}
            </p>
            {searchQuery && (
              <button
                type="button"
                className="notif-clear-search-btn"
                onClick={() => setSearchQuery("")}
              >
                Clear Search
              </button>
            )}
          </div>
        ) : (
          <div className="notif-items-stack">
            {filteredNotifs.map((item) => {
              const Icon = item.icon || Bell;
              const titleLower = String(item.title || '').toLowerCase();
              const isTask = titleLower.includes('task') || String(item.category || '').toLowerCase() === 'task' || (item.actionLabel && String(item.actionLabel).toLowerCase().includes('task'));
              const taskUrl = item.actionUrl || '/student/batches';

              return (
                <div
                  key={item.id}
                  className={`notif-card-item ${item.unread ? "notif-card-item--unread" : ""}`}
                  onClick={() => {
                    if (item.unread) markSingleRead(item.id);
                    setSelectedNotifModal(item);
                  }}
                >
                  <div
                    className="notif-item-icon-box"
                    style={{ background: item.iconBg, color: item.iconColor }}
                  >
                    <Icon size={20} />
                  </div>

                  <div className="notif-item-content">
                    <div className="notif-item-top-row">
                      <div className="notif-item-title-group">
                        <h4 className="notif-item-title">{cleanSimpleTitle(item.title)}</h4>
                        {item.unread && <span className="notif-unread-dot" title="Unread" />}
                      </div>
                      <span className="notif-item-time">{formatNotificationTime(item.created_at || item.time)}</span>
                    </div>

                    <p className="notif-item-body">{cleanSimpleTitle(item.body)}</p>

                    <div className="notif-item-bottom-row">
                      <div className="notif-item-tags-group">
                        <Badge variant="outline" className="notif-category-chip">
                          {item.category}
                        </Badge>
                        {item.target && (
                          <span className="notif-meta-pill notif-meta-pill--target">
                            For: {item.target}
                          </span>
                        )}
                        {item.created_by_name && (
                          <span className="notif-meta-pill notif-meta-pill--sender">
                            By: {item.created_by_name}{item.sender_role ? ` • ${item.sender_role}` : ''}
                          </span>
                        )}
                        {isTask && (
                          <button
                            type="button"
                            className="notif-solve-task-btn"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (item.unread) markSingleRead(item.id);
                              window.location.assign(taskUrl);
                            }}
                          >
                            Solve Task
                          </button>
                        )}
                      </div>

                      <div className="notif-item-actions-group">
                        <button
                          type="button"
                          className="notif-dismiss-btn"
                          title="Delete notification"
                          onClick={(e) => {
                            e.stopPropagation();
                            deleteNotif(item.id);
                          }}
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <NotificationDetailModal
        notification={selectedNotifModal}
        onClose={() => setSelectedNotifModal(null)}
        onMarkRead={markSingleRead}
        onDelete={deleteNotif}
        onNavigate={(path) => {
          setSelectedNotifModal(null);
          if (path.startsWith("http")) {
            window.open(path, "_blank");
          } else {
            window.location.assign(path);
          }
        }}
      />
    </div>
  );
}
