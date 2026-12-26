// Compare a clean local build with the public responses from a proposed
// deployment. Only load the built-in guide. Never open a user's file here.
import { chromium } from "@playwright/test";
import { readFile, readdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { preview } from "vite";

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
          !url.pathname.startsWith(base.pathname) ||
          !/^(?:[\w-]+\/)*[\w.-]+\.m?js$/.test(name)
        )
          return fail("Unrecognized script URL");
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
    for (const [name, value] of headers)
      if (response.headers()[name] !== value)
        fail(file + " missing or different " + name);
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
        if (!/\.m?js$/.test(new URL(request.url).pathname)) continue;
        const bytes = await (await cache.match(request)).arrayBuffer();
        const hash = await crypto.subtle.digest("SHA-256", bytes);
        result.push([request.url, Array.from(new Uint8Array(hash))]);
      }
    }
    return result;
  });
  const scripts = new Map(
    cached.map(([url, hash]) => [url, Buffer.from(hash)]),
  );
  for (const dir of ["assets", "ocr"]) {
    for (const name of await readdir(
      new URL("../dist/" + dir + "/", import.meta.url),
    )) {
      if (!/\.m?js$/.test(name)) continue;
      const path = dir + "/" + name;
      const url = new URL(path, base).href;
      const hash = createHash("sha256")
        .update(await build(path))
        .digest();
      if (!scripts.get(url)?.equals(hash))
        fail("Cached script missing or different: " + path);
      scripts.delete(url);
    }
  }
  if (scripts.size) fail("Unexpected cached scripts");
  await context.setOffline(true);
  const reload = await page.reload({ waitUntil: "domcontentloaded" });
  if (!reload?.fromServiceWorker())
    fail("Reload was not served by the service worker");
  await page.locator("main .textLayer span").first().waitFor();
  await page.getByRole("button", { name: "Next page", exact: true }).click();
  await page.getByRole("main", { name: "Page 2 of 3" }).waitFor();
  console.log("Guide reopened offline and advanced to page 2");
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
