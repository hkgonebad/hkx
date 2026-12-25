import { createHmac, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { getClientIp, getHashKey, hashIp } from "@/lib/chat-hashing";
import sql from "@/lib/db";
import { createRateLimiter } from "@/lib/rate-limit";

export const ADMIN_COOKIE = process.env.NODE_ENV === "production"
  ? "__Host-portfolio_admin_session"
  : "portfolio_admin_session";
const SESSION_SECONDS = 8 * 60 * 60;
const adminAttemptLimiter = createRateLimiter({
  windowMs: 60 * 60 * 1000,
  maxRequests: 20,
  scope: "admin-auth-attempts",
});

function safeEqual(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

type Admin = { username: string; environment: string; hash: string | null };

async function readAdmin(username: string): Promise<Admin> {
  const environment = process.env.APP_ENV || (process.env.NODE_ENV === "production" ? "production" : "development");
  const [row] = await sql<{ passwordHash: string }[]>`
    SELECT password_hash FROM admin_passwords WHERE environment = ${environment} AND username = ${username}
  `;
  if (row && !/^scrypt-v1\$[\w-]{22}\$[\w-]{43}$/.test(row.passwordHash)) {
    throw new Error("Invalid admin password data");
  }
  return { username, environment, hash: row ? row.passwordHash : null };
}

// The v1 format fixes the work factors. Never accept cost settings from stored data.
async function hashPassword(password: string, salt = randomBytes(16).toString("base64url")) {
  const key = await new Promise<Buffer>((resolve, reject) => {
    scrypt(password, Buffer.from(salt, "base64url"), 32, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 },
      (error, result) => error ? reject(error) : resolve(result));
  });
  return `scrypt-v1$${salt}$${key.toString("base64url")}`;
}

export async function passwordMatches(admin: Admin, password: string) {
  if (admin.hash === null) {
    const initial = process.env.ANALYTICS_PASSWORD;
    return !!initial && safeEqual(password, initial);
  }
  return safeEqual(admin.hash, await hashPassword(password, admin.hash.split("$")[1]));
}

export async function verifyAdminCredentials(username: unknown, password: unknown) {
  const expected = process.env.ANALYTICS_USERNAME;
  if (!expected || typeof username !== "string" || typeof password !== "string" || !safeEqual(username, expected)) return null;
  const admin = await readAdmin(expected);
  return await passwordMatches(admin, password) ? admin : null;
}

function sessionSignature(admin: Admin, expiresAt: string) {
  const version = admin.hash ?? process.env.ANALYTICS_PASSWORD;
  if (!version) return null;
  return createHmac("sha256", getHashKey())
    .update(JSON.stringify(["admin-session", admin.environment, admin.username, version, expiresAt]))
    .digest("base64url");
}

export function createAdminSession(admin: Admin): string | null {
  const expiresAt = String(Math.floor(Date.now() / 1000) + SESSION_SECONDS);
  const signature = sessionSignature(admin, expiresAt);
  return signature ? `${expiresAt}.${signature}` : null;
}

export async function getAdminSession(value: string | undefined) {
  const username = process.env.ANALYTICS_USERNAME;
  if (!username || !value || !/^\d{10}\.[\w-]{43}$/.test(value)) return null;
  const [expiresAt, signature] = value.split(".");
  if (Number(expiresAt) <= Math.floor(Date.now() / 1000)) return null;
  const admin = await readAdmin(username);
  const expected = sessionSignature(admin, expiresAt);
  return expected && safeEqual(signature, expected) ? admin : null;
}

export async function changeAdminPassword(admin: Admin, password: string) {
  const hash = await hashPassword(password);
  // Only replace the credential checked by this request, even if another tab saves first.
  const rows = admin.hash === null
    ? await sql`
        INSERT INTO admin_passwords (environment, username, password_hash)
        VALUES (${admin.environment}, ${admin.username}, ${hash})
        ON CONFLICT DO NOTHING RETURNING username
      `
    : await sql`
        UPDATE admin_passwords SET password_hash = ${hash}, updated_at = now()
        WHERE environment = ${admin.environment} AND username = ${admin.username} AND password_hash = ${admin.hash}
        RETURNING username
      `;
  return rows.length === 1;
}

export async function checkAdminAttempt(headers: Headers) {
  return adminAttemptLimiter.checkPersistent(hashIp(getClientIp(headers)));
}

export const adminCookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "strict" as const,
  path: "/",
  maxAge: SESSION_SECONDS,
};
