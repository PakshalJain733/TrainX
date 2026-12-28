import TrainXLogo from "../assets/TrainX.png";
import { parsePortalDate } from "./dateTime";
import { apiFetch, getAuthToken } from "./api";

const urlBase64ToUint8Array = (base64String) => {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
};

/**
 * Register the TrainX Service Worker and subscribe this device for
 * background Web Push notifications (works even when the tab/browser is closed).
 */
export const subscribeToWebPush = async () => {
  try {
    if (
      typeof window === "undefined" ||
      !("serviceWorker" in navigator) ||
      !("PushManager" in window) ||
      !("Notification" in window) ||
      Notification.permission !== "granted" ||
      !getAuthToken()
    ) {
      return false;
    }

    const registration = await navigator.serviceWorker.register("/sw.js");
    await navigator.serviceWorker.ready;

    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      const keyRes = await apiFetch("/push/vapid-public-key");
      const publicKey = keyRes?.data?.publicKey || keyRes?.publicKey;
      if (!publicKey) return false;

      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      });
    }

    await apiFetch("/push/subscribe", {
      method: "POST",
      body: JSON.stringify({ subscription: subscription.toJSON() }),
    });
    return true;
  } catch (err) {
    console.warn("[WebPush] Subscription skipped:", err?.message || err);
    return false;
  }
};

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
      // PWA / Service Worker Web Push temporarily disabled; uncomment to re-enable
      // subscribeToWebPush().catch(() => {});
      sendBrowserNotification("TrainX Desktop Notifications Activated", {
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
 * Strictly enforces:
 *  - Must be unread (unread !== false)
 *  - 5-Hour Rule: Must be created within the last 5 hours (if older than 5 hours, no popup)
 *  - If already seen in this client, it will never show again.
 */
export const handleIncomingNotificationForDesktop = (notifItem, options = {}) => {
  if (!notifItem || !notifItem.title) return;
  
  // If notification is explicitly marked as read, do not pop up
  if (notifItem.unread === false) return;

  // 5-Hour Rule: Do not pop up if notification is older than 5 hours (5 * 60 * 60 * 1000 ms)
  const rawDate = notifItem.created_at || notifItem.createdAt || notifItem.time || notifItem.timestamp;
  if (rawDate) {
    const parsedDate = parsePortalDate(rawDate);
    if (parsedDate) {
      const age = Date.now() - parsedDate.getTime();
      if (age > 5 * 60 * 60 * 1000) {
        // Late by 5+ hours -> do not pop up
        return;
      }
    }
  }

  const id = getStableNotifId(notifItem);
  const seenIds = getSeenNotifIds();

  if (!seenIds.has(String(id))) {
    markNotifAsSeen(id);

    // 1. Trigger silent desktop OS notification
    sendBrowserNotification(notifItem.title, {
      body: notifItem.desc || notifItem.message || notifItem.description || "You have a new notice on TrainX Portal.",
      tag: String(id),
      onClickUrl: notifItem.actionUrl || notifItem.action_url || undefined,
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

/**
 * Human-friendly local time formatter for notifications.
 * Automatically converts UTC dates to user's local timezone (e.g. IST) and displays:
 *  - "Just now" (if < 60 seconds)
 *  - "5m ago" / "45m ago" (if < 60 minutes)
 *  - "Today, 12:57 AM" (if today)
 *  - "Yesterday, 7:59 PM" (if yesterday)
 *  - "Nov 30, 7:27 PM" (if older)
 */
export const formatNotificationTime = (dateVal, fallbackStr = "") => {
  if (!dateVal && !fallbackStr) return "Just now";

  const date = parsePortalDate(dateVal) || parsePortalDate(fallbackStr);
  if (!date) return fallbackStr || "Recently";

  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffSec = Math.floor(diffMs / 1000);
  const diffMin = Math.floor(diffSec / 60);

  if (diffSec < 60 && diffSec >= -60) {
    return "Just now";
  }

  if (diffMin < 60 && diffMin >= 1) {
    return `${diffMin}m ago`;
  }

  const timeStr = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true });

  const isToday =
    date.getDate() === now.getDate() &&
    date.getMonth() === now.getMonth() &&
    date.getFullYear() === now.getFullYear();

  if (isToday) {
    return `Today, ${timeStr}`;
  }

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isYesterday =
    date.getDate() === yesterday.getDate() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getFullYear() === yesterday.getFullYear();

  if (isYesterday) {
    return `Yesterday, ${timeStr}`;
  }

  const isThisYear = date.getFullYear() === now.getFullYear();
  const dateStr = date.toLocaleDateString([], {
    month: 'short',
    day: 'numeric',
    ...(isThisYear ? {} : { year: 'numeric' })
  });

  return `${dateStr}, ${timeStr}`;
};
