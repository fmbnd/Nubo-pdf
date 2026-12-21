import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PDFDocument } from "pdf-lib";

export async function testReader(browser, url) {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 865 },
  });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("dialog", async (dialog) => {
    await dialog.accept();
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const click = (name) => button(name).click();
  const key = (name) => page.keyboard.press(name);
  const search = page.getByRole("textbox", { name: "Find in document" });
  const pageNumber = (num) =>
    page.getByRole("main", { name: "Page " + num + " of 3" }).waitFor();
  const ready = () => page.locator(".page .textLayer span").first().waitFor();
  const download = async () => {
    const event = page.waitForEvent("download");
    await key("ControlOrMeta+s");
    return await readFile(await (await event).path());
  };
  try {
    await page.goto(url);
    await ready();
    await key("ControlOrMeta+f");
    await search.fill("daylight");
    await page.getByText("1 of 3", { exact: true }).waitFor();
    await search.press("Enter");
    await page.getByText("2 of 3", { exact: true }).waitFor();
    await search.press("Shift+Enter");
    await page.getByText("1 of 3", { exact: true }).waitFor();
    await search.fill("missing-x-1234");
    await page.getByText("No results", { exact: true }).waitFor();
    await search.fill("Field notes");
    await pageNumber(3);
    await key("Escape");
    await key("Home");
    await pageNumber(1);
    assert.equal(await page.locator(".reader .page").count(), 3);
    await page.locator(".reader").evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });
    await pageNumber(3);
    await key("ArrowLeft");
    await pageNumber(2);
    await key("Home");
    await pageNumber(1);
    await click("Dark mode");
    await click("Reader settings");
    await page
      .getByRole("checkbox", { name: "Continuous scrolling" })
      .uncheck();
    assert.equal(await page.locator(".reader .page").count(), 1);
    await page.getByRole("checkbox", { name: "Continuous scrolling" }).check();
    await click("Enable drafts for this PDF");
    await page.getByText("Current", { exact: true }).waitFor();
    await click("Close settings");
    console.log(
      "Search, page navigation, scroll modes and draft opt-in passed",
    );
    await key("ControlOrMeta+=");
    await page.getByText("125%", { exact: true }).waitFor();
    await key("ControlOrMeta+0");
    await page.getByText("100%", { exact: true }).waitFor();
    const title = page
      .locator(".textLayer")
      .getByText("Form and Light", { exact: true })
      .first();
    await title.waitFor();
    await title.evaluate((el) => {
      const selection = window.getSelection();
      const range = document.createRange();
      range.setStart(el.firstChild, 0);
      range.setEnd(el.firstChild, 4);
      selection.removeAllRanges();
      selection.addRange(range);
    });
    assert.equal(
      await page.evaluate(() => window.getSelection().toString()),
      "Form",
    );
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await key("ControlOrMeta+c");
    assert.equal(
      await page.evaluate(() => navigator.clipboard.readText()),
      "Form",
    );
    await key("h");
    await page.waitForFunction(
      () => !document.querySelector('[aria-label="Undo"]').disabled,
    );
    await ready();
    // A four-letter selection should cover the word, never the rest of the line.
    const pixels = await page
      .locator(".page canvas")
      .first()
      .evaluate((canvas) => {
        const sample = (x) => [
          ...canvas
            .getContext("2d")
            .getImageData(
              Math.floor((x * canvas.width) / 600),
              Math.floor((105 * canvas.height) / 780),
              1,
              1,
            ).data,
        ];
        return [sample(86), sample(575)];
      });
    assert.ok(
      pixels[0][0] > 220 && pixels[0][2] < 200,
      "The selected word should be yellow",
    );
    assert.deepEqual(pixels[1], [255, 255, 255, 255]);
    await key("ControlOrMeta+z");
    await page.waitForFunction(
      () => !document.querySelector('[aria-label="Redo"]').disabled,
    );
    await key("ControlOrMeta+Shift+z");
    await page.waitForFunction(
      () => !document.querySelector('[aria-label="Undo"]').disabled,
    );
    await ready();
    const expected = await download();
    await page.reload();
    await button("Light mode").waitFor();
    await click("Reader settings");
    await click("Restore");
    await button("Draft saved").waitFor();
    assert.deepEqual(await download(), expected);
    // Another tab must not silently recreate a draft deleted by its owner.
    const stale = await context.newPage();
    stale.setDefaultTimeout(12000);
    await stale.goto(url);
    await stale
      .getByRole("button", { name: "Reader settings", exact: true })
      .click();
    await stale.getByRole("button", { name: "Restore", exact: true }).click();
    await stale
      .getByRole("button", { name: "Draft saved", exact: true })
      .waitFor();
    await click("Reader settings");
    await click("Delete draft Guide.pdf");
    await button("Enable drafts for this PDF").waitFor();
    await stale.getByRole("button", { name: "Rotate page clockwise" }).click();
    await stale.getByText(/Draft could not be saved/).waitFor();
    await stale.close();
    await click("Close settings");
    await page.reload();
    await click("Reader settings");
    assert.equal(await button("Restore").count(), 0);
    await click("Close settings");
    console.log(
      "Selection, keyboard editing, theme, draft restore and deletion passed",
    );

    const sample = await PDFDocument.create();
    sample
      .addPage([600, 780])
      .drawText("Contrato de Café e Ação", { x: 60, y: 680, size: 18 });
    await page.locator("header input[type=file]").setInputFiles({
      name: "multilingual.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from(await sample.save()),
    });
    await page.getByText("multilingual.pdf", { exact: true }).waitFor();
    await key("ControlOrMeta+f");
    await search.fill("acao");
    await page.getByText("1 of 1", { exact: true }).waitFor();
    await key("Escape");
    assert.deepEqual(errors, []);
    console.log("Accent-insensitive search passed");
  } finally {
    await context.close();
  }
}

export async function testOffline(browser, url) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 800 },
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(15000);
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  try {
    await page.goto(url);
    await click("Reader settings");
    await page.getByText(/Offline ready/).waitFor();
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await context.setOffline(true);
    await page.reload();
    await page.locator(".page .textLayer").first().waitFor();
    await page.goto(new URL("editor", url).href);
    await page.locator(".page .textLayer").first().waitFor();
    await click("Find");
    await page.getByLabel("Find in document").fill("daylight");
    await page.getByText("1 of 3", { exact: true }).waitFor();
    await click("Close search");
    const sample = await PDFDocument.create();
    sample.addPage([600, 780]).drawText("Local review");
    await page.locator("header input[type=file]").setInputFiles({
      name: "private.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from(await sample.save()),
    });
    await page.getByText("private.pdf", { exact: true }).waitFor();
    await click("Rotate page clockwise");
    const event = page.waitForEvent("download");
    await click("Export PDF");
    const copy = await PDFDocument.load(
      await readFile(await (await event).path()),
    );
    assert.equal(copy.getPage(0).getRotation().angle, 90);
    const cached = await page.evaluate(async () => {
      const urls = [];
      for (const name of await caches.keys()) {
        const cache = await caches.open(name);
        urls.push(...(await cache.keys()).map((request) => request.url));
      }
      return urls;
    });
    assert.deepEqual(
      cached.filter((s) => s.endsWith(".pdf")),
      [new URL("Guide.pdf", url).href],
    );
    assert.ok(cached.every((s) => s.startsWith(new URL("./", url).href)));
    await page.getByRole("link", { name: "Nubo PDF" }).click();
    await page.getByRole("link", { name: "Open editor" }).click();
    await page.locator(".textLayer").first().waitFor();
    assert.deepEqual(errors, []);
    console.log(
      "Offline reload, search, file import, edit, export, cache and navigation passed",
    );
  } finally {
    await context.close();
  }
}
