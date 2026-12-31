import { displayName } from "./signature-privacy.js";
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFNumber,
  PDFRef,
  PDFStream,
} from "pdf-lib";

import { preserveStreamLengths, StreamLengthError } from "./stream-lengths.js";

const key = PDFName.of;
const signature = key("Sig");
const timestamp = key("DocTimeStamp");
const loadOptions = { updateMetadata: false, throwOnInvalidObject: true };

// Follow references and inline containers, including stream dictionaries,
// without traversing the bytes of fonts, images or page content.
export function walk(context, roots, matches) {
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
      const flags = dict.lookup(key("SigFlags"));
      return (
        type === signature ||
        type === timestamp ||
        dict.lookup(key("FT")) === signature ||
        (dict.has(key("SigFlags")) &&
          (!(flags instanceof PDFNumber) || flags.asNumber() !== 0)) ||
        (dict.has(key("ByteRange")) && dict.has(key("Contents")))
      );
    },
  );
}

// A pending form is still read-only for every ordinary edit. Offer a separate
// signing path only for simple signature widgets with the layout we support.
// Field names describe the layout, not the identity or origin of the document.
function signatureFields(pdf) {
  if (pdf.catalog.has(key("Perms"))) return;
  const form = pdf.catalog.lookup(key("AcroForm"));
  if (
    !(form instanceof PDFDict) ||
    form.has(key("XFA")) ||
    form.lookup(key("SigFlags"))?.asNumber?.() !== 3
  )
    return;
  const roots = form.lookup(key("Fields"), PDFArray);
  const pages = pdf.getPages();
  const allowed = new Set();
  const signedValues = new Set();
  const fields = [];
  const names = new Set();
  const labels = new Set();
  for (const ref of roots.asArray()) {
    const dict = pdf.context.lookup(ref, PDFDict);
    const name = dict.lookup(key("T"))?.decodeText?.();
    if (!name || names.has(name)) return;
    names.add(name);
    if (dict.lookup(key("FT")) !== signature) continue;
    const value = dict.get(key("V"));
    if (dict.has(key("V"))) {
      if (!(value instanceof PDFRef)) return;
      const sig = pdf.context.lookup(value, PDFDict);
      if (
        signedValues.has(sig) ||
        sig.lookup(key("Type")) !== signature ||
        sig.lookup(key("Filter")) !== key("Adobe.PPKLite") ||
        sig.lookup(key("SubFilter")) !== key("ETSI.CAdES.detached") ||
        sig.has(key("Reference")) ||
        !sig.has(key("ByteRange"))
      )
        return;
      signedValues.add(sig);
    }
    if (
      !(ref instanceof PDFRef) ||
      name !== "NuboSign_" + (fields.length + 1) ||
      dict.lookup(key("Subtype")) !== key("Widget") ||
      dict.lookup(key("Ff"))?.asNumber?.() !== 2 ||
      !(value ? [4, 132] : [4]).includes(dict.lookup(key("F"))?.asNumber?.()) ||
      ["DV", "Parent", "Kids", "Lock", "SV", "A", "AA"].some((k) =>
        dict.has(key(k)),
      )
    )
      return;
    const label = dict.lookup(key("TU"))?.decodeText?.();
    if (
      !label?.trim() ||
      label.length > 36 ||
      labels.has(label.toLowerCase()) ||
      /[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/.test(label)
    )
      return;
    labels.add(label.toLowerCase());
    const appearance = dict.lookup(key("AP"), PDFDict).lookup(key("N"));
    if (
      !(appearance instanceof PDFStream) ||
      appearance.dict.lookup(key("Subtype")) !== key("Form")
    )
      return;
    const page = pages.findIndex((p) => p.ref === dict.get(key("P")));
    if (page < 0 || !pages[page].node.Annots()?.asArray().includes(ref)) return;
    const rect = dict
      .lookup(key("Rect"), PDFArray)
      .asArray()
      .map((n) => pdf.context.lookup(n, PDFNumber).asNumber());
    if (rect.length !== 4 || !(rect[2] > rect[0] && rect[3] > rect[1])) return;
    const sheet = pages[page];
    for (const box of [sheet.getMediaBox(), sheet.getCropBox()]) {
      if (
        !(
          rect[0] >= box.x - 0.0001 &&
          rect[1] >= box.y - 0.0001 &&
          rect[2] <= box.x + box.width + 0.0001 &&
          rect[3] <= box.y + box.height + 0.0001
        )
      )
        return;
    }
    allowed.add(dict);
    fields.push({
      name,
      label,
      page: page + 1,
      rect,
      signed: !!value,
      ref,
      value,
      appearance: dict.lookup(key("AP"), PDFDict).get(key("N")),
    });
  }
  if (!fields.length || fields.length > 12) return;
  const unsafe = walk(
    pdf.context,
    pdf.context.enumerateIndirectObjects().map(([, v]) => v),
    (dict) => {
      const type = dict.lookup(key("Type"));
      return (
        ((type === signature || dict.has(key("ByteRange"))) &&
          !signedValues.has(dict)) ||
        type === timestamp ||
        dict.has(key("AA")) ||
        dict.has(key("JS")) ||
        [
          key("JavaScript"),
          key("Launch"),
          key("SubmitForm"),
          key("ImportData"),
        ].includes(dict.lookup(key("S"))) ||
        (dict.has(key("SigFlags")) && dict !== form) ||
        (dict.lookup(key("FT")) === signature && !allowed.has(dict))
      );
    },
  );
  if (!unsafe) return fields;
}

// Include potentially invisible content in the review, even when it is on another page.
export function documentWarnings(pdf) {
  const warnings = new Set();
  if (pdf.catalog.has(key("OpenAction")))
    warnings.add("The PDF specifies an action when opened.");
  if (pdf.catalog.has(key("OCProperties")))
    warnings.add("Layers can hide text or graphics.");
  for (const page of pdf.getPages()) {
    const crop = page.getCropBox(),
      media = page.getMediaBox();
    for (const ref of page.node.Annots()?.asArray() || []) {
      const rect = pdf.context.lookup(ref, PDFDict).lookup(key("Rect"));
      if (!(rect instanceof PDFArray) || rect.size() !== 4) continue;
      const [a, b, c, d] = rect
        .asArray()
        .map((v) => pdf.context.lookup(v)?.asNumber?.());
      if (
        [crop, media].some(
          (box) =>
            Math.min(a, c) < box.x ||
            Math.min(b, d) < box.y ||
            Math.max(a, c) > box.x + box.width ||
            Math.max(b, d) > box.y + box.height,
        )
      ) {
        warnings.add("Some annotations extend outside the visible page.");
      }
    }
  }
  walk(pdf.context, [pdf.catalog], (dict) => {
    if (
      [key("Tx"), key("Ch"), key("Btn")].includes(dict.lookup(key("FT"))) &&
      !(dict.lookup(key("Ff"))?.asNumber?.() & 1)
    )
      warnings.add(
        "The PDF contains interactive form fields. Check their values before signing.",
      );
    if (dict.has(key("OC"))) warnings.add("Layers can hide text or graphics.");
    if (dict.has(key("EmbeddedFiles")) || dict.has(key("EF")))
      warnings.add("The PDF contains embedded files.");
    if (dict.has(key("Rect")) && dict.lookup(key("F"))?.asNumber?.() & 35)
      warnings.add("Some annotations may be hidden.");
    return false;
  });
  return [...warnings];
}

export async function readSignatureForm(bytes) {
  const pdf = await PDFDocument.load(bytes, loadOptions);
  await preserveStreamLengths(pdf.context, bytes);
  const fields = signatureFields(pdf);
  if (!fields)
    throw Error(
      "Use a simple unsigned Nubo request without scripts or automatic form actions.",
    );
  return { pdf, fields };
}

// Preparation must never reopen a signed file for ordinary edits.
export async function loadRequest(bytes) {
  const form = await readSignatureForm(bytes);
  if (form.fields.some((f) => f.signed))
    throw Error("This request already has a signature.");
  return form;
}

async function reviewedForm(bytes) {
  const form = await readSignatureForm(bytes);
  if (form.fields.some((f) => f.signed)) {
    const { verifyHistory } = await import("./signature-verification.js");
    await verifyHistory(bytes, form, readSignatureForm);
  }
  return form;
}

export async function signingRequest(bytes) {
  const form = await reviewedForm(bytes);
  if (form.fields.every((f) => f.signed))
    throw Error("All signature fields have been completed.");
  return form;
}

class SignatureDetected extends Error {}

export function requireUnsigned(pdf) {
  if (containsSignature(pdf))
    throw new SignatureDetected(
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
    await loadEditable(bytes);
    return { readOnly: false };
  } catch (error) {
    if (error instanceof SignatureDetected) {
      try {
        const { fields, pdf } = await reviewedForm(bytes);
        const complete = fields.every((f) => f.signed);
        const reviewed = fields.map(
          ({ name, label, page, signed, holder, issuer, revision, rect }) => ({
            name,
            label: displayName(label),
            page,
            signed,
            holder,
            issuer,
            revision,
            rect,
          }),
        );
        return {
          readOnly: true,
          signatureDetected: fields.some((f) => f.signed),
          ...(complete
            ? { signatureSummary: reviewed }
            : { pendingSignatures: reviewed }),
          signatureWarnings: documentWarnings(pdf),
          reason: complete
            ? "Signature integrity checked"
            : "Signature requested",
        };
      } catch {
        // Keep unknown, damaged and already signed forms locked.
      }
      return {
        readOnly: true,
        signatureDetected: true,
        reason: "Signature detected",
      };
    }
    if (error instanceof StreamLengthError)
      return {
        readOnly: true,
        reason: "Invalid stream length",
        explanation:
          "Nubo cannot verify part of this PDF. You can read it and save an unchanged copy. To edit, open a fresh export from the original application.",
      };
    return { readOnly: true, reason: "Inspection unavailable" };
  }
}

// Apply the same policy at each edit entry point, even outside the UI.
export async function loadEditable(bytes) {
  const pdf = await PDFDocument.load(bytes, loadOptions);
  requireUnsigned(pdf);
  await preserveStreamLengths(pdf.context, bytes);
  return pdf;
}
