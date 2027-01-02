import { LocaleProvider, useLocale } from "./locale";
import ShareReview from "./ShareReview";
import React, { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import { degrees } from "pdf-lib";
import {
  FileText,
  FileSearch,
  LayoutGrid,
  PanelLeft,
  Maximize2,
  LockKeyhole,
  LockKeyholeOpen,
  FolderOpen,
  Download,
  MousePointer2,
  Type,
  Highlighter,
  MessageSquareText,
  Undo2,
  Redo2,
  RotateCw,
  Trash2,
  Minus,
  Plus,
  ShieldCheck,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ChevronDown,
  Search,
  Moon,
  Sun,
  Settings2,
  X,
  HardDrive,
  CircleAlert,
} from "lucide-react";
import { useReader, openDocument } from "./reader";
import { useDialogTrigger } from "./dialog-focus";
import { useOffline } from "./offline";
import { readDraft, saveDraft, deleteDraft } from "./drafts";
import ReaderSettings from "./ReaderSettings";
import Toolbox from "./Toolbox";
import Thumbnail from "./Thumbnail";
import { annotate } from "./annotations.js";
import { AnnotationDialog, NoteBar } from "./Annotations.jsx";
import { documentAccess, loadEditable } from "./document-session.js";
import { deletePage } from "./page-selection.js";
import { nextHistory } from "./history";
import ProtectionDialog from "./ProtectionDialog";
import PasswordDialog from "./PasswordDialog";
import { download } from "./download";
import "./brand.css";
import "./style.css";
import "./reader.css";

function preference(name, fallback) {
  try {
    return localStorage.getItem("nubo-" + name) ?? fallback;
  } catch {
    return fallback;
  }
}
function usePreference(name, fallback) {
  const [value, set] = useState(() => preference(name, fallback) === "true");
  return [
    value,
    (next) => {
      set(next);
      try {
        localStorage.setItem("nubo-" + name, String(next));
      } catch {
        /* Session only. */
      }
    },
  ];
}
const initialZoom = () => (window.innerWidth < 720 ? "fit" : 1);
const draftFailure =
  "Draft could not be saved. Storage may be full or another tab changed this draft. Automatic saving stopped. Export a copy now.";
const tools = [
  ["Read", MousePointer2],
  ["Add note", Type],
  ["Highlight", Highlighter],
];

function App() {
  const { t } = useLocale();
  const [sharing, setSharing] = useState(false);
  const [data, setData] = useState(null);
  const [mode, setMode] = useState("Read");
  const [review, setReview] = useState(false);
  const [toolbox, setToolbox] = useState(false);
  const [asset, setAsset] = useState(null);
  const ghost = useRef();
  function tool(value) {
    if (value !== "Place") setAsset(null);
    setMode(value);
  }
  const [customNote, setNote] = useState(null);
  const note = customNote ?? t("My note");
  const [busy, setBusy] = useState(false);
  const [thumbnails, setThumbnails] = useState(true);
  const [zoom, setZoom] = useState(initialZoom);
  const [dark, setDark] = usePreference("dark", "false");
  const [continuous, setContinuous] = usePreference("scroll", "true");
  const [search, setSearch] = useState(false);
  const [query, setQuery] = useState("");
  const [settings, setSettings] = useState(false);
  const [warning, setWarning] = useState("");
  const [protection, setProtection] = useState(null);
  const [downloaded, setDownloaded] = useState(null);
  const [loadError, setLoadError] = useState(false);
  const file = useRef(null);
  const findField = useRef(null);
  const reader = useReader(data, continuous, zoom, query);
  const offline = useOffline();
  const { doc, name, list, i, draft } = data || {};
  const { page, go, scale, container } = reader;
  const dialogTrigger = useDialogTrigger(
    Boolean(sharing || review || settings || protection || toolbox),
    busy,
    container,
  );
  const dirty =
    !!doc && !data.original.has(list[i]) && !downloaded?.has(list[i]);
  const unsaved = dirty && !draft;

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const response = await fetch("./Guide.pdf");
        if (!response.ok) throw Error();
        const bytes = new Uint8Array(await response.arrayBuffer());
        const doc = await openDocument(bytes);
        const access = await documentAccess(bytes);
        if (!active) return doc.loadingTask.destroy();
        setData({
          doc,
          ...access,
          name: "Guide.pdf",
          list: [bytes],
          original: new WeakSet([bytes]),
          i: 0,
          start: 1,
        });
      } catch {
        if (active) setLoadError(true);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!unsaved && !busy) return;
    function warn(event) {
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved, busy]);

  async function run(action) {
    if (busy) return;
    setBusy(true);
    try {
      return await action();
    } catch (e) {
      alert(
        /WinAnsi/.test(e.message)
          ? "This note contains unsupported characters. Try Latin text."
          : e.message ||
              "Could not complete this action. Check that the PDF is valid and has no password.",
      );
    } finally {
      setBusy(false);
    }
  }
  function closeSearch() {
    setQuery("");
    setSearch(false);
  }
  function showSearch() {
    tool("Read");
    setSearch(true);
    findField.current?.focus();
    findField.current?.select();
  }
  function choose(next) {
    if (data?.readOnly) return;
    if (next === "Highlight" && highlight()) return;
    if (next === "Add note") closeSearch();
    tool(next);
  }
  function canReplace() {
    return (
      !unsaved ||
      confirm(t("Open another file and discard your current edits?"))
    );
  }
  async function replaceDocument(
    bytes,
    filename,
    unlocked = false,
    saved = null,
    password,
  ) {
    const [nextDoc, access] = await Promise.all([
      openDocument(bytes, password),
      documentAccess(bytes, password !== undefined),
    ]);
    setData({
      doc: nextDoc,
      name: filename,
      list: [bytes],
      i: 0,
      unlocked,
      ...access,
      start: Math.min(saved?.page || 1, nextDoc.numPages),
      original: new WeakSet(saved ? [] : [bytes]),
      draft: access.readOnly ? null : saved,
    });
    setWarning("");
    setDownloaded(null);
    setSettings(false);
    setZoom(initialZoom());
    closeSearch();
    tool("Read");
    setNote("My note");
  }
  function open(f) {
    if (!f) return;
    if (/\.age$/i.test(f.name)) setProtection({ file: f });
    else if (canReplace())
      run(async () => {
        const bytes = new Uint8Array(await f.arrayBuffer());
        try {
          await replaceDocument(bytes, f.name);
        } catch (e) {
          if (e.name !== "PasswordException") throw e;
          setProtection({ passwordFile: { bytes, name: f.name } });
        }
      });
  }

  async function persist(next, number) {
    if (next.unlocked || next.readOnly) return next;
    try {
      const draft = await saveDraft(next, number);
      setWarning("");
      return { ...next, draft };
    } catch {
      setWarning(draftFailure);
      return { ...next, draft: null };
    }
  }
  function enableDraft() {
    return run(async () => setData(await persist(data, page)));
  }
  function restore(saved) {
    if (!canReplace()) return;
    return run(async () => {
      try {
        await replaceDocument(await readDraft(saved), saved.name, false, saved);
      } catch {
        setWarning(
          "Could not restore this draft. Close and reopen settings to refresh the list.",
        );
      }
    });
  }
  function remove(saved) {
    if (
      !confirm(
        t(
          "Delete this local draft and stop saving it? Your exported files will stay on your device.",
        ),
      )
    )
      return;
    return run(async () => {
      try {
        await deleteDraft(saved);
        if (draft?.id === saved.id) setData({ ...data, draft: null });
        setWarning("");
        return true;
      } catch {
        setWarning(
          "Could not delete the draft. Refresh the list and try again.",
        );
        return false;
      }
    });
  }
  async function show(history, index, preservePosition = true, start = page) {
    if (data.readOnly) return;
    const nextDoc = await openDocument(history[index]);
    const position = preservePosition
      ? { top: container.current.scrollTop, left: container.current.scrollLeft }
      : null;
    const next = {
      ...data,
      doc: nextDoc,
      list: history,
      i: index,
      start: Math.min(start, nextDoc.numPages),
      position,
    };
    setData(draft ? await persist(next, next.start) : next);
  }
  async function applyBytes(bytes, start = page, preservePosition = true) {
    if (data.readOnly) return;
    const history = nextHistory(list, i, bytes);
    await show(history, history.length - 1, preservePosition, start);
    setToolbox(false);
    tool("Read");
  }
  function change(fn, preservePosition) {
    if (data.readOnly) return;
    run(async () => {
      const pdf = await loadEditable(list[i]);
      await fn(pdf);
      const bytes = await pdf.save();
      const history = nextHistory(list, i, bytes);
      await show(history, history.length - 1, preservePosition);
    });
  }
  function undo() {
    if (i > 0) run(() => show(list, i - 1));
  }
  function redo() {
    if (i + 1 < list.length) run(() => show(list, i + 1));
  }

  function addAnnotation(action) {
    if (busy || data.readOnly) return;
    run(async () => {
      const bytes = await annotate(list[i], action);
      await applyBytes(bytes);
      container.current.focus({ preventScroll: true });
    });
  }
  const openAnnotations = dialogTrigger(() => {
    if (data.readOnly) return;
    closeSearch();
    tool("Read");
    setReview(true);
  });
  function highlight() {
    if (busy) return false;
    const marks = reader.selection();
    if (!marks.length) return false;
    window.getSelection().removeAllRanges();
    closeSearch();
    addAnnotation({ kind: "highlight", marks });
    return true;
  }
  function placement(event) {
    const element = event.target.closest(".page");
    if (!asset || !element || busy) return;
    const box = element.getBoundingClientRect();
    const width = Math.min(
      box.width * asset.size,
      (box.height * 0.9) / asset.ratio,
    );
    const height = width * asset.ratio;
    const left = Math.max(
      box.left,
      Math.min(event.clientX - width / 2, box.right - width),
    );
    const top = Math.max(
      box.top,
      Math.min(event.clientY - height / 2, box.bottom - height),
    );
    return { element, width, height, left, top };
  }
  function previewPlacement(event) {
    if (!ghost.current) return;
    const rect = placement(event);
    if (!rect) {
      ghost.current.hidden = true;
      return;
    }
    const origin = container.current.getBoundingClientRect();
    ghost.current.hidden = false;
    Object.assign(ghost.current.style, {
      left: rect.left - origin.left + "px",
      top: rect.top - origin.top + "px",
      width: rect.width + "px",
      height: rect.height + "px",
    });
  }
  function placeImage(event) {
    const rect = placement(event);
    if (!rect) return;
    const { element, left, top, width, height } = rect;
    const a = reader.point(element, left, top + height);
    const b = reader.point(element, left + width, top + height);
    const c = reader.point(element, left, top);
    const distance = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);
    change(async (pdf) => {
      const image = asset.url.startsWith("data:image/png")
        ? await pdf.embedPng(asset.url)
        : await pdf.embedJpg(asset.url);
      const sheet = pdf.getPage(a.index);
      sheet.drawImage(image, {
        x: a.x,
        y: a.y,
        width: distance(a, b),
        height: distance(a, c),
        rotate: degrees(sheet.getRotation().angle),
      });
      tool("Read");
    });
  }
  function addNote(event) {
    const element = event.target.closest(".page");
    if (!element || mode !== "Add note" || !note.trim() || busy) return;
    placeNote(reader.point(element, event.clientX, event.clientY));
  }
  function placeNote(point) {
    addAnnotation({ kind: "note", text: note, point });
  }
  function save() {
    if (data.passwordProtected) {
      download(list[i], "Protected.pdf", "application/pdf");
      return;
    }
    if (
      data.unlocked &&
      !confirm(
        t("Export an unencrypted PDF? Anyone with this copy can read it."),
      )
    )
      return;
    download(
      list[i],
      name.replace(/\.pdf$/i, "") +
        (data.readOnly ? "-copy.pdf" : "-edited.pdf"),
      "application/pdf",
    );
    setDownloaded(new WeakSet([list[i]]));
  }
  function adjustZoom(delta) {
    setZoom(Math.max(0.25, Math.min(3, scale + delta)));
  }
  useEffect(() => {
    function keydown(e) {
      if (
        !doc ||
        busy ||
        sharing ||
        settings ||
        toolbox ||
        review ||
        protection ||
        e.defaultPrevented ||
        e.isComposing ||
        e.altKey
      )
        return;
      const key = e.key.toLowerCase();
      const editing = e.target.matches("input,textarea,[contenteditable=true]");
      const command = e.metaKey || e.ctrlKey;
      if (key === "escape") {
        if (search) closeSearch();
        else tool("Read");
        container.current.focus();
        return;
      }
      if (editing && !(command && ["s", "o", "f"].includes(key))) return;
      const commands = {
        f: showSearch,
        o: () => file.current.click(),
        s: save,
        z: e.shiftKey ? redo : undo,
        y: redo,
        "+": () => adjustZoom(0.25),
        "=": () => adjustZoom(0.25),
        "-": () => adjustZoom(-0.25),
        0: () => setZoom(1),
      };
      const letters = {
        r: () => choose("Read"),
        n: () => choose("Add note"),
        h: () => choose("Highlight"),
        a: openAnnotations,
        arrowleft: () => go(page - 1),
        arrowright: () => go(page + 1),
        home: () => go(1),
        end: () => go(doc.numPages),
      };
      const action = command ? commands[key] : !e.shiftKey && letters[key];
      if (action) {
        e.preventDefault();
        action();
      }
    }
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  });

  const picker = (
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
  );
  if (!doc)
    return loadError ? (
      <div className="load-error">
        <p>{t("Could not load the example. Open a PDF from your device.")}</p>
        <input
          type="file"
          accept=".pdf"
          onChange={(e) => {
            const f = e.target.files[0];
            if (f)
              run(async () =>
                replaceDocument(new Uint8Array(await f.arrayBuffer()), f.name),
              );
          }}
        />
      </div>
    ) : (
      <p className="load-error">{t("Loading Nubo PDF…")}</p>
    );
  return (
    <fieldset disabled={busy} className={"workspace" + (dark ? " dark" : "")}>
      <header>
        <a className="wordmark" href="./">
          <img src="./brand/nubo.svg" alt="" />
          <b>
            Nubo <em>PDF</em>
          </b>
        </a>
        <div className="filename">
          <FileText aria-hidden="true" />
          <span title={name}>{name}</span>
          {unsaved && (
            <i
              title={t("Unexported changes")}
              aria-label={t("Unexported changes")}
            />
          )}
        </div>
        {picker}
        <button
          className="open"
          title={t("Open PDF (Ctrl O)")}
          onClick={() => file.current.click()}
        >
          <FolderOpen />
          {t("Open PDF")}
        </button>
        <button
          disabled={data.readOnly}
          className={
            data.unlocked && !data.readOnly ? "primary" : "protect-action"
          }
          aria-haspopup="dialog"
          onClick={dialogTrigger(() => setProtection({}))}
        >
          <LockKeyhole />
          {t("Protect")}
        </button>
        <button
          className={
            data.unlocked && !data.readOnly
              ? "export unlocked"
              : "export primary"
          }
          onClick={save}
          title={t(
            "Download a copy (Ctrl S). Comments and their dates are included.",
          )}
        >
          <Download />
          {data.readOnly && (!data.unlocked || data.passwordProtected)
            ? t("Save copy")
            : data.unlocked
              ? t("Export unencrypted PDF")
              : t("Export PDF")}
        </button>
        <div className="preferences">
          <button
            className="review-trigger"
            aria-label={t("Review PDF")}
            title={t("Before sharing")}
            aria-haspopup="dialog"
            onClick={dialogTrigger(() => setSharing(true))}
          >
            <FileSearch />
            <span>{t("Review PDF")}</span>
          </button>
          <button
            title={dark ? t("Light mode") : t("Dark mode")}
            aria-label={dark ? t("Light mode") : t("Dark mode")}
            onClick={() => setDark(!dark)}
          >
            {dark ? <Sun /> : <Moon />}
          </button>
          <button
            title={t("Reader settings and local drafts")}
            aria-label={t("Reader settings")}
            aria-haspopup="dialog"
            onClick={dialogTrigger(() => setSettings(true))}
          >
            <Settings2 />
          </button>
        </div>
      </header>
      <nav aria-label={t("PDF tools")}>
        <div className="toolbar-start">
          <button
            aria-label={t("Page thumbnails")}
            aria-pressed={thumbnails}
            title={t("Page thumbnails")}
            className="toggle"
            onClick={() => setThumbnails(!thumbnails)}
          >
            <PanelLeft />
          </button>
          <button
            title={t("Find (Ctrl F)")}
            aria-label={t("Find")}
            aria-pressed={search}
            onClick={search ? closeSearch : showSearch}
          >
            <Search />
          </button>
          <hr />
          <button
            title={t("Undo (Ctrl Z)")}
            aria-label={t("Undo")}
            disabled={!list[i - 1]}
            onClick={undo}
          >
            <Undo2 />
          </button>
          <button
            title={t("Redo (Ctrl Shift Z)")}
            aria-label={t("Redo")}
            disabled={!list[i + 1]}
            onClick={redo}
          >
            <Redo2 />
          </button>
        </div>
        <div className="toolbar-center">
          {data.pendingSignatures || data.signatureSummary ? (
            <button
              className="protect-action"
              onClick={dialogTrigger(() => {
                closeSearch();
                tool("Read");
                setToolbox(true);
              })}
            >
              {data.signatureSummary
                ? t("Signature summary")
                : t("Sign with certificate")}
            </button>
          ) : data.readOnly ? (
            <span
              className="read-only"
              role="note"
              title={
                data.signatureDetected
                  ? t(
                      "Nubo has not verified this signature. Saving a copy preserves the original PDF bytes.",
                    )
                  : (data.explanation ??
                    t("Editing is disabled for this document."))
              }
            >
              <LockKeyhole />
              {t(data.reason)} · {t("Read only")}
            </span>
          ) : (
            <>
              {tools.map(([m, Icon]) => (
                <button
                  key={m}
                  title={t(m) + " (" + (m === "Add note" ? "N" : m[0]) + ")"}
                  aria-pressed={mode === m}
                  onMouseDown={(e) => {
                    if (m === "Highlight") e.preventDefault();
                  }}
                  onClick={() => choose(m)}
                >
                  <Icon />
                  {t(m)}
                </button>
              ))}
              <button
                className="annotation-tool"
                aria-label={t("Annotations")}
                aria-haspopup="dialog"
                title={t("Annotations (A)")}
                onClick={openAnnotations}
              >
                <MessageSquareText />
                <span>{t("Annotations")}</span>
              </button>
              <button
                className="all-tools"
                aria-haspopup="dialog"
                onClick={dialogTrigger(() => {
                  closeSearch();
                  tool("Read");
                  setToolbox(true);
                })}
              >
                <LayoutGrid />
                {t("Tools")}
              </button>
              <hr />
              <button
                title={t("Rotate page clockwise")}
                aria-label={t("Rotate page clockwise")}
                onClick={() =>
                  change((pdf) => {
                    const p = pdf.getPage(page - 1);
                    p.setRotation(degrees((p.getRotation().angle + 90) % 360));
                  }, false)
                }
              >
                <RotateCw />
              </button>
              <button
                title={t("Delete page")}
                aria-label={t("Delete page")}
                disabled={doc.numPages === 1}
                onClick={() =>
                  confirm(
                    t(
                      "Delete this page from the working copy? Links and bookmarks to it will be removed. PDFs with layers cannot be changed this way. PDF/A compliance may be lost. Tagged PDFs will lose their accessibility structure throughout the document. Shared resources, history and drafts may retain information. Page deletion is not secure redaction.",
                    ),
                  ) &&
                  run(async () =>
                    applyBytes(
                      await deletePage(list[i], page - 1),
                      page,
                      false,
                    ),
                  )
                }
              >
                <Trash2 />
              </button>
            </>
          )}
        </div>
        <div className="toolbar-end">
          <button
            title={t("Zoom out")}
            aria-label={t("Zoom out")}
            disabled={scale <= 0.25}
            onClick={() => adjustZoom(-0.25)}
          >
            <Minus />
          </button>
          <button
            className="scale"
            aria-label={t("Reset zoom")}
            title={t("Reset zoom")}
            onClick={() => setZoom(1)}
          >
            {Math.round(scale * 100)}%
          </button>
          <button
            title={t("Zoom in")}
            aria-label={t("Zoom in")}
            disabled={scale >= 3}
            onClick={() => adjustZoom(0.25)}
          >
            <Plus />
          </button>
          <hr />
          <button
            title={t("Fit to width")}
            aria-label={t("Fit to width")}
            aria-pressed={zoom === "fit"}
            onClick={() => setZoom(zoom === "fit" ? 1 : "fit")}
          >
            <Maximize2 />
          </button>
        </div>
        {mode === "Add note" && (
          <NoteBar
            key={page}
            text={note}
            setText={setNote}
            reader={reader}
            place={placeNote}
          />
        )}
        {search && (
          <div className="find" role="search">
            <div className="find-input">
              <Search />
              <input
                ref={findField}
                autoFocus
                aria-label={t("Find in document")}
                placeholder={t("Find in document")}
                value={query}
                spellCheck={false}
                autoComplete="off"
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    reader.nextMatch(e.shiftKey);
                  }
                }}
              />
              <span aria-live="polite">
                {typeof reader.matches === "string"
                  ? t(reader.matches)
                  : t("{n} of {total}", reader.matches)}
              </span>
            </div>
            <button
              aria-label={t("Previous match")}
              title={t("Previous match")}
              disabled={!query.trim()}
              onClick={() => reader.nextMatch(true)}
            >
              <ChevronUp />
            </button>
            <button
              aria-label={t("Next match")}
              title={t("Next match")}
              disabled={!query.trim()}
              onClick={() => reader.nextMatch(false)}
            >
              <ChevronDown />
            </button>
            <button
              aria-label={t("Close search")}
              title={t("Close search")}
              onClick={closeSearch}
            >
              <X />
            </button>
          </div>
        )}
      </nav>
      <section className="desk">
        {thumbnails && (
          <aside aria-label={t("Page thumbnails")}>
            <div className="pages-label">
              {t("Pages")}
              <span>{doc.numPages}</span>
            </div>
            {Array.from(
              { length: Math.min(9, doc.numPages) },
              (_, j) => j + Math.max(1, Math.min(page - 4, doc.numPages - 8)),
            ).map((j) => (
              <Thumbnail
                key={j}
                doc={doc}
                number={j}
                active={j === page}
                onClick={() => go(j)}
              />
            ))}
          </aside>
        )}
        <main
          aria-label={t("Page {n} of {total}", {
            n: page,
            total: doc.numPages,
          })}
        >
          <div
            className={
              "reader" + (mode === "Add note" || asset ? " placing" : "")
            }
            ref={container}
            tabIndex={0}
            onClick={asset ? placeImage : addNote}
            onPointerMove={asset ? previewPlacement : undefined}
            onPointerLeave={() => {
              if (ghost.current) ghost.current.hidden = true;
            }}
            onScroll={() => {
              if (ghost.current) ghost.current.hidden = true;
            }}
            onMouseUp={(e) => {
              if (mode === "Highlight" && e.button === 0) highlight();
            }}
          >
            <div className="pdfViewer" />
          </div>
          {asset && (
            <img
              hidden
              alt=""
              src={asset.url}
              className="placement"
              ref={ghost}
            />
          )}
          {(warning || reader.renderError) && (
            <div className="reader-warning" role="alert">
              <CircleAlert />
              {t(warning || reader.renderError)}
              {warning && (
                <button
                  aria-label={t("Dismiss warning")}
                  onClick={() => setWarning("")}
                >
                  <X />
                </button>
              )}
            </div>
          )}
        </main>
      </section>
      <footer>
        <button
          className="privacy-status"
          aria-haspopup="dialog"
          onClick={dialogTrigger(() => setSettings(true))}
          title={t("Reader settings and local drafts")}
        >
          {data.unlocked ? (
            <>
              <LockKeyholeOpen />
              {t("Unlocked in this tab")}
            </>
          ) : draft ? (
            <>
              <HardDrive />
              {t("Draft saved")}
            </>
          ) : unsaved ? (
            <>
              <CircleAlert />
              {t("Unexported edits")}
            </>
          ) : downloaded?.has(list[i]) ? (
            <>
              <Download />
              {t("Export requested")}
            </>
          ) : (
            <>
              <ShieldCheck />
              {t("Processed on this device")}
            </>
          )}
        </button>
        <span role="status">
          {mode === "Read"
            ? downloaded?.has(list[i])
              ? t("Copies include comments and their dates.")
              : ""
            : asset
              ? t("Tap to place. Select Read to cancel.")
              : mode === "Add note"
                ? t("Click the page or use Position.")
                : t("Drag over text or select it and tap Highlight.")}
        </span>
        <div className="pagination">
          <button
            title={t("Previous page")}
            aria-label={t("Previous page")}
            disabled={page === 1}
            onClick={() => go(page - 1)}
          >
            <ChevronLeft />
          </button>
          <span>
            {t("Page {n} of {total}", { n: page, total: doc.numPages })}
          </span>
          <button
            title={t("Next page")}
            aria-label={t("Next page")}
            disabled={page === doc.numPages}
            onClick={() => go(page + 1)}
          >
            <ChevronRight />
          </button>
        </div>
      </footer>
      {sharing && (
        <ShareReview
          bytes={list[i]}
          locked={data.passwordProtected}
          onClose={() => setSharing(false)}
        />
      )}
      {review && !data.readOnly && (
        <AnnotationDialog
          bytes={list[i]}
          onClose={() => setReview(false)}
          go={go}
          apply={applyBytes}
        />
      )}
      {toolbox &&
        (!data.readOnly || data.pendingSignatures || data.signatureSummary) && (
          <Toolbox
            filename={name}
            pendingSignatures={data.pendingSignatures ?? data.signatureSummary}
            signatureWarnings={data.signatureWarnings}
            bytes={list[i]}
            page={page}
            doc={doc}
            unlocked={data.unlocked}
            onClose={() => setToolbox(false)}
            apply={applyBytes}
            place={(item) => {
              setAsset(item);
              setToolbox(false);
              tool("Place");
            }}
          />
        )}
      {settings && (
        <ReaderSettings
          {...{ offline, data, busy, warning, continuous, setContinuous }}
          onClose={() => setSettings(false)}
          onEnable={enableDraft}
          onDelete={remove}
          onRestore={restore}
        />
      )}
      {protection?.passwordFile ? (
        <PasswordDialog
          onClose={() => setProtection(null)}
          onOpen={async (password) => {
            const { bytes, name } = protection.passwordFile;
            await replaceDocument(bytes, name, true, null, password);
            setProtection(null);
          }}
        />
      ) : (
        protection &&
        (!data.readOnly || protection.file) && (
          <ProtectionDialog
            pdf={list[i]}
            initialFile={protection.file}
            onDeleteDraft={draft ? () => remove(draft) : null}
            onClose={() => setProtection(null)}
            onUnlock={async (bytes) => {
              if (canReplace())
                await replaceDocument(bytes, "Unlocked.pdf", true);
            }}
          />
        )
      )}
    </fieldset>
  );
}
createRoot(document.querySelector("#root")).render(
  <LocaleProvider>
    <App />
  </LocaleProvider>,
);
