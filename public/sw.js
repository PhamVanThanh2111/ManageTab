/**
 * ManageTab Offline PWA Service Worker
 * - Chỉ cache tài nguyên cùng origin (HTML/JS/CSS của ManageTab) để khi bật VPN Trung Quốc (Kuaifan)
 *   bị chặn *.workers.dev, điện thoại vẫn mở được ManageTab ngay lập tức từ bộ nhớ cục bộ.
 * - KHÔNG BAO GIỜ chặn hay cache các request sang domain khác (để Auto-Probe đi thẳng qua mạng/VPN thật).
 */

const CACHE_NAME = 'managetab-app-v1';
const NETWORK_TIMEOUT_MS = 2500;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(['/', '/index.html', '/manifest.webmanifest']))
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

function fetchWithTimeout(request, timeoutMs) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('network-timeout')), timeoutMs);
    fetch(request)
      .then((response) => {
        clearTimeout(timer);
        resolve(response);
      })
      .catch((error) => {
        clearTimeout(timer);
        reject(error);
      });
  });
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  // Tuyệt đối bỏ qua request cross-origin (Auto-Probe phải đi thẳng ra mạng/VPN)
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME);

      try {
        const networkResponse = await fetchWithTimeout(request, NETWORK_TIMEOUT_MS);
        if (networkResponse && networkResponse.ok) {
          cache.put(request, networkResponse.clone()).catch(() => undefined);
        }
        return networkResponse;
      } catch {
        const cached = await cache.match(request);
        if (cached) return cached;

        if (request.mode === 'navigate') {
          const fallbackIndex =
            (await cache.match('/index.html')) || (await cache.match('/'));
          if (fallbackIndex) return fallbackIndex;
        }

        throw new Error('Offline and not cached');
      }
    })(),
  );
});
