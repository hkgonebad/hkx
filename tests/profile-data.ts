import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { mock } from "bun:test";
import postgres from "postgres";

const target = new URL(process.env.DATABASE_URL ?? "http://invalid");
assert.ok(["postgres:", "postgresql:"].includes(target.protocol));
assert.equal(target.hostname, "127.0.0.1", "Use the local audit database only");
assert.equal(target.port, "15439");
assert.equal(target.pathname, "/portfolio_audit");

type DriverQuery = { text: string; params: unknown[] };
type QueryReport = DriverQuery & { roundTripMs: number; rows: number };
const driverQueries: DriverQuery[] = [];
const claimedQueries = new Set<DriverQuery>();
const sqlClient = postgres(target.href, {
  max: 1,
  prepare: false,
  connect_timeout: 10,
  transform: postgres.toCamel,
  debug: (_connection, text, params) => driverQueries.push({ text, params }),
});
let tx: postgres.TransactionSql<Record<string, never>>;
let profiling = false;
const reports: { flow: string; runs: Array<{ roundTripMs: number; queries: QueryReport[]; rows: number; bytes: number; headers?: Record<string, string> }>; medianMs?: number; plans: unknown[] }[] = [];

async function instrumented(strings: TemplateStringsArray, ...values: unknown[]) {
  const query = tx(strings, ...values as postgres.ParameterOrFragment<never>[]);
  if (!profiling) return query;
  // ponytail: the adapter profiles top-level tags; add native Query wrapping if app SQL starts nesting tagged fragments.
  const started = performance.now();
  const queryStart = driverQueries.length;
  const report = currentRun;
  const rows = await query;
  const roundTripMs = performance.now() - started;
  const captured = driverQueries.slice(queryStart).find((item) => !claimedQueries.has(item) && /^\s*select\b/i.test(item.text));
  assert.ok(captured, `Postgres driver did not capture SELECT: ${strings.join("?")}`);
  claimedQueries.add(captured);
  report?.queries.push({ text: captured.text, params: captured.params, roundTripMs, rows: Array.isArray(rows) ? rows.length : 0 });
  return rows;
}

let currentRun: { queries: QueryReport[] } | undefined;
mock.module("@/lib/db", () => ({ default: new Proxy(instrumented, {
  apply(_target, _thisArg, args: [TemplateStringsArray, ...unknown[]]) {
    const [strings, ...values] = args;
    if (Array.isArray(strings?.raw)) return instrumented(strings, ...values);
    return Reflect.apply(tx, tx, [strings, ...values]);
  },
}) }));
mock.module("server-only", () => ({}));
mock.module("next/cache", () => ({ revalidatePath() {} }));

const { getChatProfileFacts, getAllPosts, getPostBySlug, getProjectBySlug, getProjectsPage, getRecentPosts, getPublicProjectCount, getPublishedPostsPage } = await import("../lib/content-service");
const contactsRoute = await import("../app/api/admin/contacts/route");
const projectsRoute = await import("../app/api/admin/projects/route");
const blogsRoute = await import("../app/api/admin/blogs/route");
const experiencesRoute = await import("../app/api/admin/experiences/route");

function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

const plannedQueries = new Set<string>();
async function measure<T>(name: string, run: () => Promise<T>, check: (value: T) => void | Promise<void>, headers?: (value: T) => Record<string, string>, expectedQueries = 1) {
  const entry: (typeof reports)[number] = { flow: name, runs: [], plans: [] };
  reports.push(entry);
  for (let i = 0; i < 6; i++) {
    const record = { queries: [] as QueryReport[] };
    currentRun = record;
    const started = performance.now();
    const value = await run();
    const roundTripMs = performance.now() - started;
    assert.equal(record.queries.length, expectedQueries, `${name} query count changed`);
    const body = value instanceof Response ? await value.clone().arrayBuffer() : new TextEncoder().encode(JSON.stringify(value));
    await check(value);
    const responseHeaders = headers?.(value);
    for (const query of record.queries) {
      const planKey = `${query.text}:${JSON.stringify(query.params)}`;
      if (/^\s*select\b/i.test(query.text) && !plannedQueries.has(planKey)) {
        const plan = await tx.unsafe(`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${query.text}`, query.params as postgres.ParameterOrJSON<never>[]);
        plannedQueries.add(planKey);
        entry.plans.push({ query: query.text, params: query.params, plan });
      }
    }
    const rows = value instanceof Response ? await value.clone().json() as unknown[] : Array.isArray(value) ? value : (value as { projects?: unknown[]; posts?: unknown[] }).projects ?? (value as { posts?: unknown[] }).posts ?? (value == null ? [] : [value]);
    if (i > 0) entry.runs.push({ roundTripMs, queries: record.queries, rows: rows.length, bytes: body.byteLength, ...(responseHeaders ? { headers: responseHeaders } : {}) });
  }
  currentRun = undefined;
  entry.medianMs = median(entry.runs.map((run) => run.roundTripMs));
}

const originalFetch = globalThis.fetch;
const blockedFetch = Object.assign(async () => { throw new Error("External fetch is disabled during data profiling"); }, { preconnect: originalFetch.preconnect });
globalThis.fetch = blockedFetch;
try {
  await sqlClient.begin(async (transaction) => {
    tx = transaction;
    await tx`SET LOCAL statement_timeout = '120s'`;
    const needed = {
      projects: ["id", "slug", "title", "content", "featured_image", "status", "featured", "show", "live_url", "staging_url", "github_url", "videos", "date", "created_at", "updated_at", "sort_order"],
      categories: ["id", "slug", "name"],
      project_categories: ["project_id", "category_id"],
      blogs: ["id", "slug", "title", "content", "excerpt", "featured_image", "author", "published", "published_at", "seo_title", "seo_description", "reading_time_minutes", "created_at", "updated_at"],
      skills: ["name", "category", "sort_order"],
      experiences: ["id", "slug", "title", "company", "role", "location", "start_date", "end_date", "content", "skills", "logo", "created_at", "updated_at"],
      contact_submissions: ["id", "name", "email", "message", "referrer", "conversation_id", "status", "admin_notes", "notification_status", "created_at", "updated_at"],
    };
    const columns = await tx`SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name IN ${tx(Object.keys(needed))}`;
    const present = new Map<string, Set<string>>();
    for (const row of columns) present.set(row.tableName, (present.get(row.tableName) ?? new Set()).add(row.columnName));
    const missing = Object.entries(needed).flatMap(([table, names]) => !present.has(table) ? [`public.${table}`] : names.filter((column) => !present.get(table)?.has(column)).map((column) => `public.${table}.${column}`));
    assert.deepEqual(missing, [], `Missing schema required for profiling: ${missing.join(", ")}. Apply the project migrations first.`);

    for (const name of Object.keys(needed)) await tx.unsafe(`CREATE TEMP TABLE ${name} (LIKE public.${name} INCLUDING ALL) ON COMMIT DROP`);
    await tx`INSERT INTO categories (slug, name) SELECT 'category-' || n, 'Category ' || n FROM generate_series(1, 8) n`;
    await tx`INSERT INTO projects (slug, title, content, status, featured, show, sort_order, date, updated_at)
      SELECT 'scale-' || n, 'Synthetic project ' || n, repeat('Project body ', 160), 'Live', n % 3 = 0, n % 2 = 0,
        n % 37, '2025-01-01'::timestamptz + (n || ' days')::interval, '2026-01-01'::timestamptz + (n || ' minutes')::interval
      FROM generate_series(1, 500) n`;
    await tx`INSERT INTO project_categories (project_id, category_id)
      SELECT p.id, c.id FROM projects p JOIN categories c ON c.slug = 'category-' || ((substring(p.slug from '[0-9]+')::int % 8) + 1)`;
    await tx`INSERT INTO blogs (slug, title, content, excerpt, author, published, published_at, created_at, updated_at)
      SELECT 'post-' || n, 'Synthetic post ' || n, repeat('Synthetic blog body. ', 120), 'Synthetic excerpt', 'Profiler', n % 2 = 0,
        CASE WHEN n % 2 = 0 THEN '2025-01-01'::timestamptz + (n || ' days')::interval END,
        '2025-01-01'::timestamptz + (n || ' days')::interval, '2026-01-01'::timestamptz + (n || ' minutes')::interval
      FROM generate_series(1, 200) n`;
    await tx`INSERT INTO skills (name, sort_order) SELECT 'Skill ' || n, n FROM generate_series(1, 100) n`;
    await tx`INSERT INTO experiences (slug, title, company, role, start_date, content)
      SELECT 'role-' || n, 'Synthetic role ' || n, 'Synthetic company ' || n, 'Developer',
        '2020-01-01'::date + (n % 3), repeat('Synthetic experience body. ', 120)
      FROM generate_series(1, 200) n`;
    await tx`INSERT INTO contact_submissions (name, email, message, referrer, conversation_id, status, admin_notes, notification_status, created_at, updated_at)
      SELECT 'Synthetic contact ' || n, 'contact-' || n || '@example.test', repeat('Synthetic message ', 30), '/profile', 'profile-' || n,
        CASE WHEN n % 2 = 0 THEN 'new' ELSE 'read' END, NULL, 'disabled', '2025-01-01'::timestamptz + (n || ' seconds')::interval,
        '2026-01-01'::timestamptz FROM generate_series(1, 5000) n`;
    for (const name of Object.keys(needed)) await tx.unsafe(`ANALYZE ${name}`);

    profiling = true;
    await measure("chat-profile", getChatProfileFacts, (facts) => {
      assert.equal(facts.currentRole, "Developer");
      assert.equal(facts.skills.length, 30);
      assert.equal(facts.skills[0], "Skill 1");
      assert.equal(facts.skillRows?.[0].name, "Skill 1");
    });
    await measure("projects-page-first", () => getProjectsPage(12, 0), (value) => {
      assert.equal(value.projects.length, 12);
      assert.equal(value.hasNextPage, true);
      assert.equal(value.endCursor, "12");
      assert.ok(value.projects.every((project) => Number(project.slug.split("-").at(-1)) % 2 === 0), "Hidden projects must not be returned");
      assert.ok(value.projects.every((project) => project.content === ""), "Project list content must be empty");
    }, undefined, 2);
    await measure("projects-page-offset-120", () => getProjectsPage(12, 120), (value) => {
      assert.equal(value.projects.length, 12);
      assert.equal(value.hasNextPage, true);
      assert.equal(value.endCursor, "132");
      assert.ok(value.projects.every((project) => Number(project.slug.split("-").at(-1)) % 2 === 0));
      assert.ok(value.projects.every((project) => project.content === ""));
    }, undefined, 2);
    await measure("published-posts", () => getAllPosts(), (value) => {
      assert.equal(value.length, 100);
      assert.ok(value.every((post) => Number(post.slug.split("-").at(-1)) % 2 === 0), "Unpublished blogs must not be returned");
      assert.ok(value.every((post) => post.content === ""), "Post list content must be empty");
    });
    await measure("recent-posts", () => getRecentPosts(), (value) => {
      assert.equal(value.length, 3);
      assert.ok(value.every((post) => post.content === ""));
    });
    await measure("home-projects", () => getProjectsPage(4, 0), (value) => {
      assert.equal(value.projects.length, 4);
      assert.equal(value.hasNextPage, true);
      assert.ok(value.projects.every((project) => project.content === ""));
    }, undefined, 2);
    await measure("post-detail", () => getPostBySlug("post-2"), (value) => {
      assert.ok(value);
      assert.ok(value.content.length >= 2000, "Post detail must retain the full body");
    });
    await measure("project-detail", () => getProjectBySlug("scale-2"), (value) => {
      assert.ok(value);
      assert.ok(value.content && value.content.length >= 2000, "Project detail must retain the full body");
    }, undefined, 2);
    for (const offset of [0, 4000]) await measure(`admin-contacts-${offset}`, () => contactsRoute.GET(new Request(`http://localhost/api/admin/contacts?limit=50&after=${offset}`)), async (response) => {
      assert.equal(response.status, 200);
      const rows = await response.clone().json() as unknown[];
      assert.equal(rows.length, 50);
      assert.equal(response.headers.get("X-Has-More"), "true");
      assert.equal(response.headers.get("X-Next-Cursor"), String(offset + 50));
      assert.equal(response.headers.get("X-New-Count"), "2500");
    }, (response) => Object.fromEntries(["x-has-more", "x-next-cursor", "x-new-count"].map((key) => [key, response.headers.get(key) ?? ""])), 2);
    await measure("public-project-count", () => getPublicProjectCount(), (value) => assert.equal(value, 250));
    for (const offset of [0, 96, Number.MAX_SAFE_INTEGER - 12]) await measure(`public-blogs-${offset}`, () => getPublishedPostsPage(12, offset), (value) => {
      assert.equal(value.totalCount, 100);
      assert.equal(value.posts.length, offset === 0 ? 12 : offset === 96 ? 4 : 0);
      assert.equal(value.hasNextPage, offset === 0);
      assert.ok(value.posts.every((post) => Number(post.slug.slice(5)) % 2 === 0));
      assert.ok(value.posts.every((post) => post.content === ""));
    }, undefined, offset > 100 ? 1 : 2);
    const projectIds = new Set<string>();
    for (const offset of [0, 450, 500]) await measure(`admin-projects-${offset}`, () => projectsRoute.GET(new Request(`http://localhost/api/admin/projects?limit=50&after=${offset}`)), async (response) => {
      assert.equal(response.status, 200);
      const rows = await response.clone().json() as { id: string }[];
      assert.equal(rows.length, offset === 500 ? 0 : 50);
      assert.equal(new Set(rows.map((row) => row.id)).size, rows.length);
      if (offset === 0) rows.forEach((row) => { projectIds.add(row.id); });
      if (offset === 450) assert.ok(rows.every((row) => !projectIds.has(row.id)));
      assert.equal(response.headers.get("X-Has-More"), String(offset === 0));
      assert.equal(response.headers.get("X-Next-Cursor"), offset === 0 ? "50" : "");
    });
    for (const offset of [0, 150]) await measure(`admin-blogs-${offset}`, () => blogsRoute.GET(new Request(`http://localhost/api/admin/blogs?limit=50&after=${offset}`)), async (response) => {
      assert.equal(response.status, 200);
      assert.equal((await response.clone().json() as unknown[]).length, 50);
      assert.equal(response.headers.get("X-Has-More"), String(offset === 0));
      assert.equal(response.headers.get("X-Next-Cursor"), offset === 0 ? "50" : "");
    });
    const experienceIds = new Set<string>();
    for (const offset of [0, 150, 200]) await measure(`admin-experiences-${offset}`, () => experiencesRoute.GET(new Request(`http://localhost/api/admin/experiences?limit=50&after=${offset}`)), async (response) => {
      assert.equal(response.status, 200);
      const rows = await response.clone().json() as { id: string; content?: string }[];
      assert.equal(rows.length, offset === 200 ? 0 : 50);
      assert.equal(new Set(rows.map((row) => row.id)).size, rows.length);
      assert.ok(rows.every((row) => row.content === undefined), "Lists must omit full experience bodies");
      if (offset === 0) rows.forEach((row) => { experienceIds.add(row.id); });
      if (offset === 150) assert.ok(rows.every((row) => !experienceIds.has(row.id)));
      assert.equal(response.headers.get("X-Has-More"), String(offset === 0));
      assert.equal(response.headers.get("X-Next-Cursor"), offset === 0 ? "50" : "");
    });
    await measure("admin-reorder-500", () => projectsRoute.GET(new Request("http://localhost/api/admin/projects?mode=reorder")), async (response) => {
      assert.equal((await response.clone().json() as unknown[]).length, 500);
      assert.equal(response.headers.get("X-Has-More"), "false");
    });
    profiling = false;
    await tx`INSERT INTO projects (slug, title, show) SELECT 'extra-' || n, 'Extra project ' || n, true FROM generate_series(1, 10) n`;
    profiling = true;
    await measure("admin-reorder-over-limit", () => projectsRoute.GET(new Request("http://localhost/api/admin/projects?mode=reorder")), async (response) => {
      assert.equal((await response.clone().json() as unknown[]).length, 501);
      assert.equal(response.headers.get("X-Has-More"), "true");
    });
    const beforeInvalid = driverQueries.length;
    for (const route of [projectsRoute, blogsRoute, experiencesRoute]) {
      const response = await route.GET(new Request("http://localhost/list?limit=101"));
      assert.equal(response.status, 400);
    }
    assert.equal(driverQueries.length, beforeInvalid, "Invalid pages must not reach SQL");
    profiling = false;

    // Explicit rollback keeps even temporary fixture work out of the audit database.
    throw new Error("profile_rollback");
  });
} catch (error) {
  if (!(error instanceof Error) || error.message !== "profile_rollback") throw error;
} finally {
  globalThis.fetch = originalFetch;
  await sqlClient.end();
}

for (const report of reports) {
  console.log(JSON.stringify({ flow: report.flow, medianMs: report.medianMs, queryCount: median(report.runs.map((run) => run.queries.length)), responseBytes: median(report.runs.map((run) => run.bytes)), rows: median(report.runs.map((run) => run.rows)) }));
}
await mkdir(".local-notes", { recursive: true });
await Bun.write(".local-notes/profile-data.json", JSON.stringify({ generatedAt: new Date().toISOString(), scope: "single local transaction; excludes application pool wait and production TLS/network", reports }, null, 2));
console.log("Profiles saved to .local-notes/profile-data.json; fixtures rolled back.");
