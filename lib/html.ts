import DOMPurify from "isomorphic-dompurify";

/** Sanitize HTML before rendering stored or user-edited content. */
export function sanitizeHtml(html: string): string {
  return DOMPurify.sanitize(html);
}
