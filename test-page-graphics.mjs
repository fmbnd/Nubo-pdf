import assert from "node:assert/strict";
import {
  PDFDocument,
  PDFName,
  PDFRawStream,
  PDFString,
  decodePDFRawStream,
} from "pdf-lib";
import { organize } from "./document-edits.js";
import { deletePage } from "./page-selection.js";

const key = PDFName.of;
const extract = async (data, range) =>
  (await organize(data, 1, "extract", range)).bytes;

export async function inheritedPages() {
  const pdf = await PDFDocument.create();
  const { context, catalog } = pdf;
  const parent = catalog.get(key("Pages"));
  const pages = [1, 2, 3].map((n) => {
    const page = pdf.addPage([310 + n, 440]);
    page.drawText("Page " + n, { x: 28, y: 260, size: 16 });
    return page;
  });
  const first = pages[0];
  const tree = context.register(
    context.obj({
      Type: "Pages",
      Parent: parent,
      Count: 1,
      Kids: [first.ref],
      Resources: first.node.get(key("Resources")),
      MediaBox: first.node.get(key("MediaBox")),
      CropBox: [12, 12, 300, 422],
      Rotate: 90,
    }),
  );
  first.node.delete(key("Resources"));
  first.node.delete(key("MediaBox"));
  first.node.setParent(tree);
  context.lookup(parent).Kids().set(0, tree);
  catalog.set(
    key("PageLabels"),
    context.obj({
      Kids: [
        { Nums: [0, { S: "D", P: PDFString.of("Part-"), St: 5 }] },
        { Nums: [1, { P: PDFString.of("Private") }, 2, { S: "r" }] },
      ],
    }),
  );
  return pdf.save();
}

// All pages inherit a single table. A Form has its own table, another
// form draws through the page table, and a third image is only a decoy.
export async function graphics(instruction, options = {}) {
  const pdf = await PDFDocument.create();
  const { context, catalog } = pdf;
  const stream = (data, props = {}) =>
    context.register(context.flateStream(data, props));
  const image = (color) =>
    stream(new Uint8Array([color, 0, 0]), {
      Type: "XObject",
      Subtype: "Image",
      ColorSpace: "DeviceRGB",
      BitsPerComponent: 8,
      Width: 1,
      Height: 1,
    });
  const XObject = { Red: image(91), Green: image(92), Blue: image(93) };
  const shared = context.register(context.obj({ XObject: { ...XObject } }));
  const form = { Type: "XObject", Subtype: "Form", BBox: [0, 0, 10, 10] };
  XObject.Inner = stream("/R#65d Do", { ...form, Resources: shared });
  XObject.Outer = stream("/Inner Do", form);
  XObject.Loop = stream("/Loop Do", form);
  const table = context.register(context.obj({ XObject }));
  catalog.Pages().set(key("Resources"), table);
  const first = pdf.addPage();
  const middle = pdf.addPage();
  const last = pdf.addPage();
  for (const { node } of [first, middle, last]) node.delete(key("Resources"));
  const parts = instruction ?? [
    "% /Green Do\nBT (decoy /Green Do) Tj [(more /Blue Do)] TJ ET\n/Outer ",
    "Do\n",
  ];
  first.node.set(key("Contents"), context.obj(parts.map((x) => stream(x))));
  middle.node.set(key("Contents"), stream("/Green Do"));
  last.node.set(key("Contents"), stream("/Blue Do"));
  if (options.hidden) {
    const layer = context.register(
      context.obj({ Type: "OCG", Name: PDFString.of("Off") }),
    );
    catalog.set(
      key("OCProperties"),
      context.obj({ OCGs: [layer], D: { OFF: [layer] } }),
    );
    context
      .lookup(table)
      .set(key("Properties"), context.obj({ Hidden: layer }));
    first.node.set(key("Contents"), stream("/OC /Hidden BDC /Red Do EMC"));
  }
  if (options.mask) {
    const mask = stream(new Uint8Array([242]), {
      Type: "XObject",
      Subtype: "Image",
      Width: 1,
      Height: 1,
      ColorSpace: "DeviceGray",
      BitsPerComponent: 8,
    });
    context.lookup(XObject.Red).dict.set(key("SMask"), mask);
  }
  if (options.widget) {
    pdf.getForm().createTextField("Private field").addToPage(middle);
  }
  if (options.alias) first.node.set(key("OtherReference"), XObject.Green);
  if (options.article) middle.node.set(key("B"), context.obj([]));
  if (options.chained)
    first.node.addAnnot(
      context.register(
        context.obj({
          Type: "Annot",
          Subtype: "Link",
          Rect: [0, 0, 40, 24],
          A: {
            S: "GoTo",
            D: [last.ref, "Fit"],
            Next: { S: "GoTo", D: [middle.ref, "Fit"] },
          },
        }),
      ),
    );
  return pdf.save();
}

export async function checkImages(bytes, expected) {
  const { context } = await PDFDocument.load(bytes);
  const ids = [];
  for (const [, object] of context.enumerateIndirectObjects()) {
    if (
      object instanceof PDFRawStream &&
      object.dict.lookup(key("Subtype")) === key("Image")
    )
      ids.push(decodePDFRawStream(object).decode()[0]);
  }
  assert.deepEqual(
    ids.sort((a, b) => a - b),
    expected,
  );
}

export async function testPageGraphics() {
  const input = await graphics();
  await checkImages(await extract(input, "1"), [91]);
  await checkImages(await extract(input, "3,1"), [91, 93]);
  await checkImages(await deletePage(input, 1), [91, 93]);
  await checkImages(await deletePage(input, 0), [92, 93]);
  const masked = await graphics(null, { mask: true });
  await checkImages(await extract(masked, "1"), [91, 242]);
  await checkImages(await deletePage(masked, 0), [92, 93]);
  await assert.rejects(
    deletePage(await graphics(null, { widget: true }), 1),
    /form field/,
  );
  for (const commands of [
    "/Loop Do",
    "/Absent Do",
    "BI /W 1 ID x EI",
    "(broken",
  ]) {
    const bad = await graphics([commands]);
    await assert.rejects(extract(bad, "1"), /graphic usage/);
    await assert.rejects(deletePage(bad, 1), /graphic usage/);
  }
  await assert.rejects(
    extract(await graphics(null, { alias: true }), "1"),
    /graphic usage/,
  );
  await assert.rejects(
    deletePage(await graphics(null, { article: true }), 1),
    /article thread/,
  );
  await assert.rejects(
    deletePage(await graphics(null, { chained: true }), 1),
    /chained actions/,
  );
  const layers = await graphics(null, { hidden: true });
  await assert.rejects(extract(layers, "1"), /layers/);
  await assert.rejects(deletePage(layers, 1), /layers/);
  await assert.rejects(
    organize(input, 1, "append", new Blob([layers])),
    /layers/,
  );

  const nested = await inheritedPages();
  for (const [data, pos] of [
    [(await organize(nested, 1, "move", "3")).bytes, 2],
    [await deletePage(nested, 1), 0],
    [await extract(nested, "3,1"), 1],
  ]) {
    const pdf = await PDFDocument.load(data);
    const page = pdf.getPage(pos);
    assert.deepEqual(page.getSize(), { width: 311, height: 440 });
    assert.deepEqual(page.getCropBox(), {
      x: 12,
      y: 12,
      width: 288,
      height: 410,
    });
    assert.equal(page.getRotation().angle, 90);
    assert.ok(page.node.Resources().lookup(key("Font")).keys().length);
    const labels = pdf.catalog.lookup(key("PageLabels")).lookup(key("Nums"));
    const spec = labels.lookup(2 * pos + 1);
    assert.equal(spec.lookup(key("P")).decodeText(), "Part-");
    assert.equal(spec.lookup(key("St")).asNumber(), 5);
    assert.equal(labels.lookup(pos === 1 ? 1 : 3).lookup(key("S")), key("r"));
    if (pos !== 2) assert.ok(!String(labels).includes("Private"));
  }
  console.log(
    "Shared and nested images, layer guards, page labels and inherited page attributes passed",
  );
}
