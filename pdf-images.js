import { objects, sameNumbers } from "./pdf-objects.js";

// Work on one occurrence, even when the same image resource is drawn
// several times. A replacement gets a new PDF image at the original index.
export function editImage(lib, bytes, pageNumber, edit) {
  const { inspect, bounds, save, matrix, position } = objects(lib, pageNumber);
  const m = lib.pdfium;
  function images(page) {
    const list = [];
    const size = m.wasmExports.malloc(8);
    try {
      for (let id = 0; id < lib.FPDFPage_CountObjects(page); id++) {
        const obj = lib.FPDFPage_GetObject(page, id);
        if (lib.FPDFPageObj_GetType(obj) !== 3) continue;
        const clip = lib.FPDFPageObj_GetClipPath(obj);
        if (
          (clip && lib.FPDFClipPath_CountPaths(clip) > 0) ||
          lib.FPDFPageObj_CountMarks(obj) > 0
        )
          continue;
        if (!lib.FPDFImageObj_GetImagePixelSize(obj, size, size + 4)) continue;
        const [w, h] = m.HEAPU32.subarray(size / 4, size / 4 + 2);
        const transform = matrix(obj);
        const [a, b, c, d] = transform;
        if (w && h && Math.abs(a * d - b * c) > 0.01)
          list.push({ id, w, h, matrix: transform, bounds: bounds(obj) });
      }
    } finally {
      m.wasmExports.free(size);
    }
    return list;
  }
  function replace(doc, page, old, id, { width, height, pixels }, transform) {
    if (
      !width ||
      !height ||
      Math.max(width, height) > 2048 ||
      pixels.length !== width * height * 4
    )
      throw Error("Invalid replacement image.");
    const bitmap = lib.FPDFBitmap_Create(width, height, 1);
    if (!bitmap) throw Error("Insufficient memory for this image.");
    let obj;
    try {
      const ptr = lib.FPDFBitmap_GetBuffer(bitmap),
        stride = lib.FPDFBitmap_GetStride(bitmap);
      const out = m.HEAPU8;
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const s = 4 * (y * width + x),
            t = ptr + y * stride + 4 * x;
          out[t] = pixels[s + 2];
          out[t + 1] = pixels[s + 1];
          out[t + 2] = pixels[s];
          out[t + 3] = pixels[s + 3];
        }
      }
      obj = lib.FPDFPageObj_NewImageObj(doc);
      if (!obj || !lib.FPDFImageObj_SetBitmap(0, 0, obj, bitmap))
        throw Error("Could not create a PDF image.");
      position(obj, transform);
      if (!lib.FPDFPage_RemoveObject(page, old))
        throw Error("This image cannot be replaced.");
      lib.FPDFPageObj_Destroy(old);
      if (!lib.FPDFPage_InsertObjectAtIndex(page, obj, id))
        throw Error("The original stacking order could not be preserved.");
      obj = null; // The page owns the inserted object.
    } finally {
      if (obj) lib.FPDFPageObj_Destroy(obj);
      lib.FPDFBitmap_Destroy(bitmap);
    }
  }
  let expected;
  const result = inspect(bytes, (doc, page) => {
    expected = images(page);
    if (!edit) return expected;
    const target = expected.find((r) => r.id === edit.id);
    if (!target) throw Error("Select a supported image on this page.");
    const obj = lib.FPDFPage_GetObject(page, target.id);
    const [a, b, c, d, x, y] = target.matrix;
    const { asset, dx, dy } = edit;
    // Keep the new image centered, with its aspect ratio intact.
    const aspect = Math.hypot(a, b) / Math.hypot(c, d);
    const ratio = asset ? asset.width / asset.height / aspect : 1;
    const u = Math.min(ratio, 1),
      v = Math.min(1 / ratio, 1);
    const tx = x + dx + (a * (1 - u) + c * (1 - v)) / 2,
      ty = y + dy + (b * (1 - u) + d * (1 - v)) / 2;
    target.matrix = [a * u, b * u, c * v, d * v, tx, ty];
    if (asset) {
      replace(doc, page, obj, target.id, asset, target.matrix);
      target.w = asset.width;
      target.h = asset.height;
    } else position(obj, target.matrix);
    if (!lib.FPDFPage_GenerateContent(page))
      throw Error("Could not save this image edit.");
    return save(doc);
  });
  if (edit)
    inspect(result, (_doc, page) => {
      const after = images(page);
      if (
        after.length !== expected.length ||
        after.some(
          ({ w, h, matrix }, i) =>
            w !== expected[i].w ||
            h !== expected[i].h ||
            !sameNumbers(matrix, expected[i].matrix),
        )
      )
        throw Error(
          "The image layout changed during verification. The edit was canceled.",
        );
    });
  return edit ? { bytes: result } : result;
}
