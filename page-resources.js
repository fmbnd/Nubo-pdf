import {
  PDFArray,
  PDFDict,
  PDFName,
  PDFObjectParser,
  PDFOperatorNames,
  PDFRawStream,
  decodePDFRawStream,
} from "pdf-lib";

import { skipInlineImage } from "./inline-image.js";

const key = PDFName.of;
const categories = ["XObject", "Pattern", "Properties", "Shading", "ExtGState"];
const operators = new Set(Object.values(PDFOperatorNames));
const singleName = new Map([
  ["Do", "XObject"],
  ["sh", "Shading"],
  ["gs", "ExtGState"],
]);
const limit = 64 * 1024 * 1024;

class GraphicsError extends Error {}
function unsupported(
  reason = "The drawing instructions are incomplete or unsupported.",
) {
  throw new GraphicsError(reason);
}

function pageError(number, reason) {
  const where = number ? " on page " + number : "";
  throw Error(
    "Could not verify image and graphic usage" +
      where +
      ". " +
      reason +
      " No change was made.",
  );
}

// Read drawing instructions, never search strings, comments or binary data
// for names. The last operand of SCN/scn is a name only for pattern colors.
// BDC and DP can carry an inline dictionary instead of a named property list.
function* references(bytes, context, charge) {
  const parser = PDFObjectParser.forBytes(bytes, context);
  const input = parser.bytes;
  let first,
    last,
    count = 0;
  for (;;) {
    parser.skipWhitespaceAndComments();
    if (input.done()) break;
    const ch = String.fromCharCode(input.peek());
    if ("/([<".includes(ch) || /[0-9.+-]/.test(ch)) {
      last = "/([<".includes(ch)
        ? parser.parseObject()
        : parser.parseRawNumber();
      if (!count) first = last;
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
    if (op === "BI") {
      if (count) unsupported();
      try {
        skipInlineImage(parser, bytes, charge);
      } catch (error) {
        if (error instanceof GraphicsError) throw error;
        unsupported(
          "An inline image uses an unsupported filter or has an unclear boundary.",
        );
      }
      continue;
    }
    if (op === "ID" || op === "EI") unsupported();
    if (singleName.has(op)) {
      if (count !== 1 || !(last instanceof PDFName)) unsupported();
      yield [singleName.get(op), last];
    } else if (op === "SCN" || op === "scn") {
      if (last instanceof PDFName) yield ["Pattern", last];
      else if (typeof last !== "number") unsupported();
    } else if (op === "BDC" || op === "DP") {
      if (count !== 2 || !(first instanceof PDFName)) unsupported();
      if (last instanceof PDFName) yield ["Properties", last];
      else if (!(last instanceof PDFDict)) unsupported();
    }
    count = 0;
    first = last = undefined;
  }
  if (count) unsupported();
}

export function trimPageGraphics(pdf, pages, numbers) {
  const { context } = pdf;
  const retained = new Set();
  const candidates = new Map();
  const inspected = new Set();
  const active = new Set();
  const processed = new Set();
  let pageNumber,
    remaining = limit;

  function charge(size) {
    remaining -= size;
    if (remaining < 0)
      unsupported(
        "The selection exceeds the 64 MiB limit for decoded drawing instructions and inline images. Try fewer pages.",
      );
  }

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
        unsupported(
          "This drawing stream has an unsupported source or decoding options.",
        );
      const decoder = decodePDFRawStream(stream);
      for (;;) {
        const part = decoder.getBytes(16384);
        if (!part.length) break;
        charge(part.length);
        size += part.length;
        parts.push(part);
      }
    }
    if (parts.length === 1) return parts[0];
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
    if (retained.has(image)) return;
    retained.add(image);
    for (const name of ["Mask", "SMask"]) {
      const mask = image.dict.lookup(key(name));
      if (mask instanceof PDFRawStream) includeImage(mask);
    }
  }

  function includeDrawing(stream, caller) {
    if (
      !(stream instanceof PDFRawStream) ||
      active.has(stream) ||
      active.size >= 64
    )
      unsupported(
        "A nested drawing is missing, recursive or too deeply nested.",
      );
    if (processed.has(stream)) return;
    retained.add(stream);
    active.add(stream);
    if (stream.dict.has(key("Resources"))) {
      trim(stream.dict, stream);
      processed.add(stream);
    } else {
      // Older forms use the caller's names. Resolve them separately for
      // each page, even when multiple pages invoke the same form stream.
      scan(stream, caller);
    }
    active.delete(stream);
  }

  function includeState(state, scope) {
    if (!(state instanceof PDFDict)) unsupported();
    retained.add(state);
    const mask = state.lookup(key("SMask"));
    if (mask instanceof PDFDict) includeDrawing(mask.lookup(key("G")), scope);
  }

  function includeResource(type, object, scope) {
    if (!(object instanceof PDFRawStream || object instanceof PDFDict))
      unsupported("A named " + type + " resource could not be resolved.");
    if (type === "XObject") {
      if (!(object instanceof PDFRawStream)) unsupported();
      const subtype = object.dict.lookup(key("Subtype"));
      if (subtype === key("Image")) return includeImage(object);
      if (subtype !== key("Form")) unsupported();
      includeDrawing(object, scope);
    } else if (type === "Pattern") {
      const spec = object instanceof PDFRawStream ? object.dict : object;
      const kind = spec.lookup(key("PatternType"))?.asNumber?.();
      if (kind === 1) includeDrawing(object, scope);
      else if (kind === 2) {
        const shading = spec.lookup(key("Shading"));
        if (!shading) unsupported();
        retained.add(shading);
        if (spec.has(key("ExtGState")))
          includeState(spec.lookup(key("ExtGState")), scope);
      } else unsupported("This pattern type is unsupported.");
    } else if (type === "ExtGState") includeState(object, scope);
    retained.add(object);
  }

  function scan(contents, scope) {
    if (!contents) return;
    for (const [type, name] of references(
      drawingBytes(contents),
      context,
      charge,
    )) {
      const table = scope.get(type);
      if (!table?.source.has(name))
        unsupported("A named " + type + " resource is missing.");
      const { source, selected } = table;
      const object = source.lookup(name);
      if (active.has(object)) unsupported("A drawing refers back to itself.");
      if (selected.has(name)) continue;
      selected.set(name, source.get(name));
      includeResource(type, object, scope);
    }
  }

  function trim(owner, contents, annots) {
    const resources = owner.lookup(key("Resources"), PDFDict);
    const scope = new Map();
    for (const type of categories) {
      const source = resources.lookupMaybe(key(type), PDFDict);
      if (!source || !source.keys().length) continue;
      scope.set(type, { source, selected: context.obj({}) });
      if (!inspected.has(source)) {
        inspected.add(source);
        for (const name of source.keys()) {
          const value = source.lookup(name);
          if (value instanceof PDFRawStream || value instanceof PDFDict)
            candidates.set(value, pageNumber);
        }
      }
    }
    if (scope.size) scan(contents, scope);
    // Stamp and widget appearances can have their own image and pattern
    // tables. Process normal, rollover and pressed states independently.
    for (const ref of annots?.asArray() ?? []) {
      const ap = context.lookup(ref)?.lookup(key("AP"));
      if (!(ap instanceof PDFDict)) continue;
      for (const value of ap.values()) {
        const state = context.lookup(value);
        if (state instanceof PDFDict) {
          for (const child of state.values())
            includeDrawing(context.lookup(child), scope);
        } else includeDrawing(state, scope);
      }
    }
    if (!scope.size) return;
    // Do not change the shared original while other pages still need it.
    const copy = resources.clone();
    for (const [type, { selected }] of scope) {
      if (selected.keys().length) copy.set(key(type), selected);
      else copy.delete(key(type));
    }
    owner.set(key("Resources"), copy);
  }

  for (const { node, ref } of pages) {
    pageNumber = numbers.get(ref);
    try {
      trim(node, node.Contents(), node.Annots());
      const thumb = node.lookup(key("Thumb"));
      if (thumb instanceof PDFRawStream) includeImage(thumb);
    } catch (error) {
      pageError(
        pageNumber,
        error instanceof GraphicsError
          ? error.message
          : "A drawing stream or resource table could not be decoded.",
      );
    }
  }

  // A second path can keep a discarded resource alive, e.g. through a
  // catalog dictionary. Reject such aliases during the final graph walk.
  return (object) => {
    if (retained.has(object)) return;
    if (
      candidates.has(object) ||
      (object instanceof PDFRawStream &&
        object.dict.lookup(key("Subtype")) === key("Image"))
    )
      pageError(
        candidates.get(object),
        "An unverified resource is still referenced elsewhere.",
      );
  };
}
