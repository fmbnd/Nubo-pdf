import {
  PDFDocument,
  PDFName,
  PDFTextField,
  PDFCheckBox,
  PDFDropdown,
  PDFRadioGroup,
} from "pdf-lib";
import { requireUnsigned } from "./document-session.js";
import wasm from "@embedpdf/pdfium/pdfium.wasm?url";

// Use a separate worker for each action. Never send PDF bytes to a network API.
export function objectAction(kind, bytes, page, edit, signal) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./objects.worker.js", import.meta.url), {
      type: "module",
    });
    const cancel = () => finish(null, "Editing canceled.");
    const timer = setTimeout(
      () => finish(null, "This page took too long to process."),
      30000,
    );
    function finish(value, error) {
      clearTimeout(timer);
      signal.removeEventListener("abort", cancel);
      worker.terminate();
      if (error) reject(new Error(error));
      else resolve(value);
    }
    signal.addEventListener("abort", cancel, { once: true });
    worker.onmessage = (e) => finish(e.data.result, e.data.error);
    worker.onerror = () => finish(null, "Could not load the local PDF editor.");
    worker.postMessage({
      kind,
      url: new URL(wasm, location.href).href,
      bytes,
      page,
      edit,
    });
  });
}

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
  const pdf = await PDFDocument.load(bytes);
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
  const pdf = await PDFDocument.load(bytes);
  if (action === "move") {
    const at = Number(value);
    if (!Number.isInteger(at) || at < 1 || at > pdf.getPageCount())
      throw Error("Choose a valid position in this document.");
    const selected = pdf.getPage(page - 1);
    pdf.removePage(page - 1);
    pdf.insertPage(at - 1, selected);
    return { bytes: await pdf.save(), page: at };
  }
  if (action === "append") {
    const input = await PDFDocument.load(await value.arrayBuffer(), {
      throwOnInvalidObject: true,
    });
    requireUnsigned(input);
    if (fieldsOf(input).length)
      throw Error(
        "Appending interactive forms could lose field data. Choose a plain PDF.",
      );
    const start = pdf.getPageCount() + 1;
    const added = await pdf.copyPages(input, input.getPageIndices());
    for (const sheet of added) pdf.addPage(sheet);
    return { bytes: await pdf.save(), page: start };
  }
  if (fieldsOf(pdf).length)
    throw Error("Extracting pages could lose form data. Choose a plain PDF.");
  const copy = await PDFDocument.create();
  const pages = await copy.copyPages(pdf, pageRange(value, pdf.getPageCount()));
  for (const sheet of pages) copy.addPage(sheet);
  return { bytes: await copy.save(), page: 1 };
}

export async function compress(bytes) {
  const pdf = await PDFDocument.load(bytes, { updateMetadata: false });
  const result = await pdf.save({
    useObjectStreams: true,
    updateFieldAppearances: false,
  });
  return result.length < bytes.length ? result : null;
}

export async function imageSource(file, withPixels = false) {
  if (file.size > 15 * 1024 * 1024)
    throw Error("Use a PNG or JPEG under 15 MB.");
  if (!["image/png", "image/jpeg"].includes(file.type))
    throw Error("Choose a PNG or JPEG.");
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 2048 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas
      .getContext("2d")
      .drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return {
      ...(withPixels
        ? {
            width: canvas.width,
            height: canvas.height,
            pixels: canvas
              .getContext("2d")
              .getImageData(0, 0, canvas.width, canvas.height).data,
          }
        : {}),
      url: canvas.toDataURL(file.type, 0.92),
      ratio: canvas.height / canvas.width,
    };
  } finally {
    bitmap.close();
  }
}
