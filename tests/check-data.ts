// Real local Postgres checks; AI, email and object storage stay fake.
// Requires migrated, disposable portfolio_audit database. Never uses the app database.
import assert from "node:assert/strict";
import { access } from "node:fs/promises";
import { mock } from "bun:test";
const target = process.env.DATABASE_URL;
if (!target || !["postgres:", "postgresql:"].includes(new URL(target).protocol) || new URL(target).hostname !== "127.0.0.1" || new URL(target).port !== "15439" || new URL(target).pathname !== "/portfolio_audit") throw new Error("Use only the local portfolio_audit fixture database on port 15439");
process.env.R2_PUBLIC_URL = "https://fixture.test";
process.env.NEXT_PUBLIC_MEDIA_URL = "https://fixture.test";
process.env.AI_API_KEY = "fixture-only-mocked-embedding-key";
mock.module("server-only", () => ({}));
mock.module("next/cache", () => ({ revalidatePath: () => {} }));
let embeddingCalls = 0;
mock.module("@/lib/ai-service", () => ({
  getChatModel: () => { throw new Error("Health GET must not call chat"); },
  getModerationModel: () => { throw new Error("Health GET must not call moderation"); },
  createEmbedding: async () => {
  embeddingCalls++;
  return Array(1536).fill(0.1);
} }));
let notices = 0;
let failNotice = false;
mock.module("@/lib/email", () => ({ notifyContactSubmission: async () => {
  notices++; return failNotice ? { status: "failed", errorCode: "fixture_failure" } : { status: "accepted" };
} }));
const files = new Map<string, string>();
let failUpload = false;
let failDelete = false;
let failHead = false;
let headCalls = 0;
let onHead: (() => Promise<void>) | undefined;
let onDelete: (() => Promise<void>) | undefined;
mock.module("@/lib/r2", () => ({
  isSharedProductionMedia: () => false,
  canServePrivateMedia: () => false,
  getR2PublicUrl: (key: string) => "https://fixture.test/" + key,
  listR2Objects: async () => ({ objects: [...files.keys()].map((key) => ({ key, url: "https://fixture.test/" + key })), nextToken: undefined }),
  getR2ObjectInfo: async (key: string) => { headCalls++; if (failHead) throw new Error("fixture_head_failure"); await onHead?.(); return files.has(key) ? { key, url: "https://fixture.test/" + key } : null; },
  uploadToR2: async (key: string) => {
    if (failUpload) throw new Error("fixture_upload_failure");
    files.set(key, "fixture"); return "https://fixture.test/" + key;
  },
  deleteR2Object: async (key: string) => { if (failDelete) throw new Error("fixture_delete_failure"); await onDelete?.(); files.delete(key); },
}));
function samplePdf() {
  const stream = "BT /F1 12 Tf 72 720 Td (Synthetic developer with experience building accessible web applications.) Tj ET";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
  ];
  let pdf = "%PDF-1.4\n";
  const entries = ["0000000000 65535 f "];
  for (const [index, object] of objects.entries()) {
    entries.push(String(pdf.length).padStart(10, "0") + " 00000 n ");
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  }
  return pdf + `xref\n0 ${entries.length}\n${entries.join("\n")}\ntrailer\n<< /Size ${entries.length} /Root 1 0 R >>\nstartxref\n${pdf.length}\n%%EOF\n`;
}
const { default: sql } = await import("../lib/db");
const { createRateLimiter } = await import("../lib/rate-limit");
const { createContactDraft, confirmContactDraft, drainContactNotifications } = await import("../lib/contact");
const { EGG_IDS } = await import("../lib/easter-eggs");
const { getRewardSession, pageTicket, recordServerEgg, createRewardClaim } = await import("../lib/reward-service");
const projects = await import("../app/api/admin/projects/route");
const experiences = await import("../app/api/admin/experiences/route");
const blogs = await import("../app/api/admin/blogs/route");
const media = await import("../app/api/admin/media/route");
const resume = await import("../app/api/admin/resume/route");
const completion = await import("../app/api/easter-eggs/complete/route");
const chatDetails = await import("../app/api/admin/chats/[id]/route");
const { drainResumeCleanup } = await import("../lib/resume-cleanup");
const maintenance = await import("../app/api/maintenance/route");
const { retrieveContext } = await import("../lib/rag");
const { getProjectBySlug, getAllExperiences, getPublishedPostsPage, getPostBySlug } = await import("../lib/content-service");
const { AI_CONFIG, SITE_CONFIG, EASTER_EGG_CONFIG } = await import("../lib/constants");
const { SITE_ORIGIN } = await import("../lib/site");
const { generateMetadata: projectMetadata } = await import("../app/projects/[slug]/page");
let passed = 0;
async function check(name: string, run: () => unknown | Promise<unknown>) {
  await run(); passed++; console.log("PASS", name);
}
const request = (body: unknown, method = "POST") => new Request("http://localhost:3000/api/admin/projects", { method, body: JSON.stringify(body), headers: { "content-type": "application/json" } });
const endpoint = "http://localhost:3000/api/easter-eggs/complete";
const claim = await import("../app/api/easter-eggs/claim/route");
const signup = await completion.GET(new Request(endpoint));
assert.equal(signup.status, 200);
const cookieHeader = signup.headers.get("set-cookie");
assert.ok(cookieHeader);
assert.match(cookieHeader, /HttpOnly; SameSite=Lax/);
const cookie = cookieHeader.split(";")[0];
const gameRequest = (body: unknown, session = cookie, origin = "http://localhost:3000") =>
  new Request(endpoint, { method: "POST", headers: { cookie: session, origin, "content-type": "application/json" }, body: JSON.stringify(body) });
const visitor = getRewardSession(gameRequest({}));
assert.ok(visitor);
assert.match(visitor, /^[\da-f]{64}$/);
async function waitForMediaLock() {
  for (let attempt = 0; attempt < 100; attempt++) {
    const [{ count }] = await sql`SELECT count(*)::int AS count FROM pg_locks WHERE locktype = 'advisory' AND NOT granted AND database = (SELECT oid FROM pg_database WHERE datname = current_database())`;
    if (count > 0) return;
    await Bun.sleep(10);
  }
  throw new Error("Expected a real media lock waiter");
}
function gate() {
  let release = () => {};
  const waiting = new Promise<void>((done) => { release = done; });
  return { waiting, release };
}
try {
  await sql`TRUNCATE contact_notifications, contact_drafts, contact_submissions, chat_rate_limits, easter_egg_completions, easter_egg_reward_claims, knowledge_base, resume_cleanup RESTART IDENTITY CASCADE`;
  await sql`UPDATE resume_state SET active_key = NULL, active_version = NULL, initialized = true`;
  await check("Media deletion blocks concurrent content writes and rejects their deleted asset", async () => {
    for (const [kind, route] of [["project", projects], ["blog", blogs], ["experience", experiences]] as const) {
      const key = `uploads/race-${kind}-${crypto.randomUUID()}.png`;
      files.set(key, "fixture");
      const entered = gate(); const unblock = gate();
      onDelete = async () => { entered.release(); await unblock.waiting; };
      const deleting = media.DELETE(request({ key }, "DELETE"));
      await entered.waiting;
      const before = headCalls;
      const body = { slug: "race-" + crypto.randomUUID(), title: "Fixture", ...(kind === "experience" ? { company: "Fixture", role: "Developer", startDate: "2023-01-01", logo: "https://fixture.test/" + key } : { content: "Fixture", featuredImage: "https://fixture.test/" + key }) };
      const saving = route.POST(request(body));
      try {
        await waitForMediaLock();
        assert.equal(headCalls, before, "asset checks must wait for the deletion lock");
      } finally { unblock.release(); onDelete = undefined; }
      assert.equal((await deleting).status, 200);
      assert.equal((await saving).status, 409);
    }
  });
  await check("A featured draft stays private and is sorted before paging a local preview", async () => {
    const key = `preview-${crypto.randomUUID()}`;
    const dates = { [key]: "2025-12", [`${key}-late`]: "2026-09-10", [`${key}-early`]: "2023-03-10" };
    const previous = process.env.FEATURED_BLOG_SLUG;
    const mode = process.env.NODE_ENV;
    try {
      for (const slug of Object.keys(dates)) {
        await sql`INSERT INTO blogs (slug, title, content, published) VALUES (${slug}, 'Draft', 'Private', false)`;
      }
      process.env.FEATURED_BLOG_SLUG = key;
      assert.equal((await getPublishedPostsPage(2, 0, dates)).totalCount, 0);
      assert.equal(await getPostBySlug(key, dates), null);
      Object.assign(process.env, { NODE_ENV: "development" });
      assert.equal((await getPublishedPostsPage(2, 0)).totalCount, 0);
      assert.equal(await getPostBySlug(key), null);
      const first = await getPublishedPostsPage(2, 0, dates);
      assert.equal(first.totalCount, 3);
      assert.equal(first.posts[0].featured, true);
      assert.deepEqual(first.posts.map(p => p.date), ["2025-12", "2026-09-10"]);
      assert.equal((await getPostBySlug(key, dates))?.date, "2025-12");
      const second = await getPublishedPostsPage(2, 2, dates);
      assert.deepEqual(second.posts.map(p => p.date), ["2023-03-10"]);
      assert.equal(second.hasNextPage, false);
    } finally {
      Object.assign(process.env, { NODE_ENV: mode });
      if (previous === undefined) delete process.env.FEATURED_BLOG_SLUG;
      else process.env.FEATURED_BLOG_SLUG = previous;
      await sql`DELETE FROM blogs WHERE slug IN ${sql(Object.keys(dates))}`;
    }
  });
  await check("Blog publication date is set once and survives edits and republishing", async () => {
    const slug = "publication-date-" + crypto.randomUUID();
    const [draft] = await sql`INSERT INTO blogs (slug, title, content, published, created_at) VALUES (${slug}, 'Fixture', 'Fixture', false, '2020-01-01T00:00:00Z') RETURNING id, published_at`;
    try {
      assert.equal(draft.publishedAt, null);
      await sql`UPDATE blogs SET published = true WHERE id = ${draft.id}`;
      const [first] = await sql`SELECT published_at, created_at FROM blogs WHERE id = ${draft.id}`;
      assert.ok(first.publishedAt);
      assert.notEqual(first.publishedAt.toISOString(), first.createdAt.toISOString());
      await sql`UPDATE blogs SET title = 'Edited' WHERE id = ${draft.id}`;
      const [edited] = await sql`SELECT published_at FROM blogs WHERE id = ${draft.id}`;
      assert.equal(edited.publishedAt.toISOString(), first.publishedAt.toISOString());
      await sql`UPDATE blogs SET published = false WHERE id = ${draft.id}`;
      await sql`UPDATE blogs SET published = true WHERE id = ${draft.id}`;
      const [republished] = await sql`SELECT published_at FROM blogs WHERE id = ${draft.id}`;
      assert.equal(republished.publishedAt.toISOString(), first.publishedAt.toISOString());
    } finally { await sql`DELETE FROM blogs WHERE id = ${draft.id}`; }
  });
  await check("A committed content save prevents a waiting media deletion", async () => {
    const key = "uploads/saved-" + crypto.randomUUID() + ".png";
    files.set(key, "fixture");
    const entered = gate(); const unblock = gate();
    onHead = async () => { entered.release(); await unblock.waiting; };
    const saving = projects.POST(request({ slug: "saved-" + crypto.randomUUID(), title: "Fixture", featuredImage: "https://fixture.test/" + key }));
    await entered.waiting;
    const deleting = media.DELETE(request({ key }, "DELETE"));
    try { await waitForMediaLock(); } finally { unblock.release(); onHead = undefined; }
    const saved = await saving;
    assert.equal(saved.status, 201);
    const row = await saved.json();
    try { assert.equal((await deleting).status, 409); assert.ok(files.has(key)); }
    finally { await sql`DELETE FROM projects WHERE id = ${row.id}`; files.delete(key); }
  });
  await check("Media references handle legacy encodings, limits and storage failures", async () => {
    const key = "uploads/race.png";
    files.set(key, "fixture");
    const [row] = await sql`INSERT INTO projects (slug,title) VALUES (${"encoded-" + crypto.randomUUID()},'Fixture') RETURNING id`;
    try {
      for (const content of [`<img src="${SITE_ORIGIN}/api/local-media/uploads/race.png">`, '<img src="/api/local-media/uploads/race.png">', '<img src="https://fixture.test/uploads/%72ace.png">', '<img src="uploads/race.png">', '<img src="https://fixture.test/%75ploads%2Frace.png">', '<img src="https://fixture.test/uploads/race&#46;png">', '<img src="//fixture.test/uploads/race.png">']) {
        await sql`UPDATE projects SET content = ${content} WHERE id = ${row.id}`;
        assert.equal((await media.DELETE(request({ key }, "DELETE"))).status, 409);
      }
      await sql`UPDATE projects SET content = NULL WHERE id = ${row.id}`;
      for (const content of ['<img src="https://fixture.test/uploads/%72ace.png">', '<img src="https://fixture.test/uploads/race&#46;png">', '<img src="//fixture.test/uploads/race.png">']) {
        assert.equal((await projects.PUT(request({ id: row.id, content }, "PUT"))).status, 200);
      }
      files.delete(key);
      for (const content of ['<img src="https://fixture.test/uploads/race&#46;png">', '<img src="//fixture.test/uploads/race.png">']) {
        await sql`UPDATE projects SET content = NULL WHERE id = ${row.id}`;
        assert.equal((await projects.PUT(request({ id: row.id, content }, "PUT"))).status, 409);
      }
      await sql`UPDATE projects SET content = '<img src="//fixture.test/uploads/race.png">' WHERE id = ${row.id}`;
      const before = headCalls;
      assert.equal((await projects.PUT(request({ id: row.id, title: "Metadata only" }, "PUT"))).status, 200);
      assert.equal(headCalls, before, "unchanged media must not block metadata edits");
      const tooMany = Array.from({ length: 101 }, (_, index) => `https://fixture.test/uploads/${index}.png`).join(" ");
      assert.equal((await projects.PUT(request({ id: row.id, content: tooMany }, "PUT"))).status, 400);
      assert.equal(headCalls, before, "excessive references must stop before storage calls");
      assert.equal((await projects.PUT(request({ id: row.id, content: '<img src="https://external.test/uploads/missing.png">' }, "PUT"))).status, 200);
      failHead = true;
      assert.equal((await projects.PUT(request({ id: row.id, content: '<img src="https://fixture.test/uploads/new.png">' }, "PUT"))).status, 500);
    } finally { failHead = false; files.delete(key); await sql`DELETE FROM projects WHERE id = ${row.id}`; }
  });
  await check("Media deletion scans later pages in all content tables without a legacy reference cap", async () => {
    const prefix = "media-pages-" + crypto.randomUUID();
    const suffix = crypto.randomUUID().slice(-12);
    const key = "uploads/paged-" + suffix + ".png";
    const targetId = "ffffffff-ffff-4fff-bfff-" + suffix;
    files.set(key, "fixture");
    for (const table of ["projects", "blogs", "experiences"] as const) {
      try {
        const fillers = Array.from({ length: 51 }, (_, index) => ({
          id: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
          slug: `${prefix}-${index}`, title: "Fixture", content: "Fixture",
          ...(table === "experiences" ? { company: "Fixture", role: "Developer", start_date: "2023-01-01" } : {}),
        }));
        await sql`INSERT INTO ${sql(table)} ${sql(fillers)}`;
        const content = table === "projects" ? Array.from({ length: 101 }, (_, index) => `<img src="https://fixture.test/uploads/legacy-${index}.png">`).join("") + `<img src="https://fixture.test/${key}">` : "Fixture";
        const targetRow = {
          id: targetId, slug: `${prefix}-target`, title: "Fixture", content,
          ...(table === "blogs" ? { featured_image: `/${key}` } : {}),
          ...(table === "experiences" ? { company: "Fixture", role: "Developer", start_date: "2023-01-01", logo: `https://fixture.test/${key.replace(".png", "%2Epng")}` } : {}),
        };
        await sql`INSERT INTO ${sql(table)} ${sql(targetRow)}`;
        const [{ count }] = await sql`SELECT count(*)::int AS count FROM ${sql(table)} WHERE id < ${targetId}::uuid`;
        assert.ok(count > 50, "used file must be beyond the first scan page");
        assert.equal((await media.DELETE(request({ key }, "DELETE"))).status, 409, table);
        assert.ok(files.has(key));
      } finally {
        await sql`DELETE FROM ${sql(table)} WHERE slug LIKE ${prefix + "%"}`;
      }
    }
    assert.equal((await media.DELETE(request({ key }, "DELETE"))).status, 200);
    assert.equal(files.has(key), false);
  });
  await check("Shared Postgres rate limit is atomic across concurrent callers", async () => {
    const limiter = createRateLimiter({ scope: "fixture", windowMs: 60000, maxRequests: 3 });
    const results = await Promise.all(Array.from({ length: 12 }, () => limiter.checkPersistent("one")));
    assert.equal(results.filter((row) => row.allowed).length, 3);
  });
  await check("Contact draft saves no submission; concurrent confirmations save exactly one", async () => {
    const draft = await createContactDraft({ name: "Fixture Visitor", email: "fixture@example.test", message: "A synthetic contact message for validation." }, { ip: "127.0.0.11", sessionId: visitor });
    const [{ count: before }] = await sql`SELECT count(*)::int AS count FROM contact_submissions`; assert.equal(before, 0);
    const results = await Promise.all([confirmContactDraft(draft.draftId, "127.0.0.12", visitor), confirmContactDraft(draft.draftId, "127.0.0.13", visitor)]);
    assert.equal(results[0].id, results[1].id); assert.equal(notices, 1);
    const [{ count }] = await sql`SELECT count(*)::int AS count FROM contact_submissions`; assert.equal(count, 1);
    assert.ok(results.every((row) => row.saved));
    const [event] = await sql`SELECT evidence_kind FROM easter_egg_completions WHERE session_id = ${visitor} AND egg_id = 'lets_connect'`;
    assert.equal(event.evidenceKind, "server_confirmed");
  });
  await check("Failed contact notice keeps committed data and retries from durable queue", async () => {
    failNotice = true;
    const draft = await createContactDraft({ name: "Retry Visitor", email: "retry@example.test", message: "Synthetic retry validation message." }, { ip: "127.0.0.14" });
    const result = await confirmContactDraft(draft.draftId, "127.0.0.15");
    assert.equal(result.saved, true); assert.equal(result.notificationStatus, "retrying");
    failNotice = false;
    await sql`UPDATE contact_notifications SET next_attempt_at = now() WHERE submission_id = ${result.id}`;
    await drainContactNotifications();
    const [saved] = await sql`SELECT notification_status FROM contact_submissions WHERE id = ${result.id}`;
    assert.equal(saved.notificationStatus, "accepted");
  });
  await check("Signed game sessions reject browser claims, unknown visits and cross-site changes", async () => {
    const post = (body: unknown) => completion.POST(gameRequest(body));
    assert.equal(getRewardSession(gameRequest({}, `${cookie}.extra`)), null);
    assert.equal((await completion.POST(gameRequest({}, cookie, "https://other.test"))).status, 403);
    assert.equal((await post({ eggId: "pet_toss", sessionId: visitor })).status, 400);
    assert.equal((await post({ action: "visit", route: "/about", proof: pageTicket("/") })).status, 400);
    for (const eggId of ["conversationalist", "lets_connect", "explorer"]) {
      assert.equal((await post({ action: "begin", eggId })).status, 400);
    }
    for (const route of EASTER_EGG_CONFIG.requiredRoutes) {
      const response = await post({ action: "visit", route, proof: pageTicket(route) });
      assert.equal(response.status, 200);
      const saved = await response.json();
      assert.ok(saved.routes.includes(route));
      assert.equal(saved.completions.some((row: {eggId:string}) => row.eggId === "explorer"), saved.routes.length === EASTER_EGG_CONFIG.requiredRoutes.length);
    }
  });
  await check("A fresh challenge is bound to one task and session and can be spent only once", async () => {
    const other = (await completion.GET(new Request(endpoint))).headers.get("set-cookie")?.split(";")[0];
    assert.ok(other);
    for (const eggId of ["cool_shades", "rabbit_hole", "never_gonna", "power_user", "pet_trick", "pet_toss"]) {
      const begin = await completion.POST(gameRequest({ action: "begin", eggId }));
      assert.equal(begin.status, 200, eggId);
      const { token, letters } = await begin.json();
      const body = { action: "finish", eggId, token, answer: eggId === "power_user" ? "/skills" : letters };
      const post = (session = cookie) => completion.POST(gameRequest(body, session));
      assert.equal((await post(other)).status, 409);
      if (eggId === "never_gonna") assert.equal((await post()).status, 422);
      if (eggId === "pet_trick") assert.equal(new Set(letters).size, 3);
      await sql`UPDATE easter_egg_reward_challenges SET started_at = now() - interval '201 seconds' WHERE session_id=${visitor} AND egg_id=${eggId}`;
      if (body.answer) assert.equal((await completion.POST(gameRequest({ ...body, answer: eggId === "power_user" ? "/bogus" : "XXX" }))).status, 400);
      const replies = await Promise.all([post(), post()]);
      assert.deepEqual(replies.map(r => r.status).sort(), [200, 409]);
    }
  });
  await check("Reward requests need all current proofs and stay pending owner review", async () => {
    const input = { sessionId: visitor, name: "Fixture Visitor", email: "fixture@example.test", siteType: null, message: null, ip: "127.0.0.16" };
    await assert.rejects(createRewardClaim(input), /not_eligible/);
    await recordServerEgg(visitor, "conversationalist");
    await sql`UPDATE easter_egg_completions SET completed_at = now() - interval '31 days' WHERE session_id=${visitor} AND egg_id='conversationalist'`;
    await assert.rejects(createRewardClaim(input), /not_eligible/);
    await recordServerEgg(visitor, "conversationalist");
    await sql`UPDATE easter_egg_completions SET evidence_kind='legacy_unverified' WHERE session_id=${visitor} AND egg_id='explorer'`;
    await assert.rejects(createRewardClaim(input), /not_eligible/);
    const progress = await completion.POST(gameRequest({ action:"visit", route:"/", proof:pageTicket("/") }));
    assert.equal((await progress.json()).completions.length, EGG_IDS.length);
    const [full] = await sql`SELECT * FROM easter_egg_full_completers WHERE session_id=${visitor}`;
    assert.equal(Number(full.eggsCompleted), EGG_IDS.length);
    assert.equal((await claim.POST(gameRequest(input))).status, 400);
    const send = () => claim.POST(gameRequest({ name: input.name, email: input.email }));
    const replies = await Promise.all([send(), send()]);
    assert.deepEqual(replies.map(r => r.status).sort(), [200, 201]);
    const claims = await Promise.all(replies.map(r => r.json()));
    assert.equal(claims[0].claimId, claims[1].claimId);
    assert.equal(claims[0].status, "pending");
    assert.equal(claims[0].approvalRequired, true);
    const saved = await completion.GET(new Request(endpoint, { headers: { cookie } }));
    assert.ok((await saved.json()).claimedAt);
  });
  await check("Experience dates reject invalid calendar days and partial date conflicts", async () => {
    const body = { slug: "fixture-role-" + crypto.randomUUID(), company: "Fixture", role: "Developer", startDate: "2022-01-01", endDate: "2025-01-01" };
    assert.equal((await experiences.POST(request({ ...body, startDate: "2026-02-31" }))).status, 400);
    assert.equal((await experiences.POST(request({ ...body, startDate: "2026-01-01" }))).status, 400);
    const created = await experiences.POST(request(body)); assert.equal(created.status, 201);
    const row = await created.json();
    assert.equal((await experiences.PUT(request({ id: row.id, startDate: "2027-01-01" }, "PUT"))).status, 400);
    const [saved] = await sql`SELECT start_date::text AS date FROM experiences WHERE id = ${row.id}`;
    assert.equal(saved.date, "2022-01-01");
  });
  let projectId = "";
  const slug = "fixture-" + crypto.randomUUID();
  await check("Invalid categories roll back creation; partial updates preserve HTML", async () => {
    const rejected = await projects.POST(request({ slug, title: "Fixture", categoryIds: [crypto.randomUUID()] })); assert.equal(rejected.status, 400);
    const [missing] = await sql`SELECT id FROM projects WHERE slug = ${slug}`; assert.equal(missing, undefined);
    const created = await projects.POST(request({ slug, title: "Fixture", content: "<p><strong>Keep HTML</strong></p>", videos: ["https://fixture.test/video.mp4"] })); assert.equal(created.status, 201);
    projectId = (await created.json()).id;
    const updated = await projects.PUT(request({ id: projectId, title: "Changed" }, "PUT")); assert.equal(updated.status, 200);
    const [saved] = await sql`SELECT content FROM projects WHERE id = ${projectId}`; assert.equal(saved.content, "<p><strong>Keep HTML</strong></p>");
    const publicProject = await getProjectBySlug(slug);
    assert.deepEqual(publicProject?.project.videos, [{ node: { filePath: "https://fixture.test/video.mp4" } }]);
    assert.equal(typeof publicProject?.modified, "string");
    assert.ok((await getAllExperiences()).every((row) => typeof row.startDate === "string" && (row.endDate === undefined || typeof row.endDate === "string")));
    assert.equal((await projects.PUT(request({ id: crypto.randomUUID(), title: "Missing" }, "PUT"))).status, 404);
  });
  await check("Project images use a real fallback and explicit selected OpenGraph metadata", async () => {
    await access("public" + SITE_CONFIG.ogImage.url);
    const fallback = await getProjectBySlug(slug);
    assert.equal(fallback?.featuredImage?.node.mediaItemUrl, SITE_CONFIG.ogImage.url);
    const metadata = await projectMetadata({ params: Promise.resolve({ slug }) });
    const images = metadata.openGraph?.images;
    assert.ok(Array.isArray(images));
    assert.deepEqual(images, [{ url: new URL(SITE_CONFIG.ogImage.url, SITE_ORIGIN).toString(), alt: "Changed" }]);
    const uploaded = "https://fixture.test/featured/project.png";
    await sql`UPDATE projects SET featured_image = ${uploaded} WHERE id = ${projectId}`;
    try {
      const selected = await projectMetadata({ params: Promise.resolve({ slug }) });
      assert.deepEqual(selected.openGraph?.images, [{ url: uploaded, alt: "Changed" }]);
      assert.equal((await getProjectBySlug(slug))?.featuredImage?.node.mediaItemUrl, uploaded);
    } finally { await sql`UPDATE projects SET featured_image = NULL WHERE id = ${projectId}`; }
  });
  await check("RAG cache cannot preserve hidden or stale project content", async () => {
    const vector = "[" + Array(1536).fill(0.1).join(",") + "]";
    await sql`INSERT INTO knowledge_base (content, embedding, type, source, title, metadata) SELECT 'Old public fixture', ${vector}::vector, 'project', ${"db:project:" + slug}, 'Fixture', jsonb_build_object('embeddingModel', ${AI_CONFIG.models.embedding}::text, 'sourceVersion', to_char(updated_at AT TIME ZONE 'UTC','YYYYMMDDHH24MISS.US')) FROM projects WHERE id = ${projectId}`;
    const calls = embeddingCalls;
    const current = await retrieveContext("fixture", "project", slug);
    assert.equal(current.strategy, "scoped-current-source");
    await sql`UPDATE projects SET live_url = 'https://fixture.test/', github_url = 'https://example.org/private' WHERE id = ${projectId}`;
    assert.deepEqual((await retrieveContext("links", "project", slug)).followUps, ["Where can I find the live link for Changed?"]);
    assert.match(current.context, /Keep HTML/);
    assert.equal(embeddingCalls, calls);
    await sql`UPDATE projects SET show = false WHERE id = ${projectId}`;
    const hidden = await retrieveContext("fixture", "project", slug);
    assert.equal(hidden.context, "");
    assert.deepEqual(hidden.followUps, []);
    await sql`UPDATE projects SET show = true, content = '<p>Current source changed</p>' WHERE id = ${projectId}`;
    const fresh = await retrieveContext("fixture", "project", slug);
    assert.equal(fresh.strategy, "scoped-current-source"); assert.ok(fresh.context.includes("Current source changed")); assert.ok(!fresh.context.includes("Old public fixture"));
  });
  await check("Search rejects an old bio or a different embedding model", async () => {
    const { BIO_VERSION } = await import("../lib/rag/bio");
    const { queryKnowledgeBase } = await import("../lib/rag/queries");
    const values = Array(1536).fill(0.1);
    const find = () => queryKnowledgeBase(values, { filterType: "personal", maxResults: 5, threshold: 0.45 });
    await sql`INSERT INTO knowledge_base (content, embedding, type, source, title, metadata)
      VALUES ('Synthetic bio', ${`[${values.join(",")}]`}::vector, 'personal', 'bio:intro', 'Bio',
        ${sql.json({ embeddingModel: AI_CONFIG.models.embedding, sourceVersion: BIO_VERSION })})`;
    assert.equal((await find()).length, 1);
    await sql`UPDATE knowledge_base SET metadata = metadata || '{"sourceVersion":"old"}'::jsonb WHERE type = 'personal'`;
    assert.equal((await find()).length, 0);
    await sql`UPDATE knowledge_base SET metadata = ${sql.json({ embeddingModel: "fixture/old", sourceVersion: BIO_VERSION })} WHERE type = 'personal'`;
    assert.equal((await find()).length, 0);
  });
  const upload = (body = samplePdf()) => {
    const form = new FormData(); form.set("file", new File([body], "fixture.pdf", { type: "application/pdf" }));
    return new Request("http://localhost:3000/api/admin/resume", { method: "POST", body: form });
  };
  await check("Resume chat only searches current public roles, including with a legacy PDF index", async () => {
    const values = Array(1536).fill(0.1);
    const vector = `[${values.join(",")}]`;
    const [role] = await sql`INSERT INTO experiences (slug,title,company,role,start_date,content)
      VALUES ('public-role','Public Role','Fixture','Designer','2023-01-01','<p>Public role example</p>') RETURNING id`;
    const health = await import("../app/api/admin/health/route");
    const before = (await (await health.GET()).json()).knowledge;
    const [state] = await sql`UPDATE resume_state SET active_key = 'resume/old.pdf', active_version = gen_random_uuid() WHERE singleton RETURNING active_version`;
    await sql`INSERT INTO knowledge_base (content, embedding, type, source, title, metadata)
      VALUES ('Private PDF example', ${vector}::vector, 'resume', 'file:resume:old', 'Document',
        ${sql.json({ embeddingModel: AI_CONFIG.models.embedding, resumeVersion: state.activeVersion })})`;
    assert.deepEqual((await (await health.GET()).json()).knowledge, before);
    const calls = embeddingCalls;
    const scoped = await retrieveContext("public career", "resume");
    assert.equal(embeddingCalls, calls);
    assert.equal(scoped.strategy, "public-role-history");
    assert.match(scoped.context, /Public role example/);
    assert.ok(scoped.followUps?.includes("What is your role at Fixture?"));
    assert.doesNotMatch(scoped.context, /Private PDF example|Current source changed/);
    assert.doesNotMatch((await retrieveContext("public career")).context, /Private PDF example/);
    await sql`UPDATE experiences SET role = 'New title', content = '' WHERE id = ${role.id}`;
    const latest = await retrieveContext("public career", "resume");
    assert.match(latest.context, /New title/);
    assert.doesNotMatch(latest.context, /Public role example|Private PDF example|Current source changed/);
    await sql`UPDATE resume_state SET active_key = NULL, active_version = NULL WHERE singleton`;
  });
  await check("Resume uploads stay out of AI and keep the previous file on storage failure", async () => {
    const calls = embeddingCalls;
    assert.equal((await resume.POST(upload("%PDF-broken"))).status, 400);
    await sql`UPDATE resume_state SET initialized = false WHERE singleton`;
    files.set("resume/old.pdf", "legacy");
    const legacy = await (await resume.GET()).json();
    assert.equal(legacy.hasResume, true);
    assert.ok(legacy.publicRoleCount > 0);
    const [legacyState] = await sql`SELECT initialized FROM resume_state WHERE singleton`;
    assert.equal(legacyState.initialized, false);
    const first = await resume.POST(upload()); assert.equal(first.status, 200);
    const firstBody = await first.json(); const oldKey = firstBody.key;
    failUpload = true; assert.equal((await resume.POST(upload())).status, 500); failUpload = false;
    const [unchanged] = await sql`SELECT active_key FROM resume_state WHERE singleton = true`; assert.equal(unchanged.activeKey, oldKey); assert.ok(files.has(oldKey));
    failDelete = true; const next = await resume.POST(upload()); assert.equal(next.status, 202);
    const nextBody = await next.json(); assert.equal(nextBody.cleanupPending, true); assert.ok(files.has(nextBody.key)); assert.ok(files.has(oldKey));
    failDelete = false; await sql`UPDATE resume_cleanup SET retry_after = now()`; await drainResumeCleanup();
    assert.equal(files.has(oldKey), false); assert.ok(files.has(nextBody.key));
    const concurrent = await Promise.all([resume.POST(upload()), resume.POST(upload())]); assert.ok(concurrent.every((row) => row.ok));
    const [active] = await sql`SELECT active_key, active_version FROM resume_state WHERE singleton = true`; assert.ok(files.has(active.activeKey));
    assert.ok(active.activeVersion);
    assert.equal(embeddingCalls, calls);
    assert.equal((await sql`SELECT id FROM knowledge_base WHERE type = 'resume' OR content LIKE '%Synthetic developer%'`).length, 0);
    assert.equal((await resume.DELETE()).status, 200); assert.equal(files.size, 0);
  });
  await check("Retention removes old contacts without removing current contacts", async () => {
    await sql`INSERT INTO contact_submissions (name,email,message,created_at) VALUES ('Expired fixture','old@example.test','Synthetic expired contact',now()-interval '13 months')`;
    const previousSecret = process.env.CRON_SECRET;
    process.env.CRON_SECRET = "fixture-only-long-cron-secret-for-retention-check";
    try {
      const [{ count: before }] = await sql`SELECT count(*)::int AS count FROM contact_submissions`;
      assert.equal((await maintenance.GET(new Request("http://localhost:3000/api/maintenance"))).status, 401);
      assert.equal((await maintenance.GET(new Request("http://localhost:3000/api/maintenance", { headers: { authorization: "Bearer invalid" } }))).status, 401);
      const [{ count: preserved }] = await sql`SELECT count(*)::int AS count FROM contact_submissions`;
      assert.equal(preserved, before);
      const response = await maintenance.GET(new Request("http://localhost:3000/api/maintenance", { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } }));
      assert.equal(response.status, 200);
      assert.equal((await response.json()).deleted.contacts, 1);
      const [{ count }] = await sql`SELECT count(*)::int AS count FROM contact_submissions`; assert.equal(count, 2);
    } finally {
      if (previousSecret === undefined) delete process.env.CRON_SECRET;
      else process.env.CRON_SECRET = previousSecret;
    }
  });
  await check("Five drafts have separate confirmations and retries keep one notice", async () => {
    const ip = "127.0.0.94";
    const input = { name: "Fixture Visitor", email: "draft@example.test", message: "Synthetic draft message" };
    for (let i = 0; i < 5; i++) {
      const draft = await createContactDraft(input, { ip });
      const saved = await confirmContactDraft(draft.draftId, ip);
      assert.equal((await confirmContactDraft(draft.draftId, ip)).id, saved.id);
      const [row] = await sql`SELECT count(*)::int AS n FROM contact_notifications WHERE submission_id = ${saved.id}`;
      assert.equal(row.n, 1);
    }
    await assert.rejects(createContactDraft(input, { ip }), /rate_limited/);
  });
  await check("Health reports missing sources and excludes contact data", async () => {
    const health = await import("../app/api/admin/health/route");
    const result = await health.GET();
    assert.match(result.headers.get("Cache-Control") || "", /private, no-store/);
    const data = await result.json();
    assert.ok(data.knowledge.missingSourceCount > 0);
    assert.equal(data.knowledge.status, "degraded");
    assert.ok(data.knowledge.modelMismatchChunks >= 1);
    assert.ok(!JSON.stringify(data).includes("@example.test"));
    assert.ok(!("overview" in data));
    const overview = await import("../app/api/admin/overview/route");
    const contacts = await overview.GET();
    assert.match(contacts.headers.get("Cache-Control") || "", /private, no-store/);
    assert.equal((await contacts.json()).recentContacts.length, 5);
    const { getChatProfileFacts } = await import("../lib/content-service");
    assert.ok((await getChatProfileFacts()).skills.includes("HTML5"));
  });
  await check("Request records keep distinct IDs when all display fields match", async () => {
    const [session] = await sql`INSERT INTO chat_sessions (session_id) VALUES (${visitor}) RETURNING id`;
    try {
      await sql`INSERT INTO chat_metrics (chat_session_id, model, provider, outcome, created_at) SELECT ${session.id}, 'fixture-model', 'fixture-provider', 'success', '2026-01-01T00:00:00Z'::timestamptz FROM generate_series(1,2)`;
      const response = await chatDetails.GET(new Request("http://localhost:3000/api/admin/chats/" + session.id), { params: Promise.resolve({ id: session.id }) });
      assert.equal(response.status, 200);
      const body = await response.json();
      assert.equal(body.metrics.length, 2);
      assert.ok(body.metrics.every((metric: { id?: string }) => typeof metric.id === "string"));
      assert.notEqual(body.metrics[0].id, body.metrics[1].id);
      assert.equal(body.metrics[0].createdAt, body.metrics[1].createdAt);
    } finally {
      await sql`DELETE FROM chat_metrics WHERE chat_session_id = ${session.id}`;
      await sql`DELETE FROM chat_sessions WHERE id = ${session.id}`;
    }
  });
  console.log(passed, "real database checks passed; AI, email, and object storage were fake.");
} finally { await sql.end(); }
