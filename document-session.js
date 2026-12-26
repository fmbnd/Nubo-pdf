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
    if (error instanceof SignatureDetected)
      return {
        readOnly: true,
        signatureDetected: true,
        reason: "Signature detected",
      };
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
