import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import postgres from "postgres";
import { getDatabaseOptions } from "../lib/db-config";

const args = process.argv.slice(2);
const target = args.find((arg) => arg.startsWith("--database-url="))?.slice("--database-url=".length);
const baseline = args.find((arg) => arg.startsWith("--baseline="))?.slice("--baseline=".length);
if (!target) throw new Error("Pass an explicit --database-url target.");
if (baseline && baseline !== "008") throw new Error("Only --baseline=008 is supported.");

const sql = postgres(target, getDatabaseOptions(target, { max: 1 }));
const migrationsDir = join(import.meta.dir, "..", "migrations");
const files = (await readdir(migrationsDir)).filter((file) => /^\d{3}_[a-z0-9_-]+\.sql$/i.test(file)).sort();
const migrations = await Promise.all(files.map(async (file) => {
  const source = await readFile(join(migrationsDir, file), "utf8");
  const canonical = source.replace(/\r\n/g, "\n");
  return { file, source, checksum: createHash("sha256").update(canonical).digest("hex") };
}));

try {
  await sql`SELECT pg_advisory_lock(740216031)`;
  await sql`CREATE TABLE IF NOT EXISTS public.app_schema_migrations (
    filename text PRIMARY KEY,
    checksum text NOT NULL,
    baseline boolean NOT NULL DEFAULT false,
    applied_at timestamptz NOT NULL DEFAULT now()
  )`;

  const existing = await sql`SELECT filename, checksum FROM public.app_schema_migrations`;
  const applied = new Map(existing.map((row) => [row.filename as string, row.checksum as string]));
  for (const migration of migrations) {
    const known = applied.get(migration.file);
    if (known && known !== migration.checksum) {
      const legacyCrlf = createHash("sha256").update(migration.source.replace(/\r\n/g, "\n").replace(/\n/g, "\r\n")).digest("hex");
      if (known !== legacyCrlf) throw new Error(`Migration checksum mismatch: ${migration.file}`);
    }
  }

  const oldSchema = await sql`
    SELECT to_regclass('public.projects') AS projects,
           to_regclass('public.blogs') AS blogs,
           to_regclass('public.experiences') AS experiences,
           to_regclass('public.knowledge_base') AS knowledge,
           to_regclass('public.contact_submissions') AS contacts,
           to_regclass('public.chat_sessions') AS chats,
           to_regclass('public.easter_egg_completions') AS eggs,
           to_regclass('public.analytics_events') AS analytics,
           to_regclass('public.skills') AS skills
  `;
  const hasOldSchema = Object.values(oldSchema[0] || {}).some(Boolean);
  const secret = process.env.CHAT_HASH_SECRET;
  const needsVisitorKey = !applied.has("012_private_visitor_ids.sql") && Buffer.byteLength(secret ?? "") < 32;
  if (!applied.size && hasOldSchema) {
    if (baseline !== "008") throw new Error("Existing schema has no migration ledger. Validate it, then pass --baseline=008.");
    const schema = await sql`
      SELECT to_regclass('public.projects') IS NOT NULL AS projects,
             to_regclass('public.blogs') IS NOT NULL AS blogs,
             to_regclass('public.experiences') IS NOT NULL AS experiences,
             to_regclass('public.knowledge_base') IS NOT NULL AS knowledge,
             to_regclass('public.contact_submissions') IS NOT NULL AS contacts,
             to_regclass('public.chat_sessions') IS NOT NULL AS chats,
             to_regclass('public.chat_messages') IS NOT NULL AS messages,
             to_regclass('public.chat_metrics') IS NOT NULL AS metrics,
             to_regclass('public.chat_abuse_log') IS NOT NULL AS abuse,
             to_regclass('public.categories') IS NOT NULL AS categories,
             to_regclass('public.project_categories') IS NOT NULL AS project_categories,
             to_regclass('public.blog_categories') IS NOT NULL AS blog_categories,
             to_regclass('public.skills') IS NOT NULL AS skills,
             to_regclass('public.analytics_events') IS NOT NULL AS analytics,
             to_regclass('public.easter_egg_completions') IS NOT NULL AS eggs,
             to_regclass('public.easter_egg_reward_claims') IS NOT NULL AS claims,
             EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'vector') AS vector,
             EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pgcrypto') AS pgcrypto,
             EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'blogs' AND column_name = 'seo_title') AS blog_seo,
             EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'projects' AND column_name = 'show') AS project_visibility,
             EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'projects' AND column_name = 'sort_order') AS project_sort_order,
             EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'experiences' AND column_name = 'start_date') AS experience_dates,
             EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'knowledge_base' AND column_name = 'embedding') AS vectors,
             EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'chat_metrics' AND column_name = 'rag_strategy') AS rag_metrics,
             EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'easter_egg_reward_claims' AND column_name = 'admin_notes') AS claim_workflow
    `;
    const baselineRow = schema[0];
    if (!baselineRow || Object.values(baselineRow).some((value) => value !== true)) {
      throw new Error("Schema is incomplete; migration baseline was not recorded.");
    }
  }

  // 011 clears reward identifiers. Check the remaining legacy tables before any data changes.
  if (hasOldSchema && needsVisitorKey) {
    // A run interrupted before 006 has analytics but no chat tables yet.
    const chatRows = oldSchema[0].chats ? sql`
      UNION ALL SELECT 1 FROM public.chat_sessions WHERE ip_address <> '' OR user_agent <> ''
      UNION ALL SELECT 1 FROM public.chat_metrics WHERE ip_address <> ''
    ` : sql``;
    const [{ populated }] = await sql`SELECT EXISTS (
      SELECT 1 FROM public.analytics_events WHERE ip_address <> '' OR user_agent <> ''
      ${chatRows}
    ) AS populated`;
    if (populated) {
      console.error("Set a stable CHAT_HASH_SECRET of at least 32 bytes before upgrading legacy visitor IDs.");
      throw new Error("Missing migration key");
    }
  }

  if (!applied.size && hasOldSchema) {
    const oldMigrations = migrations.filter((migration) => Number(migration.file.slice(0, 3)) <= 8);
    if (oldMigrations.length !== 8) throw new Error("Expected migrations 001 through 008.");
    await sql.begin(async (transaction) => {
      const tx = transaction as unknown as typeof sql;
      for (const migration of oldMigrations) {
        await tx`INSERT INTO app_schema_migrations (filename, checksum, baseline) VALUES (${migration.file}, ${migration.checksum}, true)`;
      }
    });
    for (const migration of oldMigrations) applied.set(migration.file, migration.checksum);
  }

  for (const migration of migrations) {
    if (applied.has(migration.file)) continue;
    await sql.begin(async (transaction) => {
      const tx = transaction as unknown as typeof sql;
      if (secret) await tx`SELECT set_config('app.hash_secret', ${secret}, true)`;
      await tx.unsafe(migration.source);
      await tx`INSERT INTO app_schema_migrations (filename, checksum) VALUES (${migration.file}, ${migration.checksum})`;
    });
    console.log(`Applied ${migration.file}`);
  }
  console.log("Migration run complete.");
} catch {
  console.error("Migration run failed. No database credentials or SQL values were printed.");
  process.exitCode = 1;
} finally {
  try { await sql`SELECT pg_advisory_unlock(740216031)`; } catch {}
  await sql.end();
}
