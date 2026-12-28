// ASCEND service worker: push notifications and an offline page.
// It caches nothing personal: every signed-in page is fetched fresh. Without a connection it
// serves one page, which shows what the app itself left on the device for that purpose
// (running challenges, progress waiting to be sent, books the person chose to keep).
const CACHE = "ascend-shell-v5";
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
      data: { link: safeLink(data.link) },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const link = safeLink(event.notification.data && event.notification.data.link);
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      const open = windows.find((w) => new URL(w.url).origin === self.location.origin);
      if (open) return open.focus().then((w) => (w && "navigate" in w ? w.navigate(link) : undefined));
      return self.clients.openWindow(link);
    }),
  );
});
