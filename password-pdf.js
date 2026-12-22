import { objects } from "./pdf-objects.js";

// PDFium implements the standard PDF security handler. Basic protection
// controls opening the document, not printing or editing after opening.
const allowedOperations = 0x0f3c;
export function passwordIssue(password) {
  if (Array.from(password.trim()).length < 12)
    return "Use a unique password with at least 12 characters.";
  if (
    /[\0\r\n]/.test(password) ||
    new TextEncoder().encode(password).length > 127
  )
    return "Use a single line of at most 127 UTF-8 bytes.";
  return "";
}
export function passwordCopy(lib, bytes, password) {
  if (passwordIssue(password)) throw Error("Invalid PDF password.");
  const { inspect, save } = objects(lib, 1);
  let count;
  const result = inspect(bytes, (doc) => {
    count = lib.FPDF_GetPageCount(doc);
    if (
      lib.EPDF_IsEncrypted(doc) ||
      !lib.EPDF_SetEncryption(doc, password, password, allowedOperations)
    )
      throw Error("Could not set PDF protection.");
    return save(doc);
  });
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
