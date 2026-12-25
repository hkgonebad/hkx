// Actual analytics routes and SQL on temporary fixture tables. Never application data.
import assert from "node:assert/strict";
import { mock } from "bun:test";
import postgres from "postgres";
const target = process.env.DATABASE_URL;
if (!target) throw new Error("Use the local portfolio_audit fixture only");
const url = new URL(target);
const knownFixture = (url.port === "15439" && url.pathname === "/portfolio_audit") || (url.port === "15440" && url.pathname === "/portfolio_analytics_fixture");
if (url.hostname !== "127.0.0.1" || !knownFixture || !["postgres:", "postgresql:"].includes(url.protocol)) throw new Error("Use only the named local audit or analytics fixture");
const db = postgres(target, { max: 1, ssl: false, transform: postgres.toCamel });
let limited = false;
let limitChecks = 0;
Object.assign(process.env, { NODE_ENV: "test" });
process.env.CHAT_HASH_SECRET = "fixture-analytics-secret-over-32-characters";
mock.module("server-only", () => ({}));
mock.module("@/lib/db", () => ({ default: db }));
mock.module("@/lib/rate-limit", () => ({ createRateLimiter: () => ({ checkPersistent: async () => { limitChecks++; return { allowed: !limited, retryAfterMs: 1500 }; } }) }));
const { GET } = await import("../app/api/analytics/dashboard/route");
const { POST } = await import("../app/api/analytics/route");
const get = (query = "") => GET(new Request(`http://localhost/api/analytics/dashboard${query}`));
const post = (body: unknown) => POST(new Request("http://localhost/api/analytics", { method: "POST", body: JSON.stringify(body), headers: { "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36" } }));
let passed = 0;
const check = async (name: string, run: () => Promise<void>) => { await run(); passed++; console.log("PASS", name); };
try {
  await db`CREATE TEMP TABLE analytics_events (LIKE public.analytics_events INCLUDING DEFAULTS)`;
  await db`CREATE TEMP TABLE chat_sessions (LIKE public.chat_sessions INCLUDING DEFAULTS)`;
  await db`INSERT INTO analytics_events (session_id,event_type,browser,device_type,created_at) SELECT 'fixture-' || n, 'wa_session_started', CASE WHEN n%2=0 THEN NULL ELSE 'unknown' END, CASE WHEN n%2=0 THEN 'smarttv' ELSE 'desktop' END, '2026-09-01T01:00:00Z'::timestamptz FROM generate_series(1,600) n`;
  await db`INSERT INTO analytics_events (session_id,event_type,created_at) VALUES ('fixture-verdict','wa_ai_verdict','2026-09-02T23:59:59Z'),('fixture-verdict','wa_ai_verdict','2026-09-02T12:00:00Z'),('excluded','page_view','2026-09-03T00:00:00Z'),('old','page_view','2026-08-31T23:59:59Z')`;
  await db`INSERT INTO chat_sessions (session_id,created_at) VALUES ('fixture-chat','2026-09-02T00:00:00Z'),('old-chat','2026-08-01T00:00:00Z')`;
  await check("Full-range WA totals and charts are not limited to 500 rows", async () => {
    const response = await get("?from=2026-09-01T00%3A00%3A00Z&to=2026-09-03T00%3A00%3A00Z");
    assert.equal(response.status, 200); const body = await response.json();
    assert.equal(body.summary.totalEvents, 602); assert.equal(body.summary.waSessions, 600); assert.equal(body.summary.waAiVerdicts, 2); assert.equal(body.summary.chatSessions, 1);
    assert.equal(body.events.length, 500); assert.equal(body.eventsTruncated, true);
    assert.equal(body.summary.browserBreakdown.unknown, 602);
    assert.equal(Object.values(body.summary.deviceBreakdown).reduce<number>((sum, value) => sum + Number(value), 0), 602);
    assert.deepEqual(body.timeline, [{ date: "2026-09-01", count: 600 }, { date: "2026-09-02", count: 2 }]);
    assert.equal(body.eventTypes.find((row: { name: string }) => row.name === "Wa Session Started")?.value, 600);
    assert.ok(body.events.every((event: Record<string, unknown>) => !("ipAddress" in event) && !("userAgent" in event)));
  });
  await check("Invalid calendar, duplicate, reversed and over-precision ranges fail", async () => {
    for (const query of ["?from=bad", "?from=2026-02-30T00:00:00Z", "?from=2026-09-02T00:00:00Z&to=2026-09-01T00:00:00Z", "?from=&from=2026-09-01T00:00:00Z", "?to=2026-09-01T00:00:00.1234567Z"]) assert.equal((await get(query)).status, 400);
  });
  const base = { sessionId: "fixture-post", eventType: "wa_ai_verdict", eventData: { verdict: "safe" } };
  await check("Invalid event bodies fail before limiter or SQL", async () => {
    const before = limitChecks;
    for (const body of [{ ...base, eventType: "invented" }, { ...base, eventData: { nested: { message: "private" } } }, { ...base, eventData: Object.fromEntries(Array.from({ length: 21 }, (_, i) => [String(i), true])) }]) assert.equal((await post(body)).status, 400);
    assert.equal((await POST(new Request("http://localhost/api/analytics", { method: "POST", headers: { "content-length": "1" }, body: "x".repeat(16385) }))).status, 413);
    assert.equal(limitChecks, before);
  });
  await check("Server UA and cleaned URLs replace supplied device details", async () => {
    assert.equal((await post({ ...base, browser: "spoofed", deviceType: "tablet", os: "spoofed", pageUrl: "https://example.test/path?token=private#hash", referrer: "https://ref.test/secret?email=private" })).status, 200);
    const [event] = await db`SELECT * FROM analytics_events WHERE session_id='fixture-post'`;
    assert.equal(event.browser, "Chrome"); assert.equal(event.os, "Windows"); assert.equal(event.deviceType, "desktop");
    assert.equal(event.pageUrl, "https://example.test/path"); assert.equal(event.referrer, "https://ref.test"); assert.match(event.userAgent, /^[a-f0-9]{64}$/);
  });
  await check("Rate-limit response includes retry time and saves no event", async () => {
    limited = true; const response = await post({ ...base, sessionId: "limited" }); assert.equal(response.status, 429); assert.equal(response.headers.get("retry-after"), "2");
    assert.equal((await db`SELECT count(*)::int AS count FROM analytics_events WHERE session_id='limited'`)[0]?.count, 0);
  });
  console.log(passed, "local analytics data checks passed; only temporary fixture tables were used");
} finally { await db.end(); }
