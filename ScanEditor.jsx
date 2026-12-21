import React, { useState } from "react";
import { download } from "./download";
import { Proof } from "./ObjectEditor";
import { searchableCopy } from "./search-layer";

export default function ScanEditor({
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
}) {
  const [language, setLanguage] = useState("por");
  const [scans, setScans] = useState([]);
  const [index, select] = useState(0);
  const [skipped, setSkipped] = useState(0);
  const scan = scans[index];
  function reset() {
    setScans([]);
    select(0);
    setSkipped(0);
    setError("");
    setMessage("");
  }
  function start(number) {
    run(async () => {
      reset();
      setMessage("Preparing local OCR…");
      const { recognize } = await import("./ocr");
      const { scans, skipped } = await recognize(
        doc,
        number,
        language,
        signal,
        (n, p) =>
          setMessage(
            "Reading page " + n + " of " + doc.numPages + " · " + p + "%",
          ),
      );
      if (signal.aborted) return;
      setSkipped(skipped);
      setScans(scans);
      setMessage(
        scans.length
          ? ""
          : skipped === doc.numPages
            ? "All pages already contain text."
            : "No text detected. Try a clearer scan.",
      );
    });
  }
  return (
    <>
      {!scan && (
        <p>
          Read page {page} or scan the entire document on this device. A
          document scan skips pages that already contain text.
        </p>
      )}
      <label>
        Document language
        <select
          value={language}
          disabled={pending}
          onChange={(e) => {
            setLanguage(e.target.value);
            reset();
          }}
        >
          <option value="por">Portuguese</option>
          <option value="eng">English</option>
        </select>
      </label>
      <div className={doc.numPages > 1 ? "edit-actions" : ""}>
        <button
          className="primary"
          disabled={pending}
          onClick={() => start(page)}
        >
          Recognize page
        </button>
        {doc.numPages > 1 && (
          <button
            className="secondary"
            disabled={pending}
            onClick={() => start(null)}
          >
            Recognize document
          </button>
        )}
      </div>
      {scan && (
        <>
          {scans.length > 1 && (
            <label>
              Review page
              <select
                value={index}
                disabled={pending}
                onChange={(e) => select(Number(e.target.value))}
              >
                {scans.map((s, i) => (
                  <option key={s.number} value={i}>
                    Page {s.number}
                  </option>
                ))}
              </select>
            </label>
          )}
          <Proof
            doc={doc}
            number={scan.number}
            caption={
              "Page " +
              scan.number +
              " · OCR confidence " +
              scan.confidence +
              "%"
            }
          />
          <label>
            Recognized text
            <textarea
              rows="3"
              disabled={pending}
              spellCheck={false}
              value={scan.text}
              onChange={(e) => {
                setScans(
                  scans.map((s, i) =>
                    i === index ? { ...s, text: e.target.value } : s,
                  ),
                );
                setError("");
              }}
            />
          </label>
          {scan.text !== scan.original && (
            <button
              className="reset-ink"
              disabled={pending}
              onClick={() => {
                setScans(
                  scans.map((s, i) =>
                    i === index ? { ...s, text: s.original } : s,
                  ),
                );
                setError("");
              }}
            >
              Restore text
            </button>
          )}
          {skipped > 0 && (
            <p>
              Skipped {skipped} {skipped === 1 ? "page" : "pages"} with existing
              text.
            </p>
          )}
          {scan.hasText ? (
            <p>
              This page already contains text. Adding a second layer would
              duplicate search results.
            </p>
          ) : (
            <>
              <p>
                Check each line. Correct spelling or remove stray words. Keep
                line breaks. Recipients can search and copy this text.
              </p>
              <button
                className="primary"
                disabled={pending || !scan.text.trim() || !scan.lines.length}
                onClick={() =>
                  run(async () =>
                    commit(
                      await searchableCopy(bytes, scans, signal),
                      scans[0].number,
                      false,
                    ),
                  )
                }
              >
                {scans.length === 1
                  ? "Make page searchable"
                  : "Make " + scans.length + " pages searchable"}
              </button>
            </>
          )}
          <button
            className="secondary"
            disabled={pending || !scan.text.trim()}
            onClick={() => {
              if (
                !unlocked ||
                confirm("Download unencrypted text from the unlocked PDF?")
              )
                download(
                  new TextEncoder().encode(scan.text),
                  "page-" + scan.number + ".txt",
                  "text/plain;charset=utf-8",
                );
            }}
          >
            Download text
          </button>
        </>
      )}
    </>
  );
}
