import assert from "node:assert/strict";
import {
  PDFDocument,
  PDFName,
  PDFString,
  PDFRawStream,
  decodePDFRawStream,
} from "pdf-lib";
import { deletePage } from "./page-selection.js";
import { documentAccess } from "./document-session.js";
import { compress, fillFields, organize } from "./document-edits.js";
import { searchableCopy } from "./search-layer.js";
import { passwordCopy } from "./password-pdf.js";
import { clearProperties } from "./metadata.js";

const key = PDFName.of;
const marker = "SYNTHETIC-OMITTED-PAGE-5817";

export async function linkedPages({ compressed = true, unknown = false } = {}) {
  const pdf = await PDFDocument.create();
  const { context, catalog } = pdf;
  const register = (obj) => context.register(context.obj(obj));
  const [first, hidden, last] = [400, 430, 460].map((w) =>
    pdf.addPage([w, 600]),
  );
  first.drawText("First selection page");
  last.drawText("Last selection page");
  hidden.node.set(
    key("Contents"),
    context.register(context.flateStream("BT (" + marker + ") Tj ET")),
  );
  if (unknown) first.node.set(key("UnsupportedPageReference"), hidden.ref);

  const dest = (page) => [page.ref, "Fit"];
  const go = (page) => ({ S: "GoTo", D: dest(page) });
  const link = (props) =>
    first.node.addAnnot(
      register({
        Type: "Annot",
        Subtype: "Link",
        P: first.ref,
        Rect: [10, 10, 25, 25],
        ...props,
      }),
    );
  link({ Dest: dest(hidden) });
  link({ A: go(hidden) });
  link({ Dest: PDFString.of("omit") });
  link({ A: { S: "GoTo", D: "obsolete" } });
  link({ A: go(last) });
  link({ Dest: PDFString.of("keep") });
  link({ A: { S: "URI", URI: PDFString.of("https://example.org/") } });
  catalog.set(key("OpenAction"), register(go(hidden)));
  catalog.set(key("Dests"), register({ obsolete: dest(hidden) }));
  catalog.set(
    key("Names"),
    register({
      Dests: {
        Kids: [
          {
            Names: [
              PDFString.of("keep"),
              { D: dest(last) },
              PDFString.of("omit"),
              dest(hidden),
            ],
          },
        ],
      },
    }),
  );

  const root = register({ Type: "Outlines", Count: 2 });
  const parent = register({
    Parent: root,
    Title: PDFString.of(marker),
    A: go(hidden),
    Count: 1,
  });
  const child = register({
    Parent: parent,
    Title: PDFString.of("Keep"),
    Dest: dest(last),
  });
  for (const [ref, item] of [
    [root, parent],
    [parent, child],
  ]) {
    context.lookup(ref).set(key("First"), item);
    context.lookup(ref).set(key("Last"), item);
  }
  catalog.set(key("Outlines"), root);
  catalog.set(key("MarkInfo"), context.obj({ Marked: true }));
  catalog.set(
    key("StructTreeRoot"),
    register({
      Type: "StructTreeRoot",
      K: [
        {
          Type: "StructElem",
          S: "P",
          Pg: hidden.ref,
          Alt: PDFString.of(marker),
        },
      ],
      ParentTree: { Nums: [0, [{ Pg: hidden.ref }]] },
    }),
  );
  first.node.set(key("StructParents"), context.obj(1));
  return Buffer.from(await pdf.save({ useObjectStreams: compressed }));
}

export async function checkSelected(bytes, extracting) {
  const pdf = await PDFDocument.load(bytes, { updateMetadata: false });
  const { catalog, context } = pdf;
  const pages = pdf.getPages();
  assert.deepEqual(
    pages.map((p) => p.getWidth()),
    extracting ? [460, 400] : [400, 460],
  );
  const first = pages.find((p) => p.getWidth() === 400);
  const last = pages.find((p) => p.getWidth() === 460);
  assert.ok(!catalog.has(key("StructTreeRoot")));
  assert.ok(!first.node.has(key("StructParents")));
  assert.ok(!catalog.has(key("OpenAction")));
  const links = first.node.Annots();
  assert.equal(links.size(), 3);
  assert.equal(
    links.lookup(0).lookup(key("A")).lookup(key("D")).get(0),
    last.ref,
  );
  assert.equal(links.lookup(2).lookup(key("A")).lookup(key("S")), key("URI"));
  if (extracting) {
    assert.ok(!catalog.has(key("Outlines")));
    assert.ok(!catalog.has(key("Names")));
    assert.equal(links.lookup(1).lookup(key("Dest")).get(0), last.ref);
  } else {
    const outlines = catalog.lookup(key("Outlines"));
    const nameTree = catalog
      .lookup(key("Names"))
      .lookup(key("Dests"))
      .lookup(key("Names"));
    assert.equal(nameTree.size(), 2);
    assert.equal(nameTree.get(0).decodeText(), "keep");
    assert.equal(outlines.lookup(key("Count")).asNumber(), 1);
    assert.equal(
      outlines.lookup(key("First")).lookup(key("Dest")).get(0),
      last.ref,
    );
  }
  let pageObjects = 0;
  for (const [, obj] of context.enumerateIndirectObjects()) {
    if (obj.lookup?.(key("Type")) === key("Page")) pageObjects++;
    if (obj instanceof PDFRawStream)
      assert.ok(
        !Buffer.from(decodePDFRawStream(obj).decode()).includes(marker),
      );
    else assert.ok(!obj.toString().includes(marker));
  }
  assert.equal(pageObjects, 2);
}

export async function testPageSelection() {
  for (const compressed of [true, false]) {
    const bytes = await linkedPages({ compressed });
    await checkSelected(await deletePage(bytes, 1), false);
    await checkSelected(
      (await organize(bytes, 1, "extract", "3,1")).bytes,
      true,
    );
    const unsafe = await linkedPages({ compressed, unknown: true });
    await assert.rejects(deletePage(unsafe, 1), /unsupported reference/);
    await assert.rejects(
      organize(unsafe, 1, "extract", "1"),
      /unsupported reference/,
    );
  }
  const base = await PDFDocument.create();
  base.addPage();
  const original = await base.save();
  const appended = await organize(
    original,
    1,
    "append",
    new Blob([await linkedPages()]),
  );
  const merged = await PDFDocument.load(appended.bytes);
  const named = merged.getPage(1).node.Annots().lookup(5).lookup(key("Dest"));
  assert.equal(named.get(0), merged.getPage(3).ref);
  const subset = await organize(appended.bytes, 1, "extract", "4,2");
  const appendedDoc = await PDFDocument.load(subset.bytes);
  assert.equal(appendedDoc.getPageCount(), 2);
  const link = appendedDoc.getPage(1).node.Annots().lookup(0);
  assert.equal(
    link.lookup(key("A")).lookup(key("D")).get(0),
    appendedDoc.getPage(0).ref,
  );
  const form = base.context.obj({ SigFlags: 0, Fields: [] });
  base.catalog.set(key("AcroForm"), form);
  assert.equal((await documentAccess(await base.save())).readOnly, false);
  form.set(key("SigFlags"), base.context.obj(3));
  const signed = await base.save();
  for (const action of [
    () => organize(signed, 1, "move", "1"),
    () => organize(signed, 1, "append", new Blob([original])),
    () => organize(original, 1, "append", new Blob([signed])),
    () => organize(signed, 1, "extract", "1"),
    () => compress(signed),
    () => fillFields(signed, []),
    () => clearProperties(signed),
    () => searchableCopy(signed, [], new AbortController().signal),
    () => deletePage(signed, 0),
    () => passwordCopy(null, signed, "synthetic example"),
  ])
    await assert.rejects(action(), /signatures/);
  console.log(
    "Linked and tagged page selection, hidden objects, destinations, append and direct signature guards passed",
  );
}

// Real Chromium bookmarks can reference the tagged structure through /SE,
// even when their own destinations are valid and retained.
export async function testTaggedReport(browser) {
  const page = await browser.newPage();
  try {
    await page.setContent(`<!doctype html><html lang="en">
      <title>Synthetic report</title>
      <style>section {break-after:page} h1 {font:28pt sans-serif}</style>
      <section><h1>Overview</h1><p><a href="#middle">Supporting facts</a></p>
        <p><a href="#end">Go to conclusion</a></p></section>
      <section id="middle"><h1>Omitted section</h1><p>REMOVED-ONLY-19283</p></section>
      <section id="end"><h1>Conclusion</h1><p>Retained summary</p></section></html>`);
    const input = await page.pdf({ tagged: true, outline: true, format: "A4" });
    const source = await PDFDocument.load(input);
    assert.equal(source.getPageCount(), 3);
    assert.ok(source.catalog.has(key("StructTreeRoot")));
    assert.ok(source.catalog.has(key("Outlines")));
    assert.equal(source.getPage(0).node.Annots().size(), 2);
    const omitted = source.getPage(1).node.Contents().getContents();
    const deleted = await deletePage(input, 1);
    const extracted = (await organize(input, 1, "extract", "1,3")).bytes;
    for (const data of [deleted, extracted]) {
      const pdf = await PDFDocument.load(data);
      assert.equal(pdf.getPageCount(), 2);
      // Object numbers are local to each output. Compare the omitted
      // stream itself instead of assuming its old number is never reused.
      for (const [, item] of pdf.context.enumerateIndirectObjects())
        if (item instanceof PDFRawStream)
          assert.notDeepEqual(item.getContents(), omitted);
      assert.ok(!pdf.catalog.has(key("StructTreeRoot")));
      assert.equal(pdf.getPage(0).node.Annots().size(), 1);
      const outlines = pdf.catalog.lookup(key("Outlines"));
      if (data === deleted) {
        assert.equal(outlines.lookup(key("Count")).asNumber(), 2);
        assert.equal(
          outlines.lookup(key("Last")).lookup(key("Title")).decodeText(),
          "Conclusion",
        );
        assert.ok(!outlines.lookup(key("First")).has(key("SE")));
      } else assert.equal(outlines, undefined);
    }
    console.log(
      "Tagged Chromium report retains the correct links and surviving bookmarks",
    );
  } finally {
    await page.close();
  }
}
