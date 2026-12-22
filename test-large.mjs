import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import { chromium } from "@playwright/test";
import { PDFDocument } from "pdf-lib";
import { preview } from "vite";

const server = await preview({ preview: { port: 5294, strictPort: true } });
let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
  for (const n of [10, 100, 500]) {
    const pdf = await PDFDocument.create();
    for (let k = 1; k <= n; k++) {
      const p = pdf.addPage([600, 780]);
      p.drawText("Review page " + k, { x: 48, y: 693, size: 28 });
      p.drawText(k === n ? "Final checkpoint" : "Local review", {
        x: 48,
        y: 640,
      });
    }
    // A large inert attachment makes the cost of full history copies visible.
    if (n === 500)
      await pdf.attach(randomBytes(8 * 1024 * 1024), "fixture.bin");
    const bytes = await pdf.save();
    const page = await browser.newPage({
      viewport: { width: 1180, height: 840 },
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.setDefaultTimeout(60000);
    const click = (name) =>
      page.getByRole("button", { name, exact: true }).click();
    const session = await page.context().newCDPSession(page);
    async function buffers() {
      await session.send("HeapProfiler.collectGarbage");
      const heap = await session.send("Runtime.getHeapUsage");
      return Math.round((heap.backingStorageSize / 1048576) * 10) / 10;
    }
    await page.goto("http://localhost:5294/editor.html");
    await page.locator(".reader .textLayer span").first().waitFor();
    const start = performance.now();
    await page.locator("header input[type=file]").setInputFiles({
      name: "large.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from(bytes),
    });
    await page
      .locator(".reader")
      .getByText("Review page 1", { exact: true })
      .waitFor();
    const first = Math.round(performance.now() - start);
    const next = performance.now();
    await page.keyboard.press("End");
    await page
      .locator(".reader")
      .getByText("Final checkpoint", { exact: true })
      .waitFor();
    const last = Math.round(performance.now() - next);
    await click("Find");
    await page.getByLabel("Find in document").fill("checkpoint");
    await page.getByText("1 of 1", { exact: true }).waitFor();
    await click("Close search");
    const initial = await buffers();
    const edits = n === 500 ? 15 : 1;
    for (let i = 0; i < edits; i++) {
      await click("Rotate page clockwise");
      await page.waitForFunction(
        () => !document.querySelector("fieldset").disabled,
      );
      await page
        .locator(".reader")
        .getByText("Final checkpoint", { exact: true })
        .waitFor();
    }
    const after = await buffers();
    await click("Undo");
    await click("Redo");
    const event = page.waitForEvent("download");
    await click("Export PDF");
    const out = await PDFDocument.load(
      await readFile(await (await event).path()),
    );
    assert.equal(out.getPageCount(), n);
    assert.equal(
      out.getPage(n - 1).getRotation().angle % 360,
      (edits * 90) % 360,
    );
    assert.equal(out.getPage(0).getRotation().angle, 0);
    assert.ok((await page.locator("aside canvas").count()) <= 9);
    assert.ok((await page.locator(".reader canvas").count()) <= 12);
    assert.deepEqual(errors, []);
    console.log({
      pages: n,
      bytes: bytes.length,
      firstMs: first,
      lastMs: last,
      edits,
      initialMiB: initial,
      afterMiB: after,
    });
    await page.close();
  }

  const scans = await PDFDocument.create();
  const image = await scans.embedPng(await readFile("public/brand/editor.png"));
  for (let i = 0; i < 500; i++)
    scans
      .addPage([640, 433])
      .drawImage(image, { x: 0, y: 0, width: 640, height: 433 });
  const scanBytes = Buffer.from(await scans.save());
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  await page.goto("http://localhost:5294/editor.html");
  await page
    .locator("header input[type=file]")
    .setInputFiles({
      name: "scans.pdf",
      mimeType: "application/pdf",
      buffer: scanBytes,
    });
  await page.getByText("scans.pdf", { exact: true }).waitFor();
  await click("Tools");
  await page
    .locator(".tool-list button")
    .filter({ hasText: "Recognize text" })
    .click();
  await click("Recognize document");
  await page.getByText(/Reading page 1 of 500/).waitFor();
  await click("Close tools");
  await page.keyboard.press("End");
  await page.getByRole("main", { name: "Page 500 of 500" }).waitFor();
  const event = page.waitForEvent("download");
  await click("Export PDF");
  assert.deepEqual(await readFile(await (await event).path()), scanBytes);
  assert.deepEqual(errors, []);
  console.log(
    "Canceled OCR on 500 image pages. The original bytes were preserved.",
  );
  await page.close();
} finally {
  await browser?.close();
  await server.close();
}
