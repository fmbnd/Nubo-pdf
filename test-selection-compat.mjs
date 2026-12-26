import assert from "node:assert/strict";
import { deflateSync } from "node:zlib";
import {
  PDFDocument,
  PDFName,
  PDFString,
  PDFRef,
  PDFNull,
  decodePDFRawStream,
} from "pdf-lib";
import { documentAccess } from "./document-session.js";
import { organize } from "./document-edits.js";
import { deletePage } from "./page-selection.js";

const key = PDFName.of;
const extract = async (data) => (await organize(data, 1, "extract", "1")).bytes;
const decoy = Buffer.from(" EI /Drop gs /Private Do ");
function drawing(kind) {
  const raw = kind === "raw";
  const pixels = raw ? decoy : deflateSync(decoy, { level: 0 });
  // The misleading EI is in the uncompressed row AND in the stored
  // DEFLATE block. The only real resource use follows the true boundary.
  assert.ok(pixels.includes(decoy));
  return Buffer.concat([
    Buffer.from(
      "q 120 0 0 60 20 40 cm BI /W " +
        decoy.length +
        " /H 1 /CS /G /BPC 8 " +
        (raw ? "" : "/F [/FlateDecode] ") +
        "ID\r\n",
    ),
    kind === "broken" ? pixels.subarray(0, -4) : pixels,
    Buffer.from("\nEI Q\n/Keep gs 0 0 1 rg 10 10 80 20 re f\n"),
  ]);
}

export async function selectionFixture(kind = "flate", sparse = false) {
  const pdf = await PDFDocument.create();
  const c = pdf.context;
  const first = pdf.addPage([200, 150]);
  const omitted = pdf.addPage([200, 150]);
  if (sparse) {
    // Reachable only through the omitted page. Many objects disappear,
    // leaving a small selection with high original object numbers.
    const extras = Array.from({ length: 4400 }, (_, i) =>
      c.register(c.obj({ Index: i })),
    );
    omitted.node.set(key("Extras"), c.obj(extras));
  }
  const state = c.register(c.obj({ Type: "ExtGState", ca: 0.7 }));
  const resources = c.register(
    c.obj({
      ExtGState: {
        Keep: state,
        Drop: {
          Type: "ExtGState",
          ca: 0.5,
          Description: PDFString.of("OMITTED-STATE"),
        },
      },
    }),
  );
  first.node.set(key("Resources"), resources);
  omitted.node.set(key("Resources"), resources);
  const instructions = typeof kind === "string" ? drawing(kind) : kind;
  first.node.set(key("Contents"), c.register(c.flateStream(instructions)));
  omitted.node.set(
    key("Contents"),
    c.register(c.flateStream("/Drop gs 0 0 50 50 re f")),
  );
  return pdf.save();
}

// Make the last byte of a valid zlib checksum coincide with the CR in
// CRLF. A reader using /Length can distinguish it from the next newline.
export async function indirectLengthFixture(extra = 0) {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage();
  pdf.addPage();
  const payload = deflateSync("q Q\n%" + "a".repeat(219));
  assert.equal(payload.at(-1), 13);
  const c = pdf.context;
  const length = c.register(c.obj(payload.length + extra));
  const stream = c.stream(payload, { Filter: "FlateDecode", Length: length });
  // Keep the indirect length during fixture serialization.
  stream.updateDict = () => {};
  page.node.set(key("Contents"), c.register(stream));
  return { data: await pdf.save(), payload };
}

export async function testSelectionCompat() {
  const { data, payload } = await indirectLengthFixture();
  const moved = (await organize(data.buffer, 1, "move", "2")).bytes;
  for (const [result, index] of [
    [moved, 1],
    [await extract(data), 0],
    [await deletePage(data, 1), 0],
  ]) {
    const pdf = await PDFDocument.load(result, { updateMetadata: false });
    assert.deepEqual(
      Buffer.from(pdf.getPage(index).node.Contents().getContents()),
      payload,
    );
  }
  const damaged = (await indirectLengthFixture(2)).data;
  assert.equal((await documentAccess(data)).readOnly, false);
  const access = await documentAccess(damaged);
  assert.ok(access.readOnly);
  assert.equal(access.reason, "Invalid stream length");
  assert.equal((await documentAccess(damaged, true)).passwordProtected, true);
  await assert.rejects(extract(damaged), /stream length/);
  await assert.rejects(deletePage(damaged, 1), /stream length/);
  await assert.rejects(organize(damaged, 1, "move", "2"), /stream length/);

  for (const kind of ["raw", "flate"]) {
    const bytes = await selectionFixture(kind, kind === "flate");
    for (const data of [await extract(bytes), await deletePage(bytes, 1)]) {
      const pdf = await PDFDocument.load(data, { updateMetadata: false });
      const objects = pdf.context.enumerateIndirectObjects();
      assert.ok(objects.length < 16);
      assert.ok(objects.every(([ref], i) => ref === PDFRef.of(i + 1)));
      const node = pdf.getPage(0).node;
      const states = node.Resources().lookup(key("ExtGState"));
      assert.deepEqual(states.keys(), [key("Keep")]);
      assert.equal(
        states.lookup(key("Keep")).lookup(key("ca")).asNumber(),
        0.7,
      );
      assert.deepEqual(
        Buffer.from(decodePDFRawStream(node.Contents()).decode()),
        drawing(kind),
      );
    }
  }
  for (const bad of [
    "broken",
    Buffer.from("BI /W 1 /H 1 /CS /G /BPC 8 ID x EIbad"),
    Buffer.from("BI /W 1 /H 1 /F /Unsupported ID 0 EI"),
    Buffer.from("BI /W 2 /H 1 /CS /G /BPC 8 ID x EI"),
  ]) {
    await assert.rejects(
      extract(await selectionFixture(bad)),
      /page 1.*inline image/,
    );
  }
  const mask = Buffer.from("BI /W 1 /H 2 /IM true ID xx EI /Keep gs");
  await extract(await selectionFixture(mask));
  const original = await PDFDocument.load(await selectionFixture());
  original.getPage(0).node.set(key("Dangling"), PDFRef.of(1, 42));
  const result = await PDFDocument.load(await extract(await original.save()));
  assert.equal(result.getPage(0).node.get(key("Dangling"), true), PDFNull);
  console.log(
    "Inline image boundaries, retained drawing commands and compact references passed",
  );
}
