// Actual route and Postgres; temporary synthetic rows, rollback only.
import assert from "node:assert/strict";
import { mock } from "bun:test";
import postgres from "postgres";

const target = new URL(process.env.DATABASE_URL ?? "http://invalid");
assert.ok(["postgres:", "postgresql:"].includes(target.protocol));
assert.equal(target.hostname, "127.0.0.1");
assert.equal(target.port, "15439");
assert.equal(target.pathname, "/portfolio_audit");
let updates = 0;
const db = postgres(target.href, { max: 1, prepare: false, connect_timeout: 10,
  debug: (_connection, query) => { if (/UPDATE projects/i.test(query)) updates++; },
});
let transaction: postgres.TransactionSql;
mock.module("server-only", () => ({}));
mock.module("next/cache", () => ({ revalidatePath: () => {} }));
mock.module("@/lib/db", () => ({ default: {
  begin: (run: (sql: postgres.TransactionSql) => Promise<unknown>) => transaction.savepoint(run),
} }));
const { PATCH } = await import("../app/api/admin/projects/route");
const request = (items: unknown) => new Request("http://localhost/api/admin/projects", {
  method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ items }),
});
let passed = 0;
async function check(name: string, run: () => Promise<void>) { await run(); passed++; console.log("PASS", name); }
try {
  await db.begin(async (tx) => {
    transaction = tx;
    await tx`CREATE TEMP TABLE projects (LIKE public.projects INCLUDING ALL) ON COMMIT DROP`;
    const rows = await tx`INSERT INTO projects (slug, title, sort_order)
      SELECT 'order-' || n, 'Synthetic ' || n, n FROM generate_series(1, 500) n
      RETURNING id, sort_order`;
    const items = rows.map((row) => ({ id: String(row.id), sortOrder: 501 - Number(row.sort_order) }));
    await check("500 projects save in one update with the requested order", async () => {
      const before = updates;
      const response = await PATCH(request(items));
      assert.equal(response.status, 200);
      assert.equal((await response.json()).success, true);
      assert.equal(updates - before, 1);
      const saved = await tx`SELECT id, sort_order FROM projects`;
      for (const row of saved) assert.equal(Number(row.sort_order), items.find((item) => item.id === row.id)?.sortOrder);
    });
    await check("A missing project rolls back every other changed order", async () => {
      const changed = items.map((item) => ({ ...item, sortOrder: item.sortOrder + 10 }));
      changed[0].id = crypto.randomUUID();
      const response = await PATCH(request(changed));
      assert.equal(response.status, 404);
      const saved = await tx`SELECT id, sort_order FROM projects`;
      for (const row of saved) assert.equal(Number(row.sort_order), items.find((item) => item.id === row.id)?.sortOrder);
    });
    await check("Invalid, duplicate and oversized orders do not reach SQL", async () => {
      for (const invalid of [[], [items[0], items[0]], [{ ...items[0], sortOrder: "1" }],
        [{ ...items[0], sortOrder: -1 }], [...items, { id: crypto.randomUUID(), sortOrder: 501 }]]) {
        const before = updates;
        assert.equal((await PATCH(request(invalid))).status, 400);
        assert.equal(updates, before);
      }
    });
    throw new Error("check_rollback");
  });
} catch (error) {
  if (!(error instanceof Error) || error.message !== "check_rollback") throw error;
} finally { await db.end(); }
console.log(passed, "local project order checks passed; temporary rows rolled back.");
