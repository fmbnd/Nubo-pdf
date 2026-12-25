import { PDFArray, PDFBool, PDFName } from "pdf-lib";
import { Inflate } from "pako";

const whitespace = new Set([0, 9, 10, 12, 13, 32]);
const components = new Map([
  ["G", 1],
  ["DeviceGray", 1],
  ["RGB", 3],
  ["DeviceRGB", 3],
  ["CMYK", 4],
  ["DeviceCMYK", 4],
]);

function invalid() {
  throw Error("Unverified inline image");
}

// The bytes between ID and EI are opaque. Even an apparent " EI " or a
// complete drawing command may be pixel data. Never scan forward for EI.
export function skipInlineImage(parser, bytes, charge) {
  const input = parser.bytes;
  const fields = new Map();
  for (;;) {
    parser.skipWhitespaceAndComments();
    if (input.peek() !== 47) break; // '/'
    const name = parser.parseObject().decodeText();
    if (fields.has(name) || fields.size >= 32) invalid();
    fields.set(name, parser.parseObject());
  }
  if (
    input.next() !== 73 ||
    input.next() !== 68 ||
    !whitespace.has(input.peek())
  )
    invalid();
  if (input.next() === 13 && input.peek() === 10) input.next();
  const start = input.offset();
  function field(short, long) {
    if (fields.has(short) && fields.has(long)) invalid();
    return fields.get(short) ?? fields.get(long);
  }
  const width = field("W", "Width")?.asNumber?.();
  const height = field("H", "Height")?.asNumber?.();
  if (![width, height].every((n) => Number.isSafeInteger(n) && n > 0))
    invalid();
  let filter = field("F", "Filter");
  if (filter instanceof PDFArray && filter.size() === 1) filter = filter.get(0);
  let length;
  if (filter === PDFName.of("Fl") || filter === PDFName.of("FlateDecode")) {
    // Flate ends at the zlib checksum. Discard decoded chunks immediately.
    // Predictors change the pixels, but never the compressed byte boundary.
    const decoder = new Inflate({ windowBits: 15, chunkSize: 16384 });
    decoder.onData = (chunk) => charge(chunk.length);
    if (
      !decoder.push(bytes.subarray(start), true) ||
      decoder.err ||
      !decoder.ended
    )
      invalid();
    length = decoder.strm.next_in;
  } else if (!filter) {
    const mask = field("IM", "ImageMask") === PDFBool.True;
    const bits = mask ? 1 : field("BPC", "BitsPerComponent")?.asNumber?.();
    const count = mask
      ? 1
      : components.get(field("CS", "ColorSpace")?.decodeText?.());
    if (!count || ![1, 2, 4, 8, 16].includes(bits)) invalid();
    // Each uncompressed row starts at a new byte, including one-bit masks.
    length = Math.ceil((width * count * bits) / 8) * height;
  } else invalid();
  if (
    !Number.isSafeInteger(length) ||
    length < 1 ||
    length >= bytes.length - start
  )
    invalid();
  input.moveTo(start + length);
  if (!whitespace.has(input.peek())) invalid();
  while (whitespace.has(input.peek())) input.next();
  if (input.next() !== 69 || input.next() !== 73) invalid();
  if (
    !input.done() &&
    !whitespace.has(input.peek()) &&
    !"/%<([>".includes(String.fromCharCode(input.peek()))
  )
    invalid();
}
