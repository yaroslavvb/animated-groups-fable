// 120hz-sync-fable-coi-sw.js — Scoped Service Worker (Fable fork of 120hz-sync-coi-sw.js) that injects COOP/COEP headers
// ONLY for 120hz-sync-test-fable.html navigations when ?coi=1 is requested.
// Crossing CrossOriginMode::Shared <-> Isolated forces WebKit on iPadOS Chrome (CriOS)
// to swap BrowsingContextGroup and create a fresh 120 Hz WKDisplayLinkHandler.

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('message', (event) => {
  if (event.data === 'skipWaiting') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.cache === 'only-if-cached' && req.mode !== 'same-origin') return;
  if (req.mode !== 'navigate') return;

  let url;
  try {
    url = new URL(req.url);
  } catch {
    return;
  }
  if (url.origin !== self.location.origin) return;
  if (!url.pathname.endsWith('120hz-sync-test-fable.html')) return;
  if (url.searchParams.get('coi') !== '1') return;

  event.respondWith((async () => {
    const res = await fetch(req);
    if (!res || res.status === 0) return res;
    const headers = new Headers(res.headers);
    headers.set('Cross-Origin-Opener-Policy', 'same-origin');
    headers.set('Cross-Origin-Embedder-Policy', 'require-corp');
    headers.set('Cross-Origin-Resource-Policy', 'same-origin');
    return new Response(res.body, {
      status: res.status,
      statusText: res.statusText,
      headers,
    });
  })());
});
