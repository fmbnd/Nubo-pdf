import { init } from "@embedpdf/pdfium";
import { passwordCopy } from "./password-pdf.js";

self.onmessage = async ({ data: { url, pdf, password } }) => {
  try {
    const response = await fetch(url);
    if (!response.ok) throw Error();
    const lib = await init({ wasmBinary: await response.arrayBuffer() });
    lib.PDFiumExt_Init();
    const file = await passwordCopy(lib, pdf, password);
    self.postMessage({ file }, [file.buffer]);
  } catch {
    self.postMessage({ failed: true });
  }
};
