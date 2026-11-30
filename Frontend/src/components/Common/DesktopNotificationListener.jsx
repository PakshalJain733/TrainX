import { useEffect, useRef } from "react";
import { apiFetch } from "../../utils/api";
import {
  handleIncomingNotificationForDesktop,
  isNotificationSupported,
  requestNotificationPermission,
  getSeenNotifIds,
  markNotifAsSeen,
  getStableNotifId,
} from "../../utils/browserNotification";

export default function DesktopNotificationListener() {
  const isInitialSyncRef = useRef(true);

  useEffect(() => {
    if (!isNotificationSupported()) return;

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

        // On initial sync after login / page load, seed ALL existing server notifications as already seen
        // so that existing historical notifications NEVER pop up repeatedly on every login
        if (isInitialSyncRef.current) {
          isInitialSyncRef.current = false;
          list.forEach((item) => {
            const stableId = getStableNotifId(item);
            markNotifAsSeen(stableId);
          });
          return; // Strictly stop here on initial load / login!
        }

        // On subsequent polls, only process genuinely new incoming unread notifications
        const seenIds = getSeenNotifIds();
        list.forEach((item) => {
          if (item.unread === false) return; // Ignore read items

          const stableId = getStableNotifId(item);
          if (seenIds.has(stableId)) return; // Strictly ignore already seen notifications

          const formatted = {
            id: stableId,
            title: item.title || "New Portal Notification",
            desc: item.message || item.desc || item.description || "You have a new update.",
            time: item.time || (item.created_at ? new Date(item.created_at).toLocaleString() : "Recently"),
            unread: item.unread !== false,
          };
          handleIncomingNotificationForDesktop(formatted);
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
