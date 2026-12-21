import {
  PDFDocument,
  PDFName,
  StandardFonts,
  pushGraphicsState,
  popGraphicsState,
  beginText,
  endText,
  setFontAndSize,
  setTextRenderingMode,
  TextRenderingMode,
  setTextMatrix,
  showText,
} from "pdf-lib";

// Keep only the transcript and geometry, never the raster or Tesseract's
// object graph. The inverse viewport accounts for page rotation and crop.
export function transcript(data, viewport) {
  const lines = [];
  for (const block of data.blocks || [])
    for (const para of block.paragraphs)
      for (const line of para.lines) {
        const words = [];
        const base = line.baseline;
        const height = (line.bbox.y1 - line.bbox.y0) * 1.13;
        for (const word of line.words) {
          const text = word.text.trim().normalize("NFC");
          const { x0, x1, y1 } = word.bbox;
          if (!text || height <= 0 || x1 <= x0) continue;
          const y =
            base && base.x1 > base.x0
              ? base.y0 +
                ((base.y1 - base.y0) * (x0 - base.x0)) / (base.x1 - base.x0)
              : y1;
          const [x, bottom] = viewport.convertToPdfPoint(x0, y);
          const [right, rY] = viewport.convertToPdfPoint(x1, y);
          const [topX, top] = viewport.convertToPdfPoint(x0, y - height);
          words.push({
            text,
            box: [right - x, rY - bottom, topX - x, top - bottom, x, bottom],
          });
        }
        if (words.length) lines.push(words);
      }
  const text = lines.length
    ? lines.map((line) => line.map((w) => w.text).join(" ")).join("\n")
    : data.text.trim();
  return {
    text,
    original: text,
    lines,
    confidence: Math.round(data.confidence),
  };
}

// Spelling changes retain their original boxes. A shorter line is safe
// only when matching the remaining words from either end gives the same
// locations. This lets reviewers discard a logo misread as an extra word.
function alignWords(scan) {
  const lines = scan.text.normalize("NFC").split(/\r?\n/);
  function mismatch() {
    throw Error(
      "Cannot align page " +
        scan.number +
        ". Keep line breaks. On each line, either correct the words in place or remove stray words. Use Restore text to start again.",
    );
  }
  if (lines.length !== scan.lines.length || !scan.text.trim()) mismatch();
  return lines.map((line, i) => {
    const words = line.match(/\S+/g) || [];
    const source = scan.lines[i];
    if (words.length === source.length)
      return words.map((text, j) => ({ text, box: source[j].box }));
    if (words.length > source.length) mismatch();
    let start = 0;
    const indices = words.map((word) => {
      while (start < source.length && source[start].text !== word) start++;
      if (start === source.length) mismatch();
      return start++;
    });
    let end = source.length - 1;
    for (let j = words.length - 1; j >= 0; j--) {
      while (end >= 0 && source[end].text !== words[j]) end--;
      if (end !== indices[j]) mismatch();
      end--;
    }
    return indices.map((j) => source[j]);
  });
}

export async function searchableCopy(bytes, pages, signal) {
  const pdf = await PDFDocument.load(bytes, { updateMetadata: false });
  if (
    pdf.catalog.has(PDFName.of("Perms")) ||
    pdf.catalog.lookup(PDFName.of("AcroForm"))?.has(PDFName.of("SigFlags"))
  )
    throw Error("This document may be signed. Use an unsigned copy.");
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  for (const scan of pages) {
    signal.throwIfAborted();
    if (scan.hasText || !scan.lines.length)
      throw Error(
        "Only image-only pages with recognized words can receive a text layer.",
      );
    const lines = alignWords(scan);
    const page = pdf.getPage(scan.number - 1);
    const name = page.node.newFontDictionary("NuboOCR", font.ref);
    page.pushOperators(
      pushGraphicsState(),
      beginText(),
      setFontAndSize(name, 1),
      setTextRenderingMode(TextRenderingMode.Invisible),
    );
    for (let i = 0; i < lines.length; i++)
      for (let j = 0; j < lines[i].length; j++) {
        const {
          text: word,
          box: [a, b, c, d, x, y],
        } = lines[i][j];
        let encoded, width;
        try {
          encoded = font.encodeText(word);
          width = font.widthOfTextAtSize(word, 1);
        } catch {
          throw Error(
            "Unsupported character on page " +
              scan.number +
              " in “" +
              word.slice(0, 30) +
              "”. Correct the word or download the transcript.",
          );
        }
        if (!width || ![a, b, c, d, x, y].every(Number.isFinite))
          throw Error("Could not align the text on page " + scan.number + ".");
        page.pushOperators(
          setTextMatrix(a / width, b / width, c, d, x, y),
          showText(encoded),
        );
      }
    page.pushOperators(endText(), popGraphicsState());
  }
  return pdf.save({ updateFieldAppearances: false });
}
