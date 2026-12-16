/*
 * WARPKNITT Pro — Network-Only (Zero-Cache / Zero-Offline) Service Worker
 *
 * Security Policy:
 * - NEVER stores JS, CSS, HTML, API, Firebase, license, or pattern data in Cache Storage.
 * - Actively deletes any pre-existing Cache Storage entries during activation.
 * - Strictly requires live internet connectivity for every navigation and data request.
 */

const OFFLINE_BLOCK_HTML = `<!doctype html>
<html lang="tr">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="theme-color" content="#151B26" />
  <title>WARPKNITT Pro — Çevrimiçi Bağlantı Gerekli</title>
  <style>
    :root { color-scheme: dark; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px;
      background: #151B26;
      color: #F1F5F9;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }
    .card {
      width: 100%;
      max-width: 440px;
      background: #1D2432;
      border: 1px solid #324056;
      border-radius: 16px;
      padding: 28px 24px;
      text-align: center;
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.45);
    }
    .icon {
      width: 52px;
      height: 52px;
      margin: 0 auto 16px;
      border-radius: 14px;
      background: rgba(244, 63, 94, 0.14);
      border: 1px solid rgba(244, 63, 94, 0.35);
      display: flex;
      align-items: center;
      justify-content: center;
      color: #FB7185;
    }
    h1 {
      font-size: 18px;
      font-weight: 700;
      margin-bottom: 10px;
      letter-spacing: -0.01em;
    }
    p {
      font-size: 14px;
      line-height: 1.6;
      color: #C8D5E5;
      margin-bottom: 22px;
    }
    button {
      width: 100%;
      height: 42px;
      border: 1px solid rgba(152, 193, 217, 0.45);
      border-radius: 10px;
      background: #3D5A80;
      color: #E0FBFC;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
    }
    button:hover { background: #4A6C96; }
    .meta {
      margin-top: 14px;
      font-size: 11px;
      color: #7C90AA;
    }
  </style>
</head>
<body>
  <main class="card" role="alert">
    <div class="icon" aria-hidden="true">
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <line x1="2" y1="2" x2="22" y2="22"></line>
        <path d="M8.5 16.5a5 5 0 0 1 7 0"></path>
        <path d="M2 8.82a15 15 0 0 1 4.17-2.65"></path>
        <path d="M10.66 5c4.01-.36 8.14.9 11.34 3.76"></path>
        <path d="M16.85 11.25a10 10 0 0 1 2.22 1.68"></path>
        <path d="M5 13a10 10 0 0 1 5.24-2.76"></path>
        <line x1="12" y1="20" x2="12.01" y2="20"></line>
      </svg>
    </div>
    <h1>Çevrimiçi Bağlantı Gerekli</h1>
    <p>WARPKNITT Pro yalnızca aktif internet ve lisans doğrulaması ile çalışır. Lütfen bağlantınızı kontrol edip yenileyin.</p>
    <button type="button" onclick="window.location.reload()">Bağlantıyı Kontrol Et ve Yenile</button>
    <div class="meta">WARPKNITT Pro · Sıfır Çevrimdışı Lisans Koruması</div>
  </main>
</body>
</html>`;

self.addEventListener('install', () => {
  // Activate immediately without caching any assets
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;

  // Strictly Network-Only — never read from or write to Cache Storage
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(
        () =>
          new Response(OFFLINE_BLOCK_HTML, {
            status: 503,
            statusText: 'Service Unavailable',
            headers: {
              'Content-Type': 'text/html; charset=utf-8',
              'Cache-Control': 'no-store, no-cache, must-revalidate',
            },
          })
      )
    );
    return;
  }

  event.respondWith(fetch(request));
});
