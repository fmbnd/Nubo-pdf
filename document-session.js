import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFRef,
  PDFStream,
} from "pdf-lib";

const key = PDFName.of;
const signature = key("Sig");
const timestamp = key("DocTimeStamp");
const loadOptions = { updateMetadata: false, throwOnInvalidObject: true };

// Follow references and inline containers, including stream dictionaries,
// without traversing the bytes of fonts, images or page content.
function walk(context, roots, matches) {
  const seen = new Set();
  const pending = Array.from(roots);
  while (pending.length) {
    const item = pending.pop();
    if (!item || seen.has(item)) continue;
    seen.add(item);
    if (item instanceof PDFRef) pending.push(context.lookup(item));
    else if (item instanceof PDFStream) pending.push(item.dict);
    else if (item instanceof PDFArray) {
      for (const child of item.asArray()) pending.push(child);
    } else if (item instanceof PDFDict) {
      if (matches?.(item)) return true;
      for (const child of item.values()) pending.push(child);
    }
  }
  return matches ? false : seen;
}

// This is a conservative editing restriction, not signature validation.
// Empty signature fields and signatures outside the page tree also count.
export function containsSignature(pdf) {
  if (pdf.catalog.has(key("Perms"))) return true;
  return walk(
    pdf.context,
    pdf.context.enumerateIndirectObjects().map(([, value]) => value),
    (dict) => {
      const type = dict.lookup(key("Type"));
      return (
        type === signature ||
        type === timestamp ||
        dict.lookup(key("FT")) === signature ||
        dict.has(key("SigFlags")) ||
        (dict.has(key("ByteRange")) && dict.has(key("Contents")))
      );
    },
  );
}

export function requireUnsigned(pdf) {
  if (containsSignature(pdf))
    throw Error(
      "This PDF may contain signatures. Choose an unsigned original.",
    );
}

// Decide permissions before any editing control is enabled. PDF.js may still
// be able to display a file that the editing parser cannot inspect safely.
export async function documentAccess(bytes, passwordProvided = false) {
  if (passwordProvided)
    return {
      readOnly: true,
      passwordProtected: true,
      reason: "Password protected",
    };
  try {
    const pdf = await PDFDocument.load(bytes, loadOptions);
    if (containsSignature(pdf))
      return {
        readOnly: true,
        signatureDetected: true,
        reason: "Signature detected",
      };
    return { readOnly: false };
  } catch {
    return { readOnly: true, reason: "Inspection unavailable" };
  }
}

export async function deletePage(bytes, index) {
  const pdf = await PDFDocument.load(bytes, loadOptions);
  requireUnsigned(pdf);
  const count = pdf.getPageCount();
  if (count < 2) throw Error("Keep at least one page.");
  const page = pdf.getPage(index);
  const { context } = pdf;
  const contents = page.node.Contents();
  const streams =
    contents instanceof PDFArray
      ? contents.asArray().map((ref) => context.lookup(ref))
      : [contents];
  const annotations = page.node.Annots()?.asArray() ?? [];
  pdf.removePage(index);

  // Keep the original catalog, outlines and forms. If another object needs
  // this page, its annotations or its content streams, leave the file intact.
  const live = walk(context, Object.values(context.trailerInfo));
  if (
    [page.ref, page.node, ...streams, ...annotations].some((object) =>
      live.has(object),
    )
  )
    throw Error(
      "A form, link, bookmark or shared content still references this page. No page was deleted.",
    );
  for (const [ref] of context.enumerateIndirectObjects())
    if (!live.has(ref)) context.delete(ref);

  const result = await pdf.save({ updateFieldAppearances: false });
  const check = await PDFDocument.load(result, loadOptions);
  if (check.getPageCount() !== count - 1 || check.context.lookup(page.ref))
    throw Error("Could not verify page deletion. No page was deleted.");
  return result;
}
