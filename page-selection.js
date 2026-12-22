import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFPageLeaf,
  PDFPageTree,
} from "pdf-lib";
import { loadEditable, requireUnsigned, walk } from "./document-session.js";
import { pruneNavigation } from "./page-navigation.js";

const key = PDFName.of;

// Install only the selected leaves. Keep their original object identities
// so annotation /P entries and links between retained pages stay correct.
// Recursively copying each page can follow links outside the selection.
function extractTree(pdf, pages) {
  const { catalog, context } = pdf;
  const tree = PDFPageTree.withContext(context);
  const parent = context.register(tree);
  for (const page of pages) {
    for (const name of PDFPageLeaf.InheritableEntries) {
      const entry = key(name);
      if (page.node.has(entry)) continue;
      const inherited = page.node.getInheritableAttribute(entry);
      if (inherited) page.node.set(entry, inherited);
    }
    page.node.setParent(parent);
    tree.pushLeafNode(page.ref);
  }
  for (const name of catalog.keys())
    if (name !== key("Type")) catalog.delete(name);
  catalog.set(key("Pages"), parent);
  delete context.trailerInfo.Info;
  delete context.trailerInfo.ID;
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

function pruneObjects(pdf, retained, removed) {
  const { context, catalog } = pdf;
  // The structure tree can carry omitted text and cross-page backreferences.
  // Removing it is disclosed before both operations. Retain visible content.
  catalog.delete(key("StructTreeRoot"));
  catalog.delete(key("MarkInfo"));
  const live = walk(context, Object.values(context.trailerInfo));
  for (const obj of live) {
    if (
      removed.has(obj) ||
      (obj instanceof PDFDict &&
        obj.lookup(key("Type")) === key("Page") &&
        !retained.has(obj))
    )
      throw Error(
        "A field, shared content stream or unsupported reference still uses an omitted page. No change was made. Try an unsigned copy without interactive fields or cross-page references.",
      );
    if (obj instanceof PDFDict) {
      obj.delete(key("StructParent"));
      obj.delete(key("StructParents"));
    }
  }
  for (const [ref] of context.enumerateIndirectObjects())
    if (!live.has(ref)) context.delete(ref);
}

async function saveSelection(pdf, pages, excluded, extracting) {
  const removed = removedObjects(excluded, pdf.context);
  pruneNavigation(pdf, pages, extracting);
  if (extracting) extractTree(pdf, pages);
  pruneObjects(pdf, new Set(pages.map((p) => p.node)), removed);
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
  pdf.removePage(index);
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
