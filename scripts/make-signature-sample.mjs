/** Create a one-page test request with two interactive certificate fields. */
import { readFile, writeFile } from "node:fs/promises";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { makeRequest } from "../signature-fields.js";

const pdf = await PDFDocument.create();
pdf.setTitle("Nubo PDF | Two-signature test");
pdf.setAuthor("Nubo PDF");
const page = pdf.addPage([612, 792]);
const regular = await pdf.embedFont(StandardFonts.Helvetica);
const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
const navy = rgb(0.07, 0.14, 0.25),
  blue = rgb(0.14, 0.34, 0.9),
  grey = rgb(0.28, 0.36, 0.47);
function text(s, y, size = 12, font = regular, color = navy, x = 54) {
  if (x + font.widthOfTextAtSize(s, size) > 559)
    throw Error("Line exceeds print area");
  page.drawText(s, { x, y, size, font, color });
}
function line(y) {
  page.drawLine({
    start: { x: 54, y },
    end: { x: 558, y },
    thickness: 0.8,
    color: rgb(0.82, 0.87, 0.94),
  });
}
const logo = await readFile(
  new URL("../public/brand/nubo.svg", import.meta.url),
  "utf8",
);
for (const [, path, c] of logo.matchAll(
  /path d="([^"]*)" fill="#([A-Z0-9]+)"/g,
)) {
  page.drawSvgPath(path, {
    x: 52,
    y: 750,
    scale: 0.66,
    color: rgb(...c.match(/../g).map((a) => parseInt(a, 16) / 255)),
  });
}
text("Nubo PDF", 729, 17, bold, navy, 92);
text("TEST DOCUMENT", 731, 10, bold, blue, 467);
line(700);
text("Two signatures, one file", 640, 31, bold);
text(
  "A local check for two people using fictional certificates",
  610,
  16,
  regular,
  grey,
);
page.drawRectangle({
  x: 54,
  y: 510,
  width: 504,
  height: 66,
  color: rgb(0.94, 0.96, 1),
});
text("Use disposable test certificates only.", 550, 13, bold, navy, 71);
text(
  "This sample is for testing. It contains no agreement or personal information.",
  529,
  12,
  regular,
  navy,
  71,
);
text("How to test", 468, 17, bold);
for (const [i, a, b] of [
  [
    1,
    "Open this request in the Nubo signature preview.",
    "Review the entire page and select “Sign with certificate”.",
  ],
  [
    2,
    "Choose Reviewer. Check the certificate details and confirm your intent.",
    "Download the signed copy. Give that copy to the second tester.",
  ],
  [
    3,
    "Reopen the signed copy in Nubo. Choose Witness and sign again.",
    "Check both revisions in an independent reader. Keep the two downloads.",
  ],
]) {
  const y = 431 - (i - 1) * 58;
  text("0" + i, y, 12, bold, blue);
  text(a, y, 12, regular, navy, 85);
  text(b, y - 18, 12, regular, grey, 85);
}
line(268);
text("Signature fields", 232, 17, bold);
text(
  "Both fields are marked as required. A blank field means a signature is still needed.",
  208,
  12,
  regular,
  grey,
);
text(
  "A visible name alone cannot establish identity. Check the certificate and the signed",
  102,
  11,
  regular,
  grey,
);
text(
  "revision in the signature panel of an independent reader.",
  86,
  11,
  regular,
  grey,
);
line(65);
text("Nubo PDF   /   Fictional sample", 42, 10, bold, grey);
text("1   /   1", 42, 10, regular, grey, 526);
const request = await makeRequest(await pdf.save(), [
  { page: 1, x: 0.28, y: 0.802, label: "Reviewer" },
  { page: 1, x: 0.72, y: 0.802, label: "Witness" },
]);
await writeFile(process.argv[2] ?? "Nubo-signatures.pdf", request);
