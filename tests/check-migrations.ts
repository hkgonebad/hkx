// Disposable local Postgres only. Checks replay, checksums and legacy setup.
import assert from "node:assert/strict";
import { createHash, createHmac, randomBytes } from "node:crypto";
import postgres from "postgres";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

const target = process.env.DATABASE_URL;
if (!target || !["postgres:", "postgresql:"].includes(new URL(target).protocol) || new URL(target).hostname !== "127.0.0.1" || new URL(target).port !== "15439" || new URL(target).pathname !== "/portfolio_audit") {
  throw new Error("Use only local portfolio_audit database on port 15439");
}

const admin = postgres(target, { ssl: false, max: 1 });
const connections: postgres.Sql[] = [];
const createdDatabases: string[] = [];
const run = (url: string, baseline = false, secret = process.env.CHAT_HASH_SECRET) => {
  const result = Bun.spawnSync([process.execPath, "--no-env-file", "run", "scripts/migrate.ts", "--database-url=" + url, ...(baseline ? ["--baseline=008"] : [])], { env: { ...process.env, NODE_ENV: "test", CHAT_HASH_SECRET: secret }, stdout: "pipe", stderr: "pipe" });
  return { code: result.exitCode, output: result.stdout.toString() + result.stderr.toString() };
};
const databaseUrl = (name: string) => {
  const url = new URL(target);
  url.pathname = "/" + name;
  return url.toString();
};
const createDatabase = async (name: string) => {
  await admin.unsafe("CREATE DATABASE " + name);
  createdDatabases.push(name);
};

try {
  const freshName = "portfolio_fresh_" + randomBytes(12).toString("hex");
  const freshUrl = databaseUrl(freshName);
  await createDatabase(freshName);
  const fresh = postgres(freshUrl, { ssl: false, max: 1 });
  connections.push(fresh);

  const initial = run(freshUrl);
  assert.equal(initial.code, 0, initial.output);
  const replay = run(freshUrl);
  assert.equal(replay.code, 0, replay.output);
  const [{ count }] = await fresh`SELECT count(*)::int AS count FROM app_schema_migrations`;
  const migrations = join(import.meta.dir, "..", "migrations");
  const numbered = (await readdir(migrations)).filter((file) => /^\d{3}_.*\.sql$/.test(file));
  assert.equal(count, numbered.length);

  const seed = (readOnly: boolean, ...args: string[]) => Bun.spawnSync([
    process.execPath, "--no-env-file", "run", "scripts/seed-blog.ts", "posts/first-post.md", ...args,
  ], { env: { ...process.env, NODE_ENV: "test", DATABASE_URL: freshUrl, DATABASE_READ_ONLY: String(readOnly) }, stdout: "pipe", stderr: "pipe" });
  const seedTarget = `--database-url=${freshUrl}`;
  assert.equal(seed(true, "--dry-run").exitCode, 0);
  assert.notEqual(seed(false).exitCode, 0, "Imports must require an explicit target");
  assert.notEqual(seed(true, seedTarget).exitCode, 0, "Read-only imports must fail");
  const [postCount] = await fresh`SELECT count(*)::int AS n FROM blogs`;
  assert.equal(postCount.n, 0);
  assert.equal(seed(false, seedTarget).exitCode, 0);
  await fresh`UPDATE blogs SET featured_image = '/cover.webp'`;
  assert.equal(seed(false, seedTarget, "--update").exitCode, 0);
  const [updated] = await fresh`SELECT featured_image FROM blogs`;
  assert.equal(updated.featured_image, "/cover.webp", "A text edit must keep the uploaded cover");

  const [old] = await fresh`SELECT filename,checksum FROM app_schema_migrations ORDER BY filename LIMIT 1`;
  const lf = (await readFile(join(migrations, old.filename), "utf8")).replaceAll("\r\n", "\n");
  for (const text of [lf, lf.replaceAll("\n", "\r\n")]) {
    const checksum = createHash("sha256").update(text).digest("hex");
    await fresh`UPDATE app_schema_migrations SET checksum = ${checksum} WHERE filename = ${old.filename}`;
    const legacy = run(freshUrl);
    assert.equal(legacy.code, 0, legacy.output);
  }
  await fresh`UPDATE app_schema_migrations SET checksum = 'fixture-mismatch' WHERE filename = ${old.filename}`;
  try {
    const mismatch = run(freshUrl);
    assert.notEqual(mismatch.code, 0, mismatch.output);
  } finally {
    await fresh`UPDATE app_schema_migrations SET checksum = ${old.checksum} WHERE filename = ${old.filename}`;
  }
  console.log("PASS migration replay is a no-op; checksum mismatch is refused");

  for (const kind of ["portfolio_legacy", "portfolio_partial", "portfolio_interrupted"]) {
    const name = kind + "_" + randomBytes(6).toString("hex");
    const url = databaseUrl(name);
    await createDatabase(name);
    const fixture = postgres(url, { ssl: false, max: 1 });
    connections.push(fixture);
    if (kind === "portfolio_interrupted") {
      await fixture.unsafe(lf);
      await fixture`CREATE TABLE app_schema_migrations (filename text PRIMARY KEY, checksum text, baseline boolean DEFAULT false)`;
      await fixture`INSERT INTO app_schema_migrations (filename, checksum) VALUES (${old.filename}, ${old.checksum})`;
      const resumed = run(url, false, "");
      assert.equal(resumed.code, 0, resumed.output);
      console.log("PASS empty database resumes after 001 without a visitor key");
    } else if (kind === "portfolio_partial") {
      await fixture`CREATE TABLE projects (id uuid)`;
      const refused = run(url, true);
      assert.notEqual(refused.code, 0, refused.output);
      const [{ rows }] = await fixture`SELECT count(*)::int AS rows FROM app_schema_migrations`;
      assert.equal(rows, 0);
      console.log("PASS partial legacy schema is refused");
    } else {
      const directory = join(import.meta.dir, "..", "migrations");
      const files = (await readdir(directory)).filter((file) => /^00[1-8]_.*\.sql$/.test(file)).sort();
      for (const file of files) await fixture.unsafe(await readFile(join(directory, file), "utf8"));
      const unmarked = run(url);
      assert.notEqual(unmarked.code, 0, unmarked.output);
      const legacy = "b".repeat(64);
      const key = randomBytes(32).toString("hex");
      await fixture`INSERT INTO analytics_events (session_id, event_type, ip_address, user_agent)
                    VALUES ('legacy', 'page_view', '192.0.2.1', ${legacy})`;
      await fixture`INSERT INTO blogs (slug, title, content, published, created_at, updated_at)
                    VALUES ('existing', 'Test', 'Body', true, '2020-01-01', '2020-02-01')`;
      for (const invalid of ["", "short"]) {
        const denied = run(url, true, invalid);
        assert.notEqual(denied.code, 0);
        assert.match(denied.output, /CHAT_HASH_SECRET/);
        const [check] = await fixture`SELECT count(*)::int AS n FROM app_schema_migrations`;
        assert.equal(check.n, 0);
      }
      const baseline = run(url, true, key);
      assert.equal(baseline.code, 0, baseline.output);
      const hash = (id: string) => createHmac("sha256", key).update(id).digest("hex");
      for (let attempt = 0; attempt < 2; attempt++) {
        if (attempt) assert.equal(run(url, false, key).code, 0);
        const [event] = await fixture`SELECT ip_address, user_agent FROM analytics_events WHERE session_id='legacy'`;
        assert.equal(event.ip_address, hash("ip\x00192.0.2.1"));
        assert.equal(event.user_agent, hash("ua\0" + legacy));
      }
      const [post] = await fixture`SELECT published_at=created_at AS preserved, updated_at='2020-02-01' AS untouched FROM blogs WHERE slug='existing'`;
      assert.ok(post.preserved && post.untouched);
      const [{ baselines }] = await fixture`SELECT count(*)::int AS baselines FROM app_schema_migrations WHERE baseline = true`;
      assert.equal(baselines, 8);
      console.log("PASS complete legacy baseline records 001-008 and applies later migrations");
    }
  }
} finally {
  const closeResults = await Promise.allSettled(connections.map((connection) => connection.end()));
  const dropResults = await Promise.allSettled(createdDatabases.map((name) => admin.unsafe("DROP DATABASE " + name)));
  await admin.end();
  const cleanupFailure = [...closeResults, ...dropResults].find((result) => result.status === "rejected");
  if (cleanupFailure?.status === "rejected") {
    console.error("Temporary migration database cleanup failed.");
    process.exitCode = 1;
  }
}
