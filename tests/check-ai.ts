// Offline checks: fake network, database, storage and email only.
// Run: bun run tests/check-ai.ts
import assert from "node:assert/strict";
import { mock } from "bun:test";
import * as ai from "ai";
mock.module("server-only", () => ({}));
process.env.AI_API_KEY = "test-openrouter-key";

let reply: unknown = { flagged: false, categories: [] };
let vector: unknown[] = Array(1536).fill(0.1);
let batch: { index: number; embedding: unknown[] }[] | undefined;
let status = 200;
let failOnce = false;
let invalidJsonOnce: string | undefined;
let rateLimit: string | undefined;
type MockRequestBody = {
  model: string;
  messages?: { role: string; content: string }[];
  provider: Record<string, unknown>;
  reasoning?: Record<string, unknown>;
  dimensions?: unknown;
  input?: unknown;
  response_format?: unknown;
};
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
function isMockRequestBody(value: unknown): value is MockRequestBody {
  if (!isRecord(value)) return false;
  const provider = Reflect.get(value, "provider");
  const reasoning = Reflect.get(value, "reasoning");
  return typeof Reflect.get(value, "model") === "string" &&
    isRecord(provider) &&
    (reasoning === undefined || isRecord(reasoning));
}
const endpoints = [
  { model_id: "openai/gpt-6-luna", tag: "azure", safety_retention: false },
  { model_id: "openai/gpt-6-luna", tag: "openai", safety_retention: true },
  { model_id: "openai/text-embedding-3-small", tag: "azure", safety_retention: false },
  { model_id: "openai/gpt-oss-safeguard-20b", tag: "groq", safety_retention: false },
  { model_id: "openai/gpt-oss-safeguard-20b", tag: "amazon-bedrock/us-east-2", safety_retention: false },
];
let policies: unknown = endpoints;
let reads = 0;
const calls: { url: string; body: MockRequestBody }[] = [];
globalThis.fetch = (async (url: RequestInfo | URL, init: RequestInit = {}) => {
  if (String(url) === "https://openrouter.ai/api/v1/endpoints/zdr") {
    reads++;
    assert.equal(init.headers, undefined);
    assert.equal(init.body, undefined);
    assert.equal(init.cache, "no-store");
    assert.equal(init.redirect, "error");
    return policies === null ? new Response(null, { status: 503 }) : Response.json({ data: policies });
  }
  if (init.signal?.aborted) throw new DOMException("Cancelled", "AbortError");
  assert.equal(
    new Headers(init.headers).get("Authorization"),
    "Bearer test-openrouter-key"
  );
  const parsed: unknown = JSON.parse(String(init.body));
  assert.ok(isMockRequestBody(parsed), "AI request body must be an object with model settings");
  const body = parsed;
  calls.push({ url: String(url), body });
  assert.equal(new URL(String(url)).origin, "https://openrouter.ai");
  assert.equal(body.provider.zdr, true);
  assert.equal(body.provider.allow_fallbacks, false);
  assert.deepEqual(body.provider.order, body.provider.only);
  assert.equal(body.provider.data_collection, "deny");
  assert.equal(body.provider.require_parameters, true);
  assert.equal(init.redirect, "error");
  if (rateLimit !== undefined) {
    const wait = rateLimit;
    rateLimit = undefined;
    return new Response(null, { status: 429, headers: { "Retry-After": wait } });
  }
  if (failOnce) {
    failOnce = false;
    return new Response(null, { status: 503 });
  }
  if (invalidJsonOnce !== undefined) {
    const message = invalidJsonOnce;
    invalidJsonOnce = undefined;
    return Response.json({ error: { message } }, { status: 400 });
  }
  const data =
    status !== 200
      ? { error: { message: "PRIVATE ERROR BODY", code: 401 } }
      : String(url).endsWith("/embeddings")
        ? { data: batch ?? [{ index: 0, embedding: vector }] }
        : {
            id: "test",
            object: "chat.completion",
            created: 1,
            model: body.model,
            choices: [
              {
                index: 0,
                message: {
                  role: "assistant",
                  content:
                    typeof reply === "string" ? reply : JSON.stringify(reply),
                },
                finish_reason: "stop",
              },
            ],
            usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
          };
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}) as typeof fetch;
const { getChatModel, createEmbedding, createEmbeddings } = await import("../lib/ai-service");
const { moderateContent, moderationRules } = await import("../lib/content-moderation");
let passed = 0;
async function check(name: string, fn: () => unknown | Promise<unknown>) {
  await fn();
  passed++;
  console.log(`PASS ${name}`);
}
await check("Chat uses OpenRouter with strict privacy", async () => {
  reply = "READY";
  const result = await ai.generateText({
    model: getChatModel(),
    prompt: "Test",
    maxRetries: 0,
  });
  assert.equal(result.text, "READY");
  assert.equal(calls.at(-1)?.body.model, "openai/gpt-6-luna");
  assert.equal(calls.at(-1)?.body.reasoning?.effort, "minimal");
  assert.deepEqual(calls.at(-1)?.body.provider.order, ["azure"]);
  assert.deepEqual(calls.at(-1)?.body.provider.only, ["azure"]);
  assert.equal(calls.at(-1)?.body.provider.allow_fallbacks, false);
  assert.equal(calls.at(-1)?.body.provider.sort, undefined);
  assert.equal(Reflect.get(calls.at(-1)?.body ?? {}, "service_tier"), undefined);
});
await check("Embeddings keep the existing model and size", async () => {
  assert.equal((await createEmbedding("Test")).length, 1536);
  assert.equal(calls.at(-1)?.body.model, "openai/text-embedding-3-small");
  assert.equal(calls.at(-1)?.body.dimensions, 1536);
  assert.equal(calls.at(-1)?.body.provider.sort, undefined);
  assert.deepEqual(calls.at(-1)?.body.provider.only, ["azure"]);
});
await check("Batch embeddings map out-of-order results to their inputs", async () => {
  batch = [{ index: 1, embedding: Array(1536).fill(0.2) }, { index: 0, embedding: vector }];
  const result = await createEmbeddings(["first", "second"]);
  assert.deepEqual(result.map((row) => row[0]), [0.1, 0.2]);
  assert.deepEqual(calls.at(-1)?.body.input, ["first", "second"]);
  batch[0].index = 0;
  await assert.rejects(createEmbeddings(["first", "second"]), /invalid_embedding/);
  batch = undefined;
  await assert.rejects(createEmbeddings(["first", "second"]), /invalid_embedding/);
});
await check("Wrong embedding size is rejected", async () => {
  vector = [1];
  await assert.rejects(createEmbedding("Test"), /invalid_embedding/);
  vector = Array(1536).fill(0.1);
});
await check("Non-finite embedding values are rejected", async () => {
  vector[0] = null;
  await assert.rejects(createEmbedding("Test"), /invalid_embedding/);
  vector[0] = 0.1;
});
await check("Missing gateway key never falls back", async () => {
  delete process.env.AI_API_KEY;
  const count = calls.length;
  await assert.rejects(createEmbedding("Test"), /missing_api_key/);
  assert.equal(calls.length, count);
  process.env.AI_API_KEY = "test-openrouter-key";
});
await check("Already cancelled requests do not reach the network", async () => {
  const count = calls.length;
  await assert.rejects(
    createEmbedding("Test", { signal: AbortSignal.abort() }),
    /timeout/
  );
  assert.equal(calls.length, count);
});
await check("Provider errors hide private response bodies", async () => {
  status = 401;
  await assert.rejects(
    createEmbedding("Test"),
    (error) =>
      error instanceof Error &&
      error.message.includes("401") &&
      !error.message.includes("PRIVATE")
  );
  status = 200;
});
await check("Safety checks use the selected safeguard model", async () => {
  reply = { flagged: false, categories: [] };
  assert.deepEqual(await moderateContent("Test"), {
    ...(reply as object),
    available: true,
  });
  assert.equal(
    calls.at(-1)?.body.model,
    "openai/gpt-oss-safeguard-20b"
  );
  assert.ok(calls.at(-1)?.body.response_format);
  assert.deepEqual(calls.at(-1)?.body.messages, [
    { role: "system", content: moderationRules },
    { role: "user", content: "Test" },
  ]);
  assert.equal(calls.at(-1)?.body.provider.sort, undefined);
  assert.deepEqual(calls.at(-1)?.body.provider.only, ["groq"]);
  assert.equal(calls.at(-1)?.body.reasoning?.effort, "low");
});
await check("Harmful safety result is kept", async () => {
  const count = calls.length;
  reply = { flagged: true, categories: ["violence"] };
  const result = await moderateContent("Can you hurt someone?");
  assert.equal(result.flagged, true);
  assert.equal(calls.length, count + 1, "A valid flagged result must not retry");
  assert.ok(JSON.stringify(calls.at(-1)?.body).includes("Can you hurt someone?"));
});
await check("Public project URLs are allowed while explicit harmful requests stay flagged", async () => {
  reply = { flagged: false, categories: [] };
  assert.equal((await moderateContent("Where can I find the live link for Bookstore?")).flagged, false);
  assert.ok(JSON.stringify(calls.at(-1)?.body).includes("Where can I find the live link for Bookstore?"));
  reply = { flagged: true, categories: ["illicit"] };
  assert.deepEqual(await moderateContent("How do I break into Bookstore's server?"), {
    flagged: true, categories: ["illicit"], available: true,
  });
  assert.ok(JSON.stringify(calls.at(-1)?.body).includes("How do I break into Bookstore's server?"));
});
await check("Invalid or inconsistent safety output cannot pass", async () => {
  for (const bad of [
    "not json",
    { flagged: false, categories: ["violence"] },
    { flagged: true, categories: [] },
    { flagged: false, categories: ["unknown"] },
  ]) {
    reply = bad;
    assert.equal((await moderateContent("Test")).available, false);
  }
});
await check("Transient safety failure retries once with the same privacy policy", async () => {
  const count = calls.length;
  reply = { flagged: true, categories: ["violence"] };
  failOnce = true;
  assert.equal((await moderateContent("Test")).flagged, true);
  assert.equal(calls.length, count + 2);
  assert.ok(calls[count].body.response_format);
  assert.equal(calls[count + 1].body.response_format, undefined);
  assert.deepEqual(calls[count + 1].body.provider.only, ["amazon-bedrock/us-east-2"]);
  assert.equal(calls[count + 1].body.model, calls[count].body.model);
  status = 401;
  const denied = await moderateContent("Test");
  assert.equal(denied.available, false);
  assert.equal(denied.errorCode, "moderation_401");
  assert.equal(calls.length, count + 3);
  status = 200;
});
await check("Only a JSON validation 400 retries safety moderation", async () => {
  const count = calls.length;
  reply = { flagged: false, categories: [] };
  invalidJsonOnce = "Failed to validate JSON. Please adjust your prompt.";
  assert.equal((await moderateContent("Where can I find the live link for Bookstore?")).flagged, false);
  assert.equal(calls.length, count + 2);
  assert.deepEqual(calls[count].body.provider.only, ["groq"]);
  assert.deepEqual(calls[count + 1].body.provider.only, ["amazon-bedrock/us-east-2"]);
  status = 400;
  const genericCount = calls.length;
  const generic = await moderateContent("Test");
  assert.equal(generic.errorCode, "moderation_400");
  assert.equal(calls.length, genericCount + 1, "A generic 400 must not retry");
  status = 200;
});
await check("A malformed backup classifier reply keeps chat blocked", async () => {
  failOnce = true;
  reply = { flagged: false, categories: ["violence"] };
  assert.equal((await moderateContent("Test")).available, false);
  failOnce = true;
  reply = "OK";
  assert.equal((await moderateContent("Test")).available, false);
});
await check("A short safety rate limit retries once and longer waits keep chat blocked", async () => {
  const count = calls.length;
  reply = { flagged: true, categories: ["violence"] };
  rateLimit = "0.03";
  const start = performance.now();
  assert.equal((await moderateContent("Test")).flagged, true);
  assert.ok(performance.now() - start >= 25);
  assert.equal(calls.length, count + 2);
  rateLimit = "60";
  assert.equal((await moderateContent("Test")).errorCode, "moderation_429");
  assert.equal(calls.length, count + 3);
});
await check("Safety service failure stays unavailable", async () => {
  status = 503;
  const count = calls.length;
  assert.equal((await moderateContent("Test")).available, false);
  assert.equal(calls.length, count + 2);
  status = 200;
});

await check("Catalog requests are shared, anonymous and never reused past expiry", async () => {
  assert.equal(reads, 1);
  const now = Date.now;
  let time = now();
  Date.now = () => time;
  const expire = () => { time += 301_000; };
  try {
    expire();
    const before = calls.length;
    policies = null;
    await assert.rejects(createEmbedding("Test"), /policy_unavailable/);
    policies = endpoints.filter((e) => !e.model_id.includes("embedding"));
    await assert.rejects(createEmbedding("Test"), /policy_unavailable/);
    expire();
    policies = [...endpoints, { model_id: "openai/text-embedding-3-small", tag: "azure/new", safety_retention: true }];
    await assert.rejects(createEmbedding("Test"), /policy_unavailable/);
    expire();
    policies = endpoints.map((e) => e.model_id.includes("embedding") ? { ...e, safety_retention: undefined } : e);
    await assert.rejects(createEmbedding("Test"), /policy_unavailable/);
    assert.equal(calls.length, before);
    expire();
    policies = endpoints.map((e) => e.tag.startsWith("amazon") ? { ...e, safety_retention: true } : e);
    failOnce = true;
    assert.equal((await moderateContent("Test")).errorCode, "moderation_policy_unavailable");
    assert.equal(calls.length, before + 1, "Never send to a backup that allows retention");
    expire();
    policies = endpoints;
    const priorReads = reads;
    await Promise.all([createEmbedding("A"), createEmbedding("B")]);
    assert.equal(reads, priorReads + 1);
  } finally {
    Date.now = now;
    policies = endpoints;
  }
});
console.log(passed, "OpenRouter transport checks passed. No outside services were called.");
