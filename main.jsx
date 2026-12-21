import React, { useState as state, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import * as js from "pdfjs-dist";
import worker from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { PDFDocument, rgb, degrees } from "pdf-lib";
import {
  FileText,
  PanelLeft,
  Maximize2,
  LockKeyhole,
  LockKeyholeOpen,
  FolderOpen,
  Download,
  MousePointer2,
  Type,
  Highlighter,
  Undo2,
  Redo2,
  RotateCw,
  Trash2,
  Minus,
  Plus,
  ShieldCheck,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import "./brand.css";
import "./style.css";
import ProtectionDialog from "./ProtectionDialog";
import { download } from "./download";
js.GlobalWorkerOptions.workerSrc = worker;
function Sheet({ doc, n, zoom = 0, edit, onWidth }) {
  const ref = useRef();
  useEffect(() => {
    let active = true,
      task;
    doc
      .getPage(n)
      .then((p) => {
        if (!active) return;
        const c = ref.current,
          v = p.getViewport({ scale: 1 }),
          s = zoom || 112 / v.width;
        onWidth?.(v.width);
        c.view = p.getViewport({ scale: s });
        c.width = c.view.width * 2;
        c.height = c.view.height * 2;
        c.style.width = c.view.width + "px";
        task = p.render({
          canvasContext: c.getContext("2d"),
          viewport: p.getViewport({ scale: s * 2 }),
        });
        return task.promise;
      })
      .catch((e) => {
        if (active) alert(e.message);
      });
    return () => {
      active = false;
      task?.cancel();
    };
  }, [doc, n, zoom, onWidth]);
  return <canvas ref={ref} onClick={edit} />;
}
function App() {
  const [data, set] = state(null),
    [n, page] = state(1),
    [z, zoom] = state(1),
    [mode, tool] = state("Read"),
    [str, input] = state("My note"),
    [busy, lock] = state(false);
  const [thumbnails, toggleThumbnails] = state(true);
  const [fitWidth, setFitWidth] = state(window.innerWidth < 720);
  const [pageWidth, setPageWidth] = state(null);
  const [available, setAvailable] = state(null);
  const [protection, setProtection] = state(null);
  const file = useRef(),
    area = useRef();
  const { doc, name, list, i } = data || {};
  useEffect(() => {
    if (!doc) return;
    const observer = new ResizeObserver(([entry]) =>
      setAvailable(entry.contentRect.width),
    );
    observer.observe(area.current);
    return () => observer.disconnect();
  }, [doc]);
  const scale =
    fitWidth && available && pageWidth ? Math.min(available / pageWidth, 3) : z;
  function adjustZoom(delta) {
    setFitWidth(false);
    zoom(Math.max(0.25, Math.min(3, scale + delta)));
  }
  async function show(bytes, name, list, i, num, unlocked = data?.unlocked) {
    const doc = await js.getDocument({
      data: bytes.slice(),
      isEvalSupported: false,
    }).promise;
    set({ doc, name, list, i, unlocked });
    page(Math.min(num, doc.numPages));
  }
  useEffect(
    () => () => {
      doc?.loadingTask.destroy();
    },
    [doc],
  );
  useEffect(() => {
    area.current?.scrollTo(0, 0);
  }, [n]);
  async function run(f) {
    lock(true);
    try {
      await f();
    } catch (e) {
      alert(
        "Could not complete this action. Check that the PDF is valid and has no password. " +
          e.message,
      );
    } finally {
      lock(false);
    }
  }
  async function replaceDocument(bytes, filename, unlocked) {
    await show(bytes, filename, [bytes], 0, 1, unlocked);
    tool("Read");
    input("My note");
    setFitWidth(window.innerWidth < 720);
    zoom(1);
  }
  function canReplace() {
    return (
      !data?.i || confirm("Open another file and discard your current edits?")
    );
  }
  function open(f) {
    if (!f) return;
    if (/\.age$/i.test(f.name)) {
      setProtection({ file: f });
    } else if (canReplace()) {
      run(async () =>
        replaceDocument(new Uint8Array(await f.arrayBuffer()), f.name, false),
      );
    }
  }
  useEffect(() => {
    fetch("./Guide.pdf")
      .then((r) => r.blob())
      .then((b) => open(new File([b], "Guide.pdf")));
  }, []);
  function change(fn) {
    run(async () => {
      const d = await PDFDocument.load(list[i]);
      fn(d.getPage(n - 1), d);
      const b = await d.save();
      const history = [...list.slice(0, i + 1), b].slice(-16);
      await show(b, name, history, history.length - 1, n);
    });
  }
  function edit(e) {
    if (mode === "Read" || busy) return;
    const v = e.target.view;
    if (!v) return;
    const [x, y] = v.convertToPdfPoint(
      e.nativeEvent.offsetX,
      e.nativeEvent.offsetY,
    );
    change((p) => {
      const angle = p.getRotation().angle;
      if (mode === "Add note")
        p.drawText(str, {
          x,
          y,
          size: 16,
          rotate: degrees(angle),
          color: rgb(0.06, 0.18, 0.45),
        });
      else
        p.drawRectangle({
          x,
          y,
          width: 135,
          height: 17,
          rotate: degrees(angle),
          color: rgb(1, 0.82, 0),
          opacity: 0.42,
        });
    });
  }
  function save() {
    if (
      data.unlocked &&
      !confirm("Export an unencrypted PDF? Anyone with this copy can read it.")
    )
      return;
    download(
      list[i],
      name.replace(/\.pdf$/i, "") + "-edited.pdf",
      "application/pdf",
    );
  }
  if (!doc) return <p>Loading Nubo PDF…</p>;
  return (
    <fieldset disabled={busy} className="workspace">
      <header>
        <a
          className="wordmark"
          href="./"
          onClick={(e) => {
            if (
              data.i &&
              !confirm("Return home and discard your current edits?")
            )
              e.preventDefault();
          }}
        >
          <img src="./brand/nubo.svg" alt="" />
          <b>
            Nubo <em>PDF</em>
          </b>
        </a>
        <div className="filename">
          <FileText aria-hidden="true" />
          <span title={name}>{name}</span>
        </div>
        <input
          hidden
          type="file"
          accept=".pdf,.age"
          ref={file}
          onChange={(e) => {
            open(e.target.files[0]);
            e.target.value = "";
          }}
        />
        <button
          title="Open a PDF or an encrypted .age file"
          onClick={() => file.current.click()}
        >
          <FolderOpen />
          Open PDF
        </button>
        <button
          className={data.unlocked ? "primary" : "protect-action"}
          onClick={() => setProtection({})}
        >
          <LockKeyhole /> Protect
        </button>
        <button className={data.unlocked ? "" : "primary"} onClick={save}>
          <Download />
          {data.unlocked ? "Export unencrypted PDF" : "Export PDF"}
        </button>
      </header>
      <nav aria-label="PDF tools">
        <div className="toolbar-start">
          <button
            aria-label="Page thumbnails"
            aria-pressed={thumbnails}
            title="Page thumbnails"
            className="toggle"
            onClick={() => toggleThumbnails(!thumbnails)}
          >
            <PanelLeft />
          </button>
          <button
            className="icon"
            title="Undo"
            aria-label="Undo"
            disabled={!list[i - 1]}
            onClick={() => run(() => show(list[i - 1], name, list, i - 1, n))}
          >
            <Undo2 />
          </button>
          <button
            className="icon"
            title="Redo"
            aria-label="Redo"
            disabled={!list[i + 1]}
            onClick={() => run(() => show(list[i + 1], name, list, i + 1, n))}
          >
            <Redo2 />
          </button>
        </div>
        <div className="toolbar-center">
          {[
            ["Read", MousePointer2],
            ["Add note", Type],
            ["Highlight", Highlighter],
          ].map(([m, I]) => (
            <button
              key={m}
              aria-pressed={mode === m}
              className={mode === m ? "on" : ""}
              onClick={() => tool(m)}
            >
              <I />
              {m}
            </button>
          ))}
          <hr />
          <button
            title="Rotate page clockwise"
            aria-label="Rotate page clockwise"
            onClick={() =>
              change((p) =>
                p.setRotation(degrees((p.getRotation().angle + 90) % 360)),
              )
            }
          >
            <RotateCw />
          </button>
          <button
            title="Delete page"
            aria-label="Delete page"
            disabled={doc.numPages === 1}
            onClick={() =>
              confirm("Delete this page?") &&
              change((p, d) => d.removePage(n - 1))
            }
          >
            <Trash2 />
          </button>
        </div>
        <div className="toolbar-end">
          <button
            title="Zoom out"
            aria-label="Zoom out"
            disabled={scale <= 0.25}
            onClick={() => adjustZoom(-0.25)}
          >
            <Minus />
          </button>
          <button
            className="scale"
            aria-label="Reset zoom"
            title="Reset zoom"
            onClick={() => {
              setFitWidth(false);
              zoom(1);
            }}
          >
            {Math.round(scale * 100)}%
          </button>
          <button
            title="Zoom in"
            aria-label="Zoom in"
            disabled={scale >= 3}
            onClick={() => adjustZoom(0.25)}
          >
            <Plus />
          </button>
          <hr />
          <button
            title="Fit to width"
            aria-label="Fit to width"
            aria-pressed={fitWidth}
            onClick={() => setFitWidth(!fitWidth)}
          >
            <Maximize2 />
          </button>
        </div>
        {mode === "Add note" && (
          <div className="note">
            <label>
              Note text
              <input
                autoFocus
                aria-label="Note text"
                value={str}
                onFocus={(e) => e.target.select()}
                onChange={(e) => input(e.target.value)}
              />
            </label>
          </div>
        )}
      </nav>
      <section>
        {thumbnails && (
          <aside aria-label="Page thumbnails">
            <div className="pages-label">
              Pages <span>{doc.numPages}</span>
            </div>
            {Array.from(
              { length: Math.min(9, doc.numPages) },
              (_, j) => j + Math.max(1, Math.min(n - 4, doc.numPages - 8)),
            ).map((j) => (
              <button
                key={j}
                aria-label={`Go to page ${j}`}
                aria-current={j === n ? "page" : undefined}
                className={j === n ? "on" : ""}
                onClick={() => page(j)}
              >
                <Sheet doc={doc} n={j} />
                {j}
              </button>
            ))}
          </aside>
        )}
        <main
          aria-label={`Page ${n} of ${doc.numPages}`}
          tabIndex={0}
          ref={area}
          style={{ cursor: mode === "Read" ? "auto" : "crosshair" }}
        >
          <Sheet
            doc={doc}
            n={n}
            zoom={scale}
            edit={edit}
            onWidth={setPageWidth}
          />
        </main>
      </section>
      <footer>
        <div className="privacy-status">
          {data.unlocked ? (
            <>
              <LockKeyholeOpen />
              Unlocked in this tab
            </>
          ) : (
            <>
              <ShieldCheck />
              Processed on this device
            </>
          )}
        </div>
        <span role="status">
          {mode === "Read"
            ? ""
            : mode === "Add note"
              ? "Click the page to place your note."
              : "Click where the highlight should start."}
        </span>
        <div className="pagination">
          <button
            title="Previous page"
            aria-label="Previous page"
            disabled={n === 1}
            onClick={() => page(n - 1)}
          >
            <ChevronLeft />
          </button>
          <span>
            Page {n} of {doc.numPages}
          </span>
          <button
            title="Next page"
            aria-label="Next page"
            disabled={n === doc.numPages}
            onClick={() => page(n + 1)}
          >
            <ChevronRight />
          </button>
        </div>
      </footer>
      {protection && (
        <ProtectionDialog
          pdf={list[i]}
          initialFile={protection.file}
          onClose={() => setProtection(null)}
          onUnlock={async (bytes) => {
            if (canReplace())
              await replaceDocument(bytes, "Unlocked.pdf", true);
          }}
        />
      )}
    </fieldset>
  );
}
createRoot(document.querySelector("#root")).render(<App />);
