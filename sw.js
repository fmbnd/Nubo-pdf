// The build supplies an exact list of public, same-origin app assets. Nothing
// opened by the user, including a PDF, a key or a draft, is added at runtime.
const prefix = "nubo-shell:" + self.registration.scope + ":";
const current = prefix + __VERSION__;
const urls = new Set(
  __FILES__.map((file) => new URL(file, self.registration.scope).href),
);

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(current)
      .then((cache) =>
        cache.addAll(
          [...urls].map((url) => new Request(url, { cache: "reload" })),
        ),
      ),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names
          .filter((name) => name.startsWith(prefix) && name !== current)
          .map((name) => caches.delete(name)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (request.mode === "navigate") {
    // Some hosts redirect HTML entry points to extensionless URLs.
    url.search = "";
    if (url.href === self.registration.scope) url.pathname += "index.html";
    if (url.href === new URL("editor", self.registration.scope).href)
      url.pathname += ".html";
  }
  if (!urls.has(url.href)) return;
  event.respondWith(
    caches.open(current).then(async (cache) => {
      const saved = await cache.match(url.href);
      if (!saved) return fetch(request);
      if (saved.redirected && request.mode === "navigate") {
        return new Response(saved.body, {
          status: saved.status,
          headers: saved.headers,
        });
      }
      return saved;
    }),
  );
});
