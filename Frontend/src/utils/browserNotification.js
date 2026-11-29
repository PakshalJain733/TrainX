import TrainXLogo from "../assets/TrainX.png";

/**
 * Check if the browser supports Desktop Notifications API.
 */
export const isNotificationSupported = () => {
  return typeof window !== "undefined" && "Notification" in window;
};

/**
 * Get current browser notification permission status: 'granted' | 'denied' | 'default' | 'unsupported'
 */
export const getNotificationPermission = () => {
  if (!isNotificationSupported()) return "unsupported";
  return Notification.permission;
};

/**
 * Request desktop notification permission from the browser.
 */
export const requestNotificationPermission = async () => {
  if (!isNotificationSupported()) {
    return "unsupported";
  }
  try {
    const permission = await Notification.requestPermission();
    if (permission === "granted") {
      sendBrowserNotification("TrainX Desktop Notifications Activated! 🚀", {
        body: "You will now receive instant alerts on your laptop for all new announcements, broadcasts, and updates.",
        icon: TrainXLogo,
        tag: "permission-welcome",
      });
    }
    return permission;
  } catch (err) {
    console.warn("[BrowserNotification] Error requesting permission:", err);
    return Notification.permission;
  }
};

/**
 * Notification chime disabled: Desktop notifications are strictly silent (no voice/audio).
 */
export const playNotificationChime = () => {
  // Silent mode: No audio or voice played on notifications
};

/**
 * Strips all robotic/AI emojis and ugly bracket tags (📢, 📝, [Broadcast], [Notice], etc.)
 * Returns clean, simple, natural human text.
 */
export const cleanSimpleTitle = (rawText) => {
  if (!rawText) return "";
  return String(rawText)
    // Strip all unicode emojis and symbols
    .replace(/[\p{Extended_Pictographic}\u{1F300}-\u{1F9FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/gu, "")
    // Strip artificial bracket tags like [Broadcast], [Notice], [Task], [Alert], etc.
    .replace(/\[\s*(Broadcast|Notice|Alert|Task|Announcement|Update|Info|Warning)\s*\]/gi, "")
    // Clean up multiple spaces
    .replace(/\s{2,}/g, " ")
    // Strip redundant leading or trailing colons, dashes, and spaces
    .replace(/^[:\s\-–—]+|[:\s\-–—]+$/g, "")
    .trim();
};

/**
 * Trigger a native laptop browser desktop notification (completely silent & clean plain text).
 */
export const sendBrowserNotification = (title, options = {}) => {
  if (!isNotificationSupported() || Notification.permission !== "granted") {
    return null;
  }

  try {
    const cleanTitle = cleanSimpleTitle(title) || "Notification";
    const rawBody = options.body || options.desc || options.message || options.description || "";
    const cleanBody = cleanSimpleTitle(rawBody).slice(0, 240);

    const notificationOptions = {
      body: cleanBody,
      icon: options.icon || TrainXLogo,
      badge: options.badge || TrainXLogo,
      tag: options.tag || `notif-${Date.now()}`,
      renotify: false,
      silent: true, // Strictly silent: no sound, no audio beep, no voice
      ...options,
    };

    const notif = new Notification(cleanTitle, notificationOptions);

    notif.onclick = (event) => {
      event.preventDefault();
      window.focus();
      if (options.onClickUrl) {
        window.location.href = options.onClickUrl;
      }
      notif.close();
    };

    return notif;
  } catch (err) {
    console.warn("[BrowserNotification] Failed to send desktop notification:", err);
    return null;
  }
};

/**
 * Storage key to keep track of desktop notification IDs already popped up
 */
const SEEN_NOTIFS_KEY = "trainx_seen_desktop_notif_ids";

/**
 * Generate a stable, deterministic identifier for any notification object.
 * Avoids Math.random() or Date.now() so that the same notification never gets re-triggered across logins.
 */
export const getStableNotifId = (item) => {
  if (!item) return "notif_empty";
  if (item.id) return String(item.id);
  if (item.db_id) return `db_${item.db_id}`;
  const cleanTitle = String(item.title || "").trim().toLowerCase().replace(/[^a-z0-9]/g, "_");
  const cleanTime = String(item.created_at || item.time || "").trim().replace(/[^a-z0-9]/g, "_");
  return `notif_${cleanTitle}_${cleanTime}`;
};

export const getSeenNotifIds = () => {
  try {
    return new Set(JSON.parse(localStorage.getItem(SEEN_NOTIFS_KEY) || "[]"));
  } catch {
    return new Set();
  }
};

export const markNotifAsSeen = (id) => {
  try {
    if (!id) return;
    const seen = getSeenNotifIds();
    seen.add(String(id));
    const arr = Array.from(seen).slice(-500);
    localStorage.setItem(SEEN_NOTIFS_KEY, JSON.stringify(arr));
  } catch {}
};

/**
 * Handle incoming notification object and trigger both desktop popup and website in-app toast.
 * If already seen, already read, or previously popped up, it will never show again.
 */
export const handleIncomingNotificationForDesktop = (notifItem, options = {}) => {
  if (!notifItem || !notifItem.title) return;
  
  // If notification is explicitly marked as read, do not pop up
  if (notifItem.unread === false) return;

  const id = getStableNotifId(notifItem);
  const seenIds = getSeenNotifIds();

  if (!seenIds.has(String(id))) {
    markNotifAsSeen(id);

    // 1. Trigger silent desktop OS notification
    sendBrowserNotification(notifItem.title, {
      body: notifItem.desc || notifItem.message || notifItem.description || "You have a new notice on TrainX Portal.",
      tag: String(id),
    });
    
    // 2. Trigger on-website popup toast and immediate bell refresh
    if (typeof window !== "undefined") {
      if (!options.fromInAppEvent) {
        window.dispatchEvent(new CustomEvent("new_broadcast_notification", { detail: notifItem }));
      }
      window.dispatchEvent(new CustomEvent("trainx_notification_received", { detail: notifItem }));
    }
  }
};
