import { createHmac, randomBytes } from "node:crypto";
import { isIP } from "node:net";
import sql from "@/lib/db";
import { safeErrorCode } from "@/lib/error-code";

const devHashKey = randomBytes(32);

export function isChatHashSecretReady(): boolean {
  const configured = process.env.CHAT_HASH_SECRET;
  return Boolean(configured && (process.env.NODE_ENV !== "production" || Buffer.byteLength(configured, "utf8") >= 32));
}

export function getHashKey(): string | Buffer {
  const configured = process.env.CHAT_HASH_SECRET;
  if (isChatHashSecretReady() && configured) return configured;
  if (process.env.NODE_ENV === "production") throw new Error("CHAT_HASH_SECRET must be at least 32 characters");
  return devHashKey;
}

export function hashIp(ip: string): string {
  return createHmac("sha256", getHashKey()).update(`ip\0${ip}`).digest("hex");
}

export function hashUserAgent(ua: string): string {
  return createHmac("sha256", getHashKey()).update(`ua\0${ua}`).digest("hex");
}

export function getClientIp(headers: Headers): string {
  const platformIp = process.env.VERCEL === "1"
    ? headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim()
    : undefined;
  const trustedHeader = process.env.TRUSTED_IP_HEADER;
  const configuredIp = !platformIp && trustedHeader && /^[a-z0-9-]+$/i.test(trustedHeader)
    ? headers.get(trustedHeader)?.trim()
    : undefined;
  const candidate = platformIp || configuredIp;
  return candidate && isIP(candidate) ? candidate : "unknown";
}

/** Save an abuse log row. All personal data is pre-hashed. */
export async function logAbuse(
  ipHash: string,
  uaHash: string | null,
  reason: string,
  sessionId?: string | null,
  detail?: string | null
) {
  await sql`
    INSERT INTO chat_abuse_log (ip_hash, ua_hash, reason, session_id, detail)
    VALUES (${ipHash}, ${uaHash}, ${reason}, ${sessionId ?? null}, ${detail ?? null})
  `.catch((error: unknown) => {
    console.error("chat_abuse_log_write_failed", safeErrorCode(error) ?? "unknown_error");
  });
}
