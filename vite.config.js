import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { resolve } from "node:path";

// Enforce the document policy even on static servers without custom headers.
// Supported hosts can also apply the headers to assets, including workers.
const policy = [
  "default-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "object-src 'none'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "worker-src 'self'",
  "connect-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data: blob:",
  "img-src 'self' data: blob:",
].join("; ");
const headers = {
  "Content-Security-Policy": policy + "; frame-ancestors 'none'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
};
function securityHeaders() {
  return {
    name: "nubo-security-headers",
    apply: "build",
    transformIndexHtml() {
      return [
        {
          tag: "meta",
          attrs: { "http-equiv": "Content-Security-Policy", content: policy },
          injectTo: "head-prepend",
        },
      ];
    },
    generateBundle() {
      this.emitFile({
        type: "asset",
        fileName: "_headers",
        source:
          "/*\n" +
          Object.entries(headers)
            .map(([name, value]) => "  " + name + ": " + value + "\n")
            .join(""),
      });
    },
  };
}

// Tesseract looks up <language>.traineddata.gz by name. Serve these exact
// paths on the same origin in dev and include them in the offline build.
function localOCR() {
  const assets = new Map([
    ["ocr/worker.min.js", "tesseract.js/dist/worker.min.js"],
    [
      "ocr/tesseract-core-lstm.wasm.js",
      "tesseract.js-core/tesseract-core-lstm.wasm.js",
    ],
    ...["eng", "por"].map((code) => [
      "ocr/" + code + ".traineddata.gz",
      "@tesseract.js-data/" +
        code +
        "/4.0.0_best_int/" +
        code +
        ".traineddata.gz",
    ]),
  ]);
  const read = (name) =>
    readFileSync(resolve("node_modules", assets.get(name)));
  return {
    name: "nubo-local-ocr",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const name = req.url.slice(1);
        if (!assets.has(name)) return next();
        res.setHeader(
          "Content-Type",
          name.endsWith(".js") ? "application/javascript" : "application/gzip",
        );
        res.end(read(name));
      });
    },
    generateBundle() {
      for (const fileName of assets.keys()) {
        this.emitFile({ type: "asset", fileName, source: read(fileName) });
      }
    },
  };
}

function offlineReader() {
  return {
    name: "nubo-offline-reader",
    enforce: "post",
    apply: "build",
    generateBundle(options, bundle) {
      const worker = readFileSync(new URL("./sw.js", import.meta.url), "utf8");
      const hash = createHash("sha256").update(worker);
      const files = Object.keys(bundle)
        .filter((path) => path !== "_headers" && !path.endsWith(".map"))
        .sort();
      for (const path of files) {
        const output = bundle[path];
        hash
          .update(path)
          .update(output.type === "chunk" ? output.code : output.source);
      }
      for (const path of [
        "Guide.pdf",
        "brand/nubo.svg",
        "brand/protection.webp",
        "brand/editor.png",
      ]) {
        hash.update(path).update(readFileSync(resolve("public", path)));
        files.push(path);
      }
      this.emitFile({
        type: "asset",
        fileName: "sw.js",
        source: worker
          .replace(
            "__VERSION__",
            JSON.stringify(hash.digest("hex").slice(0, 20)),
          )
          .replace("__FILES__", JSON.stringify(files)),
      });
    },
  };
}

export default defineConfig({
  base: "./",
  plugins: [securityHeaders(), localOCR(), offlineReader()],
  preview: { headers },
  build: {
    rolldownOptions: {
      input: {
        home: fileURLToPath(new URL("./index.html", import.meta.url)),
        editor: fileURLToPath(new URL("./editor.html", import.meta.url)),
      },
    },
  },
});
