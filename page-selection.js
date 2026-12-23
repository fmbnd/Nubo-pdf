import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFPageLeaf,
  PDFPageTree,
  PDFStream,
} from "pdf-lib";
import { loadEditable, requireUnsigned, walk } from "./document-session.js";
import { trimPageGraphics } from "./page-resources.js";
import { pruneNavigation, remapPageLabels } from "./page-navigation.js";

const key = PDFName.of;

export function requireNoLayers(pdf) {
  if (
    pdf.catalog.has(key("OCProperties")) ||
    walk(pdf.context, [pdf.catalog], (obj) => {
      const type = obj.lookup(key("Type"));
      return type === key("OCG") || type === key("OCMD") || obj.has(key("OC"));
    })
  )
    throw Error(
      "This PDF uses layers. To keep hidden content from becoming visible, choose a PDF without layers.",
    );
}

// Capture both explicit inheritance and PDF defaults before the leaf
// changes parents. A different branch may define a crop box or rotation.
export function materializePage({ node }) {
  for (const name of PDFPageLeaf.InheritableEntries) {
    const entry = key(name);
    if (node.has(entry)) continue;
    const inherited = node.getInheritableAttribute(entry);
    if (inherited) node.set(entry, inherited);
  }
  if (!node.has(key("MediaBox"))) throw Error("This page has no paper size.");
  if (!node.has(key("CropBox")))
    node.set(key("CropBox"), node.get(key("MediaBox")));
  if (!node.has(key("Rotate"))) node.set(key("Rotate"), node.context.obj(0));
  if (!node.has(key("Resources")))
    node.set(key("Resources"), node.context.obj({}));
}

// Install only the selected leaves. Keep their original object identities
// so annotation /P entries and links between retained pages stay correct.
// Recursively copying each page can follow links outside the selection.
function installPageTree(pdf, pages, extracting) {
  const { catalog, context } = pdf;
  const tree = PDFPageTree.withContext(context);
  const parent = context.register(tree);
  for (const page of pages) {
    materializePage(page);
    page.node.setParent(parent);
    tree.pushLeafNode(page.ref);
  }
  if (extracting) {
    for (const name of catalog.keys())
      if (name !== key("Type") && name !== key("PageLabels"))
        catalog.delete(name);
    delete context.trailerInfo.Info;
    delete context.trailerInfo.ID;
  }
  catalog.set(key("Pages"), parent);
}

function removedObjects(pages, context) {
  const removed = new Set();
  for (const { ref, node } of pages) {
    removed.add(ref);
    removed.add(node);
    const contents = node.Contents();
    const streams =
      contents instanceof PDFArray ? contents.asArray() : [contents];
    for (const obj of streams) if (obj) removed.add(context.lookup(obj));
    for (const item of node.Annots()?.asArray() ?? [])
      removed.add(context.lookup(item));
  }
  return removed;
}

function pruneObjects(pdf, retained, removed, checkGraphic) {
  const { context, catalog } = pdf;
  // The structure tree can carry omitted text and cross-page backreferences.
  // Removing it is disclosed before both operations. Retain visible content.
  catalog.delete(key("StructTreeRoot"));
  catalog.delete(key("MarkInfo"));
  const roots = Object.values(context.trailerInfo);
  // pdf-lib writes direct stream lengths. Normalize before the final walk
  // so old indirect lengths survive only if referenced somewhere else.
  for (const obj of walk(context, roots)) {
    if (obj instanceof PDFStream) obj.updateDict();
    if (obj instanceof PDFDict) {
      obj.delete(key("StructParent"));
      obj.delete(key("StructParents"));
    }
  }
  const live = walk(context, roots);
  for (const obj of live) {
    checkGraphic(obj);
    if (
      removed.has(obj) ||
      (obj instanceof PDFDict &&
        obj.lookup(key("Type")) === key("Page") &&
        !retained.has(obj))
    )
      throw Error(
        "A field, shared content stream or unsupported reference still uses an omitted page. No change was made. Try an unsigned copy without interactive fields or cross-page references.",
      );
  }
  for (const [ref] of context.enumerateIndirectObjects())
    if (!live.has(ref)) context.delete(ref);
}

async function saveSelection(pdf, pages, excluded, extracting) {
  requireNoLayers(pdf);
  for (const { node } of excluded) {
    if (node.has(key("B")))
      throw Error(
        "An article thread uses an omitted page. Choose a PDF without linked articles.",
      );
    for (const item of node.Annots()?.asArray() ?? [])
      if (pdf.context.lookup(item)?.lookup(key("Subtype")) === key("Widget"))
        throw Error(
          "An omitted page contains a form field. Choose a PDF without interactive fields.",
        );
  }
  const removed = removedObjects(excluded, pdf.context);
  remapPageLabels(pdf, pages);
  pruneNavigation(pdf, pages, extracting);
  const originalNumbers = new Map(
    pdf.getPages().map((page, i) => [page.ref, i + 1]),
  );
  installPageTree(pdf, pages, extracting);
  const checkGraphic = trimPageGraphics(pdf, pages, originalNumbers);
  pruneObjects(pdf, new Set(pages.map((p) => p.node)), removed, checkGraphic);
  const bytes = await pdf.save({
    updateFieldAppearances: false,
    addDefaultPage: false,
  });
  const check = await PDFDocument.load(bytes, {
    updateMetadata: false,
    throwOnInvalidObject: true,
  });
  const leaves = check.getPages();
  const live = walk(check.context, Object.values(check.context.trailerInfo));
  if (
    leaves.length !== pages.length ||
    leaves.some((p, i) => p.ref !== pages[i].ref) ||
    check.context
      .enumerateIndirectObjects()
      .some(([ref]) => !live.has(ref) || removed.has(ref))
  )
    throw Error("Could not verify the selected pages. No change was made.");
  return bytes;
}

export async function deletePage(bytes, index) {
  const pdf = await loadEditable(bytes);
  const pages = pdf.getPages().slice();
  if (pages.length < 2) throw Error("Keep at least one page.");
  const page = pdf.getPage(index);
  pages.splice(index, 1);
  return saveSelection(pdf, pages, [page], false);
}

export async function extractPages(pdf, indices) {
  requireUnsigned(pdf);
  if (
    pdf.catalog.lookup(key("AcroForm"))?.lookup(key("Fields"))?.size() ||
    pdf.catalog.lookup(key("AcroForm"))?.has(key("XFA"))
  )
    throw Error("Extracting pages could lose form data. Choose a plain PDF.");
  const kept = new Set(indices);
  if (!kept.size || kept.size !== indices.length)
    throw Error("Choose a valid page range.");
  const pages = indices.map((i) => pdf.getPage(i));
  return saveSelection(
    pdf,
    pages,
    pdf.getPages().filter((_, i) => !kept.has(i)),
    true,
  );
}
