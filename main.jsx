import React, { useState as state, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import * as js from "pdfjs-dist";
import worker from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { PDFDocument, rgb, degrees } from "pdf-lib";
import {
  Layers,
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
    [mode, tool] = state("Ler"),
    [str, input] = state("Minha nota"),
    [busy, lock] = state(false);
  const file = useRef(),
    area = useRef();
  const { doc, name, list, i } = data || {};
  async function show(bytes, name, list, i, num) {
    const doc = await js.getDocument({
      data: bytes.slice(),
      isEvalSupported: false,
    }).promise;
    set({ doc, name, list, i });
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
        "Não foi possível concluir. Use um PDF válido e sem senha. " +
          e.message,
      );
    } finally {
      lock(false);
    }
  }
  function open(f) {
    if (
      !f ||
      (data?.i &&
        !confirm("Abrir outro arquivo e descartar as edições atuais?"))
    )
      return;
    run(async () => {
      let b = new Uint8Array(await f.arrayBuffer());
      await show(b, f.name, [b], 0, 1);
      tool("Ler");
      zoom(1);
    });
  }
  useEffect(() => {
    fetch("/Guia.pdf")
      .then((r) => r.blob())
      .then((b) => open(new File([b], "Guia.pdf")));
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
    if (mode === "Ler" || busy) return;
    const v = e.target.view;
    if (!v) return;
    const [x, y] = v.convertToPdfPoint(
      e.nativeEvent.offsetX,
      e.nativeEvent.offsetY,
    );
    change((p) => {
      const angle = p.getRotation().angle;
      if (mode === "Texto")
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
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([list[i]], { type: "application/pdf" }),
    );
    a.download = name.replace(/\.pdf$/i, "") + "-editado.pdf";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  if (!doc) return <p>Carregando Folha PDF…</p>;
  return (
    <fieldset disabled={busy}>
      <header>
        <strong>
          <Layers /> Folha PDF
        </strong>
        <span>{name}</span>
        <input
          hidden
          type="file"
          accept=".pdf"
          ref={file}
          onChange={(e) => {
            open(e.target.files[0]);
            e.target.value = "";
          }}
        />
        <button onClick={() => file.current.click()}>
          <FolderOpen />
          Abrir PDF
        </button>
        <button className="primary" onClick={save}>
          <Download />
          Exportar PDF
        </button>
      </header>
      <nav>
        {[
          ["Ler", MousePointer2],
          ["Texto", Type],
          ["Destacar", Highlighter],
        ].map(([m, I]) => (
          <button
            key={m}
            className={mode === m ? "on" : ""}
            onClick={() => tool(m)}
          >
            <I />
            {m}
          </button>
        ))}
        {mode === "Texto" && (
          <input
            aria-label="Nota"
            value={str}
            onChange={(e) => input(e.target.value)}
          />
        )}
        <hr />
        {[
          [-1, Undo2, "Desfazer"],
          [1, Redo2, "Refazer"],
        ].map(([k, I, t]) => (
          <button
            key={k}
            title={t}
            disabled={!list[i + k]}
            onClick={() => run(() => show(list[i + k], name, list, i + k, n))}
          >
            <I />
          </button>
        ))}
        <button
          title="Girar"
          onClick={() =>
            change((p) =>
              p.setRotation(degrees((p.getRotation().angle + 90) % 360)),
            )
          }
        >
          <RotateCw />
        </button>
        <button
          title="Excluir página"
          disabled={doc.numPages === 1}
          onClick={() =>
            confirm("Excluir esta página?") &&
            change((p, d) => d.removePage(n - 1))
          }
        >
          <Trash2 />
        </button>
        <hr />
        <button title="Reduzir" onClick={() => zoom(Math.max(0.25, z - 0.25))}>
          <Minus />
        </button>
        {z * 100}%
        <button title="Ampliar" onClick={() => zoom(Math.min(3, z + 0.25))}>
          <Plus />
        </button>
      </nav>
      <section>
        <aside>
          Páginas · {doc.numPages}
          {Array.from(
            { length: Math.min(9, doc.numPages) },
            (_, j) => j + Math.max(1, Math.min(n - 4, doc.numPages - 8)),
          ).map((j) => (
            <button
              key={j}
              className={j === n ? "on" : ""}
              onClick={() => page(j)}
            >
              <Sheet doc={doc} n={j} />
              {j}
            </button>
          ))}
        </aside>
        <main
          ref={area}
          style={{ cursor: mode === "Ler" ? "auto" : "crosshair" }}
        >
          <Sheet doc={doc} n={n} zoom={z} edit={edit} />
        </main>
      </section>
      <footer>
        <ShieldCheck />
        Processamento local
        <span>
          {mode === "Ler"
            ? ""
            : mode === "Texto"
              ? "Clique para inserir o texto"
              : "Clique no início do trecho para marcar"}
        </span>
        <button title="Anterior" disabled={n === 1} onClick={() => page(n - 1)}>
          <ChevronLeft />
        </button>
        {n} / {doc.numPages}
        <button
          title="Próxima"
          disabled={n === doc.numPages}
          onClick={() => page(n + 1)}
        >
          <ChevronRight />
        </button>
      </footer>
    </fieldset>
  );
}
createRoot(document.querySelector("#root")).render(<App />);
