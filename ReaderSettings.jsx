import { languages, useLocale } from "./locale";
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
  const { t, language, setLanguage } = useLocale();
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
        <h2 id="settings-title">{t("Reader settings")}</h2>
        <button aria-label={t("Close settings")} onClick={onClose}>
          <X />
        </button>
      </div>
      <label className="reader-language">
        {t("Reader language")}
        <select value={language} onChange={(e) => setLanguage(e.target.value)}>
          {Object.entries(languages).map(([code, label]) => (
            <option key={code} lang={code} value={code}>
              {label}
            </option>
          ))}
        </select>
      </label>
      {language !== "en" && (
        <p className="locale-notice">
          {t(
            "Some tools, signing, protection and error messages are still in English.",
          )}
        </p>
      )}
      <label className="check">
        <input
          type="checkbox"
          checked={continuous}
          onChange={(e) => setContinuous(e.target.checked)}
        />
        {t("Continuous scrolling")}
      </label>
      <p className="offline-state">{t(offline)}</p>
      <p>
        {t(
          "Undo keeps up to 16 versions. Large files may have fewer undo steps. Export important changes as you work.",
        )}
      </p>
      <h3>
        <HardDrive />
        {t("Local drafts")}
      </h3>
      <p>
        {t(
          "Save a copy after each edit in this browser. Drafts include the entire PDF and filename, without encryption. Avoid shared devices. Export a separate copy before clearing site data.",
        )}
      </p>
      {warning && <p role="alert">{t(warning)}</p>}
      {!available ? (
        <p role="alert">
          {t("Browser storage is unavailable. Export your work to keep it.")}
        </p>
      ) : data.unlocked ? (
        <p>{t("Drafts are disabled for unlocked files.")}</p>
      ) : data.readOnly ? (
        <p>{t("Drafts are disabled for read-only files.")}</p>
      ) : data.draft ? (
        <p className="saved">
          {t("Saving edits locally. Delete the current draft to stop.")}
        </p>
      ) : (
        <button className="primary" onClick={onEnable}>
          {t("Enable drafts for this PDF")}
        </button>
      )}
      {saved.map((d) => (
        <div key={d.id} className="draft">
          <div>
            <strong>{d.name}</strong>
            <small>
              {new Date(d.updated).toLocaleString(language)} · {t("Page")}{" "}
              {d.page}
            </small>
          </div>
          {data.draft?.id === d.id ? (
            <span>{t("Current")}</span>
          ) : (
            <button onClick={() => onRestore(d)}>{t("Restore")}</button>
          )}
          <button
            aria-label={t("Delete draft") + " " + d.name}
            title={t("Delete draft")}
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
        {t("Keyboard shortcuts")}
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
            <dt>{t(label)}</dt>
            <dd>{t(keys)}</dd>
          </div>
        ))}
      </dl>
      <p>{t("On a Mac, use ⌘ instead of Ctrl.")}</p>
    </dialog>
  );
}
