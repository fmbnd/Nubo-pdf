import assert from "node:assert/strict";
import {
  PDFDocument,
  PDFName,
  PDFRawStream,
  PDFString,
  decodePDFRawStream,
} from "pdf-lib";
import { annotate, listAnnotations } from "./annotations.js";
import { organize } from "./document-edits.js";
import { deletePage } from "./page-selection.js";

const key = PDFName.of;
const add = (bytes, text, index = 0) =>
  annotate(bytes, {
    kind: "note",
    text,
    point: { index, x: 35, y: 340 },
  });

// Check both the semantic annotation text and the encoded appearance.
async function assertAbsent(bytes, marker) {
  const pdf = await PDFDocument.load(bytes, { updateMetadata: false });
  const hex = Buffer.from(marker).toString("hex").toUpperCase();
  for (const [, object] of pdf.context.enumerateIndirectObjects()) {
    if (object instanceof PDFRawStream) {
      const content = Buffer.from(decodePDFRawStream(object).decode()).toString(
        "latin1",
      );
      assert.ok(
        !content.includes(marker) && !content.toUpperCase().includes(hex),
      );
    } else {
      assert.ok(!object.toString().includes(marker));
      assert.notEqual(object.lookup?.(key("Contents"))?.decodeText?.(), marker);
    }
  }
}

export async function testAnnotations() {
  const base = await PDFDocument.create();
  const sheet = base.addPage([410, 560]);
  sheet.drawText("Keep this original text");
  base.addPage([390, 490]).drawText("Second page");
  sheet.node.addAnnot(
    base.context.register(
      base.context.obj({
        Type: "Annot",
        Subtype: "Text",
        Rect: [12, 20, 34, 42],
        F: 4,
        Contents: PDFString.of("Independent comment"),
      }),
    ),
  );
  const original = await base.save();
  const first = await add(original, "OLD-NOTE-51984");
  const [note] = await listAnnotations(first);
  const edited = await annotate(first, {
    kind: "edit",
    id: note.id,
    text: "NEW-NOTE-51984",
  });
  await assertAbsent(edited, "OLD-NOTE-51984");
  assert.equal((await listAnnotations(edited))[0].text, "NEW-NOTE-51984");
  const clean = await annotate(edited, { kind: "remove", id: note.id });
  await assertAbsent(clean, "NEW-NOTE-51984");
  const remaining = (await PDFDocument.load(clean)).getPage(0).node.Annots();
  assert.equal(remaining.size(), 1);
  assert.equal(
    remaining.lookup(0).lookup(key("Contents")).decodeText(),
    "Independent comment",
  );
  await assert.rejects(
    annotate(clean, { kind: "remove", id: note.id }),
    /cannot be changed/,
  );
  await assert.rejects(add(original, "   "), /characters/);
  await assert.rejects(add(original, "Z".repeat(2049)), /characters/);
  const locked = await PDFDocument.load(first);
  locked
    .getPage(0)
    .node.Annots()
    .lookup(1)
    .set(key("F"), locked.context.obj(132));
  const lockedBytes = await locked.save();
  assert.deepEqual(await listAnnotations(lockedBytes), []);
  await assert.rejects(
    annotate(lockedBytes, { kind: "remove", id: note.id }),
    /cannot be changed/,
  );

  const marked = await annotate(first, {
    kind: "highlight",
    marks: [
      { index: 0, x: 40, y: 150, width: 120, height: 20 },
      { index: 0, x: 40, y: 129, width: 35, height: 20 },
      { index: 1, x: 40, y: 200, width: 60, height: 17 },
    ],
  });
  const items = await listAnnotations(marked);
  assert.deepEqual(
    items.map((m) => [m.number, m.kind]),
    [
      [1, "Note"],
      [1, "Highlight"],
      [2, "Highlight"],
    ],
  );
  const comment = await annotate(marked, {
    kind: "edit",
    id: items[2].id,
    text: "Atenção",
  });
  for (const data of [
    await deletePage(comment, 0),
    (await organize(comment, 1, "extract", "2")).bytes,
  ]) {
    const keep = await listAnnotations(data);
    assert.deepEqual(
      keep.map((m) => [m.number, m.text]),
      [[1, "Atenção"]],
    );
    await assertAbsent(data, "OLD-NOTE-51984");
  }
  const twice = (await organize(first, 1, "append", new Blob([first]))).bytes;
  const copies = await listAnnotations(twice);
  assert.equal(copies.length, 2);
  assert.notEqual(copies[0].id, copies[1].id);
  const one = await annotate(twice, { kind: "remove", id: copies[1].id });
  assert.deepEqual(
    (await listAnnotations(one)).map((m) => m.number),
    [1],
  );
  console.log(
    "Standard annotation updates, obsolete appearances, markup permissions and page assembly passed",
  );
}
