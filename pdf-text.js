import { objects, sameNumbers } from "./pdf-objects.js";
export function editText(lib, bytes, pageNumber, edit) {
  const { inspect, bounds, save, matrix, position } = objects(lib, pageNumber);
  const m = lib.pdfium;
  const { malloc, free } = m.wasmExports;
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

  function style(obj) {
    const font = lib.FPDFTextObj_GetFont(obj);
    if (!font) return null;
    const size = lib.FPDFFont_GetBaseFontName(font, 0, 0);
    if (size < 2 || size > 1024) return null;
    const p = malloc(Math.max(16, size));
    try {
      if (!lib.FPDFFont_GetBaseFontName(font, p, size)) return null;
      const name = m.UTF8ToString(p, size);
      if (!lib.FPDFTextObj_GetFontSize(obj, p)) return null;
      const points = m.HEAPF32[p / 4];
      if (!lib.FPDFPageObj_GetFillColor(obj, p, p + 4, p + 8, p + 12))
        return null;
      const color = Array.from(m.HEAPU32.subarray(p / 4, p / 4 + 4));
      const embedded = lib.FPDFFont_GetIsEmbedded(font);
      return { name, points, color, embedded, matrix: matrix(obj) };
    } finally {
      free(p);
    }
  }
  function sameStyle(a, b) {
    if (!a || !b) return a === b;
    return (
      a.name === b.name &&
      a.embedded === b.embedded &&
      Math.abs(a.points - b.points) < 0.01 &&
      sameNumbers(a.color, b.color, 1) &&
      sameNumbers(a.matrix, b.matrix)
    );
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
      if (value && !/[\n\r\0]/.test(value))
        entries.push({ id, value, style: style(obj), bounds: bounds(obj) });
    }
    return entries;
  }
  let index,
    expected,
    scale = 1;
  const result = inspect(bytes, (doc, page, text) => {
    const entries = rows(page, text);
    if (!edit) return entries;
    index = entries.findIndex((r) => r.id === edit.id);
    const value = edit.value.trim();
    if (index < 0 || !value || /[\r\n\0]/.test(value))
      throw Error("Choose a single text run and enter one line.");
    expected = entries;
    const selected = expected[index];
    if (!selected.style) throw Error("Cannot verify the font of this text.");
    selected.value = value;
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
    let after = bounds(obj);
    const width = before[2] - before[0];
    if (edit.fit && width > 0 && after[2] - after[0] > width + 2) {
      scale = width / (after[2] - after[0]);
      if (scale < 0.85)
        throw Error(
          "The text would need to shrink by more than 15%. Try shorter text.",
        );
      const adjusted = selected.style.matrix.map((v, i) =>
        i < 4 ? v * scale : v,
      );
      position(obj, adjusted);
      selected.style.matrix = adjusted;
      after = bounds(obj);
    }
    selected.bounds = after;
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
        actual.some(
          (r, i) =>
            r.value !== expected[i].value ||
            !sameStyle(r.style, expected[i].style) ||
            !sameNumbers(r.bounds, expected[i].bounds, 0.1),
        )
      )
        throw Error(
          "The font or layout changed during verification. The edit was canceled.",
        );
    });
  return edit ? { bytes: result, scale } : result;
}
