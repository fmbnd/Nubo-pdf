import {
  PDFArray,
  PDFDict,
  PDFName,
  PDFObjectParser,
  PDFOperatorNames,
  PDFRawStream,
  decodePDFRawStream,
} from "pdf-lib";

const key = PDFName.of;
const operators = new Set(Object.values(PDFOperatorNames));
for (const inline of ["BI", "ID", "EI"]) operators.delete(inline);
const unsupported = () => {
  throw Error(
    "Could not verify image and graphic usage. Try a PDF with simpler graphics. No change was made.",
  );
};

// Read drawing instructions, never search binary data or text for "/Name Do".
// pdf-lib handles escaped names, strings, arrays, dictionaries and comments.
// Inline images need their own filter-aware parser to delimit the binary data.
function drawnNames(bytes, context) {
  const parser = PDFObjectParser.forBytes(bytes, context);
  const input = parser.bytes;
  const names = new Set();
  let operand,
    count = 0;
  for (;;) {
    parser.skipWhitespaceAndComments();
    if (input.done()) break;
    const ch = String.fromCharCode(input.peek());
    if ("/([<".includes(ch)) {
      operand = parser.parseObject();
      count++;
      continue;
    }
    if (/[0-9.+-]/.test(ch)) {
      parser.parseRawNumber();
      count++;
      continue;
    }
    let op = "";
    while (
      !input.done() &&
      /[A-Za-z*'"]/.test(String.fromCharCode(input.peek()))
    ) {
      op += String.fromCharCode(input.next());
      if (op.length > 16) unsupported();
    }
    if (!operators.has(op)) unsupported();
    if (op === "Do") {
      if (count !== 1 || !(operand instanceof PDFName)) unsupported();
      names.add(operand);
    }
    count = 0;
    operand = undefined;
  }
  if (count) unsupported();
  return names;
}

export function trimPageGraphics(pdf, pages) {
  const { context } = pdf;
  const images = new Set();
  const active = new Set();
  const processed = new Set();
  let remaining = 64 * 1024 * 1024;

  function drawingBytes(contents) {
    const parts = [];
    let size = 0;
    const streams =
      contents instanceof PDFArray ? contents.asArray() : [contents];
    for (const item of streams) {
      const stream = context.lookup(item);
      if (
        !(stream instanceof PDFRawStream) ||
        stream.dict.has(key("F")) ||
        stream.dict.has(key("DecodeParms"))
      )
        unsupported();
      const decoder = decodePDFRawStream(stream);
      for (;;) {
        const part = decoder.getBytes(16384);
        if (!part.length) break;
        remaining -= part.length;
        if (remaining < 0) unsupported();
        size += part.length;
        parts.push(part);
      }
    }
    // A page's Contents array is a single sequence of instructions.
    const result = new Uint8Array(size);
    let offset = 0;
    for (const part of parts) {
      result.set(part, offset);
      offset += part.length;
    }
    return result;
  }

  function includeImage(image) {
    if (images.has(image)) return;
    images.add(image);
    for (const name of ["Mask", "SMask"]) {
      const mask = image.dict.lookup(key(name));
      if (mask instanceof PDFRawStream) includeImage(mask);
    }
  }

  function scan(contents, source, selected) {
    if (!contents) return;
    for (const name of drawnNames(drawingBytes(contents), context)) {
      const object = source.lookup(name);
      if (!(object instanceof PDFRawStream) || active.has(object))
        unsupported();
      if (selected.has(name)) continue;
      selected.set(name, source.get(name));
      const kind = object.dict.lookup(key("Subtype"));
      if (kind === key("Image")) includeImage(object);
      else if (kind === key("Form")) {
        if (active.size >= 64) unsupported();
        active.add(object);
        if (object.dict.has(key("Resources"))) {
          if (!processed.has(object)) trim(object.dict, object);
          processed.add(object);
        } else {
          // Older forms use the caller's resource names, sometimes on
          // several pages where the same name means different images.
          scan(object, source, selected);
        }
        active.delete(object);
      } else unsupported();
    }
  }

  function trim(owner, contents) {
    const resources = owner.lookup(key("Resources"), PDFDict);
    const source = resources.lookupMaybe(key("XObject"), PDFDict);
    if (!source) return;
    const selected = context.obj({});
    scan(contents, source, selected);
    // Sharing the original resource dictionary is common in LibreOffice.
    // Never delete from it while another page or form still needs it.
    const copy = resources.clone();
    if (selected.keys().length) copy.set(key("XObject"), selected);
    else copy.delete(key("XObject"));
    owner.set(key("Resources"), copy);
  }

  try {
    for (const { node } of pages) {
      trim(node, node.Contents());
      const thumb = node.lookup(key("Thumb"));
      if (thumb instanceof PDFRawStream) includeImage(thumb);
    }
  } catch {
    unsupported();
  }

  // An image reachable only through a different path (for example a
  // pattern or an annotation appearance) requires further analysis.
  return (object) => {
    if (
      object instanceof PDFRawStream &&
      object.dict.lookup(key("Subtype")) === key("Image") &&
      !images.has(object)
    )
      unsupported();
  };
}
