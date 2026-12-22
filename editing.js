import { loadEditable } from "./document-session.js";
export {
  listFields,
  fillFields,
  pageRange,
  organize,
  compress,
} from "./document-edits.js";
import wasm from "@embedpdf/pdfium/pdfium.wasm?url";

// Use a separate worker for each action. Never send PDF bytes to a network API.
export async function objectAction(kind, bytes, page, edit, signal) {
  if (edit) {
    await loadEditable(bytes);
    signal.throwIfAborted();
  }
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./objects.worker.js", import.meta.url), {
      type: "module",
    });
    const cancel = () => finish(null, "Editing canceled.");
    const timer = setTimeout(
      () => finish(null, "This page took too long to process."),
      30000,
    );
    function finish(value, error) {
      clearTimeout(timer);
      signal.removeEventListener("abort", cancel);
      worker.terminate();
      if (error) reject(new Error(error));
      else resolve(value);
    }
    signal.addEventListener("abort", cancel, { once: true });
    worker.onmessage = (e) => finish(e.data.result, e.data.error);
    worker.onerror = () => finish(null, "Could not load the local PDF editor.");
    worker.postMessage({
      kind,
      url: new URL(wasm, location.href).href,
      bytes,
      page,
      edit,
    });
  });
}

export async function imageSource(file, withPixels = false) {
  if (file.size > 15 * 1024 * 1024)
    throw Error("Use a PNG or JPEG under 15 MB.");
  if (!["image/png", "image/jpeg"].includes(file.type))
    throw Error("Choose a PNG or JPEG.");
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 2048 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas
      .getContext("2d")
      .drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return {
      ...(withPixels
        ? {
            width: canvas.width,
            height: canvas.height,
            pixels: canvas
              .getContext("2d")
              .getImageData(0, 0, canvas.width, canvas.height).data,
          }
        : {}),
      url: canvas.toDataURL(file.type, 0.92),
      ratio: canvas.height / canvas.width,
    };
  } finally {
    bitmap.close();
  }
}
