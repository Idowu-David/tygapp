// TYG service worker: shows push notifications while the app is closed,
// keeps the app icon's unread badge right, and opens the right page on tap.
// It does no caching; the app always loads fresh from the network.

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

function setBadge(count) {
  if (!("setAppBadge" in self.navigator)) return Promise.resolve();
  return (count > 0 ? self.navigator.setAppBadge(count) : self.navigator.clearAppBadge()).catch(
    () => {},
  );
}

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : "" };
  }
  const title = data.title || "TYG";
  const options = {
    body: data.body || "You have a new update.",
    icon: "/icon-192.png",
    badge: "/badge-96.png",
    tag: data.tag,
    renotify: Boolean(data.tag), // buzz again even when replacing an older one
    vibrate: [120, 60, 120],
    data: { link: data.link || "/home" },
  };

  event.waitUntil(
    (async () => {
      await setBadge(Number(data.unread) || 0);
      // If TYG is open and in front of them, the app plays its own chime;
      // skip the phone banner so it doesn't ding twice. Safari requires a
      // banner for every push, so it always gets one.
      const isSafari = /Safari/.test(self.navigator.userAgent) && !/Chrom/.test(self.navigator.userAgent);
      if (!isSafari) {
        const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
        if (wins.some((w) => w.focused && w.visibilityState === "visible")) return;
      }
      await self.registration.showNotification(title, options);
    })(),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const link = (event.notification.data && event.notification.data.link) || "/home";
  const url = new URL(link, self.location.origin).href;

  event.waitUntil(
    (async () => {
      const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const win = wins.find((w) => new URL(w.url).origin === self.location.origin);
      if (win) {
        await win.focus();
        win.postMessage({ type: "tyg:navigate", link });
        return;
      }
      await self.clients.openWindow(url);
    })(),
  );
});
