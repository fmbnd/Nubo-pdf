import { createWorker } from "tesseract.js";
import { transcript } from "./search-layer";

async function readPage(page, worker, signal) {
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
  const cancel = () => task.cancel();
  signal.addEventListener("abort", cancel, { once: true });
  try {
    await task.promise;
    signal.throwIfAborted();
    const { data } = await worker.recognize(
      canvas,
      {},
      { text: true, blocks: true },
    );
    return transcript(data, viewport);
  } finally {
    signal.removeEventListener("abort", cancel);
    canvas.width = canvas.height = 0;
  }
}

// Reuse one local worker and render one page at a time. A document pass
// skips existing text layers, including ones added by an earlier OCR pass.
export async function recognize(doc, number, code, signal, progress) {
  if (!["por", "eng"].includes(code)) throw Error("Unsupported OCR language.");
  signal.throwIfAborted();
  const path = new URL("./ocr/", location.href).href;
  let worker,
    timer,
    fail,
    current = number || 1,
    finished = false;
  const failure = new Promise((_, reject) => {
    fail = reject;
  });
  const cancel = () => fail(new Error("Recognition canceled."));
  signal.addEventListener("abort", cancel, { once: true });
  const timed = (promise) => {
    clearTimeout(timer);
    timer = setTimeout(
      () => fail(Error("Recognition timed out. Try a smaller page.")),
      120000,
    );
    return Promise.race([promise, failure]);
  };
  try {
    const scans = [];
    let skipped = 0;
    for (; current <= (number || doc.numPages); current++) {
      signal.throwIfAborted();
      progress(current, 0);
      const page = await timed(doc.getPage(current));
      const content = await timed(page.getTextContent());
      const hasText = content.items.some((item) => item.str?.trim());
      if (hasText && !number) {
        skipped++;
        continue;
      }
      if (!worker) {
        const initializing = createWorker(code, 1, {
          workerPath: path + "worker.min.js",
          corePath: path + "tesseract-core-lstm.wasm.js",
          workerBlobURL: false,
          cacheMethod: "none",
          langPath: path,
          logger: ({ status, progress: part }) => {
            if (!signal.aborted && status === "recognizing text")
              progress(current, Math.round(part * 100));
          },
          errorHandler: () =>
            fail(Error("Could not read this page with the local OCR model.")),
        });
        initializing.then(
          (w) => {
            if (finished) w.terminate();
          },
          () => {},
        );
        worker = await timed(initializing);
      }
      signal.throwIfAborted();
      const scan = await timed(readPage(page, worker, signal));
      if (scan.text) scans.push({ ...scan, number: current, hasText });
    }
    return { scans, skipped };
  } finally {
    finished = true;
    clearTimeout(timer);
    signal.removeEventListener("abort", cancel);
    await worker?.terminate();
  }
}
