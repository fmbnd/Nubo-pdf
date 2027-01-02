import { PDFDocument, PDFName } from "pdf-lib";
import { walk } from "./document-session.js";
import { preserveStreamLengths } from "./stream-lengths.js";

const key = PDFName.of;
const comments = new Set([
  "Text",
  "FreeText",
  "Highlight",
  "Underline",
  "Squiggly",
  "StrikeOut",
  "Stamp",
  "Ink",
  "Line",
  "Square",
  "Circle",
  "Polygon",
  "PolyLine",
  "Caret",
  "Popup",
  "Redact",
]);

// Collect presence flags only. Include parsed orphan dictionaries as they
// can still be read from the file even when a viewer does not display them.
export async function reviewCopy(bytes) {
  const pdf = await PDFDocument.load(bytes, {
    updateMetadata: false,
    throwOnInvalidObject: true,
  });
  await preserveStreamLengths(pdf.context, bytes);
  const found = {
    properties: !!pdf.context.trailerInfo.Info,
    comments: false,
    files: false,
    forms: false,
    signatures: pdf.catalog.has(key("Perms")),
    hidden: false,
    actions: false,
  };
  const roots = pdf.context
    .enumerateIndirectObjects()
    .map(([, value]) => value);
  walk(pdf.context, roots, (dict) => {
    const has = (name) => dict.has(key(name));
    const name = (field) => {
      const value = dict.lookup(key(field));
      return value instanceof PDFName ? value.decodeText() : "";
    };
    const type = name("Type"),
      subtype = name("Subtype"),
      field = name("FT");
    if (has("Metadata") || type === "Metadata") found.properties = true;
    if (comments.has(subtype) || has("IRT")) found.comments = true;
    if (
      type === "EmbeddedFile" ||
      subtype === "FileAttachment" ||
      has("EF") ||
      has("EmbeddedFiles") ||
      has("AF")
    )
      found.files = true;
    if (["Tx", "Ch", "Btn"].includes(field) || has("XFA")) found.forms = true;
    if (
      field === "Sig" ||
      type === "Sig" ||
      type === "DocTimeStamp" ||
      has("ByteRange") ||
      has("SigFlags")
    )
      found.signatures = true;
    if (
      has("OCProperties") ||
      has("OC") ||
      type === "OCG" ||
      (has("Rect") && dict.lookup(key("F"))?.asNumber?.() & 35)
    )
      found.hidden = true;
    if (
      subtype === "Link" ||
      type === "Action" ||
      has("AA") ||
      has("JS") ||
      has("OpenAction") ||
      has("JavaScript") ||
      has("URI") ||
      ["Launch", "SubmitForm", "ImportData", "GoToR", "JavaScript"].includes(
        name("S"),
      )
    )
      found.actions = true;
    return false;
  });
  return found;
}
