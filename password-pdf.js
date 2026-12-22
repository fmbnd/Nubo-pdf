import { loadEditable } from "./document-session.js";
import { PDF } from "@libpdf/core";
import { objects } from "./pdf-objects.js";
import { passwordIssue, pdfPassword } from "./password-policy.js";

// Only use the standard AES-256 writer backed by Web Crypto. PDFium is
// an independent reader here. A failure in either step cancels the export.
export async function passwordCopy(lib, bytes, input) {
  const password = pdfPassword(input);
  if (passwordIssue(password)) throw Error("Invalid PDF password.");
  if (typeof globalThis.crypto?.getRandomValues !== "function")
    throw Error("Web Crypto is required for password protection.");
  await loadEditable(bytes);
  const count = objects(lib, 1).inspect(bytes, (doc) => {
    if (lib.EPDF_IsEncrypted(doc)) throw Error("Already protected.");
    return lib.FPDF_GetPageCount(doc);
  });
  const pdf = await PDF.load(bytes);
  pdf.setProtection({
    userPassword: password,
    ownerPassword: password,
    algorithm: "AES-256",
    encryptMetadata: true,
  });
  const result = await pdf.save();
  // Reopen the result with its intended password and verify the format
  // before offering any download. Never fall back to an unprotected copy.
  const m = lib.pdfium;
  const ptr = m.wasmExports.malloc(result.length);
  let doc;
  try {
    if (!ptr) throw Error("Out of memory.");
    m.HEAPU8.set(result, ptr);
    doc = lib.FPDF_LoadMemDocument(ptr, result.length, password);
    if (
      !doc ||
      !lib.EPDF_IsEncrypted(doc) ||
      lib.FPDF_GetSecurityHandlerRevision(doc) !== 6 ||
      lib.FPDF_GetPageCount(doc) !== count
    )
      throw Error("Could not verify password protection.");
    return result;
  } finally {
    if (doc) lib.FPDF_CloseDocument(doc);
    m.wasmExports.free(ptr);
  }
}
