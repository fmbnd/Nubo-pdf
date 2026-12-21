import { init } from "@embedpdf/pdfium";
import { editText } from "./pdf-text";

self.onmessage = async ({ data: { url, bytes, page, edit } }) => {
  try {
    const wasm = await fetch(url);
    if (!wasm.ok) throw Error("Text editing is unavailable.");
    const lib = await init({ wasmBinary: await wasm.arrayBuffer() });
    lib.PDFiumExt_Init();
    const result = editText(lib, bytes, page, edit);
    self.postMessage({ result });
  } catch (err) {
    self.postMessage({ error: err.message });
  }
};
