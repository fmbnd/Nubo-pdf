// Compare a clean local build with the public responses from a proposed
// deployment. Only load the built-in guide. Never open a user's file here.
import { chromium } from "@playwright/test";
import { readFile, readdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { gunzipSync } from "node:zlib";
import { preview } from "vite";
import { PDFDocument } from "pdf-lib";

const build = (name) => readFile(new URL("../dist/" + name, import.meta.url));
const headers = (await build("_headers"))
  .toString()
  .trim()
  .split("\n")
  .slice(1)
  .map((line) => {
    const colon = line.indexOf(":");
    return [
      line.slice(0, colon).trim().toLowerCase(),
      line.slice(colon + 1).trim(),
    ];
  });
const local = process.argv.length === 2;
const server = local
  ? await preview({
      preview: { host: "127.0.0.1", port: 5347, strictPort: true },
    })
  : null;
let browser;
try {
  const base = new URL(local ? "http://127.0.0.1:5347/" : process.argv[2]);
  if (
    (!local && base.protocol !== "https:") ||
    base.username ||
    base.password ||
    base.search ||
    base.hash ||
    !base.pathname.endsWith("/")
  )
    throw Error(
      "Use the HTTPS site root with a trailing slash and no credentials.",
    );
  const problems = new Set();
  const fail = (problem) => problems.add(problem);
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
  const context = await browser.newContext();
  const page = await context.newPage();
  function checkHeaders(file, received) {
    for (const [name, value] of headers)
      if (received[name] !== value)
        fail(file + " missing or different " + name);
  }
  const checks = [];
  context.on("request", (request) => {
    const url = new URL(request.url());
    if (["data:", "blob:"].includes(url.protocol)) return;
    if (url.origin !== base.origin) fail("Request to another origin");
    if (request.method() !== "GET")
      fail("Unexpected " + request.method() + " request");
  });
  context.on("response", (response) => {
    checks.push(
      (async () => {
        const url = new URL(response.url());
        if ((await response.headerValues("set-cookie")).length)
          fail("Response tried to set a cookie");
        if (url.origin !== base.origin || !response.ok()) return;
        if (
          !["script", "serviceworker"].includes(
            response.request().resourceType(),
          ) &&
          !url.pathname.endsWith(".js") &&
          !url.pathname.endsWith(".mjs")
        )
          return;
        // Chromium does not return bodies for the service worker's
        // cache.addAll requests. Inspect the resulting cache below.
        if (response.request().serviceWorker()) return;
        const name = url.pathname.slice(base.pathname.length);
        if (
          url.search ||
          !url.pathname.startsWith(base.pathname) ||
          !/^(?:[\w-]+\/)*[\w.-]+\.m?js$/.test(name)
        )
          return fail("Unrecognized script URL");
        checkHeaders(name, response.headers());
        try {
          if (!(await response.body()).equals(await build(name)))
            fail("Script differs from build");
        } catch {
          fail("Script missing from build or could not be compared");
        }
      })().catch(() => fail("Unable to inspect response")),
    );
  });
  // Fetch the worker in the same browser before it can control requests.
  const workerUrl = new URL("sw.js", base).href;
  const worker = await page.goto(workerUrl);
  if (
    !worker.ok() ||
    worker.url() !== workerUrl ||
    !(await worker.body()).equals(await build("sw.js"))
  )
    fail("Service worker differs from build");
  checkHeaders("sw.js", worker.headers());
  for (const [path, file] of [
    ["", "index.html"],
    ["editor.html", "editor.html"],
  ]) {
    const response = await page.goto(new URL(path, base).href, {
      waitUntil: "domcontentloaded",
    });
    if (!response.ok() || new URL(page.url()).origin !== base.origin)
      throw Error("The expected site did not load.");
    if (!(await response.body()).equals(await build(file)))
      fail(file + " differs from build");
    checkHeaders(file, response.headers());
    if (await page.locator("script:not([src])").count())
      fail("Unexpected inline script");
    console.log("Checked", file, "and response headers");
  }
  await page.getByText("Guide.pdf", { exact: true }).waitFor();
  await page
    .getByRole("button", { name: "Reader settings", exact: true })
    .click();
  await page.getByText(/Offline ready/).waitFor();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  const cached = await page.evaluate(async () => {
    const result = [];
    for (const key of await caches.keys()) {
      const cache = await caches.open(key);
      for (const request of await cache.keys()) {
        const response = await cache.match(request);
        const bytes = await response.arrayBuffer();
        const hash = await crypto.subtle.digest("SHA-256", bytes);
        result.push({
          url: request.url,
          headers: Object.fromEntries(response.headers),
          digest: Array.from(new Uint8Array(hash)),
        });
      }
    }
    return result;
  });
  // Independent inventory of every offline asset, including the OCR
  // dictionaries and PDFium. A JS-only check would miss those files.
  const expected = new Map();
  for (const name of [
    "index.html",
    "editor.html",
    "Guide.pdf",
    "brand/nubo.svg",
    "brand/protection.webp",
    "brand/editor.png",
  ])
    expected.set(new URL(name, base).href, name);
  for (const dir of ["assets", "ocr"]) {
    for (const name of await readdir(
      new URL("../dist/" + dir + "/", import.meta.url),
    )) {
      const path = dir + "/" + name;
      expected.set(new URL(path, base).href, path);
    }
  }
  for (const { url, headers, digest } of cached) {
    const path = expected.get(url);
    if (!path) {
      fail("Unexpected or duplicate file in the offline cache");
      continue;
    }
    checkHeaders(path, headers);
    const bytes = await build(path);
    const matches = (data) =>
      createHash("sha256").update(data).digest().equals(Buffer.from(digest));
    // Vite sends the OCR archives with Content-Encoding: gzip. Chromium
    // exposes decoded bytes in that case. Tesseract accepts both forms.
    const decodedOCR =
      path.endsWith(".traineddata.gz") &&
      headers["content-encoding"] === "gzip";
    if (!matches(bytes) && !(decodedOCR && matches(gunzipSync(bytes))))
      fail("Cached file differs from build: " + path);
    expected.delete(url);
  }
  for (const path of expected.values()) fail("Missing offline file: " + path);
  console.log("Inspected", cached.length, "offline responses and their headers");
  await context.setOffline(true);
  const reload = await page.reload({ waitUntil: "domcontentloaded" });
  if (!reload?.fromServiceWorker())
    fail("Reload was not served by the service worker");
  await page.locator("main .textLayer span").first().waitFor();
  await page.getByRole("button", { name: "Next page", exact: true }).click();
  await page.getByRole("main", { name: "Page 2 of 3" }).waitFor();
  const button = (name) => page.getByRole("button", { name, exact: true });
  await button("Rotate page clockwise").click();
  await page.locator('[aria-label="Undo"]:enabled').waitFor();
  const download = page.waitForEvent("download");
  await button("Export PDF").click();
  const file = await download;
  const original = await PDFDocument.load(await build("Guide.pdf"));
  const output = await PDFDocument.load(await readFile(await file.path()));
  if (
    file.suggestedFilename() !== "Guide-edited.pdf" ||
    output.getPageCount() !== original.getPageCount() ||
    original.getPages().some((source, i) => {
      const angle = source.getRotation().angle + (i === 1 ? 90 : 0);
      return output.getPage(i).getRotation().angle !== angle % 360;
    })
  )
    fail("Offline export did not preserve the expected pages and rotation");
  console.log("Reopened the guide offline and checked the exported PDF");
  if ((await context.cookies()).length) fail("Browser stored cookies");
  await Promise.all(checks);
  if (problems.size) {
    for (const problem of problems) console.error(problem);
    process.exitCode = 1;
  } else
    console.log(
      "Host matched this build with no unexpected requests or cookies observed",
    );
} finally {
  await browser?.close();
  await server?.close();
}
