import React, { useEffect, useRef, useState } from "react";
import { BookOpen, HardDrive, Keyboard, Trash2, X } from "lucide-react";
import { listDrafts } from "./drafts";

export default function ReaderSettings({
  offline,
  data,
  busy,
  onClose,
  onEnable,
  onDelete,
  onRestore,
  warning,
  continuous,
  setContinuous,
}) {
  const dialog = useRef();
  const [saved, setSaved] = useState([]);
  const [available, setAvailable] = useState(true);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    const el = dialog.current;
    el.showModal();
    return () => el.close();
  }, []);
  useEffect(() => {
    let active = true;
    listDrafts()
      .then((items) => {
        if (active) setSaved(items);
      })
      .catch(() => {
        if (active) setAvailable(false);
      });
    return () => {
      active = false;
    };
  }, [refresh, data.draft]);

  return (
    <dialog
      className="protect settings"
      ref={dialog}
      aria-labelledby="settings-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
    >
      <div className="protect-heading">
        <BookOpen />
        <h2 id="settings-title">Reader settings</h2>
        <button aria-label="Close settings" onClick={onClose}>
          <X />
        </button>
      </div>
      <label className="check">
        <input
          type="checkbox"
          checked={continuous}
          onChange={(e) => setContinuous(e.target.checked)}
        />
        Continuous scrolling
      </label>
      <p className="offline-state">{offline}</p>
      <p>
        Undo keeps up to 16 versions. Large files may have fewer undo steps.
        Export important changes as you work.
      </p>
      <h3>
        <HardDrive />
        Local drafts
      </h3>
      <p>
        Save a copy after each edit in this browser. Drafts include the entire
        PDF and filename, without encryption. Avoid shared devices. Export a
        separate copy before clearing site data.
      </p>
      {warning && <p role="alert">{warning}</p>}
      {!available ? (
        <p role="alert">
          Browser storage is unavailable. Export your work to keep it.
        </p>
      ) : data.unlocked ? (
        <p>Drafts are disabled for unlocked files.</p>
      ) : data.readOnly ? (
        <p>Drafts are disabled for read-only files.</p>
      ) : data.draft ? (
        <p className="saved">
          Saving edits locally. Delete the current draft to stop.
        </p>
      ) : (
        <button className="primary" onClick={onEnable}>
          Enable drafts for this PDF
        </button>
      )}
      {saved.map((d) => (
        <div key={d.id} className="draft">
          <div>
            <strong>{d.name}</strong>
            <small>
              {new Date(d.updated).toLocaleString()} · Page {d.page}
            </small>
          </div>
          {data.draft?.id === d.id ? (
            <span>Current</span>
          ) : (
            <button onClick={() => onRestore(d)}>Restore</button>
          )}
          <button
            aria-label={"Delete draft " + d.name}
            title="Delete draft"
            onClick={async () => {
              await onDelete(d);
              setRefresh((v) => v + 1);
            }}
          >
            <Trash2 />
          </button>
        </div>
      ))}
      <h3>
        <Keyboard />
        Keyboard shortcuts
      </h3>
      <dl>
        {[
          ["Find in document", "Ctrl F"],
          ["Next / previous match", "Enter / Shift Enter"],
          ["Open / export", "Ctrl O / Ctrl S"],
          ["Previous / next page", "← / →"],
          ["Zoom in / out / reset", "Ctrl + / − / 0"],
          ["Read / note / highlight", "R / N / H"],
          ["Position a note", "Enter, arrows, Enter"],
          ["Fine adjustment", "Shift + arrows"],
          ["Manage annotations", "A"],
          ["Undo / redo", "Ctrl Z / Ctrl Shift Z"],
          ["Close tool", "Esc"],
        ].map(([label, keys]) => (
          <div key={keys}>
            <dt>{label}</dt>
            <dd>{keys}</dd>
          </div>
        ))}
      </dl>
      <p>On a Mac, use ⌘ instead of Ctrl.</p>
    </dialog>
  );
}
