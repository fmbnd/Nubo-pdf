import {
  fill,
  PDFDict,
  PDFHexString,
  PDFName,
  PDFRef,
  PDFString,
  rectangle,
  rgb,
  setFillingColor,
  setGraphicsState,
} from "pdf-lib";
import { loadEditable, walk } from "./document-session.js";
import { noteAppearance } from "./notes.js";

const key = PDFName.of;
const prefix = "Nubo-";
const unsupported =
  "This annotation cannot be changed safely. Open the original and try again.";

function cleanText(value) {
  const text = value.normalize("NFC").trim();
  if (!text || text.length > 2048)
    throw Error("Use 1 to 2,048 characters per note.");
  return text;
}

// Keep the page contents untouched. A self-contained appearance stream lets
// readers display the annotation even without an annotation editor.
function insert(page, fields) {
  const context = page.doc.context;
  const annot = context.obj({
    Type: "Annot",
    P: page.ref,
    F: 4,
    NM: PDFString.of(prefix + crypto.randomUUID()),
    M: PDFString.fromDate(new Date()),
    ...fields,
  });
  const annots = page.node.Annots()?.clone() ?? context.obj([]);
  annots.push(context.register(annot));
  page.node.set(key("Annots"), annots);
}

function highlightAppearance(page, marks) {
  const { context } = page.doc;
  const quads = [];
  let left = Infinity,
    bottom = Infinity,
    right = -Infinity,
    top = -Infinity;
  for (const { x, y, width, height } of marks) {
    if (
      ![x, y, width, height].every(Number.isFinite) ||
      width <= 0 ||
      height <= 0
    )
      throw Error("Select text on the page first.");
    left = Math.min(left, x);
    bottom = Math.min(bottom, y);
    right = Math.max(right, x + width);
    top = Math.max(top, y + height);
    // Acrobat, PDF.js and MuPDF read these in top-left, top-right,
    // bottom-left, bottom-right order in the page's default user space.
    quads.push(x, y + height, x + width, y + height, x, y, x + width, y);
  }
  const color = [1, 0.84, 0.12];
  const ops = [setGraphicsState("GS"), setFillingColor(rgb(...color))];
  for (const { x, y, width, height } of marks)
    ops.push(rectangle(x - left, y - bottom, width, height));
  ops.push(fill());
  const appearance = context.formXObject(ops, {
    BBox: [0, 0, right - left, top - bottom],
    Resources: {
      ExtGState: { GS: { Type: "ExtGState", BM: "Multiply", ca: 0.42 } },
    },
  });
  return {
    Subtype: "Highlight",
    Rect: [left, bottom, right, top],
    QuadPoints: quads,
    C: color,
    CA: 0.42,
    AP: { N: context.register(appearance) },
  };
}

// Restrict changes to Nubo's simple annotations. Preserve third-party
// markup, replies, locked objects and annotation relationships.
function entries(pdf) {
  const result = [];
  for (const [pageIndex, page] of pdf.getPages().entries()) {
    const annots = page.node.Annots();
    for (let i = 0; i < (annots?.size() ?? 0); i++) {
      const ref = annots.get(i);
      const item = annots.lookup(i);
      if (!(ref instanceof PDFRef) || !(item instanceof PDFDict)) continue;
      const type = item.lookup(key("Subtype"));
      if (type !== key("FreeText") && type !== key("Highlight")) continue;
      const id = item.lookup(key("NM"))?.decodeText?.();
      if (
        !id?.startsWith(prefix) ||
        item.lookup(key("F"))?.asNumber?.() !== 4 ||
        ["IRT", "Popup", "RC", "OC", "A", "AA"].some((name) =>
          item.has(key(name)),
        )
      )
        continue;
      const text = item.lookup(key("Contents"))?.decodeText?.() ?? "";
      // Appending the same document twice can repeat a name on different
      // pages. Include the reference to distinguish the two local entries.
      result.push({
        page,
        ref,
        item,
        index: i,
        info: {
          id: id + "@" + ref.toString(),
          number: pageIndex + 1,
          text,
          kind: type === key("FreeText") ? "Note" : "Highlight",
        },
      });
    }
  }
  return result;
}

export async function listAnnotations(bytes) {
  return entries(await loadEditable(bytes)).map(({ info }) => info);
}

async function revise(pdf, action) {
  const matches = entries(pdf).filter(({ info }) => info.id === action.id);
  if (matches.length !== 1) throw Error(unsupported);
  const { page, ref, item, index, info } = matches[0];
  const { context } = pdf;
  const roots = Object.values(context.trailerInfo);
  const before = walk(context, roots);
  if (action.kind === "remove") {
    const annots = page.node.Annots().clone();
    annots.remove(index);
    if (annots.size()) page.node.set(key("Annots"), annots);
    else page.node.delete(key("Annots"));
  } else {
    const text = cleanText(action.text);
    if (info.kind === "Note") {
      const fields = await noteAppearance(page, text, null, item);
      for (const [name, value] of context.obj(fields).entries())
        item.set(name, value);
    } else item.set(key("Contents"), PDFHexString.fromText(text));
    item.set(key("M"), PDFString.fromDate(new Date()));
  }
  // Do not leave the previous text or appearance in orphan objects.
  const after = walk(context, roots);
  if (action.kind === "remove" && after.has(ref)) throw Error(unsupported);
  for (const [id] of context.enumerateIndirectObjects())
    if (before.has(id) && !after.has(id)) context.delete(id);
}

export async function annotate(bytes, action) {
  const pdf = await loadEditable(bytes);
  if (action.kind === "note") {
    const { point } = action;
    if (![point.x, point.y].every(Number.isFinite))
      throw Error("Choose a position on the page.");
    const page = pdf.getPage(point.index);
    insert(page, await noteAppearance(page, cleanText(action.text), point));
  } else if (action.kind === "highlight") {
    if (!action.marks.length) throw Error("Select text on the page first.");
    const groups = new Map();
    for (const mark of action.marks) {
      if (!groups.has(mark.index)) groups.set(mark.index, []);
      groups.get(mark.index).push(mark);
    }
    for (const [index, marks] of groups) {
      const page = pdf.getPage(index);
      insert(page, highlightAppearance(page, marks));
    }
  } else if (["edit", "remove"].includes(action.kind))
    await revise(pdf, action);
  else throw Error(unsupported);
  return pdf.save({ updateFieldAppearances: false });
}
