const SHELL_CACHE = "warrior-gym-kiosk-shell-v1";
const SHELL_URLS = [
  "/index.html",
  "/kiosk",
  "/manifest.webmanifest",
  "/icon-192.png",
  "/icon-512.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => cache.addAll(SHELL_URLS)).then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith("warrior-gym-") && key !== SHELL_CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // CRITICAL SECURITY RULE: NEVER cache API responses (no privileged/member/payment data in SW cache).
  if (url.pathname.startsWith("/api/")) return;

  // Navigation requests for kiosk shell serve cached app shell cleanly when offline.
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok && url.pathname.startsWith("/kiosk")) {
            const clone = res.clone();
            void caches.open(SHELL_CACHE).then((c) => c.put("/index.html", clone));
          }
          return res;
        })
        .catch(() => caches.match("/index.html")),
    );
    return;
  }

  // Static compiled JS/CSS assets & kiosk manifest/icons.
  if (
    url.pathname.startsWith("/assets/") ||
    url.pathname === "/manifest.webmanifest" ||
    url.pathname.endsWith(".png")
  ) {
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((res) => {
          if (res.ok) {
            const clone = res.clone();
            void caches.open(SHELL_CACHE).then((c) => c.put(req, clone));
          }
          return res;
        });
      }),
    );
  }
});

// Best-effort Background Sync wakeup + direct headless IndexedDB sync fallback.
async function flushPendingFromServiceWorker() {
  const clientsList = await self.clients.matchAll({ includeUncontrolled: true, type: "window" });
  for (const client of clientsList) {
    client.postMessage({ type: "WARRIOR_KIOSK_BG_SYNC" });
  }

  const db = await new Promise((resolve, reject) => {
    const req = indexedDB.open("warrior_gym_kiosk", 1);
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve(req.result);
    req.onupgradeneeded = () => resolve(req.result);
  });

  if (!db.objectStoreNames.contains("config") || !db.objectStoreNames.contains("events")) {
    db.close();
    return;
  }

  const readStore = (storeName, key) =>
    new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, "readonly");
      const req = key ? tx.objectStore(storeName).get(key) : tx.objectStore(storeName).getAll();
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });

  try {
    const deviceCfg = await readStore("config", "device");
    const metaCfg = await readStore("config", "meta");
    if (!deviceCfg || !deviceCfg.deviceCredential || !metaCfg || !metaCfg.apiBaseUrl) {
      return;
    }

    const allEvents = await readStore("events");
    const pending = (allEvents || [])
      .filter((e) => e.syncStatus === "PENDING")
      .sort((a, b) => new Date(a.deviceTimestamp).getTime() - new Date(b.deviceTimestamp).getTime());

    if (pending.length === 0) return;

    const payload = {
      items: pending.map((e) => ({
        eventId: e.eventId,
        memberId: e.memberId,
        eventType: e.eventType,
        deviceTimestamp: e.deviceTimestamp,
        timezone: "Asia/Kolkata",
        source: e.source,
      })),
    };

    const res = await fetch(`${metaCfg.apiBaseUrl}/api/kiosk/sync`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Kiosk ${deviceCfg.deviceCredential}`,
      },
      body: JSON.stringify(payload),
    });

    if (!res.ok) return;
    const json = await res.json();
    const results = json?.data?.results;
    if (!Array.isArray(results)) return;

    const resultMap = new Map(results.map((r) => [r.eventId, r]));
    await new Promise((resolve, reject) => {
      const tx = db.transaction("events", "readwrite");
      const store = tx.objectStore("events");
      for (const item of pending) {
        const resItem = resultMap.get(item.eventId);
        if (!resItem) continue;
        item.syncStatus =
          resItem.outcome === "SYNCED" || resItem.outcome === "DUPLICATE"
            ? "SYNCED"
            : resItem.outcome;
        item.serverReceivedAt = resItem.serverReceivedAt;
        if (resItem.reason) item.conflictReason = resItem.reason;
        store.put(item);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

self.addEventListener("sync", (event) => {
  if (event.tag === "warrior-gym-kiosk-sync") {
    event.waitUntil(flushPendingFromServiceWorker());
  }
});
