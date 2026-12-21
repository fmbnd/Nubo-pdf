import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { resolve } from "node:path";

function offlineReader() {
  return {
    name: "nubo-offline-reader",
    enforce: "post",
    apply: "build",
    generateBundle(options, bundle) {
      const worker = readFileSync(new URL("./sw.js", import.meta.url), "utf8");
      const hash = createHash("sha256").update(worker);
      const files = Object.keys(bundle)
        .filter((path) => !path.endsWith(".map"))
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
  plugins: [offlineReader()],
  build: {
    rolldownOptions: {
      input: {
        home: fileURLToPath(new URL("./index.html", import.meta.url)),
        editor: fileURLToPath(new URL("./editor.html", import.meta.url)),
      },
    },
  },
});
