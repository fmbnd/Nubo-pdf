// The build supplies an exact list of public, same-origin app assets. Nothing
// opened by the user, including a PDF, a key or a draft, is added at runtime.
const prefix = "nubo-shell:" + self.registration.scope + ":";
const current = prefix + "13f6176957938425cd71";
const urls = new Set(
  ["assets/brand-BVywIIPn.css","assets/cursor-editorTextHighlight-kG3uUOwL.svg","assets/editor-CCgft46n.js","assets/editor-DJxxkiyg.css","assets/home-CCsXM7JW.css","assets/inter-latin-standard-normal-BwkfbSeq.woff2","assets/objects.worker-B9K6Uxbj.js","assets/ocr-DCUdGpdK.js","assets/password.worker-C7cg2c7m.js","assets/pdf.worker.min-CIqJB0yW.mjs","assets/pdfium-BJ2Yip8Q.wasm","assets/protection.worker-CD8WwRbp.js","editor.html","index.html","ocr/eng.traineddata.gz","ocr/por.traineddata.gz","ocr/tesseract-core-lstm.wasm.js","ocr/worker.min.js","Guide.pdf","brand/nubo.svg","brand/protection.webp","brand/editor.png"].map((file) => new URL(file, self.registration.scope).href),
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
