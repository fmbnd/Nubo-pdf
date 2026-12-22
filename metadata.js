import { PDFDocument, PDFName, PDFRef, PDFDict } from "pdf-lib";

const metadata = PDFName.of("Metadata");
const signature = PDFName.of("Sig");
function containsSignature(pdf) {
  if (
    pdf.catalog.has(PDFName.of("Perms")) ||
    pdf.catalog.lookup(PDFName.of("AcroForm"))?.has(PDFName.of("SigFlags"))
  )
    return true;
  return pdf.context
    .enumerateIndirectObjects()
    .some(
      ([, object]) =>
        object instanceof PDFDict &&
        (object.get(PDFName.of("Type")) === signature ||
          object.get(PDFName.of("FT")) === signature),
    );
}

// Limit this operation to the document Info dictionary and catalog XMP.
// Avoid pdf-lib's automatic creation of fresh dates and producer metadata.
export async function clearProperties(bytes) {
  const pdf = await PDFDocument.load(bytes, { updateMetadata: false });
  if (containsSignature(pdf))
    throw Error(
      "This file may contain signatures. Choose an unsigned original.",
    );
  const { context, catalog } = pdf;
  const info = context.trailerInfo.Info;
  const xmp = catalog.get(metadata);
  if (!info && !xmp)
    throw Error("No document properties or catalog XMP found.");
  delete context.trailerInfo.Info;
  catalog.delete(metadata);
  for (const ref of [info, xmp]) if (ref instanceof PDFRef) context.delete(ref);
  const result = await pdf.save({ updateFieldAppearances: false });
  const check = await PDFDocument.load(result, { updateMetadata: false });
  if (
    check.context.trailerInfo.Info ||
    check.catalog.has(metadata) ||
    check.getPageCount() !== pdf.getPageCount()
  )
    throw Error(
      "Could not verify the updated document. No change was applied.",
    );
  return result;
}
