import { createHash } from "node:crypto";
import sql from "@/lib/db";

export function createRateLimiter({
  windowMs,
  maxRequests,
  scope = `${windowMs}:${maxRequests}`,
}: {
  windowMs: number;
  maxRequests: number;
  scope?: string;
}) {
  return {
    async checkPersistent(key: string): Promise<
      { allowed: true } | { allowed: false; retryAfterMs: number }
    > {
      const now = Date.now();
      const windowStartMs = Math.floor(now / windowMs) * windowMs;
      const keyHash = createHash("sha256").update(`${scope}\0${key}`).digest("hex");
      const rows = await sql`
        INSERT INTO chat_rate_limits (key_hash, window_started_at, request_count)
        VALUES (${keyHash}, ${new Date(windowStartMs)}, 1)
        ON CONFLICT (key_hash, window_started_at)
        DO UPDATE SET request_count = chat_rate_limits.request_count + 1
        WHERE chat_rate_limits.request_count < ${maxRequests}
        RETURNING request_count
      `;
      return rows.length
        ? { allowed: true }
        : { allowed: false, retryAfterMs: windowStartMs + windowMs - now };
    },
  };
}
