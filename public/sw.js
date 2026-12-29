// ASCEND service worker: push notifications and an offline page.
// It caches nothing personal: every signed-in page is fetched fresh. Without a connection it
// serves one page, which shows what the app itself left on the device for that purpose
// (running challenges, progress waiting to be sent, books the person chose to keep).
const CACHE = "ascend-shell-v6";
const OFFLINE = "/offline.html";
const ICON = "/icons/icon-192.png";

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll([OFFLINE, ICON])));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  // The offline page's own picture comes from the cache when there is no connection.
  if (event.request.mode !== "navigate") {
    if (event.request.method === "GET" && new URL(event.request.url).pathname === ICON) event.respondWith(fetch(event.request).catch(() => caches.match(ICON)));
    return;
  }
  event.respondWith(fetch(event.request).catch(() => caches.match(OFFLINE)));
});

// Only links inside ASCEND are ever opened.
const safeLink = (link) => (typeof link === "string" && link.startsWith("/") && !link.startsWith("//") ? link : "/notifications");

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  const title = typeof data.title === "string" && data.title ? data.title.slice(0, 120) : "ASCEND";
  event.waitUntil(
    self.registration.showNotification(title, {
      body: typeof data.body === "string" ? data.body.slice(0, 300) : "",
      icon: "/icons/icon-192.png",
      badge: "/icons/badge-96.png",
      tag: typeof data.tag === "string" ? data.tag : undefined,
      // Up to two buttons, as the server sent them (a request to confirm carries "Confirm" and "See the proof").
      actions: Array.isArray(data.actions)
        ? data.actions
            .filter((a) => a && (a.action === "confirm" || a.action === "open") && typeof a.title === "string")
            .slice(0, 2)
            .map((a) => ({ action: a.action, title: a.title.slice(0, 40) }))
        : [],
      data: {
        link: safeLink(data.link),
        review: typeof data.review === "string" && /^[0-9a-f-]{36}$/i.test(data.review) ? data.review : null,
        done: typeof data.done === "string" ? data.done.slice(0, 120) : "",
        failed: typeof data.failed === "string" ? data.failed.slice(0, 120) : "",
        title,
      },
    }),
  );
});

function openLink(link) {
  return self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
    const open = windows.find((w) => new URL(w.url).origin === self.location.origin);
    if (open) return open.focus().then((w) => (w && "navigate" in w ? w.navigate(link) : undefined));
    return self.clients.openWindow(link);
  });
}

// Confirms a squad mate's challenge straight from the notification, as the signed-in person.
// If that cannot be done from here (signed out, no connection), the proof is opened instead.
function confirmFromNotification(info, link) {
  return fetch("/api/squad/confirm", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: info.review }) })
    .then((response) => {
      if (response.ok || response.status === 409) {
        const body = response.ok ? info.done : info.failed;
        if (!body) return undefined;
        return self.registration.showNotification(info.title || "ASCEND", { body, icon: "/icons/icon-192.png", badge: "/icons/badge-96.png", tag: "confirm-" + info.review, data: { link: "/squad" } });
      }
      return openLink(link);
    })
    .catch(() => openLink(link));
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const info = event.notification.data || {};
  const link = safeLink(info.link);
  event.waitUntil(event.action === "confirm" && info.review ? confirmFromNotification(info, link) : openLink(link));
});
