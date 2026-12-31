// Restrict external incremental updates to the structures observed with
// pyHanko PAdES. Never allow a producer string to stand in for a signature.
import {
  PDFArray,
  PDFDict,
  PDFHexString,
  PDFName,
  PDFNumber,
  PDFRef,
  PDFStream,
  PDFString,
} from "pdf-lib";

const key = PDFName.of;
const string = (v) => v instanceof PDFString || v instanceof PDFHexString;
const dictionary = (v) => v instanceof PDFDict && !(v instanceof PDFStream);
const sameText = (a, b) =>
  string(a) && string(b) && a.decodeText() === b.decodeText();

function sameExcept(a, b, exceptions, textKeys = []) {
  if (!dictionary(a) || !dictionary(b)) return false;
  for (const k of new Set([...a.keys(), ...b.keys()])) {
    if (exceptions.includes(k.decodeText())) continue;
    const left = a.get(k),
      right = b.get(k);
    if (!left || !right) return false;
    if (left.toString() === right.toString()) continue;
    if (!textKeys.includes(k.decodeText()) || !sameText(left, right))
      return false;
  }
  return true;
}

export function widgetUpdate(a, b) {
  // The field reader independently checks flags, page and required status.
  return sameExcept(a, b, ["AP", "V", "F"], ["T", "TU"]);
}

export function extensionUpdate(a, b) {
  if (!sameExcept(a, b, ["Extensions"], ["Lang"]) || a.has(key("Extensions")))
    return false;
  const extensions = b.get(key("Extensions"));
  if (!dictionary(extensions) || extensions.keys().length !== 1) return false;
  const esic = extensions.get(key("ESIC"));
  return (
    dictionary(esic) &&
    esic.keys().length === 3 &&
    esic.get(key("Type")) === key("DeveloperExtensions") &&
    esic.get(key("BaseVersion")) === key("1.7") &&
    esic.get(key("ExtensionLevel"))?.asNumber?.() === 1
  );
}

export function producerUpdate(a, b) {
  if (
    !sameExcept(
      a,
      b,
      ["Producer", "ModDate"],
      ["Title", "Author", "Subject", "Keywords", "Creator", "CreationDate"],
    )
  )
    return false;
  const before = a.get(key("Producer")),
    after = b.get(key("Producer")),
    date = b.get(key("ModDate"));
  if (
    !string(date) ||
    !/^D:\d{14}(?:Z|[+-]\d{2}'\d{2}'?)$/.test(date.decodeText()) ||
    !string(after) ||
    (before && !string(before))
  )
    return false;
  const original = before?.decodeText() || "";
  const updated = after.decodeText();
  const prefix = original ? original + "; " : "";
  return (
    updated === original ||
    (updated.startsWith(prefix) &&
      /^pyHanko \d+\.\d+\.\d+$/.test(updated.slice(prefix.length)))
  );
}

export function appearanceFont(context, appearance) {
  // The default pyHanko stamp uses a built-in Courier font and a new
  // metrics-only descriptor. No arbitrary font files or extra references.
  const stream = context.lookup(appearance);
  if (!(stream instanceof PDFStream)) return;
  const resource = stream.dict.get(key("Resources"));
  const fonts = resource?.get?.(key("Font"));
  const face = fonts?.get?.(key("F1"));
  if (
    !dictionary(face) ||
    face.get(key("BaseFont")) !== key("Courier") ||
    face.get(key("Subtype")) !== key("Type1")
  )
    return;
  const ref = face.get(key("FontDescriptor"));
  if (!(ref instanceof PDFRef)) return;
  const font = context.lookup(ref);
  if (
    !dictionary(font) ||
    font.get(key("Type")) !== key("FontDescriptor") ||
    font.get(key("FontName")) !== key("Courier")
  )
    return;
  const metrics = [
    "Flags",
    "Ascent",
    "Descent",
    "CapHeight",
    "ItalicAngle",
    "StemV",
    "MissingWidth",
    "AvgWidth",
    "MaxWidth",
  ];
  for (const k of font.keys()) {
    if (k === key("Type") || k === key("FontName")) continue;
    const value = font.get(k);
    if (
      k === key("FontBBox") &&
      value instanceof PDFArray &&
      value.size() === 4 &&
      value.asArray().every((n) => n instanceof PDFNumber)
    )
      continue;
    if (!(metrics.includes(k.decodeText()) && value instanceof PDFNumber))
      return;
  }
  return ref;
}
