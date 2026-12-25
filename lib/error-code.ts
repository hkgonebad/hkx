/** Keep database/provider errors out of logs except for a bounded code. */
export function safeErrorCode(error: unknown): string | null {
  const code = typeof error === "object" && error !== null && "code" in error
    ? (error as { code?: unknown }).code
    : null;
  return typeof code === "string" && /^[0-9A-Z_]{1,64}$/.test(code) ? code : null;
}
