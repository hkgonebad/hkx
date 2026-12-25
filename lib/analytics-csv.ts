export function csvCell(value: unknown) {
  let text = String(value ?? "");
  const firstCode = text.charCodeAt(0);
  const startsWithControl = firstCode <= 31 || firstCode === 127;
  if (startsWithControl || /^[\s]*[=+\-@]/.test(text)) {
    text = `'${text}`;
  }
  return `"${text.replace(/"/g, '""')}"`;
}
