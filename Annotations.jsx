import { useLocale } from "./locale";
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  Crosshair,
  Highlighter,
  MessageSquareText,
  Pencil,
  Trash2,
  Type,
  X,
} from "lucide-react";
import { annotate, listAnnotations } from "./annotations.js";
import "./annotations.css";

const clamp = (v) => Math.min(99, Math.max(1, v));

export function NoteBar({ text, setText, reader, place }) {
  const { t } = useLocale();
  const [cursor, setCursor] = useState(null);
  const target = useRef();
  const { container, page } = reader;
  const sheet = () =>
    container.current?.querySelector('.page[data-page-number="' + page + '"]');

  // PDF.js owns the page elements. Keep a single temporary marker outside
  // the text and annotation layers, and discard it when its page changes.
  useLayoutEffect(() => {
    const paper = sheet();
    if (!cursor || !paper) return;
    const marker = document.createElement("span");
    marker.className = "note-cursor";
    marker.setAttribute("aria-hidden", "true");
    marker.style.left = cursor.x + "%";
    marker.style.top = cursor.y + "%";
    paper.append(marker);
    marker.scrollIntoView({ block: "nearest", inline: "nearest" });
    return () => marker.remove();
  }, [cursor, page, reader.scale]);

  function submit(e) {
    e.preventDefault();
    const paper = sheet();
    if (!text.trim() || !paper) return;
    const rect = paper.getBoundingClientRect();
    const left = rect.left + paper.clientLeft;
    const top = rect.top + paper.clientTop;
    if (!cursor) {
      const view = container.current.getBoundingClientRect();
      const center = (lo, hi, a, b) =>
        clamp(
          Math.round(
            (100 * ((Math.max(lo, a) + Math.min(hi, b)) / 2 - lo)) / (hi - lo),
          ),
        );
      setCursor({
        x: center(left, left + paper.clientWidth, view.left, view.right),
        y: center(top, top + paper.clientHeight, view.top, view.bottom),
      });
      target.current.focus();
      return;
    }
    place(
      reader.point(
        paper,
        left + (paper.clientWidth * cursor.x) / 100,
        top + (paper.clientHeight * cursor.y) / 100,
      ),
    );
  }
  function move(e) {
    if (!cursor) return;
    const delta = {
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
    }[e.key];
    if (!delta) return;
    e.preventDefault();
    const step = e.shiftKey ? 0.5 : 2;
    setCursor((c) => ({
      x: clamp(c.x + delta[0] * step),
      y: clamp(c.y + delta[1] * step),
    }));
  }
  return (
    <form className="note" onSubmit={submit}>
      <label>
        {t("Note text")}
        <input
          autoFocus
          aria-label={t("Note text")}
          aria-describedby="note-hint"
          maxLength={2048}
          value={text}
          onFocus={(e) => e.target.select()}
          onChange={(e) => setText(e.target.value)}
        />
      </label>
      <button
        type="submit"
        className={cursor ? "primary" : "position-note"}
        ref={target}
        disabled={!text.trim()}
        onKeyDown={move}
        aria-describedby="note-hint"
      >
        <Crosshair />
        {cursor ? t("Place note") : t("Position")}
      </button>
      <span id="note-hint" aria-live="polite">
        {cursor
          ? t(
              "Page {n} · {x}% across, {y}% down. Move with arrows, then press Enter.",
              { n: page, x: cursor.x, y: cursor.y },
            )
          : t("Press Enter to position with the arrow keys.")}
      </span>
    </form>
  );
}

export function AnnotationDialog({ bytes, onClose, apply, go }) {
  const { t } = useLocale();
  const dialog = useRef();
  const [items, setItems] = useState(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [edit, setEdit] = useState(null);
  useEffect(() => {
    const el = dialog.current;
    el.showModal();
    return () => el.close();
  }, []);
  useEffect(() => {
    let active = true;
    listAnnotations(bytes)
      .then((list) => {
        if (active) setItems(list);
      })
      .catch(() => {
        if (active) setError("Could not read annotations in this PDF.");
      });
    return () => {
      active = false;
    };
  }, [bytes]);
  async function save(item, kind) {
    if (
      pending ||
      (kind === "remove" &&
        !confirm(t("Remove this annotation from the working copy?")))
    )
      return;
    setError("");
    setPending(true);
    try {
      const result = await annotate(bytes, {
        id: item.id,
        kind,
        text: item.text,
      });
      await apply(result, item.number, false);
      onClose();
    } catch (e) {
      setError(
        /WinAnsi/.test(e.message)
          ? "This font cannot display those characters. Try Latin text."
          : e.message,
      );
      setPending(false);
    }
  }
  function close() {
    if (pending) return;
    if (edit) {
      setEdit(null);
      setError("");
    } else onClose();
  }
  return (
    <dialog
      className="protect annotations"
      ref={dialog}
      aria-labelledby="annotations-title"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <div className="protect-heading">
        <MessageSquareText />
        <h2 id="annotations-title">
          {edit ? t("Edit annotation") : t("Annotations")}
        </h2>
        <button
          type="button"
          aria-label={t("Close annotations")}
          disabled={pending}
          onClick={onClose}
        >
          <X />
        </button>
      </div>
      {edit ? (
        <form
          key={edit.id}
          onSubmit={(e) => {
            e.preventDefault();
            save(edit, "edit");
          }}
        >
          <p>
            {t(edit.kind)} · {t("Page")} {edit.number}
          </p>
          <label>
            {edit.kind === "Note" ? t("Note text") : t("Highlight comment")}
            <input
              autoFocus
              maxLength={2048}
              required
              value={edit.text}
              disabled={pending}
              onChange={(e) => setEdit({ ...edit, text: e.target.value })}
            />
          </label>
          <div className="annotation-actions">
            <button type="button" disabled={pending} onClick={close}>
              {t("Cancel")}
            </button>
            <button
              className="primary"
              type="submit"
              disabled={pending || !edit.text.trim()}
            >
              {t("Save changes")}
            </button>
          </div>
        </form>
      ) : (
        <>
          <p>{t("Manage editable notes and highlights created in Nubo.")}</p>
          {!items && !error && <p role="status">{t("Reading annotations…")}</p>}
          {items?.length === 0 && (
            <p className="annotation-empty">
              {t(
                "No editable annotations yet. Choose Add note or select text and choose Highlight.",
              )}
            </p>
          )}
          <ul>
            {items?.map((item, i) => {
              const Icon = item.kind === "Note" ? Type : Highlighter;
              const label = t("{kind} {i} on page {n}", {
                kind: t(item.kind).toLowerCase(),
                i: i + 1,
                n: item.number,
              });
              return (
                <li key={item.id + "-" + i}>
                  <button
                    className="annotation-link"
                    disabled={pending}
                    onClick={() => {
                      onClose();
                      go(item.number);
                    }}
                  >
                    <span>
                      <Icon />
                      {t(item.kind)} · {t("Page")} {item.number}
                    </span>
                    <strong>{item.text || t("Highlighted text")}</strong>
                  </button>
                  <button
                    disabled={pending}
                    aria-label={t("Edit") + " " + label}
                    title={t("Edit")}
                    onClick={() => {
                      setEdit(item);
                      setError("");
                    }}
                  >
                    <Pencil />
                  </button>
                  <button
                    disabled={pending}
                    aria-label={t("Remove") + " " + label}
                    title={t("Remove")}
                    onClick={() => save(item, "remove")}
                  >
                    <Trash2 />
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </dialog>
  );
}
