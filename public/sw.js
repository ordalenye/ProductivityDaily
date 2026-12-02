/* Custom Service Worker for ProductivityDaily PWA
 * Handles Web Push notifications, notification clicks, and lifecycle events.
 */

const SW_VERSION = "1.0.0";
const CACHE_NAME = `productivity-daily-v${SW_VERSION}`;
const APP_SHELL_URLS = ["/manifest.json", "/icons/icon-192x192.png", "/icons/icon-512x512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL_URLS))
      .catch(() => {
        // Ignore precache failures in dev
      })
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

// Receive Web Push messages and display native notifications
self.addEventListener("push", (event) => {
  let payload = {
    title: "ProductivityDaily",
    body: "Good morning! Check today's timetable and mark your sessions.",
    icon: "/icons/icon-192x192.png",
    badge: "/icons/icon-192x192.png",
    tag: "morning-briefing",
    data: {
      url: "/?tab=today",
    },
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = {
        ...payload,
        ...parsed,
        data: {
          ...payload.data,
          ...(parsed.data || {}),
        },
      };
    } catch {
      const text = event.data.text();
      if (text) {
        payload.body = text;
      }
    }
  }

  const options = {
    body: payload.body,
    icon: payload.icon || "/icons/icon-192x192.png",
    badge: payload.badge || "/icons/icon-192x192.png",
    tag: payload.tag || "productivity-daily-notification",
    renotify: true,
    vibrate: [100, 50, 100],
    data: payload.data,
  };

  event.waitUntil(self.registration.showNotification(payload.title, options));
});

// Focus an existing app window or open a new one when a notification is tapped
self.addEventListener("notificationclick", (event) => {
  event.notification.close();

  const targetUrl =
    (event.notification.data && event.notification.data.url) || "/?tab=today";

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clientList) => {
        const resolvedUrl = new URL(targetUrl, self.location.origin).href;

        for (const client of clientList) {
          if (client.url.startsWith(self.location.origin) && "focus" in client) {
            if ("navigate" in client && client.url !== resolvedUrl) {
              client.navigate(resolvedUrl).catch(() => {});
            }
            return client.focus();
          }
        }

        if (self.clients.openWindow) {
          return self.clients.openWindow(resolvedUrl);
        }
      })
  );
});

// Support messages from the app (e.g., triggering a local preview notification)
self.addEventListener("message", (event) => {
  if (!event.data || typeof event.data !== "object") return;

  if (event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
    return;
  }

  if (event.data.type === "SHOW_LOCAL_NOTIFICATION") {
    const { title, body, url, tag } = event.data.payload || {};
    event.waitUntil(
      self.registration.showNotification(title || "Morning Briefing Enabled", {
        body:
          body ||
          "You'll receive a daily summary of your lectures and tutorials at 08:00.",
        icon: "/icons/icon-192x192.png",
        badge: "/icons/icon-192x192.png",
        tag: tag || "morning-briefing-test",
        data: { url: url || "/?tab=today" },
      })
    );
  }
});
