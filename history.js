// Evict the oldest snapshots first. Keep one undo even for an oversized PDF.
// Memory used by rendering, worker copies and the OS is outside this budget.
const budget = 48 * 1024 * 1024;
export function nextHistory(list, index, bytes) {
  let total = bytes.byteLength;
  let start = index + 1;
  while (start > 0 && index + 1 - start < 15) {
    const previous = list[start - 1].byteLength;
    if (start <= index && total + previous > budget) break;
    total += previous;
    start--;
  }
  return [...list.slice(start, index + 1), bytes];
}
