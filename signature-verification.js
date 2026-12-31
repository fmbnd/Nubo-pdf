import {
  widgetUpdate,
  extensionUpdate,
  producerUpdate,
  appearanceFont,
} from "./signature-revisions.js";
import { displayName } from "./signature-privacy.js";
import {
  PDFArray,
  PDFDict,
  PDFHexString,
  PDFName,
  PDFNumber,
  PDFRef,
  PDFStream,
} from "pdf-lib";
import { ContentInfo, SignedData } from "pkijs";
import { fromBER } from "asn1js";

const key = PDFName.of;
const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
const failed = () =>
  Error(
    "Could not verify all signature revisions. No signed copy was exported.",
  );

export function commonName(dn) {
  const name = dn.typesAndValues.find((v) => v.type === "2.5.4.3")?.value
    .valueBlock.value;
  return typeof name === "string"
    ? displayName(
        name
          .replace(
            /[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g,
            " ",
          )
          .trim(),
      ).slice(0, 200) || "No common name"
    : "No common name";
}

function revision(pdf, field) {
  const dict = pdf.context.lookup(field.value, PDFDict);
  const ranges = dict
    .lookup(key("ByteRange"), PDFArray)
    .asArray()
    .map((n) => pdf.context.lookup(n, PDFNumber).asNumber());
  const [offset, left, right, tail] = ranges;
  const end = right + tail;
  if (
    ranges.length !== 4 ||
    !ranges.every(Number.isSafeInteger) ||
    offset !== 0 ||
    left < 1 ||
    right <= left ||
    tail < 1 ||
    !Number.isSafeInteger(end) ||
    right - left > 12 * 1024 * 1024
  )
    throw failed();
  return { field, dict, left, right, end };
}

// Only check integrity against each embedded signer. Certificate identity,
// policy, revocation and time are separate trust decisions.
async function verifyDetached(bytes, { dict, left, right, end }) {
  const contents = dict.lookup(key("Contents"), PDFHexString);
  if (
    new TextDecoder().decode(bytes.subarray(left, right)) !==
    contents.toString()
  )
    throw failed();
  const data = new Uint8Array(left + end - right);
  data.set(bytes.subarray(0, left));
  data.set(bytes.subarray(right, end), left);
  const encoded = contents.asBytes();
  const parsed = fromBER(encoded);
  if (
    parsed.offset < 1 ||
    !encoded.subarray(parsed.offset).every((n) => n === 0)
  )
    throw failed();
  const info = new ContentInfo({ schema: parsed.result });
  const cms = new SignedData({ schema: info.content });
  if (
    info.contentType !== "1.2.840.113549.1.7.2" ||
    cms.signerInfos.length !== 1 ||
    cms.encapContentInfo.eContent
  )
    throw failed();
  const verified = await cms.verify({
    signer: 0,
    data: data.buffer,
    checkChain: false,
    extendedMode: true,
  });
  if (!verified.signatureVerified || !verified.signerCertificate)
    throw failed();
  return verified.signerCertificate;
}

function unchanged(a, b) {
  if (a instanceof PDFStream || b instanceof PDFStream) {
    return (
      a instanceof PDFStream &&
      b instanceof PDFStream &&
      a.dict.toString() === b.dict.toString() &&
      same(a.getContents(), b.getContents())
    );
  }
  return a.toString() === b?.toString();
}

// Check the selected widget and every parsed object. External signatures
// can also add a narrowly defined ESIC declaration, stamp font and PDF
// producer/date update. Ordinary edits remain forbidden between revisions.
function checkStep(before, after, selected) {
  const old = before.pdf.context,
    current = after.pdf.context;
  if (
    old.trailerInfo.Root !== current.trailerInfo.Root ||
    old.trailerInfo.Info !== current.trailerInfo.Info ||
    before.fields.length !== after.fields.length ||
    before.pdf.getPageCount() !== after.pdf.getPageCount()
  )
    throw failed();
  for (const [i, a] of before.fields.entries()) {
    const b = after.fields[i];
    if (
      a.name !== b.name ||
      a.ref !== b.ref ||
      a.page !== b.page ||
      a.label !== b.label ||
      !a.rect.every((n, j) => n === b.rect[j]) ||
      (b === selected ? a.signed || !b.signed : a.value !== b.value)
    )
      throw failed();
  }
  const added = new Set([selected.value, selected.appearance]);
  const font = appearanceFont(current, selected.appearance);
  if (font) added.add(font);
  for (const ref of added)
    if (!(ref instanceof PDFRef) || old.lookup(ref)) throw failed();
  for (const [ref, item] of old.enumerateIndirectObjects()) {
    const next = current.lookup(ref);
    if (ref === selected.ref) {
      if (!widgetUpdate(item, next)) throw failed();
      continue;
    }
    if (unchanged(item, next)) continue;
    if (ref === old.trailerInfo.Root && extensionUpdate(item, next)) continue;
    if (ref === old.trailerInfo.Info && producerUpdate(item, next)) continue;
    throw failed();
  }
  for (const [ref] of current.enumerateIndirectObjects()) {
    if (!added.has(ref) && !old.lookup(ref)) throw failed();
  }
}

export async function verifyHistory(bytes, form, readForm, expected) {
  const ordered = form.fields
    .filter((f) => f.signed)
    .map((f) => revision(form.pdf, f))
    .sort((a, b) => a.end - b.end);
  if (!ordered.length || ordered.at(-1).end !== bytes.length) throw failed();
  let prior,
    previousEnd = 0;
  for (const [i, step] of ordered.entries()) {
    const last = i === ordered.length - 1;
    if (step.left <= previousEnd || step.end > bytes.length) throw failed();
    const part = last ? form : await readForm(bytes.subarray(0, step.end));
    const selected = part.fields.find((f) => f.name === step.field.name);
    if (
      !selected?.signed ||
      selected.value !== step.field.value ||
      part.fields.filter((f) => f.signed).length !== i + 1 ||
      !unchanged(step.dict, part.pdf.context.lookup(selected.value))
    )
      throw failed();
    if (prior) checkStep(prior, part, selected);
    const certificate = await verifyDetached(bytes, step);
    step.field.holder = commonName(certificate.subject);
    step.field.issuer = commonName(certificate.issuer);
    step.field.revision = i + 1;
    if (last && expected) {
      if (
        selected.name !== expected.name ||
        step.left < expected.original.length ||
        !same(
          expected.leaf,
          new Uint8Array(certificate.toSchema().toBER(false)),
        )
      )
        throw failed();
      checkStep(expected.request, part, selected);
    }
    prior = part;
    previousEnd = step.end;
  }
}
