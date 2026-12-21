import { useEffect, useRef } from "react";
import { apiFetch } from "../../utils/api";
import {
  handleIncomingNotificationForDesktop,
  isNotificationSupported,
  requestNotificationPermission,
  getSeenNotifIds,
  markNotifAsSeen,
  getStableNotifId,
  formatNotificationTime,
  subscribeUserToPush,
} from "../../utils/browserNotification";
import { parsePortalDate } from "../../utils/dateTime";

export default function DesktopNotificationListener() {
  const isInitialSyncRef = useRef(true);

  useEffect(() => {
    if (!isNotificationSupported()) return;

    // Register background Service Worker immediately so PWA & Web Push are ready
    if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {});
    }

    // Ensure Service Worker & Web Push subscription is active when already granted
    if (Notification.permission === "granted") {
      subscribeUserToPush().catch(() => {});
    }

    // Trigger permission request on first user gesture if still 'default'
    const handleFirstGesture = () => {
      if (Notification.permission === "default") {
        requestNotificationPermission();
      }
    };
    window.addEventListener("click", handleFirstGesture, { once: true });
    window.addEventListener("keydown", handleFirstGesture, { once: true });

    // Listen to in-app custom broadcast events
    const handleNewBroadcast = (event) => {
      if (event && event.detail) {
        handleIncomingNotificationForDesktop(event.detail);
      }
    };

    window.addEventListener("new_broadcast_notification", handleNewBroadcast);

    // Periodic sync function to pull latest announcements & tasks for EVERY user role
    const syncRoleNotifications = async () => {
      const token = sessionStorage.getItem("token") || localStorage.getItem("token");
      const userRaw = sessionStorage.getItem("user") || localStorage.getItem("user");
      if (!userRaw || !token) return;

      let role = "";
      try {
        const uObj = JSON.parse(userRaw);
        role = (uObj.role || "").toLowerCase();
      } catch (e) {}

      try {
        // 1. Fetch from unified notifications API (covers personal direct notices, tasks, and broadcasts)
        const res = await apiFetch("/notifications");
        let list = (res && res.data && Array.isArray(res.data)) ? res.data : (Array.isArray(res) ? res : []);

        // 2. Also check role-specific endpoint for students to guarantee all tasks and announcements
        if (role.includes("student")) {
          const sRes = await apiFetch("/student/notifications").catch(() => null);
          const sList = (sRes && sRes.data && Array.isArray(sRes.data)) ? sRes.data : (Array.isArray(sRes) ? sRes : []);
          if (sList.length > 0) {
            const existingIds = new Set(list.map(i => String(i.id || i.db_id)));
            sList.forEach(item => {
              if (!existingIds.has(String(item.id || item.db_id))) {
                list.push(item);
              }
            });
          }
        }

        let curUserId = null;
        try {
          const uObj = JSON.parse(userRaw);
          curUserId = uObj.id || uObj.userId;
        } catch (_) {}

        const FIVE_HOURS_MS = 5 * 60 * 60 * 1000;
        const isWithinFiveHours = (item) => {
          if (!item) return false;
          const rawDate = item.created_at || item.createdAt || item.time || item.timestamp;
          if (!rawDate) return false;
          const parsedDate = parsePortalDate(rawDate);
          if (!parsedDate) return false;
          const age = Date.now() - parsedDate.getTime();
          return age >= -60000 && age <= FIVE_HOURS_MS;
        };

        const seenIds = getSeenNotifIds();

        // 3. Process notifications according to 5-hour rule & self-notification exclusion
        const eligibleRecentUnseen = [];

        list.forEach((item) => {
          const stableId = getStableNotifId(item);

          // Self-Notification Prevention
          const actorId = item.actor_user_id || item.created_by;
          if (curUserId && actorId && Number(actorId) === Number(curUserId)) {
            markNotifAsSeen(stableId);
            return;
          }

          // Already read items
          if (item.unread === false) {
            markNotifAsSeen(stableId);
            return;
          }

          // 5-Hour Rule: if older than 5 hours, do NOT pop up
          if (!isWithinFiveHours(item)) {
            markNotifAsSeen(stableId);
            return;
          }

          // If already popped up / seen in this browser, ignore
          if (seenIds.has(stableId)) {
            return;
          }

          eligibleRecentUnseen.push({ item, stableId });
        });

        // Format helper
        const formatNotifItem = (item, stableId) => ({
          ...item,
          id: stableId,
          title: item.title || "New Portal Notification",
          desc: item.message || item.desc || item.description || "You have a new update.",
          time: formatNotificationTime(item.created_at || item.time, "Recently"),
          unread: item.unread !== false,
          created_at: item.created_at,
          actionUrl: item.actionUrl || item.action_url,
          actionLabel: item.actionLabel || item.action_label,
        });

        if (isInitialSyncRef.current) {
          isInitialSyncRef.current = false;

          // On initial sync after login / page load:
          // If there are unread notifications within the last 5 hours, pop up the most recent one
          if (eligibleRecentUnseen.length > 0) {
            // Sort by created_at descending (most recent first)
            eligibleRecentUnseen.sort((a, b) => {
              const ta = parsePortalDate(a.item.created_at || a.item.time)?.getTime() || 0;
              const tb = parsePortalDate(b.item.created_at || b.item.time)?.getTime() || 0;
              return tb - ta;
            });

            // Mark older unseen ones as seen so only the latest pops up on initial load
            eligibleRecentUnseen.slice(1).forEach(({ stableId }) => markNotifAsSeen(stableId));

            // Pop up the latest unread notification (handleIncomingNotificationForDesktop marks it seen)
            const latest = eligibleRecentUnseen[0];
            handleIncomingNotificationForDesktop(formatNotifItem(latest.item, latest.stableId));
          }
          return;
        }

        // On subsequent polls (every 5 seconds): pop up any newly arrived unread notification within 5 hours
        eligibleRecentUnseen.forEach(({ item, stableId }) => {
          handleIncomingNotificationForDesktop(formatNotifItem(item, stableId));
        });
      } catch (err) {}
    };

    // Initial sync
    syncRoleNotifications();

    // Poll every 5 seconds for fast real-time announcements & instant calls
    const interval = setInterval(syncRoleNotifications, 5000);

    return () => {
      window.removeEventListener("click", handleFirstGesture);
      window.removeEventListener("keydown", handleFirstGesture);
      window.removeEventListener("new_broadcast_notification", handleNewBroadcast);
      clearInterval(interval);
    };
  }, []);

  return null;
}
