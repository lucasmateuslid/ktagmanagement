// public/sw.js - Service Worker do Monitora 360
//
// 1) Web Push (push e notificationclick).
// 2) Casca do app (PWA): só arquivos estáticos públicos e a página offline.
//
// REGRA DE OURO: nada autenticado é guardado. Chamadas /api, WebSocket, outros
// domínios (mapas, fontes) e qualquer método que não seja GET passam direto para a rede.

const CACHE_VERSION = 'v1';
const SHELL_CACHE = `monitora360-shell-${CACHE_VERSION}`;
const ASSET_CACHE = `monitora360-assets-${CACHE_VERSION}`;
const OFFLINE_URL = '/offline.html';
const PRECACHE_URLS = [OFFLINE_URL, '/icon-192.png', '/icon-512.png'];

self.addEventListener('install', function(event) {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then(function(cache) { return cache.addAll(PRECACHE_URLS); })
      .then(function() { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function(event) {
  event.waitUntil(
    caches.keys()
      .then(function(keys) {
        return Promise.all(keys
          .filter(function(key) { return key.startsWith('monitora360-') && key !== SHELL_CACHE && key !== ASSET_CACHE; })
          .map(function(key) { return caches.delete(key); }));
      })
      .then(function() { return self.clients.claim(); })
  );
});

// Arquivos com hash no nome (Vite) nunca mudam de conteúdo: podem ser servidos do cache.
function isStaticAsset(url) {
  return url.pathname.startsWith('/assets/') || url.pathname.startsWith('/brand/')
    || /^\/(icon-[\w-]+|apple-touch-icon|favicon[\w-]*)\.(png|svg|ico)$/.test(url.pathname);
}

self.addEventListener('fetch', function(event) {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/ws')) return;

  if (request.mode === 'navigate') {
    // Rede primeiro; sem internet, mostra a página offline. O HTML do app não é guardado.
    event.respondWith(
      fetch(request).catch(function() {
        return caches.match(OFFLINE_URL).then(function(cached) {
          return cached || new Response('Sem conexão.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
        });
      })
    );
    return;
  }

  if (isStaticAsset(url)) {
    event.respondWith(
      caches.open(ASSET_CACHE).then(function(cache) {
        return cache.match(request).then(function(cached) {
          if (cached) return cached;
          return fetch(request).then(function(response) {
            // O servidor responde index.html (200) para arquivo inexistente: não guardar HTML como se fosse asset.
            const type = response.headers.get('Content-Type') || '';
            if (response.ok && response.type === 'basic' && !type.includes('text/html')) cache.put(request, response.clone());
            return response;
          });
        });
      })
    );
  }
});

self.addEventListener('push', function(event) {
  if (event.data) {
    const data = event.data.json();

    const options = {
      body: data.body,
      icon: data.icon || '/icon-192.png',
      // Monocromático (só a silhueta importa) para a barra de status do Android.
      badge: '/brand/png/simbolo-mono-branco-512.png',
      vibrate: [100, 50, 100],
      data: {
        url: data.url || '/'
      },
      // Ações opcionais (botões na notificação)
      actions: [
        { action: 'open', title: 'Abrir Sistema' }
      ]
    };

    event.waitUntil(
      self.registration.showNotification(data.title, options)
    );
  }
});

self.addEventListener('notificationclick', function(event) {
  event.notification.close();

  // URL para abrir quando clicar
  const urlToOpen = event.notification.data.url || '/';

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then(windowClients => {
      // Se já tiver uma aba aberta, foca nela
      for (let i = 0; i < windowClients.length; i++) {
        const client = windowClients[i];
        if (client.url.includes(urlToOpen) && 'focus' in client) {
          return client.focus();
        }
      }
      // Se não, abre uma nova
      if (clients.openWindow) {
        return clients.openWindow(urlToOpen);
      }
    })
  );
});
