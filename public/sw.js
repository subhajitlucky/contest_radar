self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }

  const title = data.title || "ContestRadar";
  const options = {
    body: data.body || "A contest is starting soon.",
    icon: "/favicon.ico",
    badge: "/favicon.ico",
    data: { url: data.url || "/contests" },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = event.notification.data?.url || "/contests";

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ("focus" in client) {
          client.navigate(url);
          return client.focus();
        }
      }
      return self.clients.openWindow(url);
    })
  );
});

// --- PWA offline support ---------------------------------------------------
// The push and notificationclick handlers above are intentionally unchanged.

const CACHE_VERSION = "v2";
const PRECACHE_CACHE = `contestradar-precache-${CACHE_VERSION}`;
const PAGES_CACHE = `contestradar-pages-${CACHE_VERSION}`;
const API_CACHE = `contestradar-api-${CACHE_VERSION}`;
const STATIC_CACHE = `contestradar-static-${CACHE_VERSION}`;
const CURRENT_CACHES = new Set([
  PRECACHE_CACHE,
  PAGES_CACHE,
  API_CACHE,
  STATIC_CACHE,
]);
const PRECACHE_URLS = [
  "/offline",
  "/manifest.webmanifest",
  "/icons/192.png",
  "/icons/512.png",
];
const OFFLINE_URL = "/offline";
const CONTESTS_API_PATH = "/api/contests";
const MAX_PAGE_ENTRIES = 40;
const SENSITIVE_PATHS = [
  "/login",
  "/reset-password",
  "/profile",
  "/dashboard",
  "/teams",
  "/watch",
  "/upsolve",
  "/community/submit",
  "/community/moderation",
  "/api/auth",
  "/api/user",
  "/api/alerts",
  "/api/push",
  "/api/cron",
  "/api/health",
  "/api/telegram",
];

function normalizePath(pathname) {
  if (pathname.length > 1 && pathname.endsWith("/")) {
    return pathname.slice(0, -1);
  }
  return pathname;
}

function isSensitivePath(pathname) {
  const normalized = normalizePath(pathname);
  return SENSITIVE_PATHS.some(
    (prefix) => normalized === prefix || normalized.startsWith(`${prefix}/`)
  );
}

async function trimCache(cacheName, maxEntries) {
  try {
    const cache = await caches.open(cacheName);
    const keys = await cache.keys();
    if (keys.length <= maxEntries) return;
    const excess = keys.slice(0, keys.length - maxEntries);
    await Promise.all(excess.map((key) => cache.delete(key)));
  } catch {
    // Ignore cache storage errors.
  }
}

function notifyOfflineFallback(key) {
  self.clients
    .matchAll({ type: "window", includeUncontrolled: true })
    .then((clients) => {
      for (const client of clients) {
        try {
          client.postMessage({ type: "OFFLINE_FALLBACK", key });
        } catch {
          // Ignore clients that cannot receive messages.
        }
      }
    })
    .catch(() => {});
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(PRECACHE_CACHE)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith("contestradar-") && !CURRENT_CACHES.has(key))
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "CLEAR_PRIVATE_CACHES") {
    event.waitUntil(caches.delete(PAGES_CACHE));
  }
});

async function handleContestsRequest(request) {
  const cache = await caches.open(API_CACHE);
  const requestUrl = new URL(request.url);
  const cacheKey = new Request(`${requestUrl.origin}${CONTESTS_API_PATH}${requestUrl.search}`);

  try {
    const response = await fetch(request);
    const contentType = response.headers.get("content-type") || "";
    if (
      response.status === 200 &&
      response.type === "basic" &&
      !response.headers.has("set-cookie") &&
      contentType.includes("application/json")
    ) {
      try {
        const body = await response.clone().text();
        const headers = new Headers(response.headers);
        headers.delete("content-encoding");
        headers.delete("content-length");
        headers.set("X-Cached-At", new Date().toISOString());
        await cache.put(
          cacheKey,
          new Response(body, {
            status: response.status,
            statusText: response.statusText,
            headers,
          })
        );
      } catch {
        // Storage failures must not break the live response.
      }
    }
    return response;
  } catch {
    return serveCachedContests(cache, cacheKey, requestUrl);
  }
}

async function serveCachedContests(cache, cacheKey, requestUrl) {
  let cached = await cache.match(cacheKey);
  if (!cached && requestUrl.search) {
    cached = await cache.match(`${requestUrl.origin}${CONTESTS_API_PATH}`);
  }
  if (!cached) {
    return new Response(
      JSON.stringify({
        success: false,
        error: "You are offline and no cached schedule is available yet.",
        offline: true,
      }),
      {
        status: 503,
        headers: {
          "Content-Type": "application/json",
          "X-ContestRadar-Offline": "1",
        },
      }
    );
  }

  notifyOfflineFallback(CONTESTS_API_PATH);

  const body = await cached.text();
  const headers = new Headers(cached.headers);
  headers.delete("content-encoding");
  headers.delete("content-length");
  headers.set("Content-Type", "application/json");
  headers.set("X-ContestRadar-Offline", "1");
  if (!headers.has("X-Cached-At")) {
    const dateHeader = headers.get("date");
    if (dateHeader) headers.set("X-Cached-At", dateHeader);
  }

  return new Response(body, {
    status: 200,
    statusText: "OK",
    headers,
  });
}

async function handleNavigation(request) {
  const requestUrl = new URL(request.url);
  const cache = await caches.open(PAGES_CACHE);
  const cacheKey = new Request(
    `${requestUrl.origin}${requestUrl.pathname}${requestUrl.search}`
  );

  try {
    const response = await fetch(request);
    const contentType = response.headers.get("content-type") || "";
    const cacheControl = (response.headers.get("cache-control") || "").toLowerCase();
    const privateResponse =
      cacheControl.includes("no-store") || cacheControl.includes("private");
    if (
      response.status === 200 &&
      response.type === "basic" &&
      !response.redirected &&
      !response.headers.has("set-cookie") &&
      !privateResponse &&
      contentType.includes("text/html")
    ) {
      try {
        await cache.put(cacheKey, response.clone());
        await trimCache(PAGES_CACHE, MAX_PAGE_ENTRIES);
      } catch {
        // Storage failures must not break navigation.
      }
    }
    return response;
  } catch {
    return serveCachedPage(cache, requestUrl);
  }
}

async function serveCachedPage(cache, requestUrl) {
  let cached = await cache.match(
    `${requestUrl.origin}${requestUrl.pathname}${requestUrl.search}`
  );
  if (!cached && requestUrl.search) {
    cached = await cache.match(`${requestUrl.origin}${requestUrl.pathname}`);
  }
  if (!cached) {
    try {
      const precache = await caches.open(PRECACHE_CACHE);
      cached = await precache.match(OFFLINE_URL);
    } catch {
      cached = undefined;
    }
  }
  if (cached) {
    notifyOfflineFallback(requestUrl.pathname);
    return cached;
  }

  return new Response(
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Offline — ContestRadar</title></head><body style="margin:0;min-height:100vh;display:grid;place-items:center;padding:2rem;background:#0b0b0c;color:#f4f3ef;font-family:system-ui,sans-serif;text-align:center"><main><h1>You&apos;re offline</h1><p style="color:#9b9b96">The last-known schedule isn&apos;t cached on this device yet. Reconnect and try again.</p><p><a href="/contests" style="color:#ff5a2a">Try again</a></p></main></body></html>',
    {
      status: 503,
      headers: { "Content-Type": "text/html; charset=utf-8" },
    }
  );
}

async function handleStaticAsset(request) {
  const cache = await caches.open(STATIC_CACHE);
  const cacheKey = new Request(request.url);
  const cached = await cache.match(cacheKey);
  if (cached) return cached;

  try {
    const response = await fetch(request);
    if (
      response.status === 200 &&
      response.type === "basic" &&
      !response.headers.has("set-cookie")
    ) {
      try {
        await cache.put(cacheKey, response.clone());
      } catch {
        // Ignore storage errors.
      }
    }
    return response;
  } catch {
    return new Response("", { status: 504, statusText: "Offline" });
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  if (request.headers.has("authorization")) return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }
  if (url.origin !== self.location.origin) return;
  if (url.protocol !== "http:" && url.protocol !== "https:") return;

  const pathname = normalizePath(url.pathname);

  if (pathname === CONTESTS_API_PATH) {
    event.respondWith(handleContestsRequest(request));
    return;
  }

  // All other API routes are network-only and never cached.
  if (pathname === "/api" || pathname.startsWith("/api/")) return;

  // Never intercept auth or private app surfaces.
  if (isSensitivePath(pathname)) return;

  // Leave Next.js RSC and prefetch traffic untouched so client navigation works.
  if (
    request.headers.has("RSC") ||
    request.headers.has("next-router-prefetch") ||
    request.headers.get("purpose") === "prefetch"
  ) {
    return;
  }

  if (pathname.startsWith("/_next/static/")) {
    event.respondWith(handleStaticAsset(request));
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(handleNavigation(request));
  }
});
