/* eslint-disable no-restricted-globals */
// Web Push listener imported by Workbox service worker (vite-plugin-pwa)

self.addEventListener('push', (event) => {
  if (!event.data) return;

  let payload = {};
  try {
    payload = event.data.json();
  } catch {
    payload = { title: 'Krikbuzz Live', body: event.data.text() };
  }

  const title = payload.title || 'Krikbuzz Live · Wicket!';
  const options = {
    body: payload.body || 'A wicket just fell in the live match!',
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    tag: payload.tag || 'krikbuzz-wicket',
    renotify: true,
    vibrate: [200, 100, 200],
    data: payload.data || { url: '/' },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = event.notification?.data?.url || '/';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ('focus' in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
