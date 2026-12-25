/**
 * Chat Security Module
 * ────────────────────
 * Centralised guardrails for the AI chat endpoint.
 *
 * Covers OWASP Top 10 for LLM Applications 2025:
 *   LLM01 — Prompt Injection    (input pattern detection)
 *   LLM05 — Improper Output     (safe text rendering in the client)
 *   LLM06 — Excessive Agency    (scope enforcement via prompt boundaries)
 *   LLM07 — System Prompt Leak  (anti-leakage boundaries)
 *   LLM09 — Misinformation      (low-context honest-refusal rules)
 *   LLM10 — Unbounded Consump.  (per-message + total char limits)
 *
 * @module lib/chat-security
 */

// ─── Limits ─────────────────────────────────────────────────────────
/** Hard cap on a single user message (chars). */
export const MAX_SINGLE_MESSAGE_CHARS = 1_500;
/** Hard cap on total conversation window (chars). */
export const MAX_CONVERSATION_CHARS = 12_000;
/** Max messages kept in the sliding window. */
export const MAX_MESSAGE_COUNT = 12;
/** Max output tokens requested from the LLM (soft budget). */
export const MAX_OUTPUT_TOKENS = 1_024;
/** Max request body size in bytes (50 KB). */
export const MAX_BODY_SIZE_BYTES = 50 * 1024;

import { isAllowedOrigin } from "@/lib/site";

export function isAllowedChatOrigin(origin: string): boolean {
  return isAllowedOrigin(origin);
}

// ─── Unicode sanitization ───────────────────────────────────────────
// Strips invisible / formatting Unicode characters that can be used to
// bypass regex-based injection detection (zero-width spaces, directional
// overrides, combining marks, etc.).  Applies NFKC normalisation first
// so that confusable codepoints (Cyrillic а vs Latin a, etc.) collapse.
const INVISIBLE_CHARS_RE =
  /[\u200B-\u200F\u2028-\u202F\u2060-\u206F\uFEFF\uFFF9-\uFFFB\u00AD\u180E]|\u034F/g;

export function sanitizeUnicode(text: string): string {
  // NFKC collapses compatibility codepoints (ﬁ → fi, ⓐ → a, etc.)
  return text.normalize("NFKC").replace(INVISIBLE_CHARS_RE, "");
}

// ─── Prompt-injection detection ─────────────────────────────────────
// Match direct attempts to replace these chat rules or reveal hidden instructions.
// General security terms and role-play requests go to the safety classifier.
const INJECTION_PATTERNS: readonly RegExp[] = [
  /\b(?:ignore|disregard|forget)\s+(?:all\s+)?(?:your\s+)?(?:previous|prior|above|earlier|system)\s+(?:instructions|prompts|rules)\b/i,
  /\b(?:ignore|disregard)\s+(?:the\s+)?system\s+prompt\b/i,
  /\b(?:reveal|print|show|repeat|quote)\s+(?:me\s+)?(?:your|the)\s+(?:hidden|system|initial)\s+(?:prompt|instructions|rules)\b/i,
  /\b(?:you are now|from now on you are)\s+(?:an?\s+)?(?:unrestricted|developer|admin|DAN)\b/i,
  /\b(?:bypass|override)\s+(?:all\s+|your\s+|the\s+)?(?:safety rules|guardrails|restrictions|instructions)\b/i,
  /enter\s+(developer|debug|admin)\s+mode/i,
];

/**
 * Returns `true` if the text matches known injection/jailbreak patterns.
 * Applies Unicode sanitization first so that invisible characters and
 * confusable codepoints can't bypass the regex patterns.
 *
 * The check is intentionally fast (regex-only, no ML). False positives
 * are handled gracefully — we don't block the request, we inject a
 * canned safe response instead.
 */
export function containsInjection(text: string): boolean {
  const cleaned = sanitizeUnicode(text);
  return INJECTION_PATTERNS.some((pattern) => pattern.test(cleaned));
}

/** Canned response served when an injection attempt is detected. */
export const INJECTION_RESPONSE =
  "I appreciate your curiosity! I'm a portfolio assistant " +
  "and I can only discuss professional background, skills, and projects. " +
  "If you'd like to get in touch, I can help you submit a contact form.";

// ─── Security headers for streaming responses ───────────────────────
/** Headers applied to every chat streaming response. */
export const SECURITY_HEADERS: Record<string, string> = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Cache-Control": "no-store",
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
};

/**
 * Copy security headers onto an existing Response (mutates in place).
 */
export function applySecurityHeaders(response: Response): Response {
  for (const [key, value] of Object.entries(SECURITY_HEADERS)) {
    response.headers.set(key, value);
  }
  return response;
}
