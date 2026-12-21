import React, { useEffect, useRef, useState } from "react";
import { objectAction, imageSource } from "./editing";
import { openDocument } from "./reader";

function visibleBox(viewport, bounds) {
  const [x1, y1] = viewport.convertToViewportPoint(bounds[0], bounds[1]);
  const [x2, y2] = viewport.convertToViewportPoint(bounds[2], bounds[3]);
  return {
    x: Math.min(x1, x2),
    y: Math.min(y1, y2),
    width: Math.abs(x2 - x1),
    height: Math.abs(y2 - y1),
  };
}

// Render the actual document, including its fonts, clipping and stacking order.
// Show a close-up for text and the whole page for image placement.
export function Proof({ doc, number, bytes, focus, selection, caption }) {
  const canvas = useRef();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let stopped = false,
      other,
      task;
    const el = canvas.current;
    setFailed(false);
    async function paint() {
      if (bytes) other = await openDocument(bytes);
      if (stopped) return;
      const page = await (other || doc).getPage(number);
      if (stopped) return;
      const viewport = page.getViewport({ scale: 1 });
      const box = focus
        ? visibleBox(viewport, focus)
        : { x: 0, y: 0, width: viewport.width, height: viewport.height };
      const padding = focus ? Math.max(3, Math.min(8, box.height * 0.15)) : 0;
      const w = box.width + padding * 2,
        h = box.height + padding * 2;
      const zoom = Math.min(950 / w, focus ? 240 / h : 520 / h, 6);
      el.width = Math.ceil(w * zoom);
      el.height = Math.ceil(h * zoom);
      const ctx = el.getContext("2d");
      task = page.render({
        canvasContext: ctx,
        viewport,
        transform: [
          zoom,
          0,
          0,
          zoom,
          (padding - box.x) * zoom,
          (padding - box.y) * zoom,
        ],
      });
      await task.promise;
      if (selection && !stopped) {
        const r = visibleBox(viewport, selection);
        ctx.strokeStyle = "#2758ff";
        ctx.lineWidth = 4;
        ctx.strokeRect(r.x * zoom, r.y * zoom, r.width * zoom, r.height * zoom);
      }
    }
    paint()
      .catch(() => {
        if (!stopped) setFailed(true);
      })
      .finally(() => other?.loadingTask.destroy());
    return () => {
      stopped = true;
      task?.cancel();
    };
  }, [doc, number, bytes, focus, selection]);
  return (
    <figure className={"page-proof" + (focus ? " close-up" : "")}>
      <figcaption>{caption}</figcaption>
      <canvas ref={canvas} hidden={failed} aria-label={caption} />
      {failed && <span>Preview unavailable.</span>}
    </figure>
  );
}

export default function ObjectEditor({
  kind,
  bytes,
  page,
  doc,
  signal,
  run,
  commit,
  pending,
  setError,
}) {
  const text = kind === "text";
  const [rows, setRows] = useState(null);
  const [index, setIndex] = useState(0);
  const [value, setValue] = useState("");
  const [fit, setFit] = useState(false);
  const [offset, setOffset] = useState(["0", "0"]);
  const [asset, setAsset] = useState(null);
  const [preview, setPreview] = useState(null);
  const [viewport, setViewport] = useState(null);
  const row = rows?.[index];
  function invalidate() {
    setPreview(null);
    setError("");
  }
  useEffect(() => {
    run(async () => {
      const sheet = await doc.getPage(page);
      if (signal.aborted) return;
      const list = await objectAction(kind, bytes, page, null, signal);
      setViewport(sheet.getViewport({ scale: 1 }));
      setRows(list);
      setValue(list[0]?.value || "");
    });
  }, []);
  if (!rows) return null;
  if (!row)
    return (
      <p>
        {text
          ? "There is no editable text on this page. Use Recognize text for scans."
          : "No supported images on this page. Images inside groups or clipping paths cannot be edited here."}
      </p>
    );
  const disabled =
    pending ||
    (text
      ? !row.style || !value.trim() || value.trim() === row.value
      : !asset && !offset.some(Number));
  async function build() {
    if (preview) return preview;
    let edit = { id: row.id, value, fit };
    if (!text) {
      const [u, v] = offset.map(Number);
      const box = visibleBox(viewport, row.bounds);
      if (
        !offset.every((x) => x.trim() && Number.isFinite(Number(x))) ||
        box.x + u < -0.1 ||
        box.y + v < -0.1 ||
        box.x + box.width + u > viewport.width + 0.1 ||
        box.y + box.height + v > viewport.height + 0.1
      )
        throw Error(
          "Keep the image inside the page. Reduce the horizontal or vertical offset.",
        );
      const [x, y] = viewport.convertToPdfPoint(0, 0);
      const [x2, y2] = viewport.convertToPdfPoint(u, v);
      edit = {
        id: row.id,
        dx: x2 - x,
        dy: y2 - y,
        asset: asset && {
          pixels: asset.pixels,
          width: asset.width,
          height: asset.height,
        },
      };
    }
    return objectAction(kind, bytes, page, edit, signal);
  }
  const font = row.style;
  const points =
    font && font.points * Math.hypot(font.matrix[2], font.matrix[3]);
  return (
    <>
      <label>
        {text ? "Original text" : "Current image"}
        <select
          disabled={pending}
          value={index}
          onChange={(e) => {
            const i = Number(e.target.value);
            setIndex(i);
            setValue(rows[i].value || "");
            setAsset(null);
            setOffset(["0", "0"]);
            invalidate();
          }}
        >
          {rows.map((r, i) => (
            <option key={r.id} value={i}>
              {i + 1}. {text ? r.value : r.w + " × " + r.h + " px"}
            </option>
          ))}
        </select>
      </label>
      <Proof
        doc={doc}
        number={page}
        bytes={preview?.bytes}
        focus={text ? row.bounds : null}
        selection={!text && !preview ? row.bounds : null}
        caption={
          preview
            ? "Preview · Page " + page
            : text
              ? "Original · Page " + page
              : "Selected image · Page " + page
        }
      />
      {text ? (
        <>
          {font ? (
            <p className="font-details">
              <strong>{font.name}</strong> · {Number(points.toFixed(2))}
              {preview?.scale < 1 &&
                " → " + Number((points * preview.scale).toFixed(2))}{" "}
              pt · {font.embedded === 1 ? "Embedded" : "External font"}
            </p>
          ) : (
            <p>This font could not be verified.</p>
          )}
          <label>
            Replacement
            <input
              disabled={pending}
              value={value}
              maxLength={4096}
              onChange={(e) => {
                setValue(e.target.value);
                invalidate();
              }}
            />
          </label>
          <label className="check-field">
            <input
              disabled={pending}
              type="checkbox"
              checked={fit}
              onChange={(e) => {
                setFit(e.target.checked);
                invalidate();
              }}
            />
            Allow up to 15% smaller text to fit
          </label>
          <p>
            Check the preview for missing characters. This tool cannot redact
            private information.
          </p>
        </>
      ) : (
        <>
          <label>
            Replacement image (optional)
            <input
              key={index}
              type="file"
              accept="image/png,image/jpeg"
              disabled={pending}
              onChange={(e) => {
                const file = e.target.files[0];
                invalidate();
                setAsset(null);
                if (file)
                  run(async () => setAsset(await imageSource(file, true)));
              }}
            />
          </label>
          <div className="offsets">
            {["Horizontal offset", "Vertical offset"].map((name, i) => (
              <label key={name}>
                {name}
                <input
                  disabled={pending}
                  type="number"
                  step="1"
                  value={offset[i]}
                  onChange={(e) => {
                    setOffset(
                      offset.map((v, j) => (i === j ? e.target.value : v)),
                    );
                    invalidate();
                  }}
                />
              </label>
            ))}
          </div>
          <p>
            Positive offsets move right and down in points. Replacements keep
            their proportions. Any existing OCR text stays in the PDF.
          </p>
        </>
      )}
      <div className="edit-actions">
        <button
          className="secondary"
          disabled={disabled || !!preview}
          onClick={() => run(async () => setPreview(await build()))}
        >
          Preview change
        </button>
        <button
          className="primary"
          disabled={disabled}
          onClick={() => run(async () => commit((await build()).bytes))}
        >
          {text ? "Replace text" : "Apply image edit"}
        </button>
      </div>
    </>
  );
}
