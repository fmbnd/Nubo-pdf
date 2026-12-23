/** Generate a printable, non-confidential interoperability sample with Nubo. */
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { annotate, listAnnotations } from "../annotations.js";

const { version } = JSON.parse(
  await readFile(new URL("../package.json", import.meta.url)),
);
const path = process.argv[2] ?? "Nubo-annotations.pdf";
const pdf = await PDFDocument.create();
pdf.setTitle("Nubo PDF | Annotation check");
pdf.setAuthor("Nubo PDF");
const page = pdf.addPage([595, 842]);
const regular = await pdf.embedFont(StandardFonts.Helvetica);
const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
const ink = rgb(0.063, 0.102, 0.192),
  blue = rgb(0.133, 0.31, 0.925);
const slate = rgb(0.314, 0.365, 0.451),
  line = rgb(0.8, 0.84, 0.9);
function text(value, x, y, size, font = regular, color = ink) {
  assert(
    x + font.widthOfTextAtSize(value, size) <= 548,
    "Line exceeds print area",
  );
  page.drawText(value, { x, y, size, font, color });
}
function rule(y) {
  page.drawLine({
    start: { x: 48, y },
    end: { x: 547, y },
    color: line,
    thickness: 0.7,
  });
}
const symbol = await readFile(
  new URL("../public/brand/nubo.svg", import.meta.url),
  "utf8",
);
for (const [, d, hex] of symbol.matchAll(
  /<path d="([^"]+)" fill="#(\w{6})"/g,
)) {
  const [r, g, b] = hex.match(/../g).map((v) => Number.parseInt(v, 16) / 255);
  page.drawSvgPath(d, { x: 46, y: 805, scale: 0.76, color: rgb(r, g, b) });
}
text("Nubo PDF", 91, 780, 19, bold);
text("READER CHECK", 456, 783, 10, bold, blue);
rule(748);
text("Annotation check", 48, 684, 36, bold);
text(
  "Open a fresh copy in each reader. Use the same printer settings for both.",
  48,
  649,
  14,
  regular,
  slate,
);
text("01    HIGHLIGHT", 48, 586, 11, bold, blue);
const phrase = "The library opens on Monday.";
text(phrase, 48, 543, 21, bold);
text(
  "Look for a yellow highlight over the full sentence. Open its comment.",
  48,
  510,
  13,
  regular,
  slate,
);
rule(476);
text("02    EDITABLE NOTE", 48, 436, 11, bold, blue);
text(
  "Change the time to 10 am. Save a new copy and reopen it in Nubo.",
  48,
  358,
  13,
  regular,
  slate,
);
rule(324);
text("03    PRINT AND COMPARE", 48, 284, 11, bold, blue);
text(
  "Choose a print setting that includes markups. Check the result on paper.",
  48,
  253,
  13,
  regular,
  slate,
);
const checks = [
  "The entire sentence is highlighted and the letters are readable.",
  "The blue note shows the edited time and the accent in café.",
  "The note and highlight stay in place without hiding nearby text.",
];
for (const [index, check] of checks.entries()) {
  const y = 214 - index * 30;
  page.drawRectangle({
    x: 49,
    y: y - 1,
    width: 11,
    height: 11,
    borderColor: slate,
    borderWidth: 1,
  });
  text(check, 73, y, 13);
}
rule(100);
text("Nubo PDF   /   " + version, 48, 69, 10, bold, slate);
text("Fictional sample    /    1 of 1", 418, 69, 10, regular, slate);
let bytes = await annotate(await pdf.save(), {
  kind: "highlight",
  marks: [
    {
      index: 0,
      x: 47,
      y: 539,
      // The PDF Tj operator draws unkerned advances.
      width: Array.from(phrase).reduce(
        (w, c) => w + bold.widthOfTextAtSize(c, 21),
        2,
      ),
      height: 22,
    },
  ],
});
const [highlight] = await listAnnotations(bytes);
bytes = await annotate(bytes, {
  kind: "edit",
  id: highlight.id,
  text: "Confirm the opening day.",
});
bytes = await annotate(bytes, {
  kind: "note",
  text: "Meet at the café at 9 am.",
  point: { index: 0, x: 48, y: 407 },
});
assert.deepEqual(
  (await listAnnotations(bytes)).map((item) => item.kind),
  ["Highlight", "Note"],
);
await writeFile(path, bytes, { flag: "wx" });
console.log("Created", path);
