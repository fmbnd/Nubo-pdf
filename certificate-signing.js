import { P12Signer, PDF } from "@libpdf/core";
import { Certificate, ContentInfo, SignedData } from "pkijs";
import { fromBER } from "asn1js";
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFNumber,
  PDFHexString,
} from "pdf-lib";
import { loadRequest } from "./document-session.js";

const key = PDFName.of;
const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
const failed = () =>
  Error("Could not verify the signed copy. Nothing was exported.");

export async function inspectIdentity(identity, password) {
  if (
    !password ||
    !identity.byteLength ||
    identity.byteLength > 4 * 1024 * 1024
  )
    throw Error("Choose a password-protected PKCS#12 file up to 4 MB.");
  let signer;
  try {
    signer = await P12Signer.create(identity, password, { buildChain: false });
  } catch {
    throw Error(
      "Cannot open this certificate. Check the file format and password.",
    );
  } finally {
    identity.fill(0);
  }
  const cert = Certificate.fromBER(signer.certificate);
  const usage = cert.extensions?.find((ext) => ext.extnID === "2.5.29.15");
  const basic = cert.extensions?.find((ext) => ext.extnID === "2.5.29.19");
  if (
    basic?.parsedValue?.cA ||
    !(usage?.parsedValue?.valueBlock?.valueHexView?.[0] & 0xc0)
  )
    throw Error("Use an end-user certificate with signing key usage.");
  const start = cert.notBefore.value.getTime(),
    end = cert.notAfter.value.getTime();
  if (!(start <= Date.now() && Date.now() <= end))
    throw Error("This certificate is outside its validity dates.");
  const publicKey = await cert.getPublicKey();
  if (signer.keyType === "RSA" && !(publicKey.algorithm.modulusLength >= 2048))
    throw Error("Use an RSA certificate of at least 2048 bits.");
  const commonName = (dn) =>
    dn.typesAndValues.find((v) => v.type === "2.5.4.3")?.value.valueBlock.value;
  return {
    signer,
    start,
    end,
    summary: {
      subject: commonName(cert.subject) || "No common name",
      issuer: commonName(cert.issuer) || "No common name",
      expires: new Date(end).toISOString().slice(0, 10),
    },
  };
}

// LibPDF 0.5.4 prepares an invisible first-page widget even for a visible
// existing field. Keep the merged widget on its page before serialization.
// This hook is local to this one disposable document. Never patch signed bytes.
async function signVisible(doc, signer, name) {
  const field = doc.getForm()?.getSignatureField(name);
  if (!field || field.isSigned()) throw failed();
  const widget = field.getDict();
  const rect = widget.get("Rect"),
    page = widget.get("P");
  if (!rect || !page) throw failed();
  const save = doc.save.bind(doc);
  let restored = false;
  doc.save = async (options) => {
    if (!restored) {
      if (!options?.incremental || !widget.get("V")) throw failed();
      widget.set("P", page);
      widget.set("Rect", rect);
      restored = true;
    }
    return save(options);
  };
  const result = await doc.sign({
    signer,
    fieldName: name,
    level: "B-B",
    subFilter: "ETSI.CAdES.detached",
    digestAlgorithm: "SHA-256",
  });
  if (!restored || result.warnings.length) throw failed();
  return result.bytes;
}

// Check the freshly created copy only. This verifies the detached signature
// against the selected leaf key. It makes no claim about PKI trust or revocation.
export async function verifyOutput(bytes, original, request, name, leaf) {
  if (!same(original, bytes.subarray(0, original.length))) throw failed();
  const pdf = await PDFDocument.load(bytes, {
    updateMetadata: false,
    throwOnInvalidObject: true,
  });
  if (pdf.getPageCount() !== request.pdf.getPageCount()) throw failed();
  const refs = pdf.catalog
    .lookup(key("AcroForm"), PDFDict)
    .lookup(key("Fields"), PDFArray)
    .asArray();
  let signature;
  for (const entry of request.fields) {
    const ref = refs.find(
      (r) =>
        pdf.context.lookup(r, PDFDict).lookup(key("T"))?.decodeText?.() ===
        entry.name,
    );
    const field = pdf.context.lookup(ref, PDFDict);
    const sheet = pdf.getPage(entry.page - 1);
    const rect = field
      .lookup(key("Rect"), PDFArray)
      .asArray()
      .map((n) => n.asNumber());
    if (
      !sheet.node.Annots()?.asArray().includes(ref) ||
      field.get(key("P")) !== sheet.ref ||
      rect.length !== 4 ||
      !rect.every((n, i) => Math.abs(n - entry.rect[i]) < 0.0001) ||
      !field.has(key("AP")) ||
      field.lookup(key("FT")) !== key("Sig") ||
      field.lookup(key("Ff"))?.asNumber() !== 2
    )
      throw failed();
    if (entry.name === name) signature = field.lookup(key("V"), PDFDict);
    else if (field.has(key("V"))) throw failed();
  }
  if (
    !signature ||
    signature.lookup(key("SubFilter")) !== key("ETSI.CAdES.detached")
  )
    throw failed();
  const ranges = signature
    .lookup(key("ByteRange"), PDFArray)
    .asArray()
    .map((n) => pdf.context.lookup(n, PDFNumber).asNumber());
  const [offset, left, right, tail] = ranges;
  const contents = signature.lookup(key("Contents"), PDFHexString);
  if (
    ranges.length !== 4 ||
    !ranges.every(Number.isSafeInteger) ||
    offset !== 0 ||
    left < original.length ||
    right <= left ||
    tail < 1 ||
    right + tail !== bytes.length ||
    new TextDecoder().decode(bytes.subarray(left, right)) !==
      contents.toString()
  )
    throw failed();
  const data = new Uint8Array(left + tail);
  data.set(bytes.subarray(0, left));
  data.set(bytes.subarray(right), left);
  const parsed = fromBER(contents.asBytes());
  if (parsed.offset < 1) throw failed();
  const info = new ContentInfo({ schema: parsed.result });
  const cms = new SignedData({ schema: info.content });
  if (cms.signerInfos.length !== 1 || cms.encapContentInfo.eContent)
    throw failed();
  const verified = await cms.verify({
    signer: 0,
    data: data.buffer,
    checkChain: false,
    extendedMode: true,
  });
  if (
    !verified.signatureVerified ||
    !verified.signerCertificate ||
    !same(
      leaf,
      new Uint8Array(verified.signerCertificate.toSchema().toBER(false)),
    )
  )
    throw failed();
}

export async function signRequest(bytes, name, identity) {
  const request = await loadRequest(bytes);
  if (
    !request.fields.some((f) => f.name === name) ||
    !(identity.start <= Date.now() && Date.now() <= identity.end)
  )
    throw failed();
  const pdf = await PDF.load(bytes);
  const result = await signVisible(pdf, identity.signer, name);
  await verifyOutput(result, bytes, request, name, identity.signer.certificate);
  return result;
}
