import { annotate, listAnnotations } from "./annotations.js";
import { graphics, checkImages } from "./test-page-graphics.mjs";
import { indirectLengthFixture } from "./test-selection-compat.mjs";
import { linkedPages, checkSelected } from "./test-page-selection.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { init } from "@embedpdf/pdfium";
import {
  degrees,
  PDFDocument,
  PDFName,
  PDFString,
  PDFRawStream,
  decodePDFRawStream,
} from "pdf-lib";
import { deletePage } from "./page-selection.js";
import { documentAccess, requireUnsigned } from "./document-session.js";
import { passwordCopy } from "./password-pdf.js";

const key = PDFName.of;
const marker = "REMOVED-PAGE-ONLY-4902";
async function pageFixture(linkToRemoved = false) {
  const pdf = await PDFDocument.create();
  const keep = pdf.addPage();
  const remove = pdf.addPage();
  keep.drawText("Keep this page");
  const field = pdf.getForm().createTextField("Reviewer");
  field.setText("Example");
  field.addToPage(keep);
  const { context } = pdf;
  const stream = context.flateStream("BT (" + marker + ") Tj ET");
  remove.node.set(key("Contents"), context.register(stream));
  context.register(context.stream("unreachable-" + marker));
  const outlines = context.obj({ Type: "Outlines", Count: 1 });
  const root = context.register(outlines);
  const item = context.register(
    context.obj({
      Title: PDFString.of("Review"),
      Parent: root,
      Dest: [linkToRemoved ? remove.ref : keep.ref, "Fit"],
    }),
  );
  outlines.set(key("First"), item);
  outlines.set(key("Last"), item);
  pdf.catalog.set(key("Outlines"), root);
  return Buffer.from(await pdf.save());
}

async function checkRemoval(bytes) {
  assert.ok(!bytes.includes(marker));
  const pdf = await PDFDocument.load(bytes);
  assert.equal(pdf.getPageCount(), 1);
  assert.equal(pdf.getForm().getTextField("Reviewer").getText(), "Example");
  const link = pdf.catalog.lookup(key("Outlines")).lookup(key("First"));
  assert.equal(link.lookup(key("Dest")).get(0), pdf.getPage(0).ref);
  for (const [, obj] of pdf.context.enumerateIndirectObjects()) {
    if (obj instanceof PDFRawStream)
      assert.ok(
        !Buffer.from(decodePDFRawStream(obj).decode()).includes(marker),
      );
    else assert.ok(!obj.toString().includes(marker));
  }
}

async function checkPasswordWriter() {
  const sample = await readFile("public/Guide.pdf");
  const lib = await init({
    wasmBinary: await readFile(
      "node_modules/@embedpdf/pdfium/dist/pdfium.wasm",
    ),
  });
  lib.PDFiumExt_Init();
  const password = randomUUID();
  const original = crypto.getRandomValues;
  const now = Date.now;
  let calls = 0;
  try {
    Date.now = () => 1700000000000;
    crypto.getRandomValues = (view) => {
      calls++;
      return original.call(crypto, view);
    };
    const first = await passwordCopy(lib, sample, password);
    assert.ok(calls > 0);
    calls = 0;
    const second = await passwordCopy(lib, sample, password);
    assert.ok(calls > 0);
    assert.notDeepEqual(first, second);
    crypto.getRandomValues = undefined;
    await assert.rejects(passwordCopy(lib, sample, password), /Web Crypto/);
    crypto.getRandomValues = () => {
      throw Error("Provider unavailable");
    };
    await assert.rejects(
      passwordCopy(lib, sample, password),
      /Provider unavailable/,
    );
  } finally {
    Date.now = now;
    crypto.getRandomValues = original;
  }
  console.log(
    "Password writer uses Web Crypto per export and stops on provider failure",
  );
}

export async function testSafety(browser, url) {
  await checkPasswordWriter();
  const removedBookmark = await PDFDocument.load(
    await deletePage(await pageFixture(true), 1),
  );
  assert.ok(!removedBookmark.catalog.has(key("Outlines")));
  assert.equal(
    removedBookmark.getForm().getTextField("Reviewer").getText(),
    "Example",
  );
  assert.ok((await documentAccess(new Uint8Array())).readOnly);
  const signed = await PDFDocument.create();
  signed.addPage().drawText("Read only");
  const field = signed.context.obj({
    FT: "Sig",
    T: PDFString.of("Test signature"),
  });
  signed.catalog.set(key("AcroForm"), signed.context.obj({ Fields: [field] }));
  assert.throws(() => requireUnsigned(signed), /signatures/);
  const bytes = Buffer.from(await signed.save());
  assert.ok((await documentAccess(bytes)).readOnly);
  for (const kind of ["note", "highlight", "edit", "remove"])
    await assert.rejects(annotate(bytes, { kind }), /signatures/);
  signed.catalog.delete(key("AcroForm"));
  signed.context.register(signed.context.obj({ Type: "Sig" }));
  assert.ok((await documentAccess(await signed.save())).readOnly);

  const page = await browser.newPage();
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const btn = (name) => page.getByRole("button", { name, exact: true });
  const open = async (name, buffer) => {
    await page
      .locator("header input[type=file]")
      .setInputFiles({ name, mimeType: "application/pdf", buffer });
    await page.getByText(name, { exact: true }).waitFor();
  };
  const copy = async (name) => {
    const event = page.waitForEvent("download");
    await btn(name).click();
    return readFile(await (await event).path());
  };
  try {
    await page.goto(url);
    for (const [trigger, close] of [
      ["Annotations", "Close annotations"],
      ["Tools", "Close tools"],
      ["Protect", "Close protection"],
      ["Reader settings", "Close settings"],
    ]) {
      const origin = btn(trigger);
      await origin.focus();
      await page.keyboard.press("Enter");
      await btn(close).waitFor();
      await page.keyboard.press("Escape");
      await page.getByRole("dialog").waitFor({ state: "detached" });
      assert.equal(
        await origin.evaluate((el) => el === document.activeElement),
        true,
        trigger + " keyboard focus",
      );
      await origin.click();
      await btn(close).click();
      assert.equal(
        await origin.evaluate((el) => el === document.activeElement),
        true,
        trigger + " click focus",
      );
    }
    await btn("Find").focus();
    await page.keyboard.press("a");
    await btn("Close annotations").waitFor();
    await page.keyboard.press("Escape");
    await page.getByRole("dialog").waitFor({ state: "detached" });
    assert.equal(
      await btn("Find").evaluate((el) => el === document.activeElement),
      true,
    );
    console.log(
      "Dialog focus returns after keyboard shortcuts, Escape and close buttons",
    );
    const damaged = Buffer.from((await indirectLengthFixture(2)).data);
    await open("Damaged.pdf", damaged);
    await page.getByText("Invalid stream length · Read only").waitFor();
    assert.ok(await btn("Protect").isDisabled());
    for (const name of ["Tools", "Annotations", "Add note", "Delete page"])
      assert.equal(await btn(name).count(), 0);
    for (const shortcut of ["a", "n", "h"]) await page.keyboard.press(shortcut);
    assert.equal(await page.getByRole("dialog").count(), 0);
    assert.equal(await page.getByLabel("Note text").count(), 0);
    await btn("Reader settings").click();
    await page.getByText("Drafts are disabled for read-only files.").waitFor();
    await btn("Close settings").click();
    assert.deepEqual(await copy("Save copy"), damaged);
    const intact = Buffer.from((await indirectLengthFixture()).data);
    await open("Intact.pdf", intact);
    await btn("Tools").waitFor();
    assert.ok(await btn("Protect").isEnabled());
    console.log(
      "Unverified stream lengths open read-only and preserve the original bytes",
    );

    await open("Signed.pdf", bytes);
    await page.getByText("Signature detected · Read only").waitFor();
    assert.ok(await btn("Protect").isDisabled());
    for (const action of [
      "Annotations",
      "Add note",
      "Highlight",
      "Tools",
      "Rotate page clockwise",
      "Delete page",
    ])
      assert.equal(await btn(action).count(), 0);
    for (const key of ["n", "h", "Control+z", "Control+y"])
      await page.keyboard.press(key);
    assert.equal(await page.getByLabel("Note text").count(), 0);
    await btn("Reader settings").click();
    await page.getByText("Drafts are disabled for read-only files.").waitFor();
    await btn("Close settings").click();
    assert.deepEqual(await copy("Save copy"), bytes);
    console.log("Signature indicators block edits and preserve original bytes");

    async function extract(range) {
      await btn("Tools").click();
      await page
        .locator(".tool-list button")
        .filter({ hasText: "Organize pages" })
        .click();
      await page.locator("dialog").getByLabel("Action").selectOption("extract");
      await page.getByLabel("Pages to keep").fill(range);
      await page.getByText(/accessibility structure/).waitFor();
      await page.getByText(/PDF\/A compliance/).waitFor();
      await btn("Extract pages").click();
    }

    const layered = Buffer.from(await graphics(null, { hidden: true }));
    await open("Layered.pdf", layered);
    await extract("1");
    await page
      .getByRole("alert")
      .filter({ hasText: "hidden content" })
      .waitFor();
    await btn("Close tools").click();
    await page.getByRole("main", { name: "Page 1 of 3" }).waitFor();
    assert.deepEqual(await copy("Export PDF"), layered);

    await open(
      "Graphics.pdf",
      Buffer.from(await graphics(["q 40 0 0 40 50 50 cm /Red Do Q"])),
    );
    await extract("1");
    await page.getByRole("main", { name: "Page 1 of 1" }).waitFor();
    await checkImages(await copy("Export PDF"), [91]);
    console.log(
      "Layered input stays intact and only the selected image is exported",
    );

    await open("Linked.pdf", await linkedPages());
    await extract("3,1");
    await page.getByRole("main", { name: "Page 1 of 2" }).waitFor();
    await checkSelected(await copy("Export PDF"), true);
    console.log(
      "Extract UI omits linked pages and preserves selected navigation",
    );

    await open("Pages.pdf", await pageFixture());
    await btn("Next page").click();
    await page.getByRole("main", { name: "Page 2 of 2" }).waitFor();
    const prompts = [];
    page.on("dialog", async (d) => {
      prompts.push(d.message());
      await d.accept();
    });
    await btn("Delete page").click();
    await page.getByRole("main", { name: "Page 1 of 1" }).waitFor();
    assert.equal(prompts.length, 1);
    assert.match(prompts[0], /secure redaction/);
    await checkRemoval(await copy("Export PDF"));
    await btn("Undo").click();
    await page.getByRole("main", { name: /of 2/ }).waitFor();
    assert.deepEqual(errors, []);
    console.log(
      "Page cleanup, retained fields and bookmarks, obsolete bookmark cleanup and undo passed",
    );
    const blank = await PDFDocument.create();
    blank.addPage([220, 300]).setRotation(degrees(90));
    await open("Rotated.pdf", Buffer.from(await blank.save()));
    await btn("Add note").click();
    const note =
      "Review the figures before signing. " + "W".repeat(52) + " End.";
    await page.getByLabel("Note text").fill(note);
    const paper = page.locator(".reader .page").first();
    await paper.click({ position: { x: 295, y: 213 } });
    const mark = paper.locator(".freeTextAnnotation");
    await mark.waitFor({ state: "attached" });
    const layout = await mark.evaluate((el) => {
      const bounds = el.closest(".page").getBoundingClientRect();
      const rect = el.getBoundingClientRect();
      const lines = Array.from(
        el.querySelectorAll(".annotationTextContent span"),
        (span) => span.textContent,
      );
      return {
        lines,
        inside:
          rect.left >= bounds.left &&
          rect.right <= bounds.right &&
          rect.top >= bounds.top &&
          rect.bottom <= bounds.bottom,
      };
    });
    assert.ok(layout.lines.length > 1 && layout.inside, JSON.stringify(layout));
    assert.equal(
      layout.lines.join("").replaceAll(" ", ""),
      note.replaceAll(" ", ""),
    );
    const withNote = await copy("Export PDF");
    await page.getByText("Copies include comments and their dates.").waitFor();
    assert.equal((await listAnnotations(withNote))[0].text, note);
    assert.equal(prompts.length, 1);
    console.log(
      "Wrapped note fits inside a rotated page near the lower-right edge",
    );

    await open("Reopened.pdf", withNote);
    const press = (key) => page.keyboard.press(key);
    await press("a");
    await btn("Edit note 1 on page 1").click();
    await page.getByLabel("Note text").fill("Revisão concluída");
    await press("Enter");
    await page.getByRole("dialog").waitFor({ state: "hidden" });
    const edited = await copy("Export PDF");
    assert.equal((await listAnnotations(edited))[0].text, "Revisão concluída");

    await press("n");
    await page.getByLabel("Note text").fill("Keyboard only");
    await press("Enter");
    const cursor = page.locator(".note-cursor");
    await cursor.waitFor();
    const left = await cursor.evaluate((el) => el.style.left);
    await press("ArrowRight");
    await press("Shift+ArrowUp");
    assert.notEqual(await cursor.evaluate((el) => el.style.left), left);
    await press("Enter");
    await cursor.waitFor({ state: "detached" });
    await press("a");
    await btn("Remove note 2 on page 1").click();
    await page.getByRole("dialog").waitFor({ state: "hidden" });
    assert.equal((await listAnnotations(await copy("Export PDF"))).length, 1);
    await btn("Undo").click();
    await page
      .locator(".freeTextAnnotation")
      .nth(1)
      .waitFor({ state: "attached" });
    const restored = await listAnnotations(await copy("Export PDF"));
    assert.deepEqual(
      restored.map((x) => x.text),
      ["Revisão concluída", "Keyboard only"],
    );
    assert.deepEqual(errors, []);
    assert.equal(prompts.length, 2);
    console.log(
      "Reopened notes, keyboard positioning, editing, removal and undo passed",
    );
  } finally {
    await page.close();
  }
}
