import assert from "node:assert/strict";
import {
  PDFDocument,
  PDFName,
  PDFRawStream,
  PDFString,
  decodePDFRawStream,
} from "pdf-lib";
import { deletePage } from "./page-selection.js";
import { organize } from "./document-edits.js";

const key = PDFName.of;
const extract = async (bytes, range) =>
  (await organize(bytes, 1, "extract", range)).bytes;
const categories = ["Pattern", "Properties", "Shading", "ExtGState"];

// Shared named resources with distinct markers. Both tiling patterns also
// reference a shared table, so a top-level-only cleanup would miss text.
export async function resourceFixture({
  alias = false,
  malformed = false,
} = {}) {
  const pdf = await PDFDocument.create();
  const { context: c } = pdf;
  const ref = (value) => c.register(c.obj(value));
  const label = (type, name) => PDFString.of(type + "-ONLY-" + name);
  const table = Object.fromEntries(categories.map((type) => [type, {}]));
  const nested = { Properties: {} };
  const common = c.register(c.obj({}));
  const pages = [pdf.addPage([320, 300]), pdf.addPage([320, 300])];
  for (const [index, name] of ["Keep", "Drop"].entries()) {
    const color = index ? [1, 0, 0] : [0, 0, 1];
    table.Properties[name] = ref({ ActualText: label("Properties", name) });
    nested.Properties[name] = ref({ ActualText: label("Nested", name) });
    table.ExtGState[name] = ref({
      Type: "ExtGState",
      ca: 0.8,
      Description: label("ExtGState", name),
    });
    table.Shading[name] = ref({
      ShadingType: 2,
      ColorSpace: "DeviceRGB",
      Coords: [10, 0, 290, 0],
      Function: {
        FunctionType: 2,
        Domain: [0, 1],
        C0: color,
        C1: [0, 1, 0],
        N: 1,
      },
      Description: label("Shading", name),
    });
    table.Pattern[name] = c.register(
      c.flateStream(
        "% Pattern-ONLY-" +
          name +
          "\n/Span /" +
          name +
          " DP " +
          color.join(" ") +
          " rg 0 0 5 5 re f",
        {
          Type: "Pattern",
          PatternType: 1,
          PaintType: 1,
          TilingType: 1,
          BBox: [0, 0, 10, 10],
          XStep: 10,
          YStep: 10,
          Resources: common,
        },
      ),
    );
    const page = pages[index];
    const token = index ? name : "K#65ep";
    const contents = [
      "% /Drop gs /Drop sh /Drop SCN /Span /Drop DP",
      "/Span << /ActualText (ignore /Drop sh and /Drop scn) >> BDC EMC",
      "q /" + token + " gs /Span /" + token + " BDC /" + token + " sh EMC Q",
      "q /Pattern cs /" + token + " scn 20 20 280 180 re f Q",
      "q /Pattern CS /" + token + " SCN 10 w 20 220 280 60 re S Q",
      malformed && index ? "/Unknown gs" : "",
    ].join("\n");
    page.node.set(key("Contents"), c.register(c.flateStream(contents)));
  }
  c.assign(common, c.obj(nested));
  const resources = ref(table);
  for (const page of pages) page.node.set(key("Resources"), resources);
  if (alias) pages[0].node.set(key("Related"), table.Properties.Drop);
  return pdf.save();
}

async function assertResources(data, expected) {
  const pdf = await PDFDocument.load(data);
  const parts = [];
  for (const [, obj] of pdf.context.enumerateIndirectObjects()) {
    if (obj instanceof PDFRawStream) {
      parts.push(
        obj.dict.toString(),
        Buffer.from(decodePDFRawStream(obj).decode()).toString("latin1"),
      );
    } else parts.push(obj.toString());
  }
  const objects = parts.join("\n");
  for (const category of [...categories, "Nested"]) {
    for (const name of ["Keep", "Drop"]) {
      const marker = category + "-ONLY-" + name;
      assert.equal(objects.includes(marker), expected.includes(name), marker);
    }
  }
  for (const [i, page] of pdf.getPages().entries()) {
    for (const category of categories)
      assert.deepEqual(page.node.Resources().lookup(key(category)).keys(), [
        key(expected[i]),
      ]);
  }
}

async function labelsFixture(nums) {
  const pdf = await PDFDocument.create();
  for (let i = 0; i < 3; i++) pdf.addPage();
  pdf.catalog.set(key("PageLabels"), pdf.context.obj({ Nums: nums }));
  return pdf.save();
}

async function labels(bytes) {
  const pdf = await PDFDocument.load(bytes);
  const nums = pdf.catalog.lookup(key("PageLabels")).lookup(key("Nums"));
  return pdf.getPages().map((_, i) => {
    const spec = nums.lookup(i * 2 + 1);
    return (
      spec.lookup(key("S")).decodeText() + spec.lookup(key("St")).asNumber()
    );
  });
}

async function stampFixture() {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage();
  pdf.addPage();
  const c = pdf.context;
  const image = (n) =>
    c.register(
      c.flateStream(new Uint8Array([n]), {
        Type: "XObject",
        Subtype: "Image",
        Width: 1,
        Height: 1,
        BitsPerComponent: 8,
        ColorSpace: "DeviceGray",
      }),
    );
  const form = c.register(
    c.flateStream("q /Ink Do Q", {
      Type: "XObject",
      Subtype: "Form",
      BBox: [0, 0, 1, 1],
      Resources: { XObject: { Ink: image(11), Unused: image(22) } },
    }),
  );
  page.node.addAnnot(
    c.register(
      c.obj({
        Type: "Annot",
        Subtype: "Stamp",
        Rect: [10, 10, 30, 30],
        AP: { N: form },
      }),
    ),
  );
  return pdf.save();
}

async function oversizedDrawing() {
  const pdf = await PDFDocument.create();
  pdf.addPage();
  const page = pdf.addPage();
  const c = pdf.context;
  const stream = c.register(
    c.flateStream(new Uint8Array(1024 * 1024).fill(32)),
  );
  page.node.set(key("Contents"), c.obj(Array(65).fill(stream)));
  page.node.set(key("Resources"), c.obj({ Properties: { Other: {} } }));
  return pdf.save();
}

export async function testSharedResources() {
  const bytes = await resourceFixture();
  await assertResources(await extract(bytes, "1"), ["Keep"]);
  await assertResources(await deletePage(bytes, 1), ["Keep"]);
  await assertResources(await deletePage(bytes, 0), ["Drop"]);
  await assertResources(await extract(bytes, "2,1"), ["Drop", "Keep"]);
  await assert.rejects(
    extract(await resourceFixture({ alias: true }), "1"),
    /still referenced/,
  );
  await assert.rejects(
    extract(await resourceFixture({ malformed: true }), "2"),
    /page 2.*ExtGState/,
  );
  await assert.rejects(
    extract(await oversizedDrawing(), "2"),
    /page 2.*64 MiB/,
  );
  const stamp = await PDFDocument.load(
    await extract(await stampFixture(), "1"),
  );
  const images = stamp.context
    .enumerateIndirectObjects()
    .map(([, o]) => o)
    .filter(
      (o) =>
        o instanceof PDFRawStream &&
        o.dict.lookup(key("Subtype")) === key("Image"),
    );
  assert.deepEqual(
    images.map((o) => decodePDFRawStream(o).decode()[0]),
    [11],
  );

  const missing = await labelsFixture([2, { S: "r", St: 3 }]);
  const extra = await labelsFixture([
    0,
    { S: "D" },
    2,
    { S: "r", St: 3 },
    3,
    { S: "i" },
    8,
    { S: "D" },
  ]);
  for (const input of [missing, extra]) {
    assert.deepEqual(
      await labels((await organize(input, 1, "move", "3")).bytes),
      ["D2", "r3", "D1"],
    );
    assert.deepEqual(await labels(await extract(input, "3,1")), ["r3", "D1"]);
    assert.deepEqual(await labels(await deletePage(input, 1)), ["D1", "r3"]);
  }
  const duplicate = await labelsFixture([0, { S: "D" }, 0, { S: "r" }]);
  await assert.rejects(extract(duplicate, "1"), /navigation/);
  console.log(
    "Shared resource cleanup, nested property lists, stamps and incomplete page labels passed",
  );
}
