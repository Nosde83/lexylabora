/* Lexylabora Service Worker Notification Extension */
/* Strictly isolates OS Push notifications & click-to-navigate across HR (/), Worker (/worker), and Admin (/admin) PWAs */

function classifyWindowPortal(clientUrl) {
  try {
    const url = new URL(clientUrl);
    const p = (url.pathname || '/').toLowerCase();
    const pwa = (url.searchParams.get('pwa') || '').toLowerCase();
    if (pwa === 'admin' || p === '/admin' || p.startsWith('/admin/') || url.searchParams.has('admin')) {
      return 'admin';
    }
    if (pwa === 'worker' || p === '/worker' || p.startsWith('/worker/') || url.searchParams.has('worker')) {
      return 'worker';
    }
    return 'hr';
  } catch {
    return 'hr';
  }
}

self.addEventListener('push', (event) => {
  let payload = {
    title: 'Lexylabora — Alerta de Compliance',
    body: 'Existem prazos disciplinares ou acompanhamentos que requerem atenção.',
    icon: '',
    badge: '',
    tag: 'lexlabora-push',
    renotify: false,
    data: { portal: 'hr', section: 'inicio', processId: null },
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = { ...payload, ...parsed };
    } catch {
      payload.body = event.data.text() || payload.body;
    }
  }

  const portal = (payload.data && payload.data.portal) || 'hr';
  const defaultIcon =
    portal === 'admin'
      ? '/admin-pwa-192x192.png?v=2'
      : portal === 'worker'
      ? '/worker-pwa-192x192.png?v=2'
      : '/pwa-192x192.png?v=2';

  const defaultTag =
    portal === 'admin'
      ? 'lexlabora-admin-push'
      : portal === 'worker'
      ? 'lexlabora-worker-push'
      : 'lexlabora-push';

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: payload.icon || defaultIcon,
      badge: payload.badge || defaultIcon,
      tag: payload.tag || defaultTag,
      renotify: Boolean(payload.renotify),
      data: payload.data || { portal: 'hr', section: 'inicio', processId: null },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetData = event.notification.data || { portal: 'hr', section: 'inicio', processId: null };
  const targetPortal = targetData.portal === 'admin' ? 'admin' : targetData.portal === 'worker' ? 'worker' : 'hr';

  if (targetPortal === 'admin') {
    const adminTab = targetData.adminTab || null;
    const itemId = targetData.itemId || null;
    const params = new URLSearchParams();
    params.set('pwa', 'admin');
    if (adminTab) params.set('tab', String(adminTab));
    if (itemId) params.set('item', String(itemId));
    const adminUrl = '/admin/?' + params.toString();

    event.waitUntil(
      self.clients
        .matchAll({ type: 'window', includeUncontrolled: true })
        .then((clientList) => {
          for (const client of clientList) {
            if (classifyWindowPortal(client.url) === 'admin' && 'focus' in client) {
              client.postMessage({
                type: 'LEXLABORA_ADMIN_OPEN_NOTIFICATION',
                adminTab,
                itemId,
              });
              return client.focus();
            }
          }
          if (self.clients.openWindow) {
            return self.clients.openWindow(adminUrl);
          }
          return undefined;
        })
    );
    return;
  }

  if (targetPortal === 'worker') {
    const workerTab = targetData.workerTab || 'mural';
    const itemId = targetData.itemId || null;
    const notificationId = targetData.notificationId || null;

    const params = new URLSearchParams();
    params.set('pwa', 'worker');
    params.set('tab', workerTab);
    if (itemId) params.set('item', String(itemId));
    if (notificationId) params.set('nid', String(notificationId));
    const targetUrl = '/worker/?' + params.toString();

    event.waitUntil(
      self.clients
        .matchAll({ type: 'window', includeUncontrolled: true })
        .then((clientList) => {
          for (const client of clientList) {
            if (classifyWindowPortal(client.url) === 'worker' && 'focus' in client) {
              client.postMessage({
                type: 'LEXLABORA_WORKER_OPEN_NOTIFICATION',
                tab: workerTab,
                itemId,
                notificationId,
              });
              return client.focus();
            }
          }
          if (self.clients.openWindow) {
            return self.clients.openWindow(targetUrl);
          }
          return undefined;
        })
    );
    return;
  }

  // Client HR portal: strictly exclude /worker and /admin windows
  const hrParams = new URLSearchParams();
  hrParams.set('pwa', 'client');
  if (targetData.section) hrParams.set('section', String(targetData.section));
  if (targetData.hubTab) hrParams.set('hubTab', String(targetData.hubTab));
  if (targetData.processId) hrParams.set('pd', String(targetData.processId));
  const hrTargetUrl = '/app/?' + hrParams.toString();

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if (classifyWindowPortal(client.url) !== 'hr') continue;
          if ('focus' in client) {
            client.postMessage({
              type: 'LEXLABORA_OPEN_ALERT',
              section: targetData.section || 'inicio',
              processId: targetData.processId || null,
              hubTab: targetData.hubTab || null,
            });
            return client.focus();
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(hrTargetUrl);
        }
        return undefined;
      })
  );
});
