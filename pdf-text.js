// This module runs in a disposable worker. A second pass reopens the result
// to verify that the font can represent every replacement character.
export function editText(lib, bytes, pageNumber, edit) {
  const m = lib.pdfium;
  const { malloc, free } = m.wasmExports;
  function inspect(input, callback) {
    const ptr = malloc(input.length);
    let doc, page, text;
    try {
      m.HEAPU8.set(input, ptr);
      doc = lib.FPDF_LoadMemDocument(ptr, input.length, "");
      if (!doc) throw Error("Cannot open this PDF for text editing.");
      if (lib.FPDF_GetSignatureCount(doc) > 0)
        throw Error(
          "This document contains digital signatures. Text editing is unavailable.",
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
  function read(obj, text) {
    const size = lib.FPDFTextObj_GetText(obj, text, 0, 0);
    if (size <= 2 || size > 65536) return "";
    const buffer = malloc(size);
    try {
      lib.FPDFTextObj_GetText(obj, text, buffer, size);
      return m.UTF16ToString(buffer, size);
    } finally {
      free(buffer);
    }
  }
  function bounds(obj) {
    const p = malloc(16);
    try {
      if (!lib.FPDFPageObj_GetBounds(obj, p, p + 4, p + 8, p + 12))
        throw Error("This text has no editable bounds.");
      return Array.from(m.HEAPF32.subarray(p / 4, p / 4 + 4));
    } finally {
      free(p);
    }
  }
  function rows(page, text) {
    const entries = [];
    const count = lib.FPDFPage_CountObjects(page);
    for (let id = 0; id < count; id++) {
      const obj = lib.FPDFPage_GetObject(page, id);
      if (
        lib.FPDFPageObj_GetType(obj) !== 1 ||
        lib.FPDFTextObj_GetTextRenderMode(obj) !== 0
      )
        continue;
      const value = read(obj, text).trim();
      if (value && !/[\n\r\0]/.test(value)) entries.push({ id, value });
    }
    return entries;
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
      lib.PDFiumExt_GetFileWriterData(writer, ptr, size);
      return m.HEAPU8.slice(ptr, ptr + size);
    } finally {
      if (ptr) free(ptr);
      lib.PDFiumExt_CloseFileWriter(writer);
    }
  }
  let index, expected;
  const result = inspect(bytes, (doc, page, text) => {
    const entries = rows(page, text);
    if (!edit) return entries;
    index = entries.findIndex((r) => r.id === edit.id);
    const value = edit.value.trim();
    if (index < 0 || !value || /[\r\n\0]/.test(value))
      throw Error("Choose a single text run and enter one line.");
    expected = entries.map((r) => r.value);
    expected[index] = value;
    const obj = lib.FPDFPage_GetObject(page, edit.id);
    const before = bounds(obj);
    const size = 2 * (value.length + 1);
    const buf = malloc(size);
    try {
      m.stringToUTF16(value, buf, size);
      if (!lib.FPDFText_SetText(obj, buf))
        throw Error("The original font cannot display this edit.");
    } finally {
      free(buf);
    }
    const after = bounds(obj);
    if (
      after[0] < before[0] - 2 ||
      after[2] > before[2] + 2 ||
      after[3] > before[3] + 3 ||
      after[1] < before[1] - 3
    )
      throw Error("The new text exceeds its original space. Try shorter text.");
    if (!lib.FPDFPage_GenerateContent(page))
      throw Error("Could not update this page.");
    return save(doc);
  });
  if (edit)
    inspect(result, (_doc, page, text) => {
      const actual = rows(page, text);
      if (
        actual.length !== expected.length ||
        actual.some((r, i) => r.value !== expected[i])
      )
        throw Error(
          "The font or layout changed during verification. The edit was canceled.",
        );
    });
  return result;
}
