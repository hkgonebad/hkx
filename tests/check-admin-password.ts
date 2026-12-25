import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mock } from "bun:test";
import { NextRequest } from "next/server";

const target = new URL(process.env.DATABASE_URL ?? "http://invalid");
if (target.hostname !== "127.0.0.1" || target.port !== "15439" || target.pathname !== "/portfolio_audit" || target.search) {
  throw new Error("Use only the local portfolio_audit database on port 15439");
}

mock.module("server-only", () => ({}));
const origin = "http://localhost:3000";
const username = "admin-" + randomBytes(12).toString("hex");
const initial = randomBytes(24).toString("hex");
Object.assign(process.env, {
  NODE_ENV: "test", APP_ENV: "production", APP_DOMAIN: origin,
  ANALYTICS_USERNAME: username, ANALYTICS_PASSWORD: initial,
  CHAT_HASH_SECRET: randomBytes(32).toString("hex"),
});
const { default: sql } = await import("../lib/db");
const { GET, POST, PATCH } = await import("../app/api/analytics/auth/route");
const { proxy } = await import("../proxy");
const { changeAdminPassword, verifyAdminCredentials } = await import("../lib/admin-auth");

function request(method: string, data?: unknown, cookie = "", source = origin) {
  return new NextRequest(origin + "/api/analytics/auth", {
    method, headers: { cookie, origin: source, "content-type": "application/json" }, body: JSON.stringify(data),
  });
}
const login = (password: string) => POST(request("POST", { username, password }));
const session = async (cookie: string) => (await (await GET(request("GET", undefined, cookie))).json()).authenticated;
const basic = async (password: string) => {
  const authorization = "Basic " + Buffer.from(username + ":" + password).toString("base64");
  return (await proxy(new NextRequest(origin + "/api/admin/health", { headers: { authorization } }))).status;
};

try {
  const first = await login(initial);
  assert.equal(first.status, 200);
  const cookie = first.headers.get("set-cookie")?.split(";")[0];
  assert.ok(cookie);
  const next = " 🔐:" + randomBytes(16).toString("hex") + " ";
  const body = { currentPassword: initial, newPassword: next };
  assert.equal((await PATCH(request("PATCH", body))).status, 401);
  assert.equal((await PATCH(request("PATCH", body, cookie, "https://other.test"))).status, 403);
  assert.equal((await PATCH(request("PATCH", "a".repeat(4096), cookie))).status, 413);
  for (const newPassword of ["🔐".repeat(14), "x".repeat(129), initial, null]) {
    assert.equal((await PATCH(request("PATCH", { ...body, newPassword }, cookie))).status, 400);
  }
  assert.equal((await PATCH(request("PATCH", { ...body, currentPassword: "wrong" }, cookie))).status, 403);
  assert.equal(await session(cookie), true);

  const stale = await verifyAdminCredentials(username, initial);
  assert.ok(stale);
  const saved = await PATCH(request("PATCH", body, cookie));
  assert.equal(saved.status, 200);
  assert.match(saved.headers.get("set-cookie") ?? "", /Max-Age=0/i);
  assert.equal(await changeAdminPassword(stale, initial), false);
  assert.equal(await session(cookie), false);
  assert.equal((await login(initial)).status, 401);
  assert.equal(await basic(initial), 401);
  assert.equal(await basic(next), 200);
  const [row] = await sql`SELECT password_hash FROM admin_passwords WHERE username = ${username}`;
  assert.match(row.passwordHash, /^scrypt-v1\$/);
  assert.ok(!row.passwordHash.includes(next));

  const current = await login(next);
  const secondCookie = current.headers.get("set-cookie")?.split(";")[0];
  assert.ok(secondCookie && await session(secondCookie));
  process.env.APP_ENV = "staging";
  assert.equal(await session(secondCookie), false);
  assert.ok(await verifyAdminCredentials(username, initial));
  assert.equal(await verifyAdminCredentials(username, next), null);
  process.env.APP_ENV = "production";

  const admin = await verifyAdminCredentials(username, next);
  assert.ok(admin);
  const choices = [randomBytes(20).toString("hex"), randomBytes(20).toString("hex")];
  const results = await Promise.all(choices.map((password) => changeAdminPassword(admin, password)));
  assert.equal(results.filter(Boolean).length, 1);
  assert.ok(await verifyAdminCredentials(username, choices[results.indexOf(true)]));
  assert.equal(await session(secondCookie), false);
  await sql`UPDATE admin_passwords SET password_hash = 'invalid' WHERE username = ${username}`;
  assert.equal((await login(initial)).status, 503);
  console.log("PASS admin password changes, session revocation, CLI, environment and concurrent saves");
} finally {
  await sql`DELETE FROM admin_passwords WHERE username = ${username}`;
  await sql.end();
}
