// Owned by a disposable worker. Copy the serialized bytes before freeing
// the WASM writer, then reopen the result before accepting a change.
export function objects(lib, pageNumber) {
  const m = lib.pdfium;
  const { malloc, free } = m.wasmExports;
  function inspect(input, callback) {
    const ptr = malloc(input.length);
    let doc, page, text;
    try {
      if (!ptr) throw Error("Not enough memory to edit this file.");
      m.HEAPU8.set(input, ptr);
      doc = lib.FPDF_LoadMemDocument(ptr, input.length, "");
      if (!doc) throw Error("Cannot open this PDF for editing.");
      if (lib.FPDF_GetSignatureCount(doc) > 0)
        throw Error(
          "This document contains digital signatures. Editing is unavailable.",
        );
      page = lib.FPDF_LoadPage(doc, pageNumber - 1);
      if (!page) throw Error("This page is unavailable.");
      text = lib.FPDFText_LoadPage(page);
      if (!text) throw Error("Unable to inspect this page.");
      return callback(doc, page, text);
    } finally {
      if (text) lib.FPDFText_ClosePage(text);
      if (page) lib.FPDF_ClosePage(page);
      if (doc) lib.FPDF_CloseDocument(doc);
      free(ptr);
    }
  }
  function bounds(obj) {
    const p = malloc(16);
    try {
      if (!lib.FPDFPageObj_GetBounds(obj, p, p + 4, p + 8, p + 12))
        throw Error("Could not locate this object.");
      return Array.from(m.HEAPF32.subarray(p / 4, p / 4 + 4));
    } finally {
      free(p);
    }
  }
  function save(doc) {
    const writer = lib.PDFiumExt_OpenFileWriter();
    let ptr;
    try {
      if (!lib.PDFiumExt_SaveAsCopy(doc, writer))
        throw Error("Could not save the updated PDF.");
      const size = lib.PDFiumExt_GetFileWriterSize(writer);
      if (!size) throw Error("Empty PDF result.");
      ptr = malloc(size);
      if (!ptr) throw Error("Insufficient memory to export the document.");
      lib.PDFiumExt_GetFileWriterData(writer, ptr, size);
      return m.HEAPU8.slice(ptr, ptr + size);
    } finally {
      if (ptr) free(ptr);
      lib.PDFiumExt_CloseFileWriter(writer);
    }
  }

  function matrix(obj) {
    const p = malloc(24);
    try {
      if (!lib.FPDFPageObj_GetMatrix(obj, p))
        throw Error("Cannot read the object position.");
      return Array.from(m.HEAPF32.subarray(p / 4, p / 4 + 6));
    } finally {
      free(p);
    }
  }
  function position(obj, values) {
    const p = malloc(24);
    try {
      if (!values.every(Number.isFinite)) throw Error("Invalid coordinates.");
      m.HEAPF32.set(values, p / 4);
      if (!lib.FPDFPageObj_SetMatrix(obj, p))
        throw Error("Cannot position the object.");
    } finally {
      free(p);
    }
  }
  return { inspect, bounds, save, matrix, position };
}

export function sameNumbers(a, b, epsilon = 0.01) {
  return (
    a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= epsilon)
  );
}
