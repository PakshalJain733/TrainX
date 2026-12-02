import React, { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { Bell, CheckCheck, Sparkles, Award, Bot, Terminal, CalendarCheck, Clock, Trash2, Filter, ExternalLink, Info, CheckCircle2 } from "lucide-react";
import { apiFetch } from "../../../utils/api";
import { getSharedBroadcasts, EVENTS } from "../../../utils/sharedStore";
import DesktopNotificationToggle from "../../../components/Common/DesktopNotificationToggle";
import NotificationDetailModal from "../../../components/ui/NotificationDetailModal";
import { cleanSimpleTitle, formatNotificationTime } from "../../../utils/browserNotification";
import "../Styles/MN_Notifications.css"
const defaultNotifications = [];

export default function MentorNotifications() {
  const [notifications, setNotifications] = useState([]);
  const [filter, setFilter] = useState("All");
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
        const res = await apiFetch("/mentor/notifications");
        let broadcastMapped = [];
        if (res && res.data && Array.isArray(res.data) && res.data.length > 0) {
          broadcastMapped = res.data.map((b) => ({
            id: b.id || `broadcast-${b.db_id || b.title}`,
            title: b.title || 'Announcement',
            body: b.body || b.message || b.desc || '',
            desc: b.body || b.message || b.desc || '',
            message: b.body || b.message || b.desc || '',
            target: b.target,
            priority: b.priority,
            created_by_name: b.created_by_name,
            sender_role: b.sender_role,
            time: b.time || b.created_at || new Date().toISOString(),
            created_at: b.created_at || b.time,
            category: b.category || "Broadcast",
            icon: Bell,
            iconColor: "#7c3aed",
            iconBg: "#f5f3ff",
            unread: b.unread !== undefined ? Boolean(b.unread) : true,
            actionUrl: b.action_url || b.actionUrl,
            actionLabel: b.action_label || b.actionLabel,
          }));
        }
        setNotifications((prev) => {
          const allItems = [...sharedMapped, ...broadcastMapped];
          const existingIds = new Set(prev.map((p) => p.id));
          const newNotifs = allItems.filter((n) => !existingIds.has(n.id));
          return [...newNotifs, ...prev];
        });
      } catch {
        if (sharedMapped.length > 0) {
          setNotifications((prev) => {
            const existingIds = new Set(prev.map((p) => p.id));
            const newNotifs = sharedMapped.filter((n) => !existingIds.has(n.id));
            return [...newNotifs, ...prev];
          });
        }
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
    if (filter === "Unread") return n.unread;
    if (filter === "Broadcast") return n.category === "Broadcast" || (n.title && n.title.includes("Broadcast")) || (n.title && n.title.includes("[Notice]"));
    if (filter === "Important") return n.unread || n.category === "Broadcast" || n.type === "alert" || n.priority === "Urgent Notice";
    return true;
  });

  return (
    <div className="mn-notif-container">
      <div className="mn-notif-header-top">
        <div>
          <span className="mn-notif-header-tagline">
            MENTOR ACTIVITY LOG & ALERTS
          </span>
          <h2 className="mn-notif-header-title">
            <Bell size={22} className="ui-section-title-icon" />
            <span>Mentor Notifications</span>
          </h2>
          <p className="mn-notif-header-subtitle">
            Stay updated with batch progress, evaluation requests, student submissions, and institutional announcements.
          </p>
        </div>

        {unreadCount > 0 && (
          <button 
            onClick={markAllRead}
            className="mn-notif-mark-all-btn"
          >
            <CheckCheck size={16} color="#4f46e5" />
            <span>Mark all read</span>
          </button>
        )}
      </div>

      {/* Filter Tabs Pills */}
      <div className="mn-notif-filter-pills-bar">
        {categories.map((c) => {
          return (
            <button
              key={c}
              className={`mn-notif-filter-pill ${filter === c ? "mn-notif-filter-pill--active" : ""}`}
              onClick={() => setFilter(c)}
            >
              <span>{c}</span>
              {c === "Unread" && unreadCount > 0 && (
                <span className="mn-notif-pill-counter mn-notif-pill-counter--unread">{unreadCount}</span>
              )}
            </button>
          );
        })}
      </div>

      {/* Notifications List Card */}
      <div className="mn-notif-list-container">
        {filteredNotifs.length === 0 ? (
          <div className="mn-notif-empty-state">
            <div className="mn-notif-empty-icon-wrap">
              <CheckCircle2 size={36} />
            </div>
            <h3 className="mn-notif-empty-title">All Caught Up!</h3>
            <p className="mn-notif-empty-desc">
              There are no {filter !== "All" ? `"${filter}"` : ""} notifications pending your review.
            </p>
          </div>
        ) : (
          <div className="mn-notif-items-stack">
            {filteredNotifs.map((item) => {
              const Icon = item.icon || Bell;
              return (
                <div
                  key={item.id}
                  className={`mn-notif-card-item ${item.unread ? "mn-notif-card-item--unread" : ""}`}
                  onClick={() => {
                    if (item.unread) markSingleRead(item.id);
                    setSelectedNotifModal(item);
                  }}
                >
                  <div
                    className="mn-notif-item-icon-box"
                    style={{ background: item.iconBg, color: item.iconColor }}
                  >
                    <Icon size={20} />
                  </div>

                  <div className="mn-notif-item-content">
                    <div className="mn-notif-item-top-row">
                      <div className="mn-notif-item-title-group">
                        <h4 className="mn-notif-item-title">{cleanSimpleTitle(item.title)}</h4>
                        {item.unread && <span className="mn-notif-unread-dot" title="Unread" />}
                      </div>
                      <span className="mn-notif-item-time">{formatNotificationTime(item.created_at || item.time)}</span>
                    </div>

                    <p className="mn-notif-item-body">{cleanSimpleTitle(item.body)}</p>

                    <div className="mn-notif-item-bottom-row">
                      <div className="notif-item-tags-group">
                        <span className="mn-notif-category-tag">
                          {item.category}
                        </span>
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
                      </div>

                      <div className="mn-notif-item-actions-group">
                        <button
                          type="button"
                          className="mn-notif-dismiss-btn"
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

