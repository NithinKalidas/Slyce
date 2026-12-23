// Slyce Offline-First Service Worker

const CACHE_NAME = "slyce-pwa-v2";

const PRECACHE_ASSETS = [
    "./",
    "./index.html",
    "./styles.css",
    "./app.js",
    "./manifest.json",
    "./icons/icon.svg",
    "./icons/icon-192.png",
    "./icons/icon-512.png",
    "./vendor/pdf-lib.min.js",
    "./vendor/pdf.min.js",
    "./vendor/pdf.worker.min.js",
    "./vendor/jszip.min.js",
    "./vendor/docx.umd.js",
    "./tools/merger.js",
    "./tools/splitter.js",
    "./tools/rotator.js",
    "./tools/converter.js",
    "./tools/compressor.js",
    "./tools/signer.js",
    "./tools/comparer.js",
    "./tools/zip_tools.js",
    "./tools/word_converter.js"
];

self.addEventListener("install", (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_ASSETS))
    );
    self.skipWaiting();
});

self.addEventListener("activate", (event) => {
    event.waitUntil(
        caches.keys().then((keys) =>
            Promise.all(
                keys
                    .filter((key) => key !== CACHE_NAME)
                    .map((oldKey) => caches.delete(oldKey))
            )
        )
    );
    self.clients.claim();
});

self.addEventListener("fetch", (event) => {
    const req = event.request;
    if (req.method !== "GET") return;

    const url = new URL(req.url);

    // Same-origin app shell & vendor files: cache-first for instant offline loading
    if (url.origin === self.location.origin) {
        event.respondWith(
            caches.match(req, { ignoreSearch: true }).then((cached) => {
                if (cached) return cached;
                return fetch(req)
                    .then((response) => {
                        if (response && response.status === 200) {
                            const copy = response.clone();
                            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
                        }
                        return response;
                    })
                    .catch(() => {
                        if (req.mode === "navigate") {
                            return caches.match("./index.html");
                        }
                        return new Response("", { status: 503, statusText: "Offline" });
                    });
            })
        );
        return;
    }

    // Optional external assets (e.g., lazy-loaded @imgly/background-removal model): cache after first fetch
    if (url.hostname === "cdn.jsdelivr.net" || url.hostname === "staticimgly.com") {
        event.respondWith(
            caches.match(req).then((cached) => {
                if (cached) return cached;
                return fetch(req).then((response) => {
                    if (response && response.ok) {
                        const copy = response.clone();
                        caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
                    }
                    return response;
                });
            })
        );
    }
});
