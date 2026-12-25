// Local synthetic query profile. Temporary tables only; no AI calls or app writes.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { mock } from "bun:test";
import postgres from "postgres";

const target = new URL(process.env.DATABASE_URL ?? "http://invalid");
assert.ok(["postgres:", "postgresql:"].includes(target.protocol));
assert.equal(target.hostname, "127.0.0.1", "Use the local audit database only");
assert.equal(target.port, "15439");
assert.equal(target.pathname, "/portfolio_audit");
const db = postgres(target.href, { max: 1, prepare: false, connect_timeout: 10 });
let run: (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>;
mock.module("@/lib/db", () => ({ default: (strings: TemplateStringsArray, ...values: unknown[]) => run(strings, ...values) }));
const { queryKnowledgeBase } = await import("../lib/rag/queries");
const { AI_CONFIG } = await import("../lib/constants");
const vector = Array.from({ length: 1536 }, (_, i) => i === 0 ? 1 : 0);
const reports: unknown[] = [];
try {
  await db.begin(async (tx) => {
    await tx`SET LOCAL statement_timeout = '120s'`;
    for (const name of ["projects", "blogs", "experiences", "skills", "resume_state", "knowledge_base"]) {
      // Names are fixed above, never user input. Includes the actual source indexes.
      await tx.unsafe(`CREATE TEMP TABLE ${name} (LIKE public.${name} INCLUDING ALL) ON COMMIT DROP`);
    }
    await tx`INSERT INTO projects (slug, title, show, updated_at)
      SELECT 'scale-' || n, 'Synthetic project ' || n, n % 10 = 0, '2026-01-01'::timestamptz
      FROM generate_series(1, 500) n`;
    await tx`INSERT INTO knowledge_base (content, type, source, title, metadata, embedding)
      SELECT 'Synthetic chunk ' || n, 'project', 'db:project:scale-' || ((n - 1) / 10 + 1), 'Synthetic',
        jsonb_build_object('embeddingModel', ${AI_CONFIG.models.embedding}::text,
          'sourceVersion', CASE WHEN n % 2 = 0 THEN '20260101000000.000000' ELSE '20251201000000.000000' END),
        ('[' || (CASE WHEN ((n - 1) / 10 + 1) % 10 = 0 THEN '0.9,0.1' ELSE '1,0' END) || repeat(',0', 1534) || ']')::vector
      FROM generate_series(1, 5000) n`;
    await tx`ANALYZE projects`;
    await tx`ANALYZE knowledge_base`;
    for (const source of [null, "db:project:scale-10"]) {
      const options = { source, filterType: null, maxResults: 5, threshold: 0.45 };
      const counts: number[] = [];
      for (const mode of ["default", "exact", "force-index"]) {
        const exact = mode === "exact";
        await tx.unsafe(`SET LOCAL enable_indexscan = ${exact ? "off" : "on"}`);
        await tx.unsafe(`SET LOCAL enable_seqscan = ${mode === "force-index" ? "off" : "on"}`);
        await tx.unsafe(`SET LOCAL enable_bitmapscan = ${mode === "force-index" ? "off" : "on"}`);
        run = (strings, ...values) => tx(strings, ...values as postgres.ParameterOrFragment<never>[]);
        const matches = await queryKnowledgeBase(vector, options);
        counts.push(matches.length);
        assert.ok(matches.every((row) => Number(row.source?.split("-").at(-1)) % 10 === 0), "Hidden content must never be returned");
        assert.ok(matches.every((row) => row.metadata?.sourceVersion === "20260101000000.000000"), "Stale content must never be returned");
        assert.ok(matches.every((row) => !source || row.source === source), "Named queries must stay within their source");
        run = (strings, ...values) => {
          const sql = strings.reduce((text, part, i) => text + (i ? `$${i}` : "") + part, "");
          return tx.unsafe(`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${sql}`, values as postgres.ParameterOrJSON<never>[]);
        };
        const plan = await queryKnowledgeBase(vector, options);
        reports.push({ source, mode, count: matches.length, plan });
      }
      console.log(JSON.stringify({ source, defaultCount: counts[0], exactCount: counts[1], forcedIndexCount: counts[2] }));
      assert.deepEqual(counts, [5, 5, 5], "Valid matches must survive planner changes");
    }
    // Explicit rollback: even temporary work and local settings are discarded.
    throw new Error("profile_rollback");
  });
} catch (error) {
  if (!(error instanceof Error) || error.message !== "profile_rollback") throw error;
} finally {
  await db.end();
}
  await mkdir(".local-notes", { recursive: true });
  await Bun.write(".local-notes/profile-rag.json", JSON.stringify(reports, null, 2));
  console.log("Plans saved to .local-notes/profile-rag.json; temporary data rolled back.");
