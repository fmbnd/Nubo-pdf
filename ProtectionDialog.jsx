import React, { useRef, useState, useEffect } from "react";
import { LockKeyhole, Download, X, ShieldCheck } from "lucide-react";
import { download } from "./download";
import { PasswordProtection } from "./PasswordDialog";
import "./protection.css";

const tabs = { encrypt: "Encrypt", unlock: "Unlock", create: "Create keys" };
const failure = {
  encrypt: "Could not encrypt. Use a valid age1pq1 public key file.",
  unlock:
    "Could not unlock. Check the file, private key and passphrase. The file may also be damaged.",
  create:
    "Could not create keys. Try again on a device with more available memory.",
};

async function fingerprint(recipient) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(recipient),
  );
  return Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, "0"),
  )
    .join("")
    .match(/.{8}/g)
    .join(" ");
}

function KeyInfo({ value }) {
  return (
    <div className="fingerprint">
      Public key fingerprint · SHA-256<code>{value}</code>
    </div>
  );
}

export default function ProtectionDialog({
  pdf,
  initialFile,
  onUnlock,
  onDeleteDraft,
  onClose,
}) {
  const dialog = useRef(null);
  const worker = useRef(null);
  const [method, setMethod] = useState(initialFile ? "recipient" : "password");
  const [action, setAction] = useState(initialFile ? "unlock" : "encrypt");
  const [file, setFile] = useState(initialFile);
  const [recipient, setRecipient] = useState(null);
  const [keys, setKeys] = useState(null);
  const [privateRequested, setPrivateRequested] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [ready, setReady] = useState(null);
  const [draftMessage, setDraftMessage] = useState("");
  const [opening, setOpening] = useState(false);
  const secure = window.isSecureContext && !!crypto.subtle;

  useEffect(() => {
    const el = dialog.current;
    el.showModal();
    return () => {
      worker.current?.terminate();
      el.close();
    };
  }, []);

  function switchTab(next) {
    setAction(next);
    setError("");
    setReady(null);
    setRecipient(null);
  }

  async function loadRecipient(event) {
    const input = event.currentTarget;
    const selected = input.files[0];
    setRecipient(null);
    setError("");
    if (!selected) return;
    try {
      if (selected.size > 8192) throw new Error();
      const text = (await selected.text()).trim();
      if (!/^age1pq1[a-z0-9]+$/.test(text)) throw new Error();
      const id = await fingerprint(text);
      if (input.isConnected && input.files[0] === selected)
        setRecipient({ text, id });
    } catch {
      if (input.isConnected && input.files[0] === selected)
        setError(
          "Choose one public key starting with age1pq1. Never share your private key.",
        );
    }
  }

  function submit(event) {
    event.preventDefault();
    if (busy) return;
    const controls = event.currentTarget.elements;
    const data = { action };
    setError("");
    if (action === "create") {
      if (controls.passphrase.value.trim().length < 16)
        return setError("Use a unique passphrase of at least 16 characters.");
      if (controls.passphrase.value !== controls.repeat.value)
        return setError("The passphrases do not match.");
      data.passphrase = controls.passphrase.value;
      controls.repeat.value = "";
    } else if (action === "unlock") {
      data.key = controls.privateKey.files[0];
      if (!file || !data.key || data.key.size > 8192)
        return setError(
          "Choose the protected document and an encrypted Nubo private key.",
        );
      data.file = file;
      data.passphrase = controls.passphrase.value;
    } else {
      if (!recipient) return;
      data.recipient = recipient.text;
      data.pdf = pdf;
    }
    if (controls.passphrase) controls.passphrase.value = "";
    setBusy(true);
    function failed() {
      worker.current?.terminate();
      setError(failure[action]);
      setBusy(false);
    }
    try {
      const job = new Worker(
        new URL("./protection.worker.js", import.meta.url),
        { type: "module" },
      );
      worker.current = job;
      job.onerror = failed;
      job.onmessageerror = failed;
      job.onmessage = async ({ data: result }) => {
        job.terminate();
        if (result.failed) return failed();
        try {
          if (action === "create") {
            setKeys({ ...result, id: await fingerprint(result.recipient) });
          } else if (action === "encrypt") {
            setReady(result.sealed);
          } else {
            setOpening(true);
            await onUnlock(result.pdf);
            onClose();
          }
        } catch {
          setError(
            action === "unlock"
              ? "The decrypted file could not be opened as a PDF."
              : failure[action],
          );
        } finally {
          setOpening(false);
          setBusy(false);
        }
      };
      job.postMessage(data);
    } catch {
      failed();
    }
  }

  return (
    <dialog
      lang="en"
      className="protect"
      ref={dialog}
      aria-labelledby="protect-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!opening) onClose();
      }}
    >
      <div className="protect-heading">
        <LockKeyhole />
        <h2 id="protect-title">File protection</h2>
        <button
          type="button"
          disabled={opening}
          aria-label="Close protection"
          onClick={onClose}
        >
          <X />
        </button>
      </div>
      {!initialFile && (
        <div className="levels" role="group" aria-label="Protection method">
          {[
            ["password", "Password", "PDF · AES-256"],
            ["recipient", "Recipient key", "Hybrid · age"],
          ].map(([id, name, detail]) => (
            <button
              type="button"
              key={id}
              aria-label={name}
              disabled={busy}
              aria-pressed={method === id}
              onClick={() => {
                if (method !== id) {
                  switchTab("encrypt");
                  setMethod(id);
                }
              }}
            >
              <strong>{name}</strong>
              <small>{detail}</small>
            </button>
          ))}
        </div>
      )}
      {!secure ? (
        <p role="alert">Protection requires HTTPS or localhost.</p>
      ) : method === "password" ? (
        <PasswordProtection {...{ pdf, busy, setBusy }} />
      ) : (
        <>
          <p className="protection-sub">
            Experimental · Hybrid post-quantum protection with ML-KEM-768 and
            X25519. Requires a key pair.
          </p>
          <div
            className="protect-switch"
            role="group"
            aria-label="Protection options"
          >
            {Object.entries(tabs)
              .filter(([id]) => !initialFile || id === "unlock")
              .map(([id, title]) => (
                <button
                  type="button"
                  key={id}
                  disabled={busy}
                  aria-pressed={id === action}
                  onClick={() => {
                    if (id !== action) switchTab(id);
                  }}
                >
                  {title}
                </button>
              ))}
          </div>
          <form key={action} method="dialog" onSubmit={submit}>
            {action === "encrypt" &&
              (ready ? (
                <>
                  <h3>Encrypted copy ready</h3>
                  <p>
                    Only the matching private key and its passphrase can open
                    this copy. Your original PDF is unchanged.
                  </p>
                  <button
                    className="primary"
                    type="button"
                    onClick={() => download(ready, "Protected.pdf.age")}
                  >
                    <Download />
                    Download encrypted copy
                  </button>
                  <p>
                    Test the downloaded file with <b>Unlock</b> before relying
                    on it. Send only the encrypted file to your recipient.
                  </p>
                </>
              ) : (
                <>
                  <p>
                    Protect the current PDF and its edits in an <b>.age</b>{" "}
                    file. To open it, use Nubo or a compatible age tool.
                  </p>
                  <label>
                    Recipient’s public key
                    <input
                      type="file"
                      required
                      disabled={busy}
                      onChange={loadRecipient}
                    />
                  </label>
                  {recipient && (
                    <>
                      <KeyInfo value={recipient.id} />
                      <p>
                        Confirm this fingerprint with the recipient through a
                        trusted channel. Only the matching private key can
                        unlock the copy.
                      </p>
                    </>
                  )}
                  <button
                    className="primary"
                    type="submit"
                    disabled={!recipient || busy}
                  >
                    <LockKeyhole />
                    Encrypt copy
                  </button>
                  <button
                    className="text-button"
                    type="button"
                    disabled={busy}
                    onClick={() => switchTab("create")}
                  >
                    Need your own keys? Create a pair
                  </button>
                </>
              ))}
            {action === "create" &&
              (keys ? (
                <>
                  <h3>Your keys are ready</h3>
                  <p>
                    Back up your encrypted private key separately from your
                    passphrase. Share only the public key.
                  </p>
                  <button
                    type="button"
                    className="key-download"
                    onClick={() => {
                      download(
                        keys.lockedKey,
                        "Nubo-private-" + keys.id.slice(0, 8) + ".key.age",
                      );
                      setPrivateRequested(true);
                    }}
                  >
                    <Download />
                    Download private key
                  </button>
                  <button
                    type="button"
                    className="key-download"
                    disabled={!privateRequested}
                    onClick={() =>
                      download(
                        keys.recipient + "\n",
                        "Nubo-public-" + keys.id.slice(0, 8) + ".txt",
                        "text/plain",
                      )
                    }
                  >
                    <Download />
                    Download public key
                  </button>
                  <KeyInfo value={keys.id} />
                  <p>
                    Check both downloads before closing. To protect a document
                    for yourself, choose your public key in <b>Encrypt</b>.
                  </p>
                </>
              ) : (
                <>
                  <p>
                    Create keys on this device. Use a long, unique passphrase
                    from a password manager to protect the private key.
                  </p>
                  <label>
                    New passphrase
                    <input
                      required
                      type="password"
                      name="passphrase"
                      minLength={16}
                      placeholder="At least 16 characters"
                      autoComplete="new-password"
                      disabled={busy}
                    />
                  </label>
                  <label>
                    Confirm passphrase
                    <input
                      required
                      type="password"
                      name="repeat"
                      autoComplete="new-password"
                      disabled={busy}
                    />
                  </label>
                  <p className="caution">
                    If you lose the private key or passphrase, Nubo cannot
                    recover your files.
                  </p>
                  <button type="submit" className="primary" disabled={busy}>
                    Generate key pair
                  </button>
                </>
              ))}
            {action === "unlock" && (
              <>
                <p>
                  Open a protected PDF in this tab. Only open files from a
                  trusted source. Encryption does not verify the sender.
                </p>
                {file ? (
                  <div className="file-choice">
                    <b>{file.name}</b>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setFile(null)}
                    >
                      Change
                    </button>
                  </div>
                ) : (
                  <label>
                    Encrypted PDF
                    <input
                      type="file"
                      accept=".age"
                      required
                      disabled={busy}
                      onChange={(e) => setFile(e.target.files[0])}
                    />
                  </label>
                )}
                <label>
                  Encrypted private key
                  <input
                    type="file"
                    accept=".age"
                    name="privateKey"
                    required
                    disabled={busy}
                  />
                </label>
                <label>
                  Private key passphrase
                  <input
                    type="password"
                    name="passphrase"
                    required
                    autoComplete="off"
                    disabled={busy}
                  />
                </label>
                <button
                  className="primary"
                  type="submit"
                  disabled={busy || !file}
                >
                  Unlock PDF
                </button>
              </>
            )}
            {busy && <p role="status">Working on this device…</p>}
            {error && <p role="alert">{error}</p>}
          </form>
        </>
      )}
      {!initialFile && (method === "password" || action === "encrypt") && (
        <>
          {onDeleteDraft && (
            <div className="caution">
              <p>
                The current draft stays unencrypted in this browser. Check your
                saved copy before deleting the draft.
              </p>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  const result = await onDeleteDraft();
                  if (result !== undefined)
                    setDraftMessage(
                      result
                        ? "Draft deleted. Automatic saving is off."
                        : "Draft deletion failed. Check Reader settings.",
                    );
                }}
              >
                Delete local draft
              </button>
            </div>
          )}
          {draftMessage && <p role="status">{draftMessage}</p>}
        </>
      )}
      <div className="local-notice">
        <ShieldCheck /> No uploads. Nubo does not store your keys.
      </div>
    </dialog>
  );
}
