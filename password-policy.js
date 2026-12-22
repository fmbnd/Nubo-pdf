// PDF passwords only. Never change the passphrase of an age identity.
export function pdfPassword(value) {
  return value.normalize("NFKC");
}

export function passwordIssue(value) {
  const password = pdfPassword(value);
  if (Array.from(password.trim()).length < 12)
    return "Use a unique password with at least 12 characters.";
  if (
    /[\0\r\n]/.test(password) ||
    new TextEncoder().encode(password).length > 127
  )
    return "Use a single line of at most 127 UTF-8 bytes.";
  return "";
}
