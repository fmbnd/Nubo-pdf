import React, { useRef, useEffect, useState } from "react";
import { LockKeyhole, X, Download } from "lucide-react";
import wasm from "@embedpdf/pdfium/pdfium.wasm?url";
import { passwordIssue, pdfPassword } from "./password-policy";
import { download } from "./download";

export function PasswordProtection({ pdf, busy, setBusy }) {
  const [willNormalize, setWillNormalize] = useState(false);
  const [ready, setReady] = useState(null);
  const [error, setError] = useState("");
  const worker = useRef(null);
  useEffect(() => () => worker.current?.terminate(), []);
  function submit(e) {
    e.preventDefault();
    if (busy) return;
    const { password, repeat } = e.currentTarget.elements;
    const issue = passwordIssue(password.value);
    if (issue) return setError(issue);
    if (pdfPassword(password.value) !== pdfPassword(repeat.value))
      return setError("The passwords do not match.");
    setError("");
    setBusy(true);
    const fail = () => {
      worker.current?.terminate();
      setBusy(false);
      setError(
        "Could not verify this protected PDF. Try an unsigned PDF with no existing password.",
      );
    };
    try {
      const job = new Worker(new URL("./password.worker.js", import.meta.url), {
        type: "module",
      });
      worker.current = job;
      job.onerror = job.onmessageerror = fail;
      job.onmessage = ({ data }) => {
        job.terminate();
        if (!data.file) return fail();
        setReady(data.file);
        setBusy(false);
      };
      job.postMessage({
        url: new URL(wasm, location.href).href,
        pdf,
        password: pdfPassword(password.value),
      });
    } catch {
      fail();
    } finally {
      password.value = "";
      repeat.value = "";
    }
  }
  return (
    <form method="dialog" onSubmit={submit}>
      {ready ? (
        <>
          <h3>Password-protected PDF ready</h3>
          <p>
            Open the copy with your password in Nubo or another compatible PDF
            reader. Send the password separately.
          </p>
          <button
            type="button"
            className="primary"
            onClick={() => download(ready, "Protected.pdf", "application/pdf")}
          >
            <Download />
            Download protected PDF
          </button>
        </>
      ) : (
        <>
          <h3>PDF password · AES-256</h3>
          <p>
            Use a password to open the PDF in modern readers. Anyone with the
            password can read and copy the contents. Equivalent Unicode
            characters are normalized before saving.
          </p>
          <label>
            New PDF password
            <input
              type="password"
              name="password"
              disabled={busy}
              required
              autoComplete="new-password"
              onInput={(e) => {
                const text = e.currentTarget.value;
                setWillNormalize(text !== pdfPassword(text));
              }}
              aria-describedby={
                willNormalize ? "password-normalization" : undefined
              }
              placeholder="At least 12 characters"
            />
          </label>
          {willNormalize && (
            <p role="status" className="caution" id="password-normalization">
              This password changes when normalized (NFKC). Other readers may
              require the normalized spelling. To avoid surprises, use
              precomposed accents and standard letters and digits.
            </p>
          )}
          <label>
            Confirm PDF password
            <input
              type="password"
              name="repeat"
              disabled={busy}
              required
              autoComplete="new-password"
            />
          </label>
          <p className="caution">
            Nubo cannot recover your password. Only the new copy is protected.
            Your original file stays unchanged.
          </p>
          <button type="submit" disabled={busy} className="primary">
            {busy ? "Protecting on this device…" : "Protect with password"}
          </button>
          {error && <p role="alert">{error}</p>}
        </>
      )}
    </form>
  );
}

export default function PasswordDialog({ onOpen, onClose }) {
  const dialog = useRef();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  useEffect(() => {
    const el = dialog.current;
    el.showModal();
    return () => el.close();
  }, []);
  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(false);
    const input = e.currentTarget.elements.password;
    const password = input.value;
    input.value = "";
    try {
      // Preserve exact passwords from existing files. Only retry an
      // equivalent Unicode spelling after a password-specific rejection.
      try {
        await onOpen(password);
      } catch (e) {
        const normalized = pdfPassword(password);
        if (e.name !== "PasswordException" || password === normalized) throw e;
        await onOpen(normalized);
      }
    } catch {
      setError(true);
      setBusy(false);
      input.focus();
    }
  }
  return (
    <dialog
      lang="en"
      className="protect"
      aria-labelledby="open-title"
      ref={dialog}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
    >
      <div className="protect-heading">
        <LockKeyhole />
        <h2 id="open-title">Password required</h2>
        <button aria-label="Cancel opening" disabled={busy} onClick={onClose}>
          <X />
        </button>
      </div>
      <p>
        Open this PDF for reading and searching. Drafts and editing stay off.
        Saving a copy preserves the original password protection.
      </p>
      <form method="dialog" onSubmit={submit}>
        <label>
          PDF password
          <input
            name="password"
            type="password"
            required
            autoComplete="off"
            disabled={busy}
          />
        </label>
        {error && (
          <p role="alert">
            Could not open this file. Check the password and the PDF.
          </p>
        )}
        <button type="submit" className="primary" disabled={busy}>
          Open for reading
        </button>
      </form>
    </dialog>
  );
}
