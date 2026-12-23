import {
  degrees,
  drawLinesOfText,
  PDFHexString,
  PDFName,
  PDFString,
  rgb,
  StandardFonts,
  rectangle,
  fill,
  setFillingColor,
} from "pdf-lib";

const size = 16;
const leading = 20;
const margin = 6;
const padding = 3;
const noRoom = "This note does not fit on the page. Try a shorter note.";

// Work in the visible, rotated crop box. Convert back to PDF coordinates
// for the annotation rectangle and its appearance stream, including when
// editing a note on a page that has since been rotated.
function frame(page, angle) {
  const crop = page.getCropBox();
  const media = page.getMediaBox();
  const l = Math.max(crop.x, media.x);
  const b = Math.max(crop.y, media.y);
  const r = Math.min(crop.x + crop.width, media.x + media.width);
  const t = Math.min(crop.y + crop.height, media.y + media.height);
  if (r <= l || t <= b) throw Error(noRoom);
  const transforms = {
    0: (x, y) => [l + x, t - y],
    90: (x, y) => [l + y, b + x],
    180: (x, y) => [r - x, b + y],
    270: (x, y) => [r - y, t - x],
  };
  const toPDF = transforms[angle];
  if (!toPDF) throw Error("This page rotation is unsupported.");
  const [ox, oy] = toPDF(0, 0);
  const [xx, xy] = toPDF(1, 0);
  const [yx, yy] = toPDF(0, 1);
  return {
    width: angle % 180 ? t - b : r - l,
    height: angle % 180 ? r - l : t - b,
    toPDF,
    fromPDF: (x, y) => [
      (x - ox) * (xx - ox) + (y - oy) * (xy - oy),
      (x - ox) * (yx - ox) + (y - oy) * (yy - oy),
    ],
  };
}

function wrap(text, measure, limit) {
  const lines = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    const candidate = line ? line + " " + word : word;
    if (measure(candidate) <= limit) {
      line = candidate;
      continue;
    }
    if (line) lines.push(line);
    line = "";
    for (const character of word) {
      if (measure(character) > limit) throw Error(noRoom);
      if (measure(line + character) > limit) {
        lines.push(line);
        line = "";
      }
      line += character;
    }
  }
  lines.push(line);
  return lines;
}

export async function noteAppearance(page, text, point, previous) {
  const { doc } = page;
  const rotation =
    previous?.lookup(PDFName.of("Rotate"))?.asNumber() ??
    page.getRotation().angle;
  const angle = ((rotation % 360) + 360) % 360;
  const { width, height, toPDF, fromPDF } = frame(page, angle);
  const old = previous?.lookup(PDFName.of("Rect"))?.asRectangle();
  const [px, py] = old ? fromPDF(old.x, old.y) : fromPDF(point.x, point.y);
  const [qx, qy] = old
    ? fromPDF(old.x + old.width, old.y + old.height)
    : [px, py];
  const font = await doc.embedFont(StandardFonts.Helvetica);
  // The Tj operator draws individual advances without kerning.
  const advances = new Map();
  const measure = (value) => {
    let length = 0;
    for (const character of value) {
      if (!advances.has(character))
        advances.set(character, font.widthOfTextAtSize(character, size));
      length += advances.get(character);
    }
    return length;
  };
  const lines = wrap(text, measure, width - 2 * (margin + padding));
  const w = Math.max(...lines.map(measure)) + 2 * padding;
  const h = leading * lines.length + 2 * padding;
  if (height < h + 2 * margin) throw Error(noRoom);
  const x = Math.max(margin, Math.min(px, qx, width - margin - w));
  const y = Math.max(margin, Math.min(py, qy, height - margin - h));
  const [a, b] = toPDF(x, y);
  const [c, d] = toPDF(x + w, y + h);
  const left = Math.min(a, c),
    bottom = Math.min(b, d);
  const [tx, ty] = toPDF(x + padding, y + padding + size);
  const operators = drawLinesOfText(
    lines.map((line) => font.encodeText(line)),
    {
      color: rgb(0.06, 0.18, 0.45),
      font: PDFName.of("Helv"),
      size,
      lineHeight: leading,
      rotate: degrees(angle),
      xSkew: degrees(0),
      ySkew: degrees(0),
      x: tx - left,
      y: ty - bottom,
    },
  );
  const background = [0.93, 0.96, 1];
  const appearance = doc.context.formXObject(
    [
      setFillingColor(rgb(...background)),
      rectangle(0, 0, Math.abs(a - c), Math.abs(b - d)),
      fill(),
      ...operators,
    ],
    {
      BBox: [0, 0, Math.abs(a - c), Math.abs(b - d)],
      Resources: { Font: { Helv: font.ref } },
    },
  );
  return {
    Subtype: "FreeText",
    Rect: [left, bottom, Math.max(a, c), Math.max(b, d)],
    Contents: PDFHexString.fromText(text),
    Rotate: angle,
    DA: PDFString.of("/Helv 16 Tf 0.06 0.18 0.45 rg"),
    C: background,
    Border: [0, 0, 0],
    AP: { N: doc.context.register(appearance) },
  };
}
