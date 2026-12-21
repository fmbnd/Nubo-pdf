import { init } from "@embedpdf/pdfium";
import { editImage } from "./pdf-images";
import { editText } from "./pdf-text";

self.onmessage = async ({ data: { url, bytes, page, edit, kind } }) => {
  try {
    const wasm = await fetch(url);
    if (!wasm.ok) throw Error("PDF editing is unavailable.");
    const lib = await init({ wasmBinary: await wasm.arrayBuffer() });
    lib.PDFiumExt_Init();
    const action = kind === "image" ? editImage : editText;
    const result = action(lib, bytes, page, edit);
    self.postMessage({ result }, edit ? [result.bytes.buffer] : []);
  } catch (err) {
    self.postMessage({ error: err.message });
  }
};
