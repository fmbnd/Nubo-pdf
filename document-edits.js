import {
  PDFDocument,
  PDFObjectCopier,
  PDFPage,
  PDFName,
  PDFTextField,
  PDFCheckBox,
  PDFDropdown,
  PDFRadioGroup,
} from "pdf-lib";
import { loadEditable } from "./document-session.js";
import { remapPageLabels, pruneNavigation } from "./page-navigation.js";
import {
  extractPages,
  materializePage,
  requireNoLayers,
} from "./page-selection.js";

function fieldsOf(pdf) {
  const acro = pdf.catalog.lookup(PDFName.of("AcroForm"));
  if (!acro) return [];
  if (acro.has(PDFName.of("XFA"))) throw Error("XFA forms are not supported.");
  return pdf.getForm().getFields();
}

export async function listFields(bytes) {
  const fields = fieldsOf(await PDFDocument.load(bytes));
  const items = [];
  for (const f of fields) {
    const name = f.getName();
    if (f.isReadOnly()) continue;
    if (f instanceof PDFCheckBox)
      items.push({ name, kind: "check", value: f.isChecked() });
    if (f instanceof PDFTextField && !f.isPassword())
      items.push({
        name,
        kind: f.isMultiline() ? "multiline" : "text",
        value: f.getText() || "",
        limit: f.getMaxLength(),
      });
    if (
      f instanceof PDFRadioGroup ||
      (f instanceof PDFDropdown && !f.isMultiselect())
    ) {
      const value = f.getSelected();
      items.push({
        name,
        kind: "select",
        options: f.getOptions(),
        value: (Array.isArray(value) ? value[0] : value) || "",
      });
    }
  }
  return items;
}

export async function fillFields(bytes, items) {
  const pdf = await loadEditable(bytes);
  const form = pdf.getForm();
  for (const item of items) {
    if (item.next === undefined || item.next === item.value) continue;
    const field = form.getField(item.name);
    if (item.kind === "check") item.next ? field.check() : field.uncheck();
    else if (item.kind === "select")
      item.next ? field.select(item.next) : field.clear();
    else field.setText(item.next);
  }
  return pdf.save();
}

export function pageRange(value, count) {
  const pages = new Set();
  for (const part of value.split(",")) {
    const m = /^\s*(\d+)\s*(?:-\s*(\d+))?\s*$/.exec(part);
    if (
      !m ||
      +m[1] < 1 ||
      +m[1] > count ||
      (m[2] && (+m[2] < +m[1] || +m[2] > count))
    )
      throw Error("Enter valid page numbers or ranges within this document.");
    for (let n = +m[1]; n <= +(m[2] || m[1]); n++) pages.add(n - 1);
  }
  return Array.from(pages);
}

export async function organize(bytes, page, action, value) {
  const pdf = await loadEditable(bytes);
  if (action === "move") {
    const at = Number(value);
    if (!Number.isInteger(at) || at < 1 || at > pdf.getPageCount())
      throw Error("Choose a valid position in this document.");
    const selected = pdf.getPage(page - 1);
    const order = pdf.getPages().slice();
    order.splice(page - 1, 1);
    order.splice(at - 1, 0, selected);
    remapPageLabels(pdf, order);
    materializePage(selected);
    pdf.removePage(page - 1);
    pdf.insertPage(at - 1, selected);
    return { bytes: await pdf.save(), page: at };
  }
  if (action === "append") {
    const input = await loadEditable(await value.arrayBuffer());
    requireNoLayers(input);
    if (fieldsOf(input).length)
      throw Error(
        "Appending interactive forms could lose field data. Choose a plain PDF.",
      );
    // Resolve named links while the input catalog is still available.
    pruneNavigation(input, input.getPages(), true);
    const start = pdf.getPageCount() + 1;
    // Copy by reference so that links and annotation backreferences point
    // at the appended leaves instead of separate, hidden page copies.
    for (const page of input.getPages()) materializePage(page);
    const copier = PDFObjectCopier.for(input.context, pdf.context);
    for (const page of input.getPages()) {
      const ref = copier.copy(page.ref);
      pdf.addPage(PDFPage.of(pdf.context.lookup(ref), ref, pdf));
    }
    return { bytes: await pdf.save(), page: start };
  }
  if (action !== "extract") throw Error("Choose an available page action.");
  const indices = pageRange(value, pdf.getPageCount());
  return { bytes: await extractPages(pdf, indices), page: 1 };
}

export async function compress(bytes) {
  const pdf = await loadEditable(bytes);
  const result = await pdf.save({
    useObjectStreams: true,
    updateFieldAppearances: false,
  });
  return result.length < bytes.length ? result : null;
}
