import { testSelectionCompat } from "./test-selection-compat.mjs";
import { testSharedResources } from "./test-shared-resources.mjs";
import { testAnnotations } from "./test-annotations.mjs";
import { testPageGraphics } from "./test-page-graphics.mjs";
import { testPageSelection, testTaggedReport } from "./test-page-selection.mjs";
import { testSafety } from "./test-safety.mjs";
import { testPassword } from "./test-password.mjs";
import { testEditing } from "./test-editing.mjs";
import { testProtection } from "./test-protection.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "@playwright/test";
import { PDFDocument } from "pdf-lib";
import { preview } from "vite";
import { testReader, testOffline } from "./test-reader.mjs";

import { nextHistory } from "./history.js";
const unit = { byteLength: 1 };
const big = { byteLength: 32 * 1024 * 1024 };
assert.equal(nextHistory(Array(16).fill(unit), 15, unit).length, 16);
assert.deepEqual(nextHistory([big, big], 1, big), [big, big]);
assert.deepEqual(nextHistory([unit, big], 0, unit), [unit, unit]);
await testPageSelection();
await testPageGraphics();
await testSharedResources();
await testSelectionCompat();
await testAnnotations();
const server = await preview({ preview: { port: 5278, strictPort: true } });
let browser;
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM,
    args: ["--enable-unsafe-swiftshader"],
  });
  await testTaggedReport(browser);
  const page = await browser.newPage();
  const errors = [];
  const prompts = [];
  page.setDefaultTimeout(10000);
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("dialog", async (dialog) => {
    prompts.push(dialog.message());
    await dialog.dismiss();
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  async function checkPolicy() {
    const policy = await page
      .locator('meta[http-equiv="Content-Security-Policy"]')
      .getAttribute("content");
    assert.ok(policy.split("; ").includes("connect-src 'self'"));
    assert.ok(
      policy.split("; ").includes("script-src 'self' 'wasm-unsafe-eval'"),
    );
  }
  await page.goto("http://localhost:5278/");
  await checkPolicy();
  await page.getByRole("heading", { name: /Your documents/ }).waitFor();
  await page.getByRole("link", { name: "Open editor" }).click();
  await page.waitForURL("**/editor.html");
  await checkPolicy();
  assert.equal(await page.locator("html").getAttribute("lang"), "en");
  assert.equal(await page.title(), "Nubo PDF");
  await page.getByRole("link", { name: "Nubo PDF" }).waitFor();
  await page.getByText("Guide.pdf", { exact: true }).waitFor();
  await button("Open PDF").waitFor();
  await button("Page thumbnails").click();
  assert.equal(await page.locator("aside").count(), 0);
  await button("Page thumbnails").click();
  await button("Fit to width").click();
  await page.waitForFunction(
    () => document.querySelector("main canvas")?.clientWidth > 600,
  );
  await button("Reset zoom").click();
  await page.waitForFunction(
    () => document.querySelector("main canvas")?.clientWidth === 600,
  );
  await button("Next page").click();
  await page.getByRole("main", { name: "Page 2 of 3" }).waitFor();
  await button("Previous page").click();
  await button("Delete page").click();
  assert.equal(prompts.length, 1);
  assert.match(prompts[0], /Page deletion is not secure redaction/);

  const paper = page.locator(".reader .page").first();
  await button("Add note").click();
  await page.getByLabel("Note text").fill("Review 01");
  await paper.click({ position: { x: 59, y: 105 } });
  await button("Highlight").click();
  const passage = page
    .locator(".textLayer")
    .getByText("The shape of daylight", { exact: true })
    .first();
  await passage.scrollIntoViewIfNeeded();
  const box = await passage.boundingBox();
  await page.mouse.move(box.x + 1, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 1, box.y + box.height / 2, {
    steps: 10,
  });
  await page.mouse.up();
  await page.waitForFunction(
    () =>
      !document.querySelector("fieldset").disabled &&
      document.getSelection().isCollapsed,
  );
  await button("Undo").click();
  await button("Redo").click();
  const downloaded = page.waitForEvent("download");
  await button("Export PDF").click();
  const file = await downloaded;
  assert.equal(file.suggestedFilename(), "Guide-edited.pdf");
  const doc = await PDFDocument.load(await readFile(await file.path()));
  assert.equal(doc.getPageCount(), 3);
  assert.equal(doc.getTitle(), "Form and Light | Architectural Studies");
  await page.setViewportSize({ width: 390, height: 780 });
  for (const tool of ["Add note", "Highlight"]) {
    await button(tool).click();
    const hint = page.getByRole("status");
    await hint.waitFor();
    assert.ok(
      await hint.evaluate((el) => el.scrollWidth <= el.clientWidth),
      `${tool} instructions should fit on a phone screen`,
    );
  }
  assert.deepEqual(errors, []);
  assert.equal(prompts.length, 1);
  await page.close();
  const url = "http://localhost:5278/editor.html";
  await testSafety(browser, url);
  await testReader(browser, url);
  await testOffline(browser, url);
  await testEditing(browser, url);
  await testPassword(browser, url);
  await testProtection(browser, url);
  console.log("Document protection passed");
} finally {
  await browser?.close();
  await server.close();
}
