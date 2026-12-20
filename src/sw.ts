/// <reference lib="webworker" />
// Service worker: cache do app (offline) + recebimento de notificações Web Push.
import { cleanupOutdatedCaches, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: { url: string; revision: string | null }[] };

self.skipWaiting();
self.addEventListener('activate', () => self.clients.claim());

cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST);
registerRoute(new NavigationRoute(createIndexHandler()));

function createIndexHandler() {
  const indexUrl = new URL('index.html', self.registration.scope).href;
  return async () => {
    const cache = await caches.open('workbox-precache-v2-' + self.registration.scope);
    const cached = (await cache.match(indexUrl)) ?? (await cache.match(self.registration.scope));
    return cached ?? fetch(indexUrl);
  };
}

interface PushPayload {
  title: string;
  body: string;
  url?: string;
}

self.addEventListener('push', (event) => {
  let data: PushPayload = { title: 'TREINOU', body: 'Você tem um lembrete.' };
  try {
    data = { ...data, ...(event.data?.json() as PushPayload) };
  } catch {
    /* payload inválido: mostra o padrão */
  }
  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: new URL('icons/icon-192.png', self.registration.scope).href,
      badge: new URL('icons/icon-192.png', self.registration.scope).href,
      tag: data.title,
      data: { url: data.url ?? '/' },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  // url vem como "/comida" ou "/": resolve dentro do escopo do app (funciona com /treinou/)
  const path = ((event.notification.data as { url?: string } | undefined)?.url ?? '/').replace(/^\//, '');
  const target = new URL(path, self.registration.scope).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const c of clients) {
        if ('focus' in c) {
          c.navigate(target).catch(() => undefined);
          return c.focus();
        }
      }
      return self.clients.openWindow(target);
    }),
  );
});
