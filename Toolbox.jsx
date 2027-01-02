import { useLocale } from "./locale";
import React, { useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  X,
  Layers,
  TextCursorInput,
  FilePenLine,
  Signature,
  FileSignature,
  ImagePlus,
  FileImage,
  ScanText,
  Archive,
  PanelsTopLeft,
  FileMinus,
} from "lucide-react";
import {
  listFields,
  fillFields,
  organize,
  imageSource,
  compress,
} from "./editing";

import "./toolbox.css";
import ObjectEditor from "./ObjectEditor";
import DigitalSignatures from "./DigitalSignatures";
import ScanEditor from "./ScanEditor";
import { clearProperties } from "./metadata";

const tools = {
  text: [TextCursorInput, "Edit text", "Replace a line on this page"],
  form: [FilePenLine, "Fill forms", "Update PDF fields"],
  sign: [Signature, "Sign", "Draw, type or import a visual mark"],
  certificates: [
    FileSignature,
    "Digital signatures",
    "Request signatures or sign with a certificate",
  ],
  image: [ImagePlus, "Add image", "Place a PNG or JPEG"],
  existing: [FileImage, "Edit image", "Move or replace an existing image"],
  pages: [Layers, "Organize pages", "Move, merge or extract pages"],
  ocr: [ScanText, "Recognize text", "Read a scan with local OCR"],
  metadata: [
    FileMinus,
    "Clear properties",
    "Remove document info and catalog XMP",
  ],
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

function typedSignature(text) {
  const value = text.trim();
  if (!value) return null;
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  const font = "italic 90px Georgia, serif";
  ctx.font = font;
  const width = ctx.measureText(value).width;
  if (!width) return null;
  canvas.width = Math.ceil(width) + 80;
  canvas.height = 148;
  ctx.font = font;
  ctx.fillStyle = "#12315e";
  ctx.fillText(value, 40, 104);
  return { url: canvas.toDataURL(), ratio: canvas.height / canvas.width };
}

function Tool({
  kind,
  bytes,
  page,
  doc,
  unlocked,
  apply,
  place,
  register,
  filename,
  pendingSignatures,
  signatureWarnings,
  setDirty,
  certificates,
}) {
  const { t } = useLocale();
  const [method, setMethod] = useState("Draw");
  const [typed, setTyped] = useState("");
  const [pending, setPending] = useState(kind === "form");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [fields, setFields] = useState([]);
  const [asset, setAsset] = useState(null);
  const [size, setSize] = useState(kind === "sign" ? 24 : 35);
  const [operation, setOperation] = useState("move");
  const [target, setTarget] = useState(String(page));
  const [other, setOther] = useState(null);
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
      {kind === "certificates" && (
        <DigitalSignatures
          {...{
            bytes,
            doc,
            page,
            filename,
            unlocked,
            pendingSignatures,
            signatureWarnings,
            setDirty,
          }}
        />
      )}
      {(kind === "text" || kind === "existing") && (
        <ObjectEditor
          kind={kind === "text" ? "text" : "image"}
          {...{ bytes, page, doc, signal, run, commit, pending, setError }}
        />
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
          {kind === "sign" && (
            <>
              <p>
                A visual mark does not create a certificate signature.{" "}
                <button className="text-button" onClick={certificates}>
                  Use digital signatures
                </button>
              </p>
              <div
                className="protect-switch"
                role="group"
                aria-label="Signature style"
              >
                {["Draw", "Type", "Image"].map((m) => (
                  <button
                    key={m}
                    disabled={pending}
                    aria-pressed={method === m}
                    onClick={() => {
                      if (method === m) return;
                      setMethod(m);
                      setAsset(null);
                      setTyped("");
                      setError("");
                    }}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </>
          )}
          {kind === "sign" && method === "Draw" ? (
            <SignaturePad onDraw={setAsset} />
          ) : kind === "sign" && method === "Type" ? (
            <>
              <label>
                Type your name
                <input
                  value={typed}
                  maxLength={70}
                  onChange={(e) => {
                    setTyped(e.target.value);
                    setAsset(typedSignature(e.target.value));
                  }}
                />
              </label>
              {asset && (
                <img
                  className="asset-preview ink-preview"
                  src={asset.url}
                  alt="Typed signature preview"
                />
              )}
            </>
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
            Use Undo to reverse them. Check links, bookmarks and page labels
            after reorganizing pages.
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
            <>
              <label>
                PDF to append
                <input
                  type="file"
                  accept=".pdf"
                  aria-describedby="append-limits"
                  onChange={(e) => setOther(e.target.files[0])}
                />
              </label>
              <p id="append-limits">
                Choose a PDF without layers or form fields.
              </p>
            </>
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
                Keep only the selected pages. Extraction removes bookmarks,
                document properties, accessibility structure and links to
                omitted pages. Extraction does not preserve PDF/A compliance or
                output color profiles. PDFs with layers cannot be extracted.
                Shared resources, earlier copies and drafts may retain
                information. Do not use extraction for redaction.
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
        <ScanEditor
          {...{
            bytes,
            page,
            doc,
            signal,
            run,
            commit,
            pending,
            unlocked,
            setMessage,
            setError,
          }}
        />
      )}
      {kind === "metadata" && (
        <>
          <p>
            {t(
              "Remove the document information dictionary, including author, title and dates, and the main XMP metadata stream. Do this after editing and before protecting a copy.",
            )}
          </p>
          <p className="caution">
            {t(
              "Comments and their dates stay in the PDF. This cannot redact content. Attachments, OCR text, image metadata, earlier copies and other hidden data may still identify you.",
            )}
          </p>
          <button
            className="primary"
            disabled={pending}
            onClick={() =>
              run(async () => commit(await clearProperties(bytes)))
            }
          >
            {t("Clear document properties")}
          </button>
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
  const { t, language } = useLocale();
  const [kind, setKind] = useState(
    props.pendingSignatures ? "certificates" : null,
  );
  const [dirty, setDirty] = useState(false);
  function leave(action) {
    if (
      dirty &&
      !window.confirm("Discard the signature fields you have not downloaded?")
    )
      return;
    setDirty(false);
    action();
  }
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
      lang={kind && kind !== "metadata" ? "en" : language}
      className="protect toolbox"
      ref={ref}
      aria-labelledby="tool-title"
      spellCheck={false}
      onCancel={(e) => {
        e.preventDefault();
        if (!applying) leave(onClose);
      }}
    >
      <div className="protect-heading" lang={language}>
        {kind && !props.pendingSignatures ? (
          <button
            aria-label={t("All tools")}
            onClick={() => leave(() => setKind(null))}
            disabled={applying}
          >
            <ChevronLeft />
          </button>
        ) : (
          <Icon />
        )}
        <h2 id="tool-title">
          {props.pendingSignatures?.every((f) => f.signed)
            ? t("Signature summary")
            : t(title)}
        </h2>
        <button
          aria-label={t("Close tools")}
          onClick={() => leave(onClose)}
          disabled={applying}
        >
          <X />
        </button>
      </div>
      {kind ? (
        <Tool
          key={kind}
          kind={kind}
          certificates={() => setKind("certificates")}
          setDirty={setDirty}
          register={setApplying}
          {...props}
        />
      ) : (
        <>
          <p className="intro-tools">
            {t(
              "Use unsigned copies. Editing a signed PDF can invalidate its digital signatures.",
            )}
          </p>
          <div className="tool-list">
            {Object.entries(tools).map(([id, [Symbol, label, description]]) => (
              <button key={id} onClick={() => setKind(id)}>
                <Symbol />
                <span>
                  <strong>{t(label)}</strong>
                  <small>{t(description)}</small>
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
