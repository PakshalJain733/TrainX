import React, { useState, useEffect } from "react";
import {
  Bell,
  CheckCheck,
  ClipboardList,
  Video,
  Code2,
  FileText,
  Trash2,
  CheckCircle2,
  Search,
  X,
  ArrowRight,
} from "lucide-react";
import { apiFetch } from "../../../utils/api";
import { getSharedBroadcasts, EVENTS } from "../../../utils/sharedStore";
import NotificationDetailModal from "../../../components/ui/NotificationDetailModal";
import { cleanSimpleTitle, formatNotificationTime } from "../../../utils/browserNotification";
import "../Styles/ST_Notifications.css";

const ROLE_FALLBACK_ROUTES = {
  "/student": { batches: "/student/batches", practice: "/student/practice", quiz: "/student/quiz" },
  "/admin": { batches: "/admin/batches", practice: "/admin/practice", quiz: "/admin/quiz" },
  "/mentor": { batches: "/mentor/batches", practice: "/mentor/coding-practice", quiz: "/mentor/quizzes" },
  "/coordinator": { batches: "/coordinator/batches", practice: "/coordinator/practice", quiz: "/coordinator/quizzes-and-codes" },
  "/trainer": { batches: "/trainer/batches", practice: "/trainer/tasks", quiz: "/trainer/tasks" },
  "/super-admin": { batches: "/super-admin/batches", practice: "/super-admin/coding-practice", quiz: "/super-admin" },
};

function classifyNotification(item, rolePrefix = "/student") {
  const routes = ROLE_FALLBACK_ROUTES[rolePrefix] || ROLE_FALLBACK_ROUTES["/student"];
  const title = String(item.title || "").toLowerCase();
  const cat = String(item.category || "").toLowerCase();
  const type = String(item.type || "").toLowerCase();
  const label = String(item.actionLabel || "").toLowerCase();

  if (
    title.includes("meeting") ||
    title.includes("session") ||
    title.includes("call") ||
    type === "video" ||
    type === "meeting" ||
    cat.includes("meeting")
  ) {
    return {
      group: "Meetings",
      label: "Meeting",
      Icon: Video,
      tone: "emerald",
      defaultActionLabel: "View Meeting",
      defaultUrl: item.actionUrl || routes.batches,
    };
  }

  if (
    title.includes("practice") ||
    title.includes("coding") ||
    title.includes("problem") ||
    cat.includes("coding") ||
    cat.includes("practice")
  ) {
    return {
      group: "Practice",
      label: "Practice",
      Icon: Code2,
      tone: "indigo",
      defaultActionLabel: "Solve Problem",
      defaultUrl: item.actionUrl || routes.practice,
    };
  }

  if (
    title.includes("quiz") ||
    title.includes("assessment") ||
    title.includes("exam") ||
    title.includes("test") ||
    type === "quiz" ||
    cat.includes("quiz")
  ) {
    return {
      group: "Practice",
      label: "Quiz",
      Icon: FileText,
      tone: "amber",
      defaultActionLabel: "Open Quiz",
      defaultUrl: item.actionUrl || routes.quiz,
    };
  }

  if (
    title.includes("task") ||
    title.includes("assignment") ||
    title.includes("homework") ||
    cat === "task" ||
    type === "task" ||
    label.includes("task")
  ) {
    return {
      group: "Tasks",
      label: "Task",
      Icon: ClipboardList,
      tone: "blue",
      defaultActionLabel: "Open Task",
      defaultUrl: item.actionUrl || routes.batches,
    };
  }

  return {
    group: "Announcements",
    label: "Announcement",
    Icon: Bell,
    tone: "slate",
    defaultActionLabel: item.actionLabel || "View",
    defaultUrl: item.actionUrl || null,
  };
}

export default function Notifications({
  apiEndpoint = "/student/notifications",
  rolePrefix = "/student",
  subtitle = "Updates on tasks, scheduled meetings, practice problems, quizzes, and announcements.",
} = {}) {
  const [notifications, setNotifications] = useState([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedNotifModal, setSelectedNotifModal] = useState(null);

  useEffect(() => {
    const loadBroadcasts = async () => {
      const shared = await getSharedBroadcasts([]);
      const sharedMapped = shared.map((s) => ({
        id: `shared-${s.id}`,
        title: s.title,
        body: s.data?.message || s.description || "",
        desc: s.data?.message || s.description || "",
        message: s.data?.message || s.description || "",
        time: s.created_at || new Date().toISOString(),
        created_at: s.created_at || new Date().toISOString(),
        category: "Announcement",
        unread: true,
        actionUrl: s.data?.action_url || s.action_url || s.actionUrl,
        actionLabel: s.data?.action_label || s.action_label || s.actionLabel,
      }));

      try {
        const requests = [apiFetch("/notifications").catch(() => null)];
        if (apiEndpoint && apiEndpoint !== "/notifications") {
          requests.push(apiFetch(apiEndpoint).catch(() => null));
        }
        const results = await Promise.all(requests);
        const combinedRaw = results.flatMap((res) =>
          res && res.data && Array.isArray(res.data) ? res.data : []
        );

        if (combinedRaw.length > 0) {
          const seen = new Set();
          const broadcastMapped = [];
          for (const b of combinedRaw) {
            const mapped = {
              id: b.id || `broadcast-${b.db_id || b.title}`,
              title: b.title || "Notification",
              body: b.body || b.message || b.desc || "",
              desc: b.body || b.message || b.desc || "",
              message: b.body || b.message || b.desc || "",
              target: b.target || "",
              priority: b.priority || "",
              created_by_name: b.created_by_name || "",
              sender_role: b.sender_role || "",
              time: b.time || b.created_at || "Recently",
              created_at: b.created_at || b.time,
              category: b.category || "Announcement",
              type: b.type || "",
              unread: b.unread !== undefined ? Boolean(b.unread) : true,
              actionUrl: b.action_url || b.actionUrl,
              actionLabel: b.action_label || b.actionLabel,
            };
            const key = String(mapped.id || mapped.title);
            if (!seen.has(key)) {
              seen.add(key);
              broadcastMapped.push(mapped);
            }
          }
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
  }, [apiEndpoint]);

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

  const filteredNotifs = notifications.filter((n) => {
    const meta = classifyNotification(n, rolePrefix);

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      const matchTitle = String(n.title || "").toLowerCase().includes(q);
      const matchBody = String(n.body || n.message || n.desc || "").toLowerCase().includes(q);
      const matchSender = String(n.created_by_name || "").toLowerCase().includes(q);
      const matchLabel = meta.label.toLowerCase().includes(q);
      return matchTitle || matchBody || matchSender || matchLabel;
    }

    return true;
  });

  return (
    <div className="notif-page-container">
      <div className="notif-page-header">
        <div>
          <h2 className="notif-header-title">
            <Bell size={22} className="notif-header-icon" />
            <span>Notifications</span>
          </h2>
          <p className="notif-header-desc">
            {subtitle}
          </p>
        </div>

        {unreadCount > 0 && (
          <button className="notif-mark-all-btn" onClick={markAllRead}>
            <CheckCheck size={15} />
            <span>Mark all as read</span>
          </button>
        )}
      </div>

      {/* Toolbar: Search */}
      <div className="notif-toolbar">
        <div className="notif-search-bar-wrap">
          <Search size={15} className="notif-search-icon" />
          <input
            type="text"
            className="notif-search-input"
            placeholder="Search notifications..."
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
              <X size={13} />
            </button>
          )}
        </div>
      </div>

      {/* Notifications List */}
      <div className="notif-list-container">
        {filteredNotifs.length === 0 ? (
          <div className="notif-empty-state">
            <div className="notif-empty-icon-wrap">
              <CheckCircle2 size={28} />
            </div>
            <h3 className="notif-empty-title">
              {searchQuery ? "No matching notifications" : "You're all caught up"}
            </h3>
            <p className="notif-empty-desc">
              {searchQuery
                ? `No notifications found matching "${searchQuery}".`
                : "New tasks, meetings, practice problems, and announcements will appear here."}
            </p>
            {searchQuery && (
              <button
                type="button"
                className="notif-clear-search-btn"
                onClick={() => setSearchQuery("")}
              >
                Clear search
              </button>
            )}
          </div>
        ) : (
          <div className="notif-items-stack">
            {filteredNotifs.map((item) => {
              const meta = classifyNotification(item, rolePrefix);
              const Icon = meta.Icon;
              const cleanTitle = cleanSimpleTitle(item.title);
              const cleanBody = cleanSimpleTitle(item.body);
              const senderText = item.created_by_name
                ? `${item.created_by_name}${item.sender_role && item.sender_role.toLowerCase() !== item.created_by_name.toLowerCase() ? ` (${item.sender_role})` : ""}`
                : "";
              const metaLine = [meta.label, senderText].filter(Boolean).join(" · ");
              const hasDirectAction = Boolean(item.actionUrl || meta.group === "Tasks" || meta.group === "Practice");
              const targetUrl = item.actionUrl || meta.defaultUrl;

              return (
                <div
                  key={item.id}
                  className={`notif-card-item ${item.unread ? "notif-card-item--unread" : ""}`}
                  onClick={() => {
                    if (item.unread) markSingleRead(item.id);
                    setSelectedNotifModal(item);
                  }}
                >
                  <div className={`notif-item-icon-box notif-tone--${meta.tone}`}>
                    <Icon size={17} />
                  </div>

                  <div className="notif-item-content">
                    <div className="notif-item-top-row">
                      <div className="notif-item-title-group">
                        {item.unread && <span className="notif-unread-dot" title="Unread" />}
                        <h4 className="notif-item-title">{cleanTitle}</h4>
                      </div>
                      <span className="notif-item-time">
                        {formatNotificationTime(item.created_at || item.time)}
                      </span>
                    </div>

                    {cleanBody && <p className="notif-item-body">{cleanBody}</p>}

                    <div className="notif-item-bottom-row">
                      <span className="notif-item-meta-line">{metaLine}</span>

                      <div className="notif-item-actions-group">
                        {hasDirectAction && targetUrl && (
                          <button
                            type="button"
                            className="notif-inline-action-btn"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (item.unread) markSingleRead(item.id);
                              if (targetUrl.startsWith("http")) {
                                window.open(targetUrl, "_blank", "noopener,noreferrer");
                              } else {
                                window.location.assign(targetUrl);
                              }
                            }}
                          >
                            <span>{item.actionLabel || meta.defaultActionLabel}</span>
                            <ArrowRight size={13} />
                          </button>
                        )}
                        <button
                          type="button"
                          className="notif-dismiss-btn"
                          title="Delete notification"
                          onClick={(e) => {
                            e.stopPropagation();
                            deleteNotif(item.id);
                          }}
                        >
                          <Trash2 size={14} />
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
            window.open(path, "_blank", "noopener,noreferrer");
          } else {
            window.location.assign(path);
          }
        }}
      />
    </div>
  );
}
