import { visibilityWarning } from "./signature-visibility";
import React, { useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  Trash2,
  FileCheck2,
  PenLine,
} from "lucide-react";
import {
  fieldBox,
  makeRequest,
  maxFields,
  checkPlacement,
  textWarning,
} from "./signature-fields";
import {
  loadRequest,
  loadEditable,
  documentWarnings,
} from "./document-session";
import { download } from "./download";

function RequestPage({ doc, page, fields, position, setPosition, onReady }) {
  const ref = useRef();
  const [dimensions, setDimensions] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true,
      task;
    onReady(false);
    (async () => {
      const sheet = await doc.getPage(page);
      if (!active) return;
      const base = sheet.getViewport({ scale: 1 });
      const viewport = sheet.getViewport({
        scale: Math.min(990 / base.width, 1150 / base.height),
      });
      const canvas = ref.current;
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      task = sheet.render({ canvasContext: canvas.getContext("2d"), viewport });
      await task.promise;
      if (active) {
        setDimensions(base);
        onReady(true);
      }
    })().catch(() => {
      if (active) setFailed(true);
    });
    return () => {
      active = false;
      task?.cancel();
    };
  }, [doc, page, onReady]);
  function style(field) {
    const box = fieldBox(field, dimensions.width, dimensions.height);
    return {
      left: box.left * 100 + "%",
      top: box.top * 100 + "%",
      width: box.w * 100 + "%",
      height: box.h * 100 + "%",
    };
  }
  return (
    <>
      <div
        className="request-preview"
        style={
          dimensions
            ? {
                width:
                  "min(100%, " +
                  (34 * dimensions.width) / dimensions.height +
                  "dvh)",
              }
            : undefined
        }
        role="group"
        aria-label="Signature field placement"
      >
        <canvas
          ref={ref}
          aria-label={"Page " + page + " preview"}
          onClick={(e) => {
            const box = e.currentTarget.getBoundingClientRect();
            setPosition({
              x: (e.clientX - box.left) / box.width,
              y: (e.clientY - box.top) / box.height,
            });
          }}
        />
        {dimensions && (
          <>
            {fields.map(
              (f, i) =>
                f.page === page && (
                  <span key={i} style={style(f)}>
                    {f.label}
                  </span>
                ),
            )}
            <span className="next-field" style={style(position)}>
              New field
            </span>
          </>
        )}
      </div>
      {failed && (
        <p role="alert">Cannot display this page. Choose another page.</p>
      )}
    </>
  );
}

function Warnings({ messages }) {
  if (!messages.length) return null;
  return (
    <p role="alert" className="caution">
      {messages.join(" ")} Review the source document before continuing.
    </p>
  );
}

function SignatureSummary({ fields }) {
  const signed = fields
    .filter((f) => f.signed)
    .sort((a, b) => a.revision - b.revision);
  const complete = signed.length === fields.length;
  return (
    <section className="signature-summary">
      <h3>
        {complete ? "All fields signed" : "Earlier signatures"} ·{" "}
        {signed.length} of {fields.length}
      </h3>
      <p>
        Integrity checked for each signed revision. Names are certificate
        claims. Issuer trust, revocation and legal acceptance are unverified.
      </p>
      <ol>
        {signed.map((f) => (
          <li key={f.name}>
            <strong>
              <bdi>{f.holder}</bdi>
            </strong>
            <span>
              <bdi>{f.label}</bdi> · Page {f.page}
            </span>
            <span>
              Issuer · <bdi>{f.issuer}</bdi>
            </span>
            <span>Revision {f.revision} · Integrity checked</span>
          </li>
        ))}
      </ol>
      <p>
        Common CPF formats are masked here. The original certificates in the
        PDF may contain the full numbers and other personal data.
      </p>
      {complete && <p>Read only. Saving a copy preserves every byte.</p>}
    </section>
  );
}

function SignCopy({
  bytes,
  fields,
  filename,
  unlocked,
  warnings,
  setSaved,
  checkingVisibility,
  doc,
}) {
  const pending = fields.filter((f) => !f.signed);
  const prior = fields.filter((f) => f.signed);
  const [name, setName] = useState(pending[0].name);
  const [showName, setShowName] = useState(false);
  const [textWarnings, setTextWarnings] = useState(null);
  useEffect(() => {
    let active = true;
    (async () => {
      const messages = new Set();
      for (const field of fields) {
        const note = await textWarning(doc, field.page, field.rect);
        if (!active) return;
        if (note) messages.add(note);
      }
      setTextWarnings([...messages]);
    })();
    return () => {
      active = false;
    };
  }, [doc, fields]);
  const [summary, setSummary] = useState(null);
  const [busy, setBusy] = useState(false);
  const [approved, setApproved] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const reviewHeading = useRef(null),
    resultHeading = useRef(null),
    errorMessage = useRef(null);
  useEffect(() => {
    if (done) resultHeading.current?.focus();
    else if (error) errorMessage.current?.focus();
    else if (summary) reviewHeading.current?.focus();
  }, [done, summary, error]);
  const worker = useRef(null),
    timer = useRef(null);
  const file = useRef(),
    pass = useRef();
  function dispose() {
    clearTimeout(timer.current);
    worker.current?.terminate();
    worker.current = null;
  }
  useEffect(() => () => dispose(), []);
  function reset(message = "") {
    dispose();
    setBusy(false);
    setApproved(false);
    setShowName(false);
    setSummary(null);
    setError(message);
  }
  function timeout() {
    reset("Certificate session expired. Select the file again.");
  }
  function inspect(e) {
    e.preventDefault();
    const pfx = file.current.files[0];
    if (
      !pfx ||
      pfx.size < 1 ||
      pfx.size > 4 * 1024 * 1024 ||
      !/\.(p12|pfx)$/i.test(pfx.name)
    ) {
      setError("Choose a .p12 or .pfx file up to 4 MB.");
      return;
    }
    if (!window.isSecureContext || !crypto.subtle) {
      setError("Use HTTPS or a trusted localhost build.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const session = new Worker(
        new URL("./certificate.worker.js", import.meta.url),
        { type: "module" },
      );
      worker.current = session;
      session.onmessage = ({ data }) => {
        if (session !== worker.current) return;
        clearTimeout(timer.current);
        if (data.error) return reset(data.error);
        if (data.summary) {
          setSummary(data.summary);
          setBusy(false);
          timer.current = setTimeout(timeout, 120000);
          return;
        }
        dispose();
        download(data.bytes, filename + "-signed.pdf", "application/pdf");
        setBusy(false);
        setDone(true);
        setSaved(true);
      };
      session.onerror = () =>
        reset("Could not run the local certificate worker.");
      timer.current = setTimeout(timeout, 30000);
      session.postMessage({ file: pfx, password: pass.current.value });
    } catch {
      reset("Could not read the certificate locally.");
    } finally {
      pass.current.value = "";
      file.current.value = "";
    }
  }
  function sign() {
    if (!approved || !summary || !worker.current || busy) return;
    setBusy(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(timeout, 60000);
    worker.current.postMessage({ bytes, name, showName });
  }
  if (done)
    return (
      <div role="status" className="signed-copy">
        <FileCheck2 />
        <h3 tabIndex={-1} ref={resultHeading}>
          Signed copy exported
        </h3>
        <p>
          The signature matches the selected certificate and covers the exported
          PDF. The original stays open.
        </p>
        <p>
          Certificate trust and legal acceptance have not been verified. Check
          the copy in an independent validator before relying on it.
        </p>
        {pending.length > 1 ? (
          <p>
            {pending.length - 1} remaining. Pass this latest signed copy to the
            next signer. They can reopen it in Nubo and select an empty field.
          </p>
        ) : (
          <p>
            All requested fields have a signature. Check each signer
            independently.
          </p>
        )}
      </div>
    );
  return (
    <div aria-busy={busy}>
      <p className="caution">
        Experimental · Use a test certificate here. Do not select a real private
        key. No trust chain, revocation or ICP-Brasil policy checks.
      </p>
      <p className="signing-document">
        <strong>Document</strong> <bdi>{filename}.pdf</bdi>
      </p>
      {checkingVisibility && <p role="status">Checking text visibility…</p>}
      <Warnings messages={[...warnings, ...(textWarnings || [])]} />
      {prior.length > 0 && <SignatureSummary fields={fields} />}
      <label>
        Required signature
        <select
          value={name}
          disabled={busy || !!summary}
          onChange={(e) => setName(e.target.value)}
        >
          {pending.map((f) => (
            <option key={f.name} value={f.name}>
              {f.label} · Page {f.page}
            </option>
          ))}
        </select>
      </label>
      <p>
        Review every page. The field label is a request and does not restrict
        who can sign. Signing covers this entire PDF.{" "}
        {pending.length > 1 &&
          "Share the latest signed copy with the next signer."}
      </p>
      {unlocked && (
        <p className="caution">The exported PDF will be unencrypted.</p>
      )}
      {!summary ? (
        <form onSubmit={inspect} autoComplete="off">
          <label>
            Certificate file (.p12 or .pfx)
            <input
              ref={file}
              type="file"
              accept=".p12,.pfx"
              disabled={busy}
              required
            />
          </label>
          <label>
            Certificate password
            <input
              type="password"
              ref={pass}
              autoComplete="off"
              disabled={busy}
              required
            />
          </label>
          <p>
            The certificate and password stay on this device. The signed PDF
            includes the public certificate and may disclose personal
            identifiers.
          </p>
          <button
            className="primary"
            disabled={busy || checkingVisibility || !textWarnings}
            type="submit"
          >
            Review certificate
          </button>
        </form>
      ) : (
        <>
          <h3 ref={reviewHeading} tabIndex={-1}>
            Review the certificate
          </h3>
          <dl className="certificate-review">
            <dt>Certificate holder</dt>
            <dd>
              <bdi>{summary.subject}</bdi>
            </dd>
            <dt>Issuer</dt>
            <dd>
              <bdi>{summary.issuer}</bdi>
            </dd>
            <dt>Expires (UTC)</dt>
            <dd>{summary.expires}</dd>
          </dl>
          {summary.purposeNotice && (
            <p role="alert" className="caution">
              {summary.purposeNotice}
            </p>
          )}
          {summary.chainNotice && (
            <p className="caution">{summary.chainNotice}</p>
          )}
          <p>
            PDF signature · PAdES B-B. Time comes from this device. Verify
            signer details in a trusted reader.
          </p>
          <label className="check-field">
            <input
              type="checkbox"
              checked={showName}
              onChange={(e) => {
                setShowName(e.target.checked);
                setApproved(false);
              }}
              disabled={busy}
            />
            Show the certificate name on the page if it fits. This may reveal
            personal identifiers.
          </label>
          <label className="check-field">
            <input
              type="checkbox"
              checked={approved}
              onChange={(e) => setApproved(e.target.checked)}
              disabled={busy}
            />
            I reviewed this document and intend to sign it with this
            certificate.{" "}
            {summary.purposeNotice && "I confirmed the issuer allows this use."}
          </label>
          <p>
            Your confirmation is local. Nubo does not insert this statement or
            an audit log into the PDF.
          </p>
          <button
            className="primary"
            disabled={!approved || busy}
            onClick={sign}
          >
            Sign and download
          </button>
          <button
            className="text-button"
            disabled={busy}
            onClick={() => reset()}
          >
            Forget certificate
          </button>
        </>
      )}
      {busy && <p role="status">Processing locally…</p>}
      {error && (
        <p tabIndex={-1} ref={errorMessage} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export default function DigitalSignatures({
  bytes,
  doc,
  page,
  filename,
  unlocked,
  pendingSignatures,
  signatureWarnings,
  setDirty,
}) {
  const [sheet, setSheet] = useState(page);
  const [position, setPosition] = useState({ x: 0.5, y: 0.83 });
  const [label, setLabel] = useState("");
  const [fields, setFields] = useState([]);
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [prepared, setPrepared] = useState(null);
  const [saved, setSaved] = useState(false);
  const active = useRef(true);
  const source = useRef(null);
  const [contentNotice, setContentNotice] = useState(null);
  const [baseWarnings, setWarnings] = useState(signatureWarnings || []);
  const warnings = contentNotice
    ? [...baseWarnings, contentNotice]
    : baseWarnings;
  useEffect(() => {
    let live = true;
    if (!pendingSignatures?.every((f) => f.signed))
      visibilityWarning(doc, () => live).then((value) => {
        if (live) setContentNotice(value);
      });
    return () => {
      live = false;
    };
  }, [doc, pendingSignatures]);
  useEffect(() => {
    if (pendingSignatures) return;
    let live = true;
    loadEditable(bytes)
      .then((pdf) => {
        if (!live) return;
        source.current = pdf;
        setWarnings(documentWarnings(pdf));
      })
      .catch(() => {
        if (live)
          setError(
            "This PDF cannot be prepared for signing. Try an unsigned, flattened copy.",
          );
      });
    return () => {
      live = false;
    };
  }, [bytes, pendingSignatures]);
  useEffect(() => {
    const dirty = !saved && fields.length > 0;
    setDirty(dirty);
    if (!dirty) return;
    const warn = (e) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [saved, fields.length, setDirty]);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  const base = filename.replace(/\.pdf$/i, "");
  if (pendingSignatures?.every((f) => f.signed))
    return (
      <>
        <SignatureSummary fields={pendingSignatures} />
        <Warnings messages={warnings} />
      </>
    );
  if (pendingSignatures || prepared)
    return (
      <SignCopy
        bytes={prepared?.bytes || bytes}
        filename={base}
        doc={doc}
        warnings={warnings}
        setSaved={setSaved}
        checkingVisibility={contentNotice === null}
        fields={prepared?.fields || pendingSignatures}
        unlocked={unlocked}
      />
    );
  function navigate(step) {
    setReady(false);
    setSheet((n) => n + step);
  }
  async function add() {
    const value = label.trim().normalize("NFC");
    if (
      !value ||
      fields.some((f) => f.label.toLowerCase() === value.toLowerCase())
    ) {
      setError("Give each signer a different name or role.");
      return;
    }
    const field = { ...position, label: value, page: sheet };
    setBusy(true);
    try {
      const rect = checkPlacement(source.current, fields, field);
      const note = await textWarning(doc, sheet, rect);
      if (
        !active.current ||
        (note && !window.confirm(note + " Add this field anyway?"))
      )
        return;
    } catch (e) {
      setError(friendlyError(e));
      return;
    } finally {
      if (active.current) setBusy(false);
    }
    setFields([...fields, field]);
    setPosition({
      ...position,
      y: position.y >= 0.22 ? position.y - 0.15 : 0.87,
    });
    setError("");
    setSaved(false);
    setLabel("");
  }
  function friendlyError(e) {
    if (/WinAnsi/.test(e?.message)) return "Use a short Latin name or role.";
    if (
      /^(Choose a position|Move this field|Use a simple|Use a PDF without|Shorten the signer|Cannot verify annotation|Give each signer|Unsupported page geometry)/.test(
        e?.message,
      )
    )
      return e.message;
    return "Nubo cannot prepare this PDF safely. Try an unsigned copy exported from the original application.";
  }
  async function prepare(sign) {
    setError("");
    setBusy(true);
    try {
      const result = await makeRequest(bytes, fields);
      if (!active.current) return;
      if (sign) {
        const verified = await loadRequest(result);
        if (active.current)
          setPrepared({ bytes: result, fields: verified.fields });
      } else {
        download(result, base + "-request.pdf", "application/pdf");
        setSaved(true);
      }
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      if (active.current) setBusy(false);
    }
  }
  return (
    <>
      <p>
        Place required certificate fields on a copy. Send the PDF yourself. A
        required flag guides compatible readers but cannot force anyone to sign.
      </p>
      {contentNotice === null && <p role="status">Checking text visibility…</p>}
      <Warnings messages={warnings} />
      <div className="request-navigation">
        <button
          disabled={busy || sheet <= 1}
          onClick={() => navigate(-1)}
          aria-label="Previous preview page"
        >
          <ChevronLeft />
        </button>
        Page {sheet} of {doc.numPages}
        <button
          disabled={busy || sheet >= doc.numPages}
          onClick={() => navigate(1)}
          aria-label="Next preview page"
        >
          <ChevronRight />
        </button>
      </div>
      <RequestPage
        key={sheet}
        doc={doc}
        page={sheet}
        fields={fields}
        position={position}
        setPosition={setPosition}
        onReady={setReady}
      />
      <p>
        Tap the preview or adjust the position below. Check for text or images
        under the field. Scanned text can be missed.
      </p>
      <div className="field-position">
        {[
          ["x", "Horizontal"],
          ["y", "Vertical"],
        ].map(([axis, title]) => (
          <label key={axis}>
            {title}
            <input
              type="range"
              min="0"
              max="100"
              value={Math.round(position[axis] * 100)}
              onChange={(e) =>
                setPosition({
                  ...position,
                  [axis]: Number(e.target.value) / 100,
                })
              }
            />
          </label>
        ))}
      </div>
      <label>
        Signer name or role
        <input
          maxLength="36"
          placeholder="e.g. Witness"
          disabled={busy}
          value={label}
          onChange={(e) => setLabel(e.target.value)}
        />
      </label>
      <button
        className="secondary"
        disabled={
          !label.trim() ||
          !ready ||
          busy ||
          !source.current ||
          fields.length >= maxFields
        }
        onClick={add}
      >
        <Plus />
        Add required field
      </button>
      {fields.map((field, i) => (
        <div key={i} className="field-row">
          <span>
            {field.label} · Page {field.page}
          </span>
          <button
            aria-label={"Remove field " + (i + 1)}
            disabled={busy}
            onClick={() => {
              setFields(fields.filter((_, idx) => idx !== i));
              setSaved(false);
              setError("");
            }}
          >
            <Trash2 />
          </button>
        </div>
      ))}
      {fields.length > 0 && (
        <>
          {unlocked && (
            <p className="caution">This creates an unencrypted PDF.</p>
          )}
          <p>
            Only fields listed above will be included. Nubo will lock ordinary
            edits when you reopen the request.
          </p>
          <button
            className="primary"
            disabled={busy || contentNotice === null || !!label.trim()}
            onClick={() => prepare(false)}
          >
            Download request
          </button>
          <button
            className="secondary"
            disabled={busy || contentNotice === null || !!label.trim()}
            onClick={() => prepare(true)}
          >
            <PenLine />
            Sign with certificate
          </button>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      {saved && (
        <p role="status">
          Unsigned request downloaded. Share it directly with your signers.
        </p>
      )}
    </>
  );
}
