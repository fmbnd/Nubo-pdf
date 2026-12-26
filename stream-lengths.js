import { PDFName, PDFParser, PDFRawStream, PDFRef, ParseSpeeds } from "pdf-lib";

const lengthKey = PDFName.of("Length");

export class StreamLengthError extends Error {
  constructor() {
    super("A PDF stream length could not be verified. No change was made.");
  }
}

// pdf-lib 1.17.1 reads an indirect /Length by scanning to endstream. Its
// fallback can consume the final CR or LF of the payload as a separator.
// Only if a length disagrees, capture the exact input range in a second
// pass. Keep the original parser and its encryption/signature checks.
class RangeParser extends PDFParser {
  ranges = new WeakMap();

  findEndOfStreamFallback(position) {
    const start = this.bytes.offset();
    const end = super.findEndOfStreamFallback(position);
    const after = this.bytes.offset();
    this.last = { start, end, after, marker: after - "endstream".length };
    return end;
  }

  parseDictOrStream() {
    const value = super.parseDictOrStream();
    if (
      value instanceof PDFRawStream &&
      this.last?.after === this.bytes.offset()
    )
      this.ranges.set(value, this.last);
    return value;
  }
}

export async function preserveStreamLengths(context, input) {
  let parser, parsed;
  for (const [ref, stream] of context.enumerateIndirectObjects()) {
    if (
      !(stream instanceof PDFRawStream) ||
      !(stream.dict.get(lengthKey) instanceof PDFRef)
    )
      continue;
    const expected = stream.dict.lookup(lengthKey)?.asNumber?.();
    const actual = stream.getContentsSize();
    if (actual === expected) continue;
    if (
      !Number.isSafeInteger(expected) ||
      expected < actual ||
      expected > actual + 2
    )
      throw new StreamLengthError();
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    if (!parser) {
      parser = new RangeParser(bytes, ParseSpeeds.Slow, true);
      parsed = await parser.parseDocument();
    }
    const range = parser.ranges.get(parsed.lookup(ref));
    if (
      !range ||
      range.end - range.start !== actual ||
      range.start + expected > range.marker
    )
      throw new StreamLengthError();
    const { start, end, marker } = range;
    for (let i = end; i < marker; i++)
      if (bytes[i] !== 13 && bytes[i] !== 10) throw new StreamLengthError();
    context.assign(
      ref,
      PDFRawStream.of(stream.dict, bytes.slice(start, start + expected)),
    );
  }
}
