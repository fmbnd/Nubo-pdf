import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import {
  generateHybridIdentity,
  identityToRecipient,
  generateX25519Identity,
} from "age-encryption";
import { protectPdf, unlockPdf } from "./protection.js";

export async function testProtection(browser, url) {
  const page = await browser.newPage({ viewport: { width: 390, height: 780 } });
  page.setDefaultTimeout(45000);
  const errors = [];
  const prompts = [];
  const unexpectedRequests = [];
  page.context().on("request", (request) => {
    const target = new URL(request.url());
    if (
      (target.protocol === "https:" || target.protocol === "http:") &&
      (target.origin !== new URL(url).origin || request.method() !== "GET")
    ) {
      unexpectedRequests.push(request.method());
    }
  });
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("dialog", async (dialog) => {
    prompts.push(dialog.message());
    await dialog.accept();
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  async function download(name) {
    const event = page.waitForEvent("download");
    await button(name).click();
    const file = await event;
    return {
      name: file.suggestedFilename(),
      buffer: await readFile(await file.path()),
      mimeType: "application/octet-stream",
    };
  }

  await page.goto(url);
  await button("Rotate page clockwise").click();
  const edited = await download("Export PDF");
  await button("Protect").click();
  await button("Recipient key").click();
  await button("Create keys").click();
  const password = randomUUID();
  await page.getByLabel("New passphrase").fill(password);
  await page.getByLabel("Confirm passphrase").fill(password);
  await button("Generate key pair").click();
  await button("Download private key").waitFor();
  assert.ok(await button("Download public key").isDisabled());
  const key = await download("Download private key");
  assert.ok(key.name.endsWith(".key.age"));
  assert.ok(!key.buffer.includes("AGE-SECRET-KEY-"));
  const pub = await download("Download public key");
  assert.ok(pub.buffer.toString().startsWith("age1pq1"));
  const fingerprint = await page.locator(".fingerprint code").textContent();
  assert.ok(
    await page
      .locator("dialog")
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
  );
  await button("Encrypt").click();
  const publicInput = page.getByLabel("Recipient’s public key");
  await publicInput.setInputFiles(key);
  await page.getByRole("alert").waitFor();
  assert.ok(await button("Encrypt copy").isDisabled());
  await publicInput.setInputFiles(pub);
  await page.locator(".fingerprint code").waitFor();
  assert.equal(
    await page.locator(".fingerprint code").textContent(),
    fingerprint,
  );
  await button("Encrypt copy").click();
  const sealed = await download("Download encrypted copy");
  assert.equal(fingerprint.replaceAll(" ", "").length, 64);
  assert.equal(sealed.name, "Protected.pdf.age");
  assert.ok(sealed.buffer.includes("-> mlkem768x25519 "));
  assert.ok(!sealed.buffer.includes("%PDF-"));
  await button("Close protection").click();
  await button("Rotate page clockwise").click();
  await page.locator("header input[type=file]").setInputFiles(sealed);
  await page.getByLabel("Encrypted private key").setInputFiles(key);
  const secret = page.getByLabel("Private key passphrase");
  await secret.fill(randomUUID());
  await button("Unlock PDF").click();
  await page.getByRole("alert").waitFor();
  assert.equal(await secret.inputValue(), "");
  await secret.fill(password);
  await button("Unlock PDF").click();
  await page.getByText("Unlocked in this tab").waitFor();
  await button("Reader settings").click();
  await page.getByText("Drafts are disabled for unlocked files.").waitFor();
  assert.equal(await button("Enable drafts for this PDF").count(), 0);
  await button("Close settings").click();
  const reopened = await download("Export unencrypted PDF");
  assert.deepEqual(reopened.buffer, edited.buffer);
  assert.deepEqual(prompts, [
    "Open another file and discard your current edits?",
    "Export an unencrypted PDF? Anyone with this copy can read it.",
  ]);
  assert.deepEqual(errors, []);
  assert.deepEqual(unexpectedRequests, []);
  await page.close();

  // Exercise age's authenticated decryption and the hybrid-only export policy.
  const classic = await identityToRecipient(await generateX25519Identity());
  assert.throws(() => protectPdf(edited.buffer, classic));
  const otherRecipient = await identityToRecipient(
    await generateHybridIdentity(),
  );
  const differentFile = await protectPdf(edited.buffer, otherRecipient);
  await assert.rejects(unlockPdf(differentFile, key.buffer, password));
  const damaged = Buffer.from(sealed.buffer);
  damaged[damaged.length - 1] ^= 1;
  await assert.rejects(unlockPdf(damaged, key.buffer, password));
}
