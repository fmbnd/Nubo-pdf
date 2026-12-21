import { createWorker } from "tesseract.js";

export async function recognize(doc, number, code, signal, progress) {
  if (!["por", "eng"].includes(code)) throw Error("Unsupported OCR language.");
  const page = await doc.getPage(number);
  signal.throwIfAborted();
  const size = page.getViewport({ scale: 1 });
  const scale = Math.min(
    3,
    3000 / Math.max(size.width, size.height),
    Math.sqrt(7000000 / (size.width * size.height)),
  );
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const task = page.render({
    viewport,
    canvasContext: canvas.getContext("2d"),
  });
  let worker, timer, fail;
  const failure = new Promise((_, reject) => {
    fail = reject;
  });
  const cancel = () => {
    task.cancel();
    fail(new Error("Recognition canceled."));
  };
  signal.addEventListener("abort", cancel, { once: true });
  try {
    await Promise.race([task.promise, failure]);
    signal.throwIfAborted();
    const path = new URL("./ocr/", location.href).href;
    // The library can report a model loading error via the callback without
    // rejecting initialization. Keep the dialog responsive in that case.
    timer = setTimeout(
      () => fail(Error("Recognition timed out. Try a smaller page.")),
      120000,
    );
    const initializing = createWorker(code, 1, {
      workerPath: path + "worker.min.js",
      corePath: path + "tesseract-core-lstm.wasm.js",
      workerBlobURL: false,
      cacheMethod: "none",
      langPath: path,
      logger: ({ status, progress: part }) => {
        if (!signal.aborted && status === "recognizing text")
          progress(Math.round(part * 100));
      },
      errorHandler: () =>
        fail(Error("Could not read this page with the local OCR model.")),
    });
    initializing.then(
      (w) => {
        if (signal.aborted) w.terminate();
      },
      () => {},
    );
    worker = await Promise.race([initializing, failure]);
    signal.throwIfAborted();
    const result = await Promise.race([worker.recognize(canvas), failure]);
    return result.data.text.trim();
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", cancel);
    await worker?.terminate();
    canvas.width = canvas.height = 0;
  }
}
