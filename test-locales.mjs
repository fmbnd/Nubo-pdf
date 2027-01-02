import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium, firefox, webkit } from "@playwright/test";
import { PDFDocument, PDFName, PDFString } from "pdf-lib";
import { preview } from "vite";
import { reviewCopy } from "./share-review.js";

const dictionaries = {};
const placeholders = (value) => value.match(/\{\w+\}/g)?.sort() ?? [];
for (const code of ["pt-BR", "es", "id"]) {
  const dict = JSON.parse(await readFile("locales/" + code + ".json", "utf8"));
  dictionaries[code] = dict;
  assert.deepEqual(Object.keys(dict), Object.keys(dictionaries["pt-BR"]));
  for (const [key, value] of Object.entries(dict)) {
    assert.ok(value.trim());
    assert.deepEqual(placeholders(key), placeholders(value), code + " " + key);
  }
}

const doc = await PDFDocument.create({ updateMetadata: false });
const page = doc.addPage([612, 792]);
const clean = await doc.save({ updateFieldAppearances: false });
assert.ok(
  Object.values(await reviewCopy(clean)).every((value) => value === false),
);
await assert.rejects(reviewCopy(new Uint8Array([1, 2, 3])));
const secret = "Private synthetic value";
doc.setAuthor(secret);
await doc.attach(new Uint8Array([123, 34, 34, 125]), "fixture.json");
doc.getForm().createTextField("Contact").addToPage(page);
const { context } = doc;
page.node.addAnnot(
  context.register(
    context.obj({
      Type: "Annot",
      Subtype: "Text",
      Contents: PDFString.of(secret),
      Rect: [50, 50, 70, 70],
      F: 2,
    }),
  ),
);
page.node.addAnnot(
  context.register(
    context.obj({
      Type: "Annot",
      Subtype: "Link",
      Rect: [80, 80, 120, 99],
      A: { S: "URI", URI: PDFString.of("https://example.invalid/") },
    }),
  ),
);
const fixture = await doc.save({ updateFieldAppearances: false });
const original = fixture.slice();
assert.deepEqual(await reviewCopy(fixture), {
  properties: true,
  comments: true,
  files: true,
  forms: true,
  signatures: false,
  hidden: true,
  actions: true,
});
assert.deepEqual(fixture, original);
doc.catalog
  .getOrCreateAcroForm()
  .dict.set(PDFName.of("SigFlags"), context.obj(3));
assert.equal((await reviewCopy(await doc.save())).signatures, true);

const engine = { chromium, firefox, webkit }[process.argv[2] || "chromium"];
const server = await preview({
  preview: { host: "127.0.0.1", port: 5374, strictPort: true },
});
let browser;
try {
  browser = await engine.launch({
    executablePath:
      engine === chromium
        ? process.env.CHROMIUM
        : process.env.NUBO_TEST_BROWSER,
  });
  const p = await browser.newPage({
    locale: "pt-BR",
    viewport: { width: 1280, height: 840 },
  });
  p.setDefaultTimeout(13000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const origin = "http://127.0.0.1:5374";
  p.context().on("request", (r) => {
    if (
      /^https?:/.test(r.url()) &&
      (r.method() !== "GET" || new URL(r.url()).origin !== origin)
    )
      errors.push(r.url());
  });
  const button = (name) => p.getByRole("button", { name, exact: true });
  await p.goto(origin + "/editor.html");
  await button("Abrir PDF").waitFor();
  await p.waitForFunction(() => !!navigator.serviceWorker.controller, null, {
    timeout: 30000,
  });
  await p.context().setOffline(true);
  const upload = async (bytes, name) => {
    await p
      .locator("header input[type=file]")
      .setInputFiles({
        name,
        mimeType: "application/pdf",
        buffer: Buffer.from(bytes),
      });
    await p
      .locator(".filename span")
      .getByText(name, { exact: true })
      .waitFor({ state: "attached" });
  };
  await upload(fixture, "Details.pdf");
  let current = "pt-BR";
  for (const language of ["pt-BR", "es", "id", "en"]) {
    const t = (k) => dictionaries[language]?.[k] ?? k;
    await button(dictionaries[current]["Reader settings"]).click();
    await p.locator(".reader-language select").selectOption(language);
    await button(t("Close settings")).click();
    current = language;
    assert.equal(await p.locator("html").getAttribute("lang"), language);
    await button(t("Open PDF")).waitFor();
    assert.equal(
      await p.locator(".filename span").textContent(),
      "Details.pdf",
    );
    for (const width of [320, 375, 640, 812, 1024, 1280]) {
      await p.setViewportSize({ width, height: 810 });
      const overflow = await p.evaluate(() =>
        ["header", "nav", "footer"].filter((tag) => {
          const row = document.querySelector(tag);
          return row.scrollWidth > row.clientWidth + 1;
        }),
      );
      assert.deepEqual(
        overflow,
        [],
        language + " at " + width + " px: " + overflow,
      );
    }
    const trigger = button(t("Review PDF"));
    await trigger.click();
    const dialog = p.getByRole("dialog");
    await dialog.getByText(t("Embedded files"), { exact: true }).waitFor();
    assert.equal(await dialog.locator("li").count(), 6);
    assert.ok(!(await dialog.innerText()).includes(secret));
    await p.setViewportSize({ width: 320, height: 650 });
    assert.ok(
      await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    );
    await p.keyboard.press("Escape");
    assert.ok(await trigger.evaluate((el) => el === document.activeElement));
  }
  await upload(clean, "NoDetails.pdf");
  await button("Review PDF").click();
  await p.getByText("No indicators found in these checks.").waitFor();
  await button("Close review").click();
  await button("Reader settings").click();
  await p.locator(".reader-language select").selectOption("es");
  await button("Cerrar ajustes").click();
  await p.setViewportSize({ width: 1120, height: 790 });
  await upload(fixture, "Propiedades.pdf");
  await button("Herramientas").click();
  await p
    .locator(".tool-list button")
    .filter({ hasText: "Borrar propiedades" })
    .click();
  await button("Borrar propiedades del documento").click();
  await button("Revisar PDF").click();
  await p.getByText("Archivos incrustados", { exact: true }).waitFor();
  assert.equal(await p.locator("dialog li").count(), 5);
  assert.equal(
    await p
      .locator("dialog li")
      .filter({ hasText: "Propiedades del documento" })
      .count(),
    0,
  );
  await button("Cerrar revisión").click();
  await button("Deshacer").click();
  await button("Revisar PDF").click();
  await p.getByText("Propiedades del documento", { exact: true }).waitFor();
  await button("Cerrar revisión").click();
  await p.reload();
  await button("Abrir PDF").waitFor();
  assert.equal(await p.locator("html").getAttribute("lang"), "es");
  assert.deepEqual(errors, []);
  console.log(
    engine.name(),
    "offline locales, language preference, responsive reader and seven private review indicators passed",
  );
} finally {
  await browser?.close();
  await server.close();
}
