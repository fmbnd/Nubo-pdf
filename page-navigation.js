import { PDFArray, PDFDict, PDFName, PDFNumber } from "pdf-lib";

const key = PDFName.of;
const invalid = () => {
  throw Error(
    "Could not safely update this PDF's navigation. The original was left unchanged.",
  );
};

// A destination can be an explicit page array, an entry in the old Dests
// dictionary, or a string in the catalog's destination name tree.
function destinations(pdf, kept) {
  const { catalog, context } = pdf;
  const targets = new Map();
  const resolve = (value) => {
    const dest = value instanceof PDFDict ? value.lookup(key("D")) : value;
    if (dest instanceof PDFArray) return kept.has(dest.get(0)) ? dest : null;
    return targets.get(dest?.decodeText?.());
  };
  function record(name, value) {
    const dest = resolve(value);
    if (!dest) return false;
    targets.set(name.decodeText(), dest);
    return true;
  }
  const legacy = catalog.lookup(key("Dests"));
  if (legacy instanceof PDFDict) {
    for (const name of legacy.keys())
      if (!record(name, legacy.lookup(name))) legacy.delete(name);
  }
  const names = catalog.lookup(key("Names"));
  const root = names?.lookup(key("Dests"));
  if (root) {
    // Flatten in the original name order so no stale Kids or Limits survive.
    const pairs = context.obj([]);
    const visited = new Set();
    const pending = [root];
    while (pending.length) {
      const node = pending.pop();
      if (!(node instanceof PDFDict) || visited.has(node)) invalid();
      visited.add(node);
      const kids = node.lookup(key("Kids"));
      if (kids) {
        for (let i = kids.size() - 1; i >= 0; i--) pending.push(kids.lookup(i));
      }
      const entries = node.lookup(key("Names"));
      if (!entries) continue;
      if (entries.size() % 2) invalid();
      for (let i = 0; i < entries.size(); i += 2) {
        if (record(entries.lookup(i), entries.lookup(i + 1))) {
          pairs.push(entries.get(i));
          pairs.push(entries.get(i + 1));
        }
      }
    }
    if (pairs.size()) names.set(key("Dests"), context.obj({ Names: pairs }));
    else names.delete(key("Dests"));
  }
  return resolve;
}

// Rebuild sibling pointers and visible counts. Promote surviving children of
// a discarded bookmark to its former position instead of losing a subtree.
function pruneOutlines(pdf, keepItem) {
  const { catalog, context } = pdf;
  const root = catalog.get(key("Outlines"));
  if (!root) return;
  const visited = new Set();
  function children(parent, depth) {
    if (depth > 128) invalid();
    const result = [];
    let ref = parent.get(key("First"));
    while (ref) {
      const item = context.lookup(ref);
      if (!(item instanceof PDFDict) || visited.has(item)) invalid();
      visited.add(item);
      const nested = children(item, depth + 1);
      if (keepItem(item)) result.push({ ref, item, nested });
      else for (const child of nested) result.push(child);
      ref = item.get(key("Next"));
    }
    return result;
  }
  function write(parent, ref, items) {
    parent.delete(key("First"));
    parent.delete(key("Last"));
    const closed = parent.lookup(key("Count"))?.asNumber() < 0;
    parent.delete(key("Count"));
    if (!items.length) return 0;
    parent.set(key("First"), items[0].ref);
    parent.set(key("Last"), items.at(-1).ref);
    let count = items.length;
    items.forEach(({ item, ref: childRef, nested }, i) => {
      // A retained bookmark may link back to the entire old structure
      // tree through its associated structure element (PDF outline /SE).
      item.delete(key("SE"));
      item.set(key("Parent"), ref);
      item.delete(key("Prev"));
      item.delete(key("Next"));
      if (i) item.set(key("Prev"), items[i - 1].ref);
      if (i + 1 < items.length) item.set(key("Next"), items[i + 1].ref);
      count += write(item, childRef, nested);
    });
    parent.set(key("Count"), PDFNumber.of(closed ? -count : count));
    return closed ? 0 : count;
  }
  const tree = context.lookup(root);
  const items = children(tree, 0);
  if (items.length) write(tree, root, items);
  else catalog.delete(key("Outlines"));
}

export function pruneNavigation(pdf, pages, extracting) {
  const resolve = destinations(pdf, new Set(pages.map((page) => page.ref)));
  function keepTarget(owner, name) {
    const value = owner.lookup(key(name));
    if (!value) return true;
    const dest = resolve(value);
    if (!dest) return false;
    // Extraction has a fresh catalog without named destinations.
    if (extracting && !(value instanceof PDFArray)) owner.set(key(name), dest);
    return true;
  }
  function keepAction(action) {
    return action?.lookup(key("S")) !== key("GoTo") || keepTarget(action, "D");
  }
  function keepItem(item) {
    return keepTarget(item, "Dest") && keepAction(item.lookup(key("A")));
  }
  for (const page of pages) {
    if (page.node.lookup(key("Tabs")) === key("S"))
      page.node.delete(key("Tabs"));
    const annots = page.node.Annots();
    if (!annots) continue;
    for (let i = annots.size() - 1; i >= 0; i--) {
      const item = annots.lookup(i);
      if (
        item instanceof PDFDict &&
        item.lookup(key("Subtype")) === key("Link") &&
        !keepItem(item)
      )
        annots.remove(i);
    }
    if (!annots.size()) page.node.delete(key("Annots"));
  }
  if (extracting) return;
  pruneOutlines(pdf, keepItem);
  const open = pdf.catalog.lookup(key("OpenAction"));
  if (open instanceof PDFDict ? !keepAction(open) : open && !resolve(open))
    pdf.catalog.delete(key("OpenAction"));
}
