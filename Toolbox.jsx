import React, { useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  X,
  Layers,
  TextCursorInput,
  FilePenLine,
  Signature,
  ImagePlus,
  ScanText,
  Archive,
  PanelsTopLeft,
} from "lucide-react";
import {
  textAction,
  listFields,
  fillFields,
  organize,
  imageSource,
  compress,
} from "./editing";
import { download } from "./download";
import "./toolbox.css";

const tools = {
  text: [TextCursorInput, "Edit text", "Replace a line on this page"],
  form: [FilePenLine, "Fill forms", "Update PDF fields"],
  sign: [Signature, "Sign", "Draw a handwritten signature"],
  image: [ImagePlus, "Add image", "Place a PNG or JPEG"],
  pages: [Layers, "Organize pages", "Move, merge or extract pages"],
  ocr: [ScanText, "Recognize text", "Read a scan with local OCR"],
  compress: [Archive, "Compress PDF", "Optimize document structure"],
};
function SignaturePad({ onDraw }) {
  const canvas = useRef();
  const drawing = useRef(false);
  function draw(e, start) {
    const el = canvas.current;
    const box = el.getBoundingClientRect();
    const x = ((e.clientX - box.left) * el.width) / box.width;
    const y = ((e.clientY - box.top) * el.height) / box.height;
    const ctx = el.getContext("2d");
    if (start) {
      el.setPointerCapture(e.pointerId);
      drawing.current = true;
      ctx.strokeStyle = "#12315e";
      ctx.lineWidth = 4;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(x, y);
    } else if (drawing.current) {
      ctx.lineTo(x, y);
      ctx.stroke();
    }
  }
  function finish() {
    if (!drawing.current) return;
    drawing.current = false;
    const el = canvas.current;
    // Crop the transparent space around the ink for accurate placement.
    const pixels = el
      .getContext("2d")
      .getImageData(0, 0, el.width, el.height).data;
    let l = el.width,
      t = el.height,
      r = 0,
      b = 0;
    for (let i = 3; i < pixels.length; i += 4)
      if (pixels[i]) {
        const x = (i >> 2) % el.width,
          y = Math.floor((i >> 2) / el.width);
        l = Math.min(l, x);
        r = Math.max(r, x);
        t = Math.min(t, y);
        b = Math.max(b, y);
      }
    if (r <= l || b <= t) return;
    const cropped = document.createElement("canvas");
    cropped.width = r - l + 1;
    cropped.height = b - t + 1;
    cropped.getContext("2d").drawImage(el, -l, -t);
    onDraw({ url: cropped.toDataURL(), ratio: cropped.height / cropped.width });
  }
  return (
    <>
      <p>
        Draw below using a mouse, stylus or finger. This adds a visible mark
        without verifying your identity.
      </p>
      <canvas
        ref={canvas}
        className="signature-pad"
        width="940"
        height="310"
        aria-label="Draw your signature"
        onPointerDown={(e) => draw(e, true)}
        onPointerMove={(e) => draw(e, false)}
        onPointerUp={finish}
        onPointerCancel={finish}
      />
      <button
        className="reset-ink"
        onClick={() => {
          canvas.current.getContext("2d").clearRect(0, 0, 940, 310);
          onDraw(null);
        }}
      >
        Clear signature
      </button>
    </>
  );
}

function Tool({ kind, bytes, page, doc, unlocked, apply, place, register }) {
  const [pending, setPending] = useState(kind === "text" || kind === "form");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [fields, setFields] = useState([]);
  const [rows, setRows] = useState([]);
  const [choice, setChoice] = useState(0);
  const [value, setValue] = useState("");
  const [asset, setAsset] = useState(null);
  const [size, setSize] = useState(kind === "sign" ? 24 : 35);
  const [operation, setOperation] = useState("move");
  const [target, setTarget] = useState(String(page));
  const [other, setOther] = useState(null);
  const [language, setLanguage] = useState("por");
  const [result, setResult] = useState("");
  const [optimized, setOptimized] = useState(null);
  const [controller] = useState(() => new AbortController());
  const { signal } = controller;
  async function run(fn) {
    setPending(true);
    setMessage("");
    setError("");
    try {
      await fn();
    } catch (e) {
      if (!signal.aborted)
        setError(
          /WinAnsi/.test(e?.message)
            ? "This form cannot display those characters. Try Latin text."
            : e?.message || "Could not process this file. Try another PDF.",
        );
    } finally {
      if (!signal.aborted) setPending(false);
    }
  }
  useEffect(() => {
    if (kind === "text")
      run(async () => {
        const list = await textAction(bytes, page, null, signal);
        setRows(list);
        setValue(list[0]?.value || "");
      });
    if (kind === "form") run(async () => setFields(await listFields(bytes)));
    return () => controller.abort();
  }, []);
  async function commit(next, number = page, keep = true) {
    if (signal.aborted) return;
    register(true);
    try {
      await apply(next, number, keep);
    } finally {
      register(false);
    }
  }
  function updateField(i, next) {
    setFields(fields.map((item, j) => (j === i ? { ...item, next } : item)));
  }
  return (
    <div className="tool-body" aria-busy={pending}>
      {kind === "text" && (
        <>
          <p>
            Page {page} · Choose the text to change. The replacement must fit
            its original space and font. Inspect the exported copy. Never use
            this for redaction.
          </p>
          {rows.length > 0 ? (
            <>
              <label>
                Original text
                <select
                  value={choice}
                  onChange={(e) => {
                    const i = Number(e.target.value);
                    setChoice(i);
                    setValue(rows[i].value);
                    setError("");
                  }}
                >
                  {rows.map((r, i) => (
                    <option key={r.id} value={i}>
                      {i + 1}. {r.value}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Replacement
                <input
                  value={value}
                  maxLength={4096}
                  onChange={(e) => setValue(e.target.value)}
                />
              </label>
              <button
                className="primary"
                disabled={
                  pending ||
                  !value.trim() ||
                  value.trim() === rows[choice]?.value
                }
                onClick={() =>
                  run(async () =>
                    commit(
                      await textAction(
                        bytes,
                        page,
                        { id: rows[choice].id, value },
                        signal,
                      ),
                    ),
                  )
                }
              >
                Replace text
              </button>
            </>
          ) : (
            !pending &&
            !error && (
              <p>
                There is no editable text on this page. Use Recognize text for
                scans.
              </p>
            )
          )}
        </>
      )}
      {kind === "form" && (
        <>
          <p>
            Update supported form fields. Check the values in the exported PDF
            before sharing it.
          </p>
          {fields.map((f, i) => {
            const val = f.next ?? f.value;
            const props = {
              value: val,
              onChange: (e) => updateField(i, e.target.value),
            };
            return f.kind === "check" ? (
              <label className="check-field" key={f.name}>
                <input
                  type="checkbox"
                  checked={val}
                  onChange={(e) => updateField(i, e.target.checked)}
                />
                {f.name}
              </label>
            ) : (
              <label key={f.name}>
                {f.name}
                {f.kind === "select" ? (
                  <select {...props}>
                    <option value="">Choose a value</option>
                    {f.options.map((opt) => (
                      <option key={opt}>{opt}</option>
                    ))}
                  </select>
                ) : f.kind === "multiline" ? (
                  <textarea {...props} maxLength={f.limit} rows="3" />
                ) : (
                  <input {...props} maxLength={f.limit} />
                )}
              </label>
            );
          })}
          {fields.length ? (
            <button
              className="primary"
              disabled={
                pending ||
                !fields.some((f) => f.next !== undefined && f.next !== f.value)
              }
              onClick={() =>
                run(async () => commit(await fillFields(bytes, fields)))
              }
            >
              Apply form
            </button>
          ) : (
            !pending &&
            !error && (
              <p>
                This PDF has no supported editable fields. Use Add note on flat
                forms.
              </p>
            )
          )}
        </>
      )}
      {(kind === "sign" || kind === "image") && (
        <>
          {kind === "sign" ? (
            <SignaturePad onDraw={setAsset} />
          ) : (
            <>
              <label>
                Choose image
                <input
                  type="file"
                  accept="image/png,image/jpeg"
                  onChange={(e) => {
                    const f = e.target.files[0];
                    setAsset(null);
                    if (f) run(async () => setAsset(await imageSource(f)));
                  }}
                  disabled={pending}
                />
              </label>
              {asset && (
                <img
                  className="asset-preview"
                  src={asset.url}
                  alt="Image to place"
                />
              )}
            </>
          )}
          <label>
            Width · {size}% of the page
            <input
              type="range"
              min="8"
              max="90"
              value={size}
              onChange={(e) => setSize(Number(e.target.value))}
            />
          </label>
          <p>
            Click or tap the page to center the{" "}
            {kind === "sign" ? "signature" : "image"} there. To cancel, select
            Read or press Esc.
          </p>
          <button
            className="primary"
            disabled={!asset || pending}
            onClick={() => place({ ...asset, size: size / 100 })}
          >
            Place {kind === "sign" ? "signature" : "image"}
          </button>
        </>
      )}
      {kind === "pages" && (
        <>
          <p>
            Page {page} of {doc.numPages} · Changes apply to the working copy.
            Use Undo to reverse them.
          </p>
          <label>
            Action
            <select
              value={operation}
              onChange={(e) => {
                setOperation(e.target.value);
                setError("");
                setOther(null);
                setTarget(String(page));
              }}
            >
              <option value="move">Move current page</option>
              <option value="append">Append another PDF</option>
              <option value="extract">Extract pages</option>
            </select>
          </label>
          {operation === "append" ? (
            <label>
              PDF to append
              <input
                type="file"
                accept=".pdf"
                onChange={(e) => setOther(e.target.files[0])}
              />
            </label>
          ) : operation === "move" ? (
            <label>
              New position
              <input
                type="number"
                min="1"
                max={doc.numPages}
                value={target}
                onChange={(e) => setTarget(e.target.value)}
              />
            </label>
          ) : (
            <>
              <label>
                Pages to keep
                <input
                  placeholder="1, 3-5"
                  value={target}
                  onChange={(e) => setTarget(e.target.value)}
                />
              </label>
              <p>
                Only the chosen pages will remain in the working copy. The
                original file stays on your device. Bookmarks and document
                metadata may be lost.
              </p>
            </>
          )}
          <button
            className="primary"
            disabled={
              pending ||
              (operation === "append"
                ? !other
                : !target.trim() ||
                  (operation === "move" && Number(target) === page))
            }
            onClick={() =>
              run(async () => {
                const output = await organize(
                  bytes,
                  page,
                  operation,
                  operation === "append" ? other : target,
                );
                await commit(output.bytes, output.page, false);
              })
            }
          >
            {operation === "move"
              ? "Move page"
              : operation === "append"
                ? "Append PDF"
                : "Extract pages"}
          </button>
        </>
      )}
      {kind === "ocr" && (
        <>
          <p>
            Read page {page} on this device. Check names and numbers before
            using the text. This tool leaves the PDF unchanged.
          </p>
          <label>
            Document language
            <select
              disabled={pending}
              value={language}
              onChange={(e) => {
                setLanguage(e.target.value);
                setResult("");
                setMessage("");
              }}
            >
              <option value="por">Portuguese</option>
              <option value="eng">English</option>
            </select>
          </label>
          <button
            className="primary"
            disabled={pending}
            onClick={() =>
              run(async () => {
                setResult("");
                setMessage("Preparing local OCR…");
                const { recognize } = await import("./ocr");
                if (signal.aborted) return;
                const text = await recognize(doc, page, language, signal, (n) =>
                  setMessage("Recognizing text · " + n + "%"),
                );
                if (signal.aborted) return;
                setResult(text);
                setMessage(text ? "" : "No text detected. Try a clearer scan.");
              })
            }
          >
            Recognize page
          </button>
          {result && (
            <>
              <label>
                Recognized text
                <textarea
                  rows="7"
                  value={result}
                  onChange={(e) => setResult(e.target.value)}
                />
              </label>
              <button
                className="secondary"
                onClick={() => {
                  if (
                    !unlocked ||
                    confirm("Download unencrypted text from the unlocked PDF?")
                  )
                    download(
                      new TextEncoder().encode(result),
                      "page-" + page + ".txt",
                      "text/plain;charset=utf-8",
                    );
                }}
              >
                Download text
              </button>
            </>
          )}
        </>
      )}
      {kind === "compress" && (
        <>
          <p>
            Repack PDF objects without downsampling images. Scans may show
            little or no reduction.
          </p>
          {optimized ? (
            <>
              <p>
                {Math.ceil(bytes.length / 1024)} KB →{" "}
                {Math.ceil(optimized.length / 1024)} KB
              </p>
              <button
                className="primary"
                disabled={pending}
                onClick={() => run(() => commit(optimized))}
              >
                Use smaller copy
              </button>
            </>
          ) : (
            <button
              className="primary"
              disabled={pending}
              onClick={() =>
                run(async () => {
                  const result = await compress(bytes);
                  setOptimized(result);
                  if (!result)
                    setMessage("No reduction found. The PDF is unchanged.");
                })
              }
            >
              Check for savings
            </button>
          )}
        </>
      )}
      {!error && (message || pending) && (
        <p role="status">{message || "Working…"}</p>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

export default function Toolbox({ onClose, ...props }) {
  const [kind, setKind] = useState(null);
  const [applying, setApplying] = useState(false);
  const ref = useRef();
  useEffect(() => {
    const el = ref.current;
    el.showModal();
    return () => el.close();
  }, []);
  const [Icon, title] = kind ? tools[kind] : [PanelsTopLeft, "PDF tools"];
  return (
    <dialog
      className="protect toolbox"
      ref={ref}
      aria-labelledby="tool-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!applying) onClose();
      }}
    >
      <div className="protect-heading">
        {kind ? (
          <button
            aria-label="All tools"
            onClick={() => setKind(null)}
            disabled={applying}
          >
            <ChevronLeft />
          </button>
        ) : (
          <Icon />
        )}
        <h2 id="tool-title">{title}</h2>
        <button aria-label="Close tools" onClick={onClose} disabled={applying}>
          <X />
        </button>
      </div>
      {kind ? (
        <Tool key={kind} kind={kind} register={setApplying} {...props} />
      ) : (
        <>
          <p className="intro-tools">
            Development preview · Use unsigned copies. Editing a signed PDF can
            invalidate its digital signatures.
          </p>
          <div className="tool-list">
            {Object.entries(tools).map(([id, [Symbol, label, description]]) => (
              <button key={id} onClick={() => setKind(id)}>
                <Symbol />
                <span>
                  <strong>{label}</strong>
                  <small>{description}</small>
                </span>
                <ChevronRight />
              </button>
            ))}
          </div>
        </>
      )}
    </dialog>
  );
}
