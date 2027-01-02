import React, { useEffect, useRef, useState } from "react";
import { FileSearch, X, CircleAlert } from "lucide-react";
import { useLocale } from "./locale";

const checks = {
  properties: [
    "Document properties",
    "Names, dates or software details may be stored in metadata. Tools → Clear properties covers document properties and catalog XMP only.",
  ],
  comments: [
    "Comments and markup",
    "Check comments for names, dates and private discussions, including notes from other editors.",
  ],
  files: [
    "Embedded files",
    "An attachment may include a separate document. Check its contents before sending this copy.",
  ],
  forms: [
    "Form fields",
    "Filled or hidden fields may contain personal information.",
  ],
  signatures: [
    "Signature fields or certificates",
    "A signed PDF may include full personal identifiers in the certificate. This check does not validate signatures.",
  ],
  hidden: [
    "Layers or hidden annotations",
    "Another viewer may display information you cannot see here.",
  ],
  actions: [
    "Links and actions",
    "Links, scripts or automatic actions may open other resources. Nothing was executed by this check.",
  ],
};

export default function ShareReview({ bytes, locked, onClose }) {
  const dialog = useRef();
  const [report, setReport] = useState(null);
  const { t } = useLocale();
  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);
  useEffect(() => {
    if (locked) return;
    let worker,
      timer,
      active = true;
    function dispose() {
      active = false;
      clearTimeout(timer);
      worker?.terminate();
    }
    function finish(result) {
      if (!active) return;
      const valid =
        result &&
        Object.keys(checks).every((id) => typeof result[id] === "boolean");
      setReport(valid ? result : false);
      dispose();
    }
    try {
      worker = new Worker(
        new URL("./share-review.worker.js", import.meta.url),
        { type: "module" },
      );
      worker.onmessage = ({ data }) => finish(data);
      worker.onerror = worker.onmessageerror = () => finish(null);
      timer = setTimeout(() => finish(null), 15000);
      // Structured clone keeps the active document and its undo history intact.
      worker.postMessage(bytes);
    } catch {
      finish(null);
    }
    return dispose;
  }, [bytes, locked]);
  const present = Object.keys(checks).filter((id) => report?.[id]);
  const absent = Object.keys(checks).filter((id) => !report?.[id]);
  return (
    <dialog
      className="protect sharing-review"
      ref={dialog}
      aria-labelledby="sharing-title"
      onCancel={onClose}
    >
      <div className="protect-heading">
        <FileSearch />
        <h2 id="sharing-title">{t("Before sharing")}</h2>
        <button aria-label={t("Close review")} onClick={onClose}>
          <X />
        </button>
      </div>
      <p>
        {t(
          "This review checks the current PDF on your device. It does not change or send anything.",
        )}
      </p>
      {locked || report === false ? (
        <p role="alert">
          {t(
            locked
              ? "Password-protected PDFs cannot be checked here."
              : "This copy could not be checked. Review it manually before sharing.",
          )}
        </p>
      ) : !report ? (
        <p role="status">{t("Checking this copy on your device…")}</p>
      ) : (
        <>
          <h3 role="status">
            {present.length
              ? t("Review these items") + " · " + present.length
              : t("No indicators found in these checks.")}
          </h3>
          {present.length > 0 && (
            <ul>
              {present.map((id) => (
                <li key={id}>
                  <strong>{t(checks[id][0])}</strong>
                  <p>{t(checks[id][1])}</p>
                </li>
              ))}
            </ul>
          )}
          {absent.length > 0 && (
            <p className="unseen">
              <strong>{t("Not detected")}</strong>
              <br />
              {absent.map((id) => t(checks[id][0])).join(" · ")}
            </p>
          )}
        </>
      )}
      <p className="limits">
        <CircleAlert />
        {t(
          "This is a limited structural check. It cannot find every hidden item, personal detail or previous revision. It does not redact information.",
        )}
      </p>
    </dialog>
  );
}
