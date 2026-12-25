// Disposable local Postgres only. Replays the narrow chat recovery SQL.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import postgres from "postgres";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { MockLanguageModelV3 } from "ai/test";
import { simulateReadableStream } from "ai";

const target = process.env.DATABASE_URL;
if (!target) throw new Error("Set DATABASE_URL to local portfolio_audit on port 15439 or 15441");
const targetUrl = new URL(target);
if (
  !["postgres:", "postgresql:"].includes(targetUrl.protocol) ||
  targetUrl.hostname !== "127.0.0.1" ||
  !["15439", "15441"].includes(targetUrl.port) ||
  targetUrl.pathname !== "/portfolio_audit"
) {
  throw new Error("Use only local portfolio_audit database on port 15439 or 15441");
}

const admin = postgres(target, { ssl: false, max: 1 });
let fixture: postgres.Sql | undefined;
let appDb: postgres.Sql | undefined;
let databaseName: string | undefined;
try {
  databaseName = `portfolio_chat_recovery_${randomBytes(12).toString("hex")}`;
  await admin.unsafe(`CREATE DATABASE ${databaseName}`);
  const databaseUrl = new URL(target);
  databaseUrl.pathname = `/${databaseName}`;
  fixture = postgres(databaseUrl.toString(), { ssl: false, max: 1 });

  for (const file of ["001_initial.sql", "003_seed_skills.sql", "006_chat_sessions.sql", "007_easter_eggs.sql", "008_chat_abuse_log.sql"]) {
    await fixture.unsafe(await readFile(join(import.meta.dir, "..", "migrations", file), "utf8"));
  }
  await fixture`INSERT INTO easter_egg_completions (session_id, egg_id, ip_address)
    VALUES ('legacy-session', 'conversationalist', 'synthetic-old-ip')`;
  const [session] = await fixture`
    INSERT INTO public.chat_sessions (session_id, conversation_id)
    VALUES ('recovery-check-session', 'recovery-check-conversation')
    RETURNING id
  `;
  const [metric] = await fixture`
    INSERT INTO public.chat_metrics (chat_session_id, session_id, model, provider)
    VALUES (${session.id}, 'recovery-check-session', 'fixture-model', 'fixture-provider')
    RETURNING id
  `;
  await fixture`INSERT INTO public.chat_messages (chat_session_id, role, content)
    VALUES (${session.id}, 'user', 'Keep this existing message')`;

  const sql = await readFile(join(import.meta.dir, "chat-recovery.sql"), "utf8");
  await fixture.unsafe(sql);
  await fixture.unsafe(sql);
  const auditSql = await readFile(join(import.meta.dir, "chat-audit-repair.sql"), "utf8");
  await fixture.unsafe(auditSql);
  await fixture.unsafe(auditSql);
  await fixture.unsafe(await readFile(join(import.meta.dir, "..", "migrations", "014_chat_turns.sql"), "utf8"));
  await fixture.unsafe(await readFile(join(import.meta.dir, "..", "migrations", "015_blog_published_at.sql"), "utf8"));
  const [legacyEgg] = await fixture`SELECT evidence_kind, ip_address FROM easter_egg_completions WHERE session_id = 'legacy-session'`;
  assert.equal(legacyEgg.evidence_kind, "legacy_unverified");
  assert.equal(legacyEgg.ip_address, "synthetic-old-ip");
  await fixture`INSERT INTO easter_egg_completions (session_id, egg_id, evidence_kind)
    VALUES ('new-server-session', 'conversationalist', 'server_confirmed')`;
  await fixture`INSERT INTO chat_abuse_log (ip_hash, reason) VALUES ('synthetic-hash', 'retrieval_error')`;
  const [resume] = await fixture`SELECT active_key, active_version, initialized FROM resume_state WHERE singleton = true`;
  assert.equal(resume.active_key, null);
  assert.equal(resume.active_version, null);
  assert.equal(resume.initialized, false);
  const [claimColumn] = await fixture`SELECT column_default FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'easter_egg_reward_claims' AND column_name = 'approval_required'`;
  assert.equal(claimColumn.column_default, "true");
  const { mock } = await import("bun:test");
  // Match lib/db.ts while keeping the migration checks on raw column names.
  appDb = postgres(databaseUrl.toString(), { ssl: false, max: 1, transform: postgres.toCamel });
  mock.module("@/lib/db", () => ({ default: appDb }));
  const { queryKnowledgeBase } = await import("../lib/rag/queries");
  const { AI_CONFIG, PERSONAL_INFO } = await import("../lib/constants");
  const embedding = `[${Array(1536).fill(0.1).join(",")}]`;
  await fixture`INSERT INTO projects (slug, title, content, show, github_url, live_url)
    VALUES ('public-fixture', 'Current public project', 'Synthetic source', true, 'https://github.com/demo/public-fixture', 'https://demo.example/project'),
      ('private-fixture', 'Private project', 'Private source', false, null, null)`;
  await fixture`INSERT INTO knowledge_base (content, type, source, title, metadata, embedding)
    SELECT content, 'project', 'db:project:' || slug, title,
      jsonb_build_object('embeddingModel', ${AI_CONFIG.models.embedding}::text,
        'sourceVersion', to_char(updated_at AT TIME ZONE 'UTC', 'YYYYMMDDHH24MISS.US')),
      ${embedding}::vector FROM projects`;
  const matches = await queryKnowledgeBase(Array(1536).fill(0.1), { maxResults: 5, threshold: 0.45 });
  assert.equal(matches.length, 1, "Real retrieval must run and exclude private sources");
  assert.equal(matches[0].title, "Current public project");
  await fixture`INSERT INTO blogs (slug, title, excerpt, content, published)
    VALUES ('public-blog', 'Specific public tutorial', 'Current summary', 'Current tutorial body', true),
      ('private-blog', 'Private blog', 'Private blog summary', 'Private blog body', false)`;
  mock.module("server-only", () => ({}));
  let embeddingFails = false;
  let embeddings = 0;
  const model = new MockLanguageModelV3({
    doStream: async () => ({ stream: simulateReadableStream({
      chunks: [
        { type: "text-start", id: "fixture-text" },
        { type: "text-delta", id: "fixture-text", delta: "A streamed fixture reply." },
        { type: "text-end", id: "fixture-text" },
        { type: "finish", finishReason: { unified: "stop", raw: "stop" },
          usage: { inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 },
            outputTokens: { total: 5, text: 5, reasoning: 0 } } },
      ], initialDelayInMs: 0, chunkDelayInMs: 0,
    }) }),
  });
  mock.module("@/lib/ai-service", () => ({
    getChatModel: () => model,
    createEmbedding: async (query: string) => {
      embeddings++;
      if (embeddingFails) throw new Error("OpenRouter request failed (503)");
      return Array(1536).fill(query.includes("tutorial blog post") ? -0.1 : 0.1);
    },
  }));
  process.env.AI_API_KEY = "synthetic-mock-only";
  const { retrieveContext } = await import("../lib/rag");
  const { clearRetrievalCache } = await import("../lib/rag/cache");
  await fixture`UPDATE blogs SET excerpt = 'I wrote this guide to help teams plan their next release.' WHERE slug = 'public-blog'`;
  const scopedBlog = await retrieveContext("Read it", "blog", "public-blog");
  assert.deepEqual(scopedBlog.followUps, ["What is Specific public tutorial about?"]);
  assert.deepEqual(scopedBlog.directAnswers, [{
    question: "What is Specific public tutorial about?",
    answer: "Here’s the short version from my post:\n\n> I wrote this guide to help teams plan their next release.",
  }]);
  await fixture`UPDATE blogs SET excerpt = '<p>Unsafe <b>markup</b> ends.</p>' WHERE slug = 'public-blog'`;
  const markedBlog = await retrieveContext("Read it", "blog", "public-blog");
  assert.deepEqual(markedBlog.followUps, ["What is Specific public tutorial about?"]);
  assert.deepEqual(markedBlog.directAnswers, []);
  await fixture`UPDATE blogs SET excerpt = ${"This excerpt is deliberately incomplete".repeat(9)} WHERE slug = 'public-blog'`;
  assert.deepEqual((await retrieveContext("Read it", "blog", "public-blog")).directAnswers, []);
  await fixture`UPDATE blogs SET excerpt = 'I wrote this guide to help teams plan their next release.' WHERE slug = 'public-blog'`;
  embeddingFails = true;
  clearRetrievalCache();
  const fallback = await retrieveContext("public fixture project", "project", "public-fixture");
  assert.equal(fallback.strategy, "scoped-current-source");
  assert.ok(fallback.context.includes("Current public project"));
  assert.deepEqual(fallback.followUps, [
    "Where can I find Current public project on GitHub?",
    "Where can I find the live link for Current public project?",
  ]);
  await fixture`UPDATE projects SET github_url = 'https://github.com/demo/public-fixture?tab=readme', live_url = 'http://demo.example/project' WHERE slug = 'public-fixture'`;
  assert.deepEqual((await retrieveContext("public fixture project", "project", "public-fixture")).followUps, []);
  await fixture`UPDATE projects SET github_url = 'https://user@github.com/demo/public-fixture', live_url = 'https://demo.example/project#top' WHERE slug = 'public-fixture'`;
  assert.deepEqual((await retrieveContext("public fixture project", "project", "public-fixture")).followUps, []);
  await fixture`UPDATE projects SET github_url = 'https://github.com/demo/public-fixture', live_url = 'https://demo.example/project' WHERE slug = 'public-fixture'`;
  const privateFallback = await retrieveContext("private fixture", "project", "private-fixture");
  assert.equal(privateFallback.context, "");
  const publicFallback = await retrieveContext("public fixture");
  assert.equal(publicFallback.strategy, "current-public-fallback");
  assert.equal(typeof publicFallback.embeddingMs, "number");
  assert.equal(fallback.embeddingMs, undefined);
  const beforeOverview = embeddings;
  assert.equal((await retrieveContext("Hello!")).strategy, "profile-only");
  assert.equal((await retrieveContext(`Are you actually ${PERSONAL_INFO.name} or an AI?`)).strategy, "identity");
  const overview = await retrieveContext("Tell me about your work");
  assert.equal(overview.strategy, "public-overview");
  assert.match(overview.context, /Current public project/);
  assert.doesNotMatch(overview.context, /Private source|Private blog/);
  assert.equal((await retrieveContext("Which tools have you used for UI development?")).strategy, "public-overview");
  const single = await retrieveContext("Tell me about your current public project");
  assert.equal(single.strategy, "public-project");
  assert.match(single.context, /Synthetic source/);
  assert.doesNotMatch(single.context, /Private source/);
  assert.equal(embeddings, beforeOverview);
  const intro = "I built Recipes as a Nuxt app for finding meals and cocktails.";
  const purpose = "What was the purpose of your Nuxt recipe project?";
  await fixture`INSERT INTO projects (slug, title, content, show)
    VALUES ('recipes', 'Nuxt Recipes', ${"<p>" + intro + " Another sentence.</p>"}, true)`;
  assert.equal((await retrieveContext(purpose)).projectIntro, intro + " [View the project](/projects/recipes)");
  assert.equal((await retrieveContext("How does your Nuxt recipe project work?")).projectIntro, undefined);
  await fixture`UPDATE projects SET content = '<p>I built <a href="/bad">Recipes</a> for finding meals.</p>' WHERE slug='recipes'`;
  assert.equal((await retrieveContext(purpose)).projectIntro, undefined);
  await fixture`DELETE FROM projects WHERE slug='recipes'`;
  await fixture`INSERT INTO projects (slug, title, content, show) VALUES ('second-project', 'Another current public project', 'Other', true)`;
  await retrieveContext("Tell me about your current public project");
  await retrieveContext("Tell me about your private project");
  await retrieveContext("Tell me about your synthetic source project");
  await retrieveContext("Compare your current public project with your other work");
  await retrieveContext("Tell me about your work\nWhich database did you use?");
  await retrieveContext("Which tools have you used for UI development at Example?");
  const fullArticle = "A short section. ".repeat(590) + "A last line beyond the preview.";
  await fixture`UPDATE blogs SET content = ${fullArticle} WHERE slug = 'public-blog'`;
  const article = await retrieveContext("How does this end?", "blog", "public-blog");
  assert.equal(article.strategy, "scoped-current-source");
  assert.match(article.context, /A last line beyond the preview/);
  assert.equal((await retrieveContext("Read it", "blog", "private-blog")).context, "");
  assert.equal(embeddings, beforeOverview + 6);
  await fixture`INSERT INTO blogs (slug, title, content, published)
    VALUES ('long-blog', 'Long tutorial', repeat('Long article. ', 1000), true)`;
  const long = await retrieveContext("Read this", "blog", "long-blog");
  assert.equal(embeddings, beforeOverview + 7);
  assert.ok(long.error && long.context.includes("Long article") && long.context.length < 2400);
  assert.ok(!publicFallback.context.includes("Private source"));
  assert.ok(publicFallback.context.includes("Specific public tutorial"));
  assert.ok(!publicFallback.context.includes("Private blog"));
  const aborted = AbortSignal.abort();
  assert.equal((await retrieveContext("cancelled", null, null, { signal: aborted })).context, "");
  embeddingFails = false;
  clearRetrievalCache();
  await fixture`INSERT INTO knowledge_base (content, type, source, title, metadata, embedding)
    SELECT 'Preview only', 'blog', 'db:blog:' || slug, title,
      jsonb_build_object('embeddingModel', ${AI_CONFIG.models.embedding}::text,
        'sourceVersion', to_char(updated_at AT TIME ZONE 'UTC', 'YYYYMMDDHH24MISS.US')),
      ${"[" + Array(1536).fill(-0.1).join(",") + "]"}::vector FROM blogs WHERE slug = 'public-blog'`;
  const hit = await retrieveContext("How does your tutorial blog post end?");
  assert.equal(hit.strategy, "public-blog");
  assert.match(hit.context, /A last line beyond the preview/);
  await fixture`UPDATE blogs SET published = false WHERE slug = 'public-blog'`;
  assert.doesNotMatch((await retrieveContext("How does your tutorial blog post end?")).context, /A last line|Preview only/);
  await fixture`DELETE FROM knowledge_base WHERE type = 'blog'`;
  clearRetrievalCache();
  const question = "What skills are on your portfolio?";
  let moderationAvailable = true;
  let duringModeration: (() => Promise<void>) | undefined;
  mock.module("@/lib/content-moderation", () => ({ moderateContent: async () => {
    await duringModeration?.();
    return { flagged: false, categories: [], available: moderationAvailable };
  } }));
  const { POST } = await import("../app/api/chat/route");
  const savedInfo = console.info;
  const timings: unknown[][] = [];
  console.info = (...args: unknown[]) => { timings.push(args); };
  const { newRewardSession } = await import("../lib/reward-service");
  const game = newRewardSession();
  const visitorId = "fixture-stream-visitor";
  const conversationId = crypto.randomUUID();
  const request = (id = "turn-fixture-001", text = "public fixture project", regenerate = false, context?: string, suggestionClicks?: number, requestSession = visitorId, requestConversation = conversationId) => new Request("http://localhost:3000/api/chat", {
    method: "POST", headers: { "content-type": "application/json", cookie: game.cookie.split(";")[0] },
    body: JSON.stringify({ sessionId: requestSession, conversationId: requestConversation, regenerate, context, suggestionClicks,
      messages: [{ id, role: "user", parts: [{ type: "text", text }] }] }),
  });
  try {
    const response = await POST(request());
    assert.equal(response.status, 200);
    const stream = await response.text();
    assert.ok(stream.includes('"type":"text-delta"'));
    assert.ok(stream.includes("A streamed fixture reply."));
    assert.ok(stream.includes('"messageMetadata":{"aiGenerated":true,"suggestions":['));
    assert.ok(!stream.includes("<!-- SUGGESTIONS:"));
    assert.equal(timings[0]?.[0], "chat_timing");
    const timing = timings[0]?.[1] as Record<string, unknown>;
    for (const phase of ["firstTextMs", "generationToFirstTextMs", "embeddingMs", "saveBeginWaitMs", "saveLockWaitMs", "saveSessionMs", "saveUserWriteMs", "saveHistoryReadMs"]) {
      assert.equal(typeof timing[phase], "number");
      assert.ok(Number(timing[phase]) >= 0);
    }
    const [reward] = await fixture`SELECT evidence_kind FROM easter_egg_completions WHERE session_id = ${game.id}`;
    assert.equal(reward.evidence_kind, "server_confirmed");
    const [savedReply] = await fixture`SELECT content FROM chat_messages WHERE role = 'assistant' AND content = 'A streamed fixture reply.'`;
    assert.ok(savedReply);
    const [savedCount] = await fixture`SELECT message_count FROM chat_sessions WHERE session_id = ${visitorId} AND conversation_id = ${conversationId}`;
    assert.equal(savedCount.message_count, 2, "The user and assistant records must each update the count once");
    const savedDb = fixture;
    const retry = async (regenerate = false) => {
      const result = await POST(request(undefined, undefined, regenerate));
      assert.equal(result.status, 200);
      assert.ok((await result.text()).includes("A streamed fixture reply."));
      const [counts] = await savedDb`SELECT s.message_count, count(m.id)::int AS total, s.active_request
        FROM chat_sessions s JOIN chat_messages m ON m.chat_session_id = s.id
        WHERE s.session_id = ${visitorId} GROUP BY s.id`;
      assert.equal(counts.message_count, 2);
      assert.equal(counts.total, 2);
      assert.equal(counts.active_request, null);
    };
    await retry();
    assert.equal((await POST(request("turn-fixture-001", "different text"))).status, 409);
    await fixture`UPDATE chat_sessions SET active_request = gen_random_uuid(), request_started_at = now() WHERE session_id = ${visitorId}`;
    assert.equal((await POST(request("turn-fixture-002"))).status, 409);
    assert.equal((await POST(request())).status, 409);
    assert.equal((await POST(request("turn-fixture-001", "different text", true))).status, 409);
    assert.equal((await POST(request("turn-fixture-002", "public fixture project", true))).status, 409);
    await retry(true);
    // The old response can also release the lock while its retry is being checked.
    await fixture`UPDATE chat_sessions SET active_request = gen_random_uuid(), request_started_at = now() WHERE session_id = ${visitorId}`;
    duringModeration = async () => {
      await savedDb`UPDATE chat_sessions SET active_request = NULL, request_started_at = NULL WHERE session_id = ${visitorId}`;
    };
    await retry(true);
    duringModeration = undefined;
    await fixture`TRUNCATE chat_rate_limits`;
    // Simulate the server going away after it saved the question, before it saved a reply.
    await fixture`DELETE FROM chat_messages WHERE turn_id = 'turn-fixture-001' AND role = 'assistant'`;
    await fixture`UPDATE chat_sessions SET active_request = gen_random_uuid(), request_started_at = now() - interval '1 minute', message_count = 1 WHERE session_id = ${visitorId}`;
    await retry();
    const concurrent = await Promise.all([
      POST(request("turn-fixture-003", "What public blogs did you write?")),
      POST(request("turn-fixture-004", "Which project used React?")),
    ]);
    assert.deepEqual(concurrent.map((response) => response.status).sort(), [200, 409]);
    await Promise.all(concurrent.map((response) => response.text()));
    const [after] = await fixture`SELECT message_count FROM chat_sessions WHERE session_id = ${visitorId}`;
    assert.equal(after.message_count, 4);
    assert.equal(model.doStreamCalls.at(-1)?.prompt.filter((item) => item.role === "user").length, 2);
    const latest = concurrent[0].status === 200
      ? request("turn-fixture-003", "What public blogs did you write?", true)
      : request("turn-fixture-004", "Which project used React?", true);
    duringModeration = async () => {
      await savedDb`UPDATE chat_messages SET content = 'Different prior answer' WHERE turn_id = 'turn-fixture-001' AND role = 'assistant'`;
      await savedDb`UPDATE chat_sessions SET active_request = NULL WHERE session_id = ${visitorId}`;
    };
    assert.equal((await POST(latest)).status, 409, "A retry must not use changed history");
    duringModeration = undefined;
    const beforeFacts = embeddings;
    const calls = model.doStreamCalls.length;
    await fixture`DELETE FROM easter_egg_completions WHERE session_id = ${game.id}`;
    const answer = await (await POST(request("turn-facts", question))).text();
    assert.match(answer, /HTML5/);
    assert.match(answer, /"publicFact":true,"suggestions":\[/);
    assert.doesNotMatch(answer, /aiGenerated/);
    assert.equal(embeddings, beforeFacts);
    assert.equal(model.doStreamCalls.length, calls);
    assert.equal((timings.at(-1)?.[1] as { generationToFirstTextMs: unknown } | undefined)?.generationToFirstTextMs, null);
    assert.equal((await fixture`SELECT 1 FROM easter_egg_completions WHERE session_id = ${game.id}`).length, 0);
    assert.equal((await fixture`SELECT 1 FROM chat_metrics WHERE provider = 'local' AND model = 'portfolio-facts' AND total_tokens = 0`).length, 1);
    const [factTurn] = await fixture`SELECT content FROM chat_messages WHERE turn_id = 'turn-facts' AND role = 'assistant'`;
    assert.match(factTurn.content, /HTML5/);
    const retryAnswer = await (await POST(request("turn-facts", question, true))).text();
    assert.match(retryAnswer, /"aiGenerated":true/);
    assert.equal(model.doStreamCalls.length, calls + 1);
    assert.equal((await fixture`SELECT 1 FROM chat_messages WHERE turn_id = 'turn-facts'`).length, 2);
    // The recovery checks above already used most of the fixture IP's request window.
    await fixture`TRUNCATE chat_rate_limits`;
    const linkSession = "fixture-project-link-visitor";
    const linkConversation = crypto.randomUUID();
    const beforeProjectLink = model.doStreamCalls.length;
    const githubAnswer = await (await POST(request("turn-project-github", "Where can I find Current public project on GitHub?", false, "project:public-fixture", undefined, linkSession, linkConversation))).text();
    assert.match(githubAnswer, /https:\/\/github\.com\/demo\/public-fixture/);
    assert.match(githubAnswer, /"publicFact":true/);
    assert.equal(model.doStreamCalls.length, beforeProjectLink);
    const liveAnswer = await (await POST(request("turn-project-live", "Where can I find the live link for Current public project?", false, "project:public-fixture", undefined, linkSession, linkConversation))).text();
    assert.match(liveAnswer, /https:\/\/demo\.example\/project/);
    assert.equal(model.doStreamCalls.length, beforeProjectLink);
    const extraInstructions = await (await POST(request("turn-project-extra", "Where can I find Current public project on GitHub? Compare it with another project.", false, "project:public-fixture", undefined, linkSession, linkConversation))).text();
    assert.match(extraInstructions, /"aiGenerated":true/);
    const retryLink = await (await POST(request("turn-project-retry", "Where can I find Current public project on GitHub?", true, "project:public-fixture", undefined, linkSession, linkConversation))).text();
    assert.match(retryLink, /"aiGenerated":true/);
    const fifthSuggestion = await (await POST(request("turn-project-fifth-suggestion", "Where can I find Current public project on GitHub?", false, "project:public-fixture", 5, linkSession, linkConversation))).text();
    assert.match(fifthSuggestion, /"aiGenerated":true/);
    const fifthQuestion = await (await POST(request("turn-project-fifth-question", "Where can I find Current public project on GitHub?", false, "project:public-fixture", undefined, linkSession, linkConversation))).text();
    assert.match(fifthQuestion, /"aiGenerated":true/);
    assert.equal(model.doStreamCalls.length, beforeProjectLink + 4);
    await fixture`UPDATE blogs SET published = true WHERE slug = 'public-blog'`;
    const blogLinkSession = "fixture-blog-fact-visitor";
    const blogConversation = crypto.randomUUID();
    const beforeBlogFact = model.doStreamCalls.length;
    const blogFact = await (await POST(request("turn-blog-fact", "What is Specific public tutorial about?", false, "blog:public-blog", undefined, blogLinkSession, blogConversation))).text();
    assert.match(blogFact, /Here’s the short version from my post:/);
    assert.match(blogFact, /I wrote this guide to help teams plan their next release\./);
    assert.equal(model.doStreamCalls.length, beforeBlogFact);
    await fixture`UPDATE blogs SET excerpt = '<p>Unsafe <b>markup</b> ends.</p>' WHERE slug = 'public-blog'`;
    const badBlogFact = await (await POST(request("turn-blog-bad-fact", "What is Specific public tutorial about?", false, "blog:public-blog", undefined, blogLinkSession, blogConversation))).text();
    assert.match(badBlogFact, /"aiGenerated":true/);
    assert.equal(model.doStreamCalls.length, beforeBlogFact + 1);
    await fixture`UPDATE blogs SET published = false WHERE slug = 'public-blog'`;
    const providerCalls = model.doStreamCalls.length;
    moderationAvailable = false;
    const unavailable = await POST(request("turn-facts", question));
    assert.equal(unavailable.status, 503);
    assert.equal((await unavailable.json()).code, "safety_unavailable");
    assert.equal(model.doStreamCalls.length, providerCalls, "Unavailable moderation must never call the chat model");
  } finally { console.info = savedInfo; }

  const [savedSession] = await fixture`
    SELECT id, session_id, conversation_id, notification_status
    FROM public.chat_sessions WHERE id = ${session.id}
  `;
  assert.equal(savedSession.session_id, "recovery-check-session");
  assert.equal(savedSession.conversation_id, "recovery-check-conversation");
  assert.equal(savedSession.notification_status, null);
  const [oldMetric] = await fixture`
    SELECT id, request_id FROM public.chat_metrics WHERE id = ${metric.id}
  `;
  assert.equal(oldMetric.request_id, null);
  const [oldMessage] = await fixture`SELECT content FROM public.chat_messages WHERE chat_session_id = ${session.id}`;
  assert.equal(oldMessage.content, "Keep this existing message");
  await fixture`INSERT INTO public.chat_sessions (session_id, conversation_id, notification_status)
    VALUES ('new-session', 'new-conversation', 'disabled')`;

  const requestId = randomBytes(16).toString("hex");
  await fixture`
    INSERT INTO public.chat_metrics (id, chat_session_id, session_id, model, provider, request_id, outcome)
    VALUES (${randomBytes(16).toString("hex")}, ${session.id}, 'recovery-check-session', 'fixture-model', 'fixture-provider', ${requestId}, 'started')
    ON CONFLICT (request_id) WHERE request_id IS NOT NULL
    DO UPDATE SET outcome = EXCLUDED.outcome
  `;
  await fixture`
    INSERT INTO public.chat_metrics (id, chat_session_id, session_id, model, provider, request_id, outcome, error_code)
    VALUES (${randomBytes(16).toString("hex")}, ${session.id}, 'recovery-check-session', 'fixture-model', 'fixture-provider', ${requestId}, 'success', NULL)
    ON CONFLICT (request_id) WHERE request_id IS NOT NULL
    DO UPDATE SET outcome = EXCLUDED.outcome, error_code = EXCLUDED.error_code
  `;
  const [savedMetric] = await fixture`
    SELECT id, outcome, error_code FROM public.chat_metrics WHERE request_id = ${requestId}
  `;
  assert.equal(savedMetric.outcome, "success");
  assert.equal(savedMetric.error_code, null);
  assert.notEqual(savedMetric.id, metric.id);

  const windowStart = new Date();
  for (let attempt = 0; attempt < 3; attempt++) {
    const rows: postgres.RowList<{ request_count: number }[]> = await fixture`
      INSERT INTO public.chat_rate_limits (key_hash, window_started_at, request_count)
      VALUES ('recovery-check-key', ${windowStart}, 1)
      ON CONFLICT (key_hash, window_started_at)
      DO UPDATE SET request_count = public.chat_rate_limits.request_count + 1
      WHERE public.chat_rate_limits.request_count < 2
      RETURNING request_count
    `;
    assert.equal(rows.length, attempt < 2 ? 1 : 0);
  }
  console.log("PASS chat repairs replay, preserve old rows, keep legacy rewards unverified and support real public retrieval, abuse logs, sessions, metrics and limits");
} finally {
  await appDb?.end();
  await fixture?.end();
  if (databaseName) await admin.unsafe(`DROP DATABASE ${databaseName}`);
  await admin.end();
}
