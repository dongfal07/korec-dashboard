/* KOREC Offshore Wind Intelligence PWA Service Worker */
const CACHE_PREFIX = "korec-pwa-";
const CACHE_NAME = `${CACHE_PREFIX}v3-auction-7578939566`;
const PRECACHE_URLS = [
  "./index_v2.html",
  "./manifest.webmanifest",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
  "./icons/apple-touch-icon.png",
  "./vendor/chart.umd.min.js"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await Promise.all(
        PRECACHE_URLS.map(async (url) => {
          try {
            const req = new Request(url, { cache: "reload" });
            const resp = await fetch(req);
            if (resp && resp.ok) {
              await cache.put(url, resp);
            }
          } catch (_) {
            // 개별 자산 프리캐시 실패 시에도 설치 진행
          }
        })
      );
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);

  // 로컬 API 엔드포인트는 캐시하지 않고 항상 네트워크 직통
  if (url.pathname.startsWith("/api/")) return;

  // Google Fonts 등 외부 정적 폰트는 Stale-While-Revalidate (오프라인 무해)
  if (url.origin !== self.location.origin) {
    if (url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com") {
      event.respondWith(
        caches.open(CACHE_NAME).then(async (cache) => {
          const cached = await cache.match(req);
          const netPromise = fetch(req)
            .then((resp) => {
              if (resp && resp.ok) cache.put(req, resp.clone());
              return resp;
            })
            .catch(() => cached || new Response("", { status: 200, headers: { "Content-Type": "text/css; charset=utf-8" } }));
          return cached || netPromise;
        })
      );
    }
    return;
  }

  const isNavigation =
    req.mode === "navigate" ||
    url.pathname.endsWith(".html") ||
    url.pathname.endsWith("/v2");

  // HTML 문서: Network-First (온라인 시 최신 데이터 즉시 반영, 오프라인 시 캐시 즉시 구동)
  if (isNavigation) {
    event.respondWith(
      fetch(req)
        .then((resp) => {
          if (resp && resp.ok) {
            const copy = resp.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return resp;
        })
        .catch(async () => {
          const cache = await caches.open(CACHE_NAME);
          return (
            (await cache.match(req, { ignoreSearch: true })) ||
            (await cache.match("./index_v2.html")) ||
            new Response(
              "<!DOCTYPE html><html lang='ko'><meta charset='utf-8'><title>오프라인</title><body style='font-family:sans-serif;padding:2rem;background:#0A1628;color:#F1FAEE'><h1>오프라인 상태입니다</h1><p>온라인 상태에서 대시보드를 1회 이상 열면 오프라인에서도 자동 실행됩니다.</p></body></html>",
              { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } }
            )
          );
        })
    );
    return;
  }

  // 정적 자산(Chart.js, 아이콘, manifest): Cache-First + 백그라운드 갱신
  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      const cached = await cache.match(req, { ignoreSearch: true });
      if (cached) return cached;
      try {
        const resp = await fetch(req);
        if (resp && resp.ok) {
          cache.put(req, resp.clone());
        }
        return resp;
      } catch (err) {
        return new Response("", { status: 504 });
      }
    })
  );
});
