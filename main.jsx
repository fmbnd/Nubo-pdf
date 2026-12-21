import React, { useState as state, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import * as js from "pdfjs-dist";
import worker from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { PDFDocument, rgb, degrees } from "pdf-lib";
import {
  Layers,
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
import "./style.css";
import ProtectionDialog from "./ProtectionDialog";
import { download } from "./download";
js.GlobalWorkerOptions.workerSrc = worker;
function Sheet({ doc, n, zoom = 0, edit }) {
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
  }, [doc, n, zoom]);
  return <canvas ref={ref} onClick={edit} />;
}
function App() {
  const [data, set] = state(null),
    [n, page] = state(1),
    [z, zoom] = state(1),
    [mode, tool] = state("Read"),
    [str, input] = state("My note"),
    [busy, lock] = state(false);
  const [protection, setProtection] = state(null);
  const file = useRef(),
    area = useRef();
  const { doc, name, list, i } = data || {};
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
    fetch("/Guide.pdf")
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
    <fieldset disabled={busy}>
      <header>
        <strong>
          <Layers /> Nubo PDF
        </strong>
        <span>{name}</span>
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
        {mode === "Add note" && (
          <input
            aria-label="Note text"
            value={str}
            onChange={(e) => input(e.target.value)}
          />
        )}
        <hr />
        {[
          [-1, Undo2, "Undo"],
          [1, Redo2, "Redo"],
        ].map(([k, I, t]) => (
          <button
            key={k}
            title={t}
            aria-label={t}
            disabled={!list[i + k]}
            onClick={() => run(() => show(list[i + k], name, list, i + k, n))}
          >
            <I />
          </button>
        ))}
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
        <hr />
        <button
          title="Zoom out"
          aria-label="Zoom out"
          onClick={() => zoom(Math.max(0.25, z - 0.25))}
        >
          <Minus />
        </button>
        {z * 100}%
        <button
          title="Zoom in"
          aria-label="Zoom in"
          onClick={() => zoom(Math.min(3, z + 0.25))}
        >
          <Plus />
        </button>
      </nav>
      <section>
        <aside aria-label="Page thumbnails">
          Pages · {doc.numPages}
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
        <main
          aria-label={`Page ${n} of ${doc.numPages}`}
          ref={area}
          style={{ cursor: mode === "Read" ? "auto" : "crosshair" }}
        >
          <Sheet doc={doc} n={n} zoom={z} edit={edit} />
        </main>
      </section>
      <footer>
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
        <span role="status">
          {mode === "Read"
            ? ""
            : mode === "Add note"
              ? "Click the page to place your note."
              : "Click where the highlight should start."}
        </span>
        <button
          title="Previous page"
          aria-label="Previous page"
          disabled={n === 1}
          onClick={() => page(n - 1)}
        >
          <ChevronLeft />
        </button>
        {n} / {doc.numPages}
        <button
          title="Next page"
          aria-label="Next page"
          disabled={n === doc.numPages}
          onClick={() => page(n + 1)}
        >
          <ChevronRight />
        </button>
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
