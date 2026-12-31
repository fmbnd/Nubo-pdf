import {
  P12Signer,
  PDF,
  PdfDict,
  PdfName,
  PdfNumber,
  PdfArray,
} from "@libpdf/core";
import { Certificate } from "pkijs";
import { PDFDocument, PDFNumber, StandardFonts } from "pdf-lib";
import { readSignatureForm, signingRequest } from "./document-session.js";
import { commonName, verifyHistory } from "./signature-verification.js";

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
  const eku = cert.extensions?.find((ext) => ext.extnID === "2.5.29.37");
  // A deliberately narrow test policy for an explicit EKU, RFC 9336.
  if (eku && !eku.parsedValue?.keyPurposes?.includes("1.3.6.1.5.5.7.3.36"))
    throw Error("Certificate purpose does not include document signing.");
  const start = cert.notBefore.value.getTime(),
    end = cert.notAfter.value.getTime();
  if (!(start <= Date.now() && Date.now() <= end))
    throw Error("This certificate is outside its validity dates.");
  const publicKey = await cert.getPublicKey();
  if (signer.keyType === "RSA" && !(publicKey.algorithm.modulusLength >= 2048))
    throw Error("Use an RSA certificate of at least 2048 bits.");
  const selfIssued = cert.issuer.isEqual(cert.subject);
  const issuerIncluded = signer.certificateChain.some((der) =>
    cert.issuer.isEqual(Certificate.fromBER(der).subject),
  );
  return {
    signer,
    start,
    end,
    summary: {
      subject: commonName(cert.subject),
      chainNotice: selfIssued
        ? "Self-issued test certificate. No independent issuer has been established."
        : !issuerIncluded
          ? "The issuer certificate is missing. Other readers may need additional certificates to build a trust chain."
          : "",
      issuer: commonName(cert.issuer),
      expires: new Date(end).toISOString().slice(0, 10),
    },
  };
}

// Render a new form appearance in the same coordinate system as the request.
// Encode text as PDF hex strings. Never inject a name into drawing operators.
async function signedAppearance(doc, widget, label, holder) {
  const old = doc.getObject(widget.get("AP").get("N"));
  const box = old.get("BBox"),
    matrix = old.get("Matrix");
  const w = box.at(2).value,
    h = box.at(3).value;
  if (!(w > 0 && h > 0 && w < 100000 && h < 100000 && matrix?.length === 6))
    throw failed();
  const font = await (
    await PDFDocument.create()
  ).embedFont(StandardFonts.Helvetica);
  function line(text, y, limit) {
    const size = Math.min(
      limit,
      h * 0.24,
      (w - h * 0.4) / font.widthOfTextAtSize(text, 1),
    );
    if (size < 5) throw Error("Label is too long");
    return (
      "BT /F1 " +
      size.toFixed(3) +
      " Tf " +
      (h * 0.18).toFixed(3) +
      " " +
      (y * h).toFixed(3) +
      " Td " +
      font.encodeText(text).toString() +
      " Tj ET"
    );
  }
  let detail = "Signed - check certificate";
  if (holder) {
    try {
      line(holder, 0.11, 10);
      detail = holder;
    } catch {
      detail = "See signature panel";
    }
  }
  const content = [
    "q 0.94 0.97 1 rg 0.13 0.32 0.74 RG 1 w",
    "0.5 0.5 " + (w - 1).toFixed(3) + " " + (h - 1).toFixed(3) + " re B",
    "0.09 0.18 0.35 rg",
    line(label, 0.61, 12),
    line(detail, 0.33, 10),
    line(holder ? "Signed - verify certificate" : "Trust unverified", 0.06, 9),
    "Q",
  ].join("\n");
  const face = PdfDict.of({
    Type: PdfName.of("Font"),
    Subtype: PdfName.of("Type1"),
    BaseFont: PdfName.of("Helvetica"),
    Encoding: PdfName.of("WinAnsiEncoding"),
  });
  const N = doc.createStream(
    {
      Type: PdfName.of("XObject"),
      Subtype: PdfName.of("Form"),
      BBox: box,
      Matrix: matrix,
      Resources: PdfDict.of({ Font: PdfDict.of({ F1: face }) }),
    },
    new TextEncoder().encode(content),
  );
  return PdfDict.of({ N });
}

// A co-signature must leave the field coordinates exactly as written. The
// default LibPDF writer rounds fractional values on incremental saves.
class Coordinate extends PdfNumber {
  toBytes(writer) {
    if (!Number.isFinite(this.value)) throw failed();
    writer.writeAscii(PDFNumber.of(this.value).toString());
  }
}

// LibPDF 0.5.4 prepares an invisible first-page widget even for a visible
// existing field. Keep the merged widget on its page before serialization.
// This hook is local to this one disposable document. Never patch signed bytes.
async function signVisible(doc, signer, { name, label, rect: coords }, holder) {
  const field = doc.getForm()?.getSignatureField(name);
  if (!field || field.isSigned()) throw failed();
  const widget = field.getDict();
  const rect = widget.get("Rect"),
    page = widget.get("P");
  if (!rect || !page) throw failed();
  const appearance = await signedAppearance(doc, widget, label, holder);
  const save = doc.save.bind(doc);
  let restored = false;
  doc.save = async (options) => {
    if (!restored) {
      if (!options?.incremental || !widget.get("V")) throw failed();
      widget.set("AP", appearance);
      widget.set("P", page);
      widget.set("Rect", PdfArray.of(...coords.map((n) => new Coordinate(n))));
      restored = true;
    }
    return save(options);
  };
  const result = await doc.sign({
    signer,
    fieldName: name,
    // Account for every certificate included in CMS and leave room for
    // signer info, issuer, signed attributes and signature value.
    estimatedSize: Math.max(
      12288,
      8192 +
        signer.certificate.byteLength * 2 +
        signer.certificateChain.reduce((sum, c) => sum + c.byteLength, 0),
    ),
    level: "B-B",
    subFilter: "ETSI.CAdES.detached",
    digestAlgorithm: "SHA-256",
  });
  if (!restored || result.warnings.length) throw failed();
  return result.bytes;
}

export async function verifyOutput(bytes, original, request, name, leaf) {
  if (!same(original, bytes.subarray(0, original.length))) throw failed();
  const form = await readSignatureForm(bytes);
  await verifyHistory(bytes, form, readSignatureForm, {
    original,
    request,
    name,
    leaf,
  });
}

export async function signRequest(bytes, name, identity, showName = false) {
  const request = await signingRequest(bytes);
  const field = request.fields.find((f) => f.name === name && !f.signed);
  if (!field || !(identity.start <= Date.now() && Date.now() <= identity.end))
    throw failed();
  const pdf = await PDF.load(bytes);
  const result = await signVisible(
    pdf,
    identity.signer,
    field,
    showName && identity.summary.subject,
  );
  await verifyOutput(result, bytes, request, name, identity.signer.certificate);
  return result;
}
