import {
  PDFArray,
  PDFDict,
  PDFName,
  PDFNumber,
  PDFHexString,
  StandardFonts,
} from "pdf-lib";
import { loadEditable, loadRequest } from "./document-session.js";

const key = PDFName.of;
export const maxFields = 12;

// Coordinates are fractions of the visible, rotated page, measured from its top left.
export function fieldBox({ x, y }, width, height) {
  const w = 0.38,
    h = Math.min(0.25, ((w * width) / height) * 0.23);
  return {
    left: Math.min(1 - w, Math.max(0, x - w / 2)),
    top: Math.min(1 - h, Math.max(0, y - h / 2)),
    w,
    h,
  };
}

function geometry(page, field) {
  const crop = page.getCropBox(),
    media = page.getMediaBox();
  const x = Math.max(crop.x, media.x),
    y = Math.max(crop.y, media.y);
  const W = Math.min(crop.x + crop.width, media.x + media.width) - x;
  const H = Math.min(crop.y + crop.height, media.y + media.height) - y;
  const turn = (((page.getRotation().angle % 360) + 360) % 360) / 90;
  if (!Number.isInteger(turn) || !(W > 0 && H > 0))
    throw Error("Unsupported page geometry.");
  const width = turn % 2 ? H : W,
    height = turn % 2 ? W : H;
  const { left, top, w, h } = fieldBox(field, width, height);
  const a = left * width,
    b = top * height,
    u = w * width,
    v = h * height;
  const [dx, dy] = [
    [a, H - b - v],
    [b, a],
    [W - a - u, b],
    [W - b - v, H - a - u],
  ][turn];
  const rect = [
    x + dx,
    y + dy,
    x + dx + (turn % 2 ? v : u),
    y + dy + (turn % 2 ? u : v),
  ];
  const matrix = [
    [1, 0, 0, 1, 0, 0],
    [0, 1, -1, 0, v, 0],
    [-1, 0, 0, -1, u, v],
    [0, -1, 1, 0, 0, u],
  ][turn];
  return { rect, matrix, u, v };
}

function overlaps(a, b) {
  return a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
}

function checkAnnotations(sheet, rect) {
  const ctx = sheet.doc.context;
  const annotations = sheet.node.Annots()?.asArray() || [];
  for (const annotation of annotations) {
    const area = ctx.lookup(annotation, PDFDict).lookup(key("Rect"), PDFArray);
    if (area.size() !== 4) throw Error("Cannot verify annotation positions.");
    const box = area.asArray().map((n) => ctx.lookup(n, PDFNumber).asNumber());
    if (overlaps(rect, box))
      throw Error(
        "Choose a position away from other fields, links and annotations.",
      );
  }
}

// Run the same annotation bounds check before committing each placement.
export function checkPlacement(pdf, fields, field) {
  const page = pdf.getPage(field.page - 1);
  const { rect } = geometry(page, field);
  checkAnnotations(page, rect);
  if (
    fields.some(
      (other) =>
        other.page === field.page && overlaps(rect, geometry(page, other).rect),
    )
  )
    throw Error("Move this field away from the other signature fields.");
  return rect;
}

// Text item bounds are approximate. Scanned text and outlined glyphs may
// be absent entirely. Both rectangles are in the page's PDF coordinates.
export async function textWarning(doc, number, rect) {
  try {
    const page = await doc.getPage(number);
    const { items, styles } = await page.getTextContent();
    for (const item of items) {
      if (!item.str?.trim()) continue;
      const [a, b, c, d, x, y] = item.transform;
      const style = styles[item.fontName];
      const length = Math.hypot(a, b);
      if (!length) continue;
      const endX = style?.vertical ? 0 : (item.width * a) / length;
      const endY = style?.vertical ? -item.height : (item.width * b) / length;
      const ascent = style?.ascent ?? 1,
        descent = style?.descent ?? -0.25;
      const xs = [x + c * descent, x + c * ascent],
        ys = [y + d * descent, y + d * ascent];
      const padding = style?.vertical ? item.width : 0;
      const bounds = [
        Math.min(...xs) + Math.min(0, endX) - padding,
        Math.min(...ys) + Math.min(0, endY),
        Math.max(...xs) + Math.max(0, endX) + padding,
        Math.max(...ys) + Math.max(0, endY),
      ];
      if (overlaps(rect, bounds))
        return "A signature field may cover text on page " + number + ".";
    }
    if (!items.some((item) => item.str?.trim()))
      return "Text placement could not be checked on page " + number + ".";
  } catch {
    return "Text placement could not be checked on page " + number + ".";
  }
  return "";
}

export async function makeRequest(bytes, fields) {
  if (!fields.length || fields.length > maxFields)
    throw Error("Choose 1 to 12 signers.");
  const pdf = await loadEditable(bytes);
  const ctx = pdf.context;
  const form = pdf.catalog.getOrCreateAcroForm().dict;
  if (
    form.has(key("XFA")) ||
    form.lookup(key("NeedAppearances"))?.asBoolean?.()
  )
    throw Error("Use a PDF without XFA or generated form appearances.");
  // A missing field list can be repaired only if no widget would be left orphaned.
  if (!form.has(key("Fields"))) {
    for (const page of pdf.getPages()) {
      if (
        page.node
          .Annots()
          ?.asArray()
          .some(
            (ref) =>
              ctx.lookup(ref, PDFDict).lookup(key("Subtype")) === key("Widget"),
          )
      )
        throw Error("Cannot verify an incomplete form with existing widgets.");
    }
    form.set(key("Fields"), ctx.obj([]));
  }
  const list = form.lookup(key("Fields"), PDFArray);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const labels = new Set();
  for (const [i, field] of fields.entries()) {
    const { x, y, page } = field;
    const label = field.label.trim().normalize("NFC");
    if (
      !label ||
      label.length > 36 ||
      /[\u0000-\u001f\u007f-\u009f]/.test(label) ||
      labels.has(label.toLowerCase())
    )
      throw Error("Give each signer a different short name or role.");
    labels.add(label.toLowerCase());
    if (
      ![x, y].every((n) => Number.isFinite(n) && n >= 0 && n <= 1) ||
      !Number.isInteger(page) ||
      page < 1 ||
      page > pdf.getPageCount()
    )
      throw Error("Choose a position on a valid page.");
    const sheet = pdf.getPage(page - 1);
    const { rect, matrix, u, v } = geometry(sheet, field);
    checkAnnotations(sheet, rect);
    const name = "NuboSign_" + (i + 1);
    const size = Math.min(
      v * 0.34,
      (u - v * 0.48) / font.widthOfTextAtSize(label, 1),
      14,
    );
    if (size < 6) throw Error("Shorten the signer label or use a larger page.");
    const text = (s, y, pt) =>
      "BT /F1 " +
      pt.toFixed(3) +
      " Tf " +
      (v * 0.22).toFixed(3) +
      " " +
      y.toFixed(3) +
      " Td " +
      font.encodeText(s).toString() +
      " Tj ET";
    // Neutral wording stays true before and after signing. The signature
    // panel of an independent reader is the source of certificate details.
    const appearance = ctx.flateStream(
      [
        "q 0.94 0.97 1 rg 0.13 0.32 0.74 RG 1 w",
        "0.5 0.5 " + (u - 1).toFixed(3) + " " + (v - 1).toFixed(3) + " re B",
        "0.09 0.18 0.35 rg",
        text(label, v * 0.49, size),
        text("Certificate signature", v * 0.15, Math.min(v * 0.22, 10)),
        "Q",
      ].join("\n"),
      {
        Type: "XObject",
        Subtype: "Form",
        BBox: [0, 0, u, v],
        Matrix: matrix,
        Resources: { Font: { F1: font.ref } },
      },
    );
    const widget = ctx.register(
      ctx.obj({
        Type: "Annot",
        Subtype: "Widget",
        FT: "Sig",
        F: 4,
        Ff: 2,
        T: PDFHexString.fromText(name),
        TU: PDFHexString.fromText(label),
        Rect: rect,
        P: sheet.ref,
        AP: { N: ctx.register(appearance) },
      }),
    );
    list.push(widget);
    sheet.node.addAnnot(widget);
  }
  // SignaturesExist | AppendOnly. Incremental co-signers must not change this later.
  form.set(key("SigFlags"), PDFNumber.of(3));
  const result = await pdf.save({
    updateFieldAppearances: false,
    useObjectStreams: false,
  });
  const checked = await loadRequest(result);
  if (
    checked.fields.length !== fields.length ||
    checked.fields.some(
      (f, i) =>
        f.page !== fields[i].page ||
        f.label !== fields[i].label.trim().normalize("NFC"),
    )
  )
    throw Error("Could not verify every required signature field.");
  return result;
}
