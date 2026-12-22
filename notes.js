import { degrees, rgb, StandardFonts } from "pdf-lib";

const size = 16;
const leading = 20;
const margin = 6;
const noRoom = "This note does not fit on the page. Try a shorter note.";

// The viewer uses top-left screen coordinates. Size the lines in PDF units
// before converting the final baseline back to the page's own coordinates.
export async function drawNote(pdf, text, element, event, point) {
  if (text.length > 2048) throw Error("Use at most 2,048 characters per note.");
  const box = element.getBoundingClientRect();
  const left = box.left + element.clientLeft;
  const top = box.top + element.clientTop;
  const origin = point(element, left, top);
  const right = point(element, left + element.clientWidth, top);
  const width = Math.hypot(right.x - origin.x, right.y - origin.y);
  const scale = width / element.clientWidth;
  const height = element.clientHeight * scale;
  const page = pdf.getPage(origin.index);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const measure = (value) => font.widthOfTextAtSize(value, size);
  const limit = width - 2 * margin;
  const lines = [];
  let line = "";
  for (const word of text.trim().split(/\s+/)) {
    const candidate = line ? line + " " + word : word;
    if (measure(candidate) <= limit) {
      line = candidate;
      continue;
    }
    if (line) lines.push(line);
    line = "";
    for (const character of word) {
      if (measure(character) > limit) throw Error(noRoom);
      if (measure(line + character) > limit) {
        lines.push(line);
        line = "";
      }
      line += character;
    }
  }
  lines.push(line);
  const lastBaseline = height - margin - 5 - leading * (lines.length - 1);
  if (lastBaseline < margin + size) throw Error(noRoom);
  const widest = Math.max(...lines.map(measure));
  const x = Math.max(
    margin,
    Math.min((event.clientX - left) * scale, width - margin - widest),
  );
  const y = Math.max(
    margin + size,
    Math.min((event.clientY - top) * scale, lastBaseline),
  );
  const baseline = point(element, left + x / scale, top + y / scale);
  page.drawText(lines.join("\n"), {
    x: baseline.x,
    y: baseline.y,
    font,
    size,
    lineHeight: leading,
    rotate: degrees(page.getRotation().angle),
    color: rgb(0.06, 0.18, 0.45),
  });
}
