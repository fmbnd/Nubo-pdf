import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { PDFDocument, PDFName } from "pdf-lib";
import { passwordIssue } from "./password-policy.js";

export async function testPassword(browser, url) {
  assert.ok(passwordIssue("a".repeat(128)));
  assert.ok(passwordIssue("short"));
  assert.ok(passwordIssue("A long enough\0password"));
  assert.equal(passwordIssue("é".repeat(60)), "");
  assert.ok(passwordIssue("a".repeat(10) + "ã".normalize("NFD")));
  assert.ok(passwordIssue("㍿".repeat(15)));
  assert.equal(passwordIssue("ã".normalize("NFD").repeat(60)), "");
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 800 },
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  ctx.on("request", (r) => {
    if (
      /^https?:/.test(r.url()) &&
      (r.method() !== "GET" || new URL(r.url()).origin !== new URL(url).origin)
    )
      errors.push("Unexpected network request");
  });
  page.setDefaultTimeout(30000);
  const btn = (name) => page.getByRole("button", { name, exact: true });
  const click = (name) => btn(name).click();
  async function download(name) {
    const event = page.waitForEvent("download");
    await click(name);
    const f = await event;
    return {
      name: f.suggestedFilename(),
      mimeType: "application/pdf",
      buffer: await readFile(await f.path()),
    };
  }
  try {
    await page.goto(url);
    await click("Reader settings");
    await page.getByText(/Offline ready/).waitFor();
    await click("Close settings");
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await ctx.setOffline(true);
    await page.reload();
    const sample = await PDFDocument.create();
    sample.addPage().drawText("Keep this text");
    sample.setAuthor("Synthetic Author");
    const xml = sample.context.stream("<x:xmpmeta>sample</x:xmpmeta>", {
      Type: "Metadata",
      Subtype: "XML",
    });
    sample.catalog.set(PDFName.of("Metadata"), sample.context.register(xml));
    const input = page.locator("header input[type=file]");
    await input.setInputFiles({
      name: "author.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from(await sample.save()),
    });
    await page.getByText("author.pdf", { exact: true }).waitFor();
    await click("Tools");
    await page
      .locator(".tool-list button")
      .filter({ hasText: "Clear properties" })
      .click();
    await click("Clear document properties");
    const cleaned = await download("Export PDF");
    const check = await PDFDocument.load(cleaned.buffer, {
      updateMetadata: false,
    });
    assert.equal(check.context.trailerInfo.Info, undefined);
    assert.ok(!check.catalog.has(PDFName.of("Metadata")));
    assert.ok(!cleaned.buffer.includes("x:xmpmeta"));
    await page.locator(".reader").getByText("Keep this text").waitFor();
    await click("Undo");
    const restored = await PDFDocument.load(
      (await download("Export PDF")).buffer,
    );
    assert.equal(restored.getAuthor(), "Synthetic Author");
    await input.setInputFiles("public/Guide.pdf");
    await page.getByText("Guide.pdf", { exact: true }).waitFor();
    console.log("Document properties, XMP, visible content and undo passed");
    await click("Protect");
    assert.equal(await btn("Password").getAttribute("aria-pressed"), "true");
    const pwd = page.getByLabel("New PDF password");
    const repeat = page.getByLabel("Confirm PDF password");
    const pass = "Ação-Café-" + randomUUID();
    await pwd.fill("short");
    await repeat.fill("short");
    await click("Protect with password");
    await page.getByText(/at least 12 characters/i).waitFor();
    await pwd.fill(pass);
    await click("Protect with password");
    await page.getByText("The passwords do not match.").waitFor();
    await click("Recipient key");
    await click("Password");
    assert.equal(await pwd.inputValue(), "");
    assert.ok(
      await page
        .locator("dialog")
        .evaluate((el) => el.scrollWidth <= el.clientWidth),
    );
    await pwd.fill(pass.normalize("NFD"));
    await repeat.fill(pass.normalize("NFC"));
    await click("Protect with password");
    const file = await download("Download protected PDF");
    assert.equal(file.name, "Protected.pdf");
    assert.ok(file.buffer.subarray(0, 5).equals(Buffer.from("%PDF-")));
    await click("Close protection");
    await page.locator("header input[type=file]").setInputFiles(file);
    const password = page.getByLabel("PDF password", { exact: true });
    await password.fill(randomUUID());
    await click("Open for reading");
    await page.getByRole("alert").waitFor();
    assert.equal(await password.inputValue(), "");
    await password.fill(pass);
    await click("Open for reading");
    await page.getByText("Password protected · Read only").waitFor();
    assert.equal(await btn("Tools").count(), 0);
    assert.ok(await btn("Protect").isDisabled());
    await click("Reader settings");
    await page.getByText("Drafts are disabled for unlocked files.").waitFor();
    await click("Close settings");
    await click("Find");
    await page.getByLabel("Find in document").fill("daylight");
    await page.getByText("1 of 3", { exact: true }).waitFor();
    await click("Close search");
    assert.deepEqual((await download("Save copy")).buffer, file.buffer);
    await input.setInputFiles(file);
    await password.fill(pass.normalize("NFD"));
    await click("Open for reading");
    await page.getByText("Password protected · Read only").waitFor();
    await page.getByRole("dialog").waitFor({ state: "hidden" });
    assert.deepEqual((await download("Save copy")).buffer, file.buffer);
    assert.deepEqual(errors, []);
    console.log(
      "Offline AES-256 PDF, password checks, read-only search and protected copy passed",
    );
  } catch (e) {
    console.error(errors, await page.locator("dialog").allInnerTexts());
    throw e;
  } finally {
    await ctx.close();
  }
}
