import { useLayoutEffect, useRef, useState } from "react";
import {
  AnnotationEditorType,
  AnnotationMode,
  GlobalWorkerOptions,
  getDocument,
} from "pdfjs-dist";
import worker from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import {
  EventBus,
  PDFLinkService,
  PDFFindController,
  PDFViewer,
  ScrollMode,
  FindState,
} from "pdfjs-dist/web/pdf_viewer.mjs";
import "pdfjs-dist/web/pdf_viewer.css";

GlobalWorkerOptions.workerSrc = worker;

export async function openDocument(bytes, password) {
  const task = getDocument({
    data: bytes.slice(),
    password,
    isEvalSupported: false,
    // Avoid eager PDFViewer page initialization on larger local files.
    disableAutoFetch: bytes.byteLength > 4 * 1024 * 1024,
  });
  try {
    return await task.promise;
  } catch (error) {
    await task.destroy();
    throw error;
  }
}

// Keep 100% at one CSS pixel per PDF point, matching the original Nubo reader.
const unit = 72 / 96;
function setScale(viewer, zoom) {
  if (!viewer?.pagesCount || !viewer.getPageView(0)) return;
  if (zoom === "fit") viewer.currentScaleValue = "page-width";
  else viewer.currentScale = zoom * unit;
}

function find(bus, query, previous, again) {
  if (!query.trim()) return bus.dispatch("findbarclose", {});
  bus.dispatch("find", {
    query: query.trim(),
    type: again ? "again" : "",
    findPrevious: previous,
    highlightAll: true,
    caseSensitive: false,
    matchDiacritics: false,
    entireWord: false,
    phraseSearch: true,
  });
}

export function useReader(data, continuous, zoom, query) {
  const container = useRef(null);
  const current = useRef(null);
  const [page, setPage] = useState(1);
  const [scale, setScaleLabel] = useState(1);
  const [matches, setMatches] = useState("");
  const [renderError, setRenderError] = useState("");
  const doc = data?.doc;

  useLayoutEffect(() => {
    if (!doc) return;
    const host = container.current;
    const bus = new EventBus();
    const links = new PDFLinkService({ eventBus: bus });
    links.externalLinkEnabled = false;
    const finder = new PDFFindController({
      eventBus: bus,
      linkService: links,
      delay: 160,
    });
    const controller = new AbortController();
    const { signal } = controller;
    const viewer = new PDFViewer({
      container: host,
      eventBus: bus,
      linkService: links,
      findController: finder,
      abortSignal: signal,
      annotationEditorMode: AnnotationEditorType.DISABLE,
      annotationMode: AnnotationMode.ENABLE,
      enableAutoLinking: false,
      enableSelectionRendering: false,
      enableDetailCanvas: false,
      maxCanvasPixels: 16 * 1024 * 1024,
      supportsPinchToZoom: false,
    });
    links.setViewer(viewer);
    links.setDocument(doc);
    const reader = { viewer, bus, zoom, continuous, query };
    current.current = reader;
    const on = (event, fn) => bus.on(event, fn, { signal });
    setRenderError("");
    setPage(data.start);
    on("pagesinit", () => {
      viewer.scrollMode = reader.continuous
        ? ScrollMode.VERTICAL
        : ScrollMode.PAGE;
      viewer.currentPageNumber = data.start;
      setScale(viewer, reader.zoom);
      viewer.currentPageNumber = data.start;
      host.scrollLeft = 0;
      if (data.position) {
        host.scrollTop = data.position.top;
        host.scrollLeft = data.position.left;
      } else if (data.start === 1) host.scrollTop = 0;
      if (reader.query) find(bus, reader.query, false, false);
    });
    on("pagechanging", ({ pageNumber }) => setPage(pageNumber));
    on("scalechanging", ({ scale }) => setScaleLabel(scale / unit));
    on("pagerendered", ({ error }) => {
      if (error)
        setRenderError("A page could not be displayed. Try a different PDF.");
    });
    function count({ matchesCount, state }) {
      if (!reader.query.trim()) return;
      if (state === FindState.PENDING) setMatches("Searching…");
      else if (matchesCount.total)
        setMatches({ n: matchesCount.current, total: matchesCount.total });
      else if (state === FindState.NOT_FOUND) setMatches("No results");
    }
    on("updatefindmatchescount", count);
    on("updatefindcontrolstate", count);
    viewer.setDocument(doc);
    const resize = new ResizeObserver(() => {
      if (reader.zoom === "fit") setScale(viewer, "fit");
      if (viewer.getPageView(0)) viewer.update();
    });
    resize.observe(host);
    return () => {
      resize.disconnect();
      controller.abort();
      viewer.setDocument(null);
      links.setDocument(null);
      current.current = null;
      doc.loadingTask.destroy();
    };
  }, [doc]);

  useLayoutEffect(() => {
    const reader = current.current;
    if (!reader || reader.zoom === zoom) return;
    reader.zoom = zoom;
    setScale(reader.viewer, zoom);
  }, [zoom]);

  useLayoutEffect(() => {
    const reader = current.current;
    if (!reader || reader.continuous === continuous) return;
    reader.continuous = continuous;
    reader.viewer.scrollMode = continuous
      ? ScrollMode.VERTICAL
      : ScrollMode.PAGE;
  }, [continuous]);

  useLayoutEffect(() => {
    const reader = current.current;
    if (!reader) return;
    reader.query = query;
    setMatches(query.trim() ? "Searching…" : "");
    if (reader.viewer.getPageView(0)) find(reader.bus, query, false, false);
  }, [query, doc]);

  function go(n) {
    const viewer = current.current?.viewer;
    if (viewer?.getPageView(0))
      viewer.currentPageNumber = Math.max(1, Math.min(doc.numPages, n));
  }
  function nextMatch(previous) {
    if (current.current) find(current.current.bus, query, previous, true);
  }
  function point(element, x, y) {
    const box = element.getBoundingClientRect();
    const index = Number(element.dataset.pageNumber) - 1;
    const { viewport } = current.current.viewer.getPageView(index);
    const [px, py] = viewport.convertToPdfPoint(
      ((x - box.left - element.clientLeft) * viewport.width) /
        element.clientWidth,
      ((y - box.top - element.clientTop) * viewport.height) /
        element.clientHeight,
    );
    return { index, x: px, y: py };
  }

  // Whole-layer bounding boxes can span page margins. Measure only selected
  // characters, including text runs split by the search result markup.
  function selection() {
    const selected = window.getSelection();
    if (!selected?.rangeCount || selected.isCollapsed) return [];
    const range = selected.getRangeAt(0);
    if (!container.current?.contains(range.commonAncestorContainer)) return [];
    const marks = [];
    for (const layer of container.current.querySelectorAll(".textLayer")) {
      if (!range.intersectsNode(layer)) continue;
      const element = layer.closest(".page");
      const walker = document.createTreeWalker(layer, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (!range.intersectsNode(node) || !node.textContent.trim()) continue;
        const piece = document.createRange();
        piece.selectNodeContents(node);
        if (range.startContainer === node)
          piece.setStart(node, range.startOffset);
        if (range.endContainer === node) piece.setEnd(node, range.endOffset);
        if (!piece.toString().trim()) continue;
        for (const rect of piece.getClientRects()) {
          if (rect.width < 0.1 || rect.height < 0.1) continue;
          const a = point(element, rect.left, rect.top);
          const b = point(element, rect.right, rect.bottom);
          marks.push({
            index: a.index,
            x: Math.min(a.x, b.x),
            y: Math.min(a.y, b.y),
            width: Math.abs(b.x - a.x),
            height: Math.abs(b.y - a.y),
          });
        }
      }
    }
    return marks;
  }
  return {
    container,
    go,
    page,
    scale,
    selection,
    point,
    matches,
    nextMatch,
    renderError,
  };
}
