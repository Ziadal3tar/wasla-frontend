// Handle Wasla notifications before the generic Angular handlers. Never render remote text or URLs.
async function resolveDelivery(id, action) {
  if (typeof id !== 'string' || !/^[a-f0-9-]{36}$/.test(id)) return;
  for (const pause of action === 'show' ? [0, 750, 2000] : [0]) {
    if (pause) await new Promise((done) => setTimeout(done, pause));
    try {
      const response = await fetch('/api/push/delivery', {
        method: 'POST',
        signal: AbortSignal.timeout(3500),
        credentials: 'same-origin',
        cache: 'no-store',
        redirect: 'error',
        headers: { 'Content-Type': 'application/json', 'ngsw-bypass': '1' },
        body: JSON.stringify({ id, action }),
      });
      if (response.ok) return await response.json();
      if (response.status < 500) return;
    } catch {
      /* retry a short outage without persisting the delivery on the device */
    }
  }
}
self.addEventListener('push', (event) => {
  event.stopImmediatePropagation();
  event.waitUntil(
    (async () => {
      let id;
      try {
        id = event.data.json().delivery;
      } catch {
        return;
      }
      if (!(await resolveDelivery(id, 'show'))) return;
      await self.registration.showNotification('وصلة', {
        body: 'عندك تحديث جديد. افتح وصلة للاطّلاع عليه.',
        lang: 'ar-EG',
        dir: 'rtl',
        icon: '/icon-192.png',
        tag: 'wasla-' + id,
        renotify: false,
        data: { id },
      });
    })(),
  );
});
self.addEventListener('notificationclick', (event) => {
  event.stopImmediatePropagation();
  event.notification.close();
  event.waitUntil(
    (async () => {
      const result = await resolveDelivery(event.notification.data?.id, 'open');
      const path = result?.path;
      const target = /^\/(drive\/)?(orders\/\d+|violations\?decision=\d+|support\?ticket=\d+)$/.test(path)
        ? path
        : '/';
      const windows = await self.clients.matchAll({ type: 'window' });
      const existing = windows.find((w) => new URL(w.url).pathname === '/notifications');
      if (existing) {
        const client = await existing.navigate(target);
        if (client) return client.focus();
      }
      return self.clients.openWindow(target);
    })(),
  );
});
self.addEventListener('message', (event) => {
  if (event.data?.type === 'wasla:clear')
    event.waitUntil(
      self.registration.getNotifications().then((items) =>
        items.forEach((n) => {
          if (n.tag.startsWith('wasla-')) n.close();
        }),
      ),
    );
});
importScripts('./ngsw-worker.js');
