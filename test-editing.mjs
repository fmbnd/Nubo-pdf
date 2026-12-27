import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { degrees, PDFDocument, PDFName } from "pdf-lib";

const asFile = (name, data, mimeType = "application/pdf") => ({
  name,
  mimeType,
  buffer: Buffer.from(data),
});

async function formPDF() {
  const doc = await PDFDocument.create();
  const page = doc.addPage([600, 780]);
  const form = doc.getForm();
  const text = form.createTextField("Reviewer");
  text.addToPage(page, { x: 55, y: 520, width: 210, height: 34 });
  const checkbox = form.createCheckBox("Reviewed");
  checkbox.addToPage(page, { x: 55, y: 460, width: 20, height: 20 });
  const dropdown = form.createDropdown("Decision");
  dropdown.addOptions(["Accept", "Return"]);
  dropdown.addToPage(page, { x: 55, y: 380, width: 210, height: 34 });
  const hidden = form.createTextField("Password");
  hidden.enablePassword();
  hidden.addToPage(page, { x: 55, y: 280, width: 210, height: 34 });
  return doc.save({ useObjectStreams: false });
}

export async function testEditing(browser, url) {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 865 },
  });
  const page = await context.newPage();
  const errors = [];
  page.setDefaultTimeout(15000);
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("dialog", async (dialog) => {
    errors.push(dialog.message());
    await dialog.dismiss();
  });
  context.on("request", (r) => {
    if (
      /^https?:/.test(r.url()) &&
      (new URL(r.url()).origin !== new URL(url).origin || r.method() !== "GET")
    )
      errors.push("Unexpected request " + r.method() + " " + r.url());
  });
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  const label = (name) => page.locator("dialog").getByLabel(name);
  const tool = async (name) => {
    await click("Tools");
    await page
      .locator(".tool-list button")
      .filter({ has: page.getByText(name, { exact: true }) })
      .click();
  };
  const load = async (name, bytes) => {
    await page
      .locator('header input[type="file"]')
      .setInputFiles(asFile(name, bytes));
    await page.getByText(name, { exact: true }).waitFor();
  };
  const download = async (name) => {
    const event = page.waitForEvent("download");
    await click(name);
    return readFile(await (await event).path());
  };
  const doc = async () => PDFDocument.load(await download("Export PDF"));
  const pageAt = (n, count) =>
    page.getByRole("main", { name: "Page " + n + " of " + count }).waitFor();
  const heading = (name) =>
    page.locator(".reader .textLayer").getByText(name, { exact: true }).first();
  const place = async (name) => {
    await click("Place " + name);
    await page
      .locator(".reader .page")
      .first()
      .click({ position: { x: 210, y: name === "signature" ? 220 : 320 } });
    await page.locator(".placement").waitFor({ state: "detached" });
    await page.waitForFunction(
      () => !document.querySelector("fieldset").disabled,
    );
  };
  try {
    await page.goto(url);
    await click("Reader settings");
    await page.getByText(/Offline ready/).waitFor();
    await click("Close settings");
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await context.setOffline(true);
    await page.reload();
    await heading("Form and Light").waitFor();

    await tool("Edit text");
    const select = label("Original text");
    await select.waitFor();
    const title = await select
      .locator("option")
      .filter({ hasText: /\. Form and Light$/ })
      .getAttribute("value");
    await select.selectOption(title);
    await label("Replacement").fill("Form and Light and a much longer title");
    await click("Replace text");
    await page.getByText(/exceeds its original space/).waitFor();
    await page.getByText("Inter-Heading", { exact: true }).waitFor();
    await label("Allow up to 15%").check();
    await label("Replacement").fill("Form and Light 1");
    await click("Preview change");
    await page.getByText("Preview · Page 1").waitFor();
    await page.getByText(/61 → 56/).waitFor();
    await page.waitForFunction(
      () => document.querySelector(".page-proof canvas")?.width > 300,
    );
    await click("Replace text");
    await heading("Form and Light 1").waitFor();
    await click("Undo");
    await heading("Form and Light").waitFor();
    await tool("Edit text");
    await select.selectOption(title);
    await label("Replacement").fill("Light");
    await click("Replace text");
    await heading("Light").waitFor();
    assert.equal(await heading("Form and Light").count(), 0);
    assert.equal((await doc()).getPageCount(), 3);
    await click("Undo");
    await heading("Form and Light").waitFor();
    await click("Redo");
    await heading("Light").waitFor();
    console.log("Offline text replacement, overflow guard and history passed");

    await tool("Organize pages");
    await label("New position").fill("2");
    await click("Move page");
    await pageAt(2, 3);
    const extra = await PDFDocument.create();
    extra.addPage([560, 770]).drawText("Appendix", { x: 60, y: 560 });
    await tool("Organize pages");
    await label("Action").selectOption("append");
    await label("PDF to append").setInputFiles(
      asFile("extra.pdf", await extra.save()),
    );
    await click("Append PDF");
    await pageAt(4, 4);
    await tool("Organize pages");
    await label("Action").selectOption("extract");
    await label("Pages to keep").fill("5");
    await click("Extract pages");
    await page.getByText(/Enter valid page numbers/).waitFor();
    await label("Pages to keep").fill("2,4");
    await click("Extract pages");
    await pageAt(1, 2);
    await heading("Light").waitFor();
    const extracted = await doc();
    assert.equal(extracted.getPageCount(), 2);
    assert.equal(extracted.getPage(1).getWidth(), 560);
    console.log("Moving, appending and extracting pages passed");

    const original = await formPDF();
    await load("review.pdf", original);
    await tool("Compress PDF");
    await click("Check for savings");
    await click("Use smaller copy");
    assert.ok((await download("Export PDF")).length < original.length);
    await tool("Fill forms");
    await label("Reviewer").fill("André");
    await label("Reviewed").check();
    await label("Decision").selectOption("Accept");
    assert.equal(await label("Password").count(), 0);
    await click("Apply form");
    const form = (await doc()).getForm();
    assert.equal(form.getTextField("Reviewer").getText(), "André");
    assert.equal(form.getCheckBox("Reviewed").isChecked(), true);
    assert.deepEqual(form.getDropdown("Decision").getSelected(), ["Accept"]);
    console.log("Form values and structural compression passed");

    const png = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 1200;
      canvas.height = 360;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, 1200, 360);
      ctx.font = "76px sans-serif";
      ctx.fillStyle = "black";
      ctx.fillText("Contrato 2026", 100, 185);
      return canvas.toDataURL("image/png");
    });
    await tool("Sign");
    const box = await page.locator(".signature-pad").boundingBox();
    await page.mouse.move(box.x + 55, box.y + 110);
    await page.mouse.down();
    await page.mouse.move(box.x + 95, box.y + 47, { steps: 10 });
    await page.mouse.move(box.x + 170, box.y + 100, { steps: 10 });
    await page.mouse.up();
    await place("signature");
    await tool("Add image");
    await label("Choose image").setInputFiles(
      asFile(
        "stamp.png",
        Buffer.from(png.split(",")[1], "base64"),
        "image/png",
      ),
    );
    await place("image");
    const output = await doc();
    const images = output
      .getPage(0)
      .node.Resources()
      .lookup(PDFName.of("XObject"));
    assert.equal(images.keys().length, 2);
    assert.equal(output.getForm().getTextField("Reviewer").getText(), "André");
    await tool("Sign");
    await click("Type");
    await label("Type your name").fill("María Test");
    await place("signature");
    await tool("Sign");
    await click("Image");
    await label("Choose image").setInputFiles(
      asFile("mark.png", Buffer.from(png.split(",")[1], "base64"), "image/png"),
    );
    await place("signature");
    const visual = await doc();
    assert.equal(
      visual.getPage(0).node.Resources().lookup(PDFName.of("XObject")).keys()
        .length,
      4,
    );
    assert.ok(
      !visual
        .getForm()
        .getFields()
        .some(
          (f) => f.acroField.dict.get(PDFName.of("FT")) === PDFName.of("Sig"),
        ),
    );
    console.log(
      "Drawn, typed and imported visual marks and PNG placement passed",
    );

    // Two occurrences share one resource. The left one must remain red.
    const [red, blue] = await page.evaluate(() =>
      ["#ff0000", "#0000ff"].map((color) => {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 32;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, 32, 32);
        return canvas.toDataURL();
      }),
    );
    const repeated = await PDFDocument.create();
    const sheet = repeated.addPage([600, 300]);
    const originalImage = await repeated.embedPng(red);
    for (const x of [50, 300])
      sheet.drawImage(originalImage, { x, y: 60, width: 150, height: 150 });
    await load("repeated.pdf", await repeated.save());
    await tool("Edit image");
    await label("Current image").selectOption("1");
    await label("Horizontal offset").fill("250");
    await click("Apply image edit");
    await page.getByText(/Keep the image inside/).waitFor();
    await label("Horizontal offset").fill("100");
    await label("Replacement image").setInputFiles(
      asFile(
        "blue.png",
        Buffer.from(blue.split(",")[1], "base64"),
        "image/png",
      ),
    );
    await click("Preview change");
    await page.getByText("Preview · Page 1").waitFor();
    await page.waitForFunction(
      () => document.querySelector(".page-proof canvas")?.width > 300,
    );
    await click("Apply image edit");
    const imageCopy = await download("Export PDF");
    await load("replaced.pdf", imageCopy);
    await page.waitForFunction(() => {
      const c = document.querySelector(".reader .page canvas");
      if (!c) return false;
      const ctx = c.getContext("2d");
      const rgb = (x) =>
        [
          ...ctx.getImageData((c.width * x) / 600, c.height / 2, 1, 1).data,
        ].slice(0, 3);
      return (
        rgb(100).join() === "255,0,0" &&
        rgb(340).join() === "255,255,255" &&
        rgb(500).join() === "0,0,255"
      );
    });
    console.log("Image movement and single occurrence replacement passed");

    const imageOnly = await PDFDocument.create();
    const scan = imageOnly.addPage([600, 180]);
    scan.drawImage(await imageOnly.embedPng(png), {
      x: 0,
      y: 0,
      width: 600,
      height: 180,
    });
    const rotated = imageOnly.addPage([200, 620]);
    rotated.setCropBox(10, 10, 180, 600);
    rotated.setRotation(degrees(90));
    rotated.drawImage(await imageOnly.embedPng(png), {
      x: 190,
      y: 10,
      width: 600,
      height: 180,
      rotate: degrees(90),
    });
    imageOnly.addPage([600, 180]).drawText("Existing text", { x: 55, y: 120 });
    const originalScan = await imageOnly.save();
    await load("scan.pdf", originalScan);
    await tool("Recognize text");
    for (const language of ["por", "eng"]) {
      await label("Document language").selectOption(language);
      await click("Recognize page");
      const result = label("Recognized text");
      await result.waitFor({ timeout: 60000 });
      assert.match(await result.inputValue(), /2026/);
      assert.match((await download("Download text")).toString(), /2026/);
    }
    await label("Document language").selectOption("por");
    await click("Recognize document");
    await label("Review page").waitFor({ timeout: 90000 });
    await page.getByText("Skipped 1 page with existing text.").waitFor();
    await label("Recognized text").fill("Revisão extra 2026");
    await click("Make 2 pages searchable");
    await page.getByText(/Cannot align page 1/).waitFor();
    await click("Restore text");
    assert.match(await label("Recognized text").inputValue(), /2026/);
    await label("Recognized text").fill("Revisão 2026");
    await label("Review page").selectOption("1");
    assert.match(await label("Recognized text").inputValue(), /2026/);
    await label("Recognized text").fill("2026");
    await click("Make 2 pages searchable");
    const searchable = await download("Export PDF");
    await load("searchable.pdf", searchable);
    await click("Find");
    const query = page.getByLabel("Find in document");
    await query.fill("revisao");
    await page.getByText("1 of 1", { exact: true }).waitFor();
    await query.fill("2026");
    await page.getByText("1 of 2", { exact: true }).waitFor();
    await click("Close search");
    await tool("Recognize text");
    await click("Recognize document");
    await page.getByText("All pages already contain text.").waitFor();
    await click("Close tools");
    console.log(
      "Searchable PDF, rotated crop, corrections and duplicate detection passed",
    );
    console.log(
      "Offline Portuguese and English OCR on an image-only page passed",
    );

    await page.setViewportSize({ width: 320, height: 700 });
    for (const name of ["Sign", "Add image"]) {
      await tool(name);
      assert.ok(
        await page
          .locator(".tool-body")
          .evaluate((el) => el.scrollWidth <= el.clientWidth),
        name + " should fit on a narrow screen",
      );
      if (name === "Sign") await click("Close tools");
    }
    await label("Choose image").setInputFiles(
      asFile(
        "stamp.png",
        Buffer.from(png.split(",")[1], "base64"),
        "image/png",
      ),
    );
    await click("Place image");
    await click("Read");
    assert.equal(await page.locator(".placement").count(), 0);
    assert.equal(await page.getByLabel("Unexported changes").count(), 0);
    assert.deepEqual(errors, []);
    console.log("Narrow screen layout and canceling image placement passed");
  } catch (error) {
    console.error(
      "Editor diagnostics",
      errors,
      await page.locator("dialog").allInnerTexts(),
    );
    throw error;
  } finally {
    await context.close();
  }
}
