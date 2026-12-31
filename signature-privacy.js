// Mask plain and formatted Brazilian personal identifiers in UI labels.
// Do not modify the signed certificate or the original PDF.
export function displayName(value) {
  return value.replace(
    /\d{3}[.\s]?\d{3}[.\s]?\d{3}[-\s]?\d{2}/g,
    "***.***.***-**",
  );
}
