export function passwordIssue(password) {
  if (Array.from(password.trim()).length < 12)
    return "Use a unique password with at least 12 characters.";
  if (
    /[\0\r\n]/.test(password) ||
    new TextEncoder().encode(password).length > 127
  )
    return "Use a single line of at most 127 UTF-8 bytes.";
  return "";
}
