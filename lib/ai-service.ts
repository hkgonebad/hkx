import "server-only";

import { createOpenAI } from "@ai-sdk/openai";
import type { FetchFunction } from "@ai-sdk/provider-utils";
import { AI_CONFIG } from "@/lib/constants";
import { setTimeout as delay } from "node:timers/promises";

const BASE_URL = "https://openrouter.ai/api/v1";
const BASE_ORIGIN = "https://openrouter.ai";
const POLICY = {
  zdr: true,
  data_collection: "deny",
  require_parameters: true,
  allow_fallbacks: false,
};
const TIMEOUT_MS = 15_000;
const ALLOWED_PATHS = ["/api/v1/chat/completions", "/api/v1/embeddings"];
const ZDR_URL = `${BASE_URL}/endpoints/zdr`;
const ZDR_TTL = 5 * 60_000;
const SAFETY_BACKUP = "amazon-bedrock/us-east-2";
type Endpoint = { model_id: string; tag: string; safety_retention?: boolean };
let policy: { expires: number; endpoints: Endpoint[] } | undefined;
let pending: Promise<Endpoint[]> | undefined;

async function loadPolicy() {
  // This public request never receives a prompt or an API key.
  const response = await fetch(ZDR_URL, {
    signal: AbortSignal.timeout(5000), redirect: "error", cache: "no-store",
  });
  if (!response.ok) throw safeError("policy_unavailable");
  const { data } = await response.json();
  if (!Array.isArray(data)) throw safeError("policy_unavailable");
  const models = Object.values(AI_CONFIG.models);
  const endpoints: Endpoint[] = data
    .filter((row) => row && typeof row.tag === "string" && models.includes(row.model_id))
    .map(({ model_id, tag, safety_retention }) => ({ model_id, tag, safety_retention }));
  policy = { expires: Date.now() + ZDR_TTL, endpoints };
  return endpoints;
}

function getPolicy() {
  if (policy && Date.now() < policy.expires) return Promise.resolve(policy.endpoints);
  pending ??= loadPolicy().finally(() => { pending = undefined; });
  return pending;
}

export function warmChatPolicy() {
  if (process.env.AI_API_KEY) void getPolicy().catch(() => {});
}

async function routing(model: string, provider: string, signal: AbortSignal) {
  signal.throwIfAborted();
  const endpoints = await getPolicy().catch(() => { throw safeError("policy_unavailable"); });
  signal.throwIfAborted();
  // A base provider slug can match regional and service-tier variants.
  const matches = endpoints.filter((e) => e.model_id === model &&
    (e.tag === provider || e.tag.startsWith(provider + "/")));
  if (!matches.some((e) => e.tag === provider) || matches.some((e) => e.safety_retention !== false)) {
    throw safeError("policy_unavailable");
  }
  return { ...POLICY, only: [provider], order: [provider] };
}

function safeError(status: number | string): Error {
  return new Error(`OpenRouter request failed (${status})`);
}

async function isJsonValidationFailure(response: Response) {
  const body: unknown = await response.json().catch(() => null);
  const message = (body as { error?: { message?: unknown } } | null)?.error?.message;
  return typeof message === "string" && /failed to validate JSON\. Please adjust your prompt/i.test(message);
}

async function openRouterFetch(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<Response> {
  const url = new URL(input instanceof Request ? input.url : input.toString());
  if (url.origin !== BASE_ORIGIN || !ALLOWED_PATHS.includes(url.pathname)) {
    throw safeError("invalid_endpoint");
  }
  if (!process.env.AI_API_KEY) throw safeError("missing_api_key");

  const outerSignal =
    init?.signal ?? (input instanceof Request ? input.signal : undefined);
  const signal = outerSignal
    ? AbortSignal.any([outerSignal, AbortSignal.timeout(TIMEOUT_MS)])
    : AbortSignal.timeout(TIMEOUT_MS);
  try {
    const headers = new Headers(
      input instanceof Request ? input.headers : undefined
    );
    new Headers(init?.headers).forEach((value, key) => {
      headers.set(key, value);
    });
    headers.set("Authorization", `Bearer ${process.env.AI_API_KEY}`);
    const body =
      init?.body ??
      (input instanceof Request ? await input.clone().text() : undefined);
    let parsed: { model: string; reasoning?: Record<string, unknown>; response_format?: unknown };
    try {
      parsed = JSON.parse(typeof body === "string" ? body : "");
    } catch {
      throw safeError("invalid_request");
    }
    const isEmbedding = url.pathname.endsWith("/embeddings");
    const isSafetyCheck = !isEmbedding && parsed?.model === AI_CONFIG.models.moderation;
    if (!isSafetyCheck && parsed?.model !== (isEmbedding ? AI_CONFIG.models.embedding : AI_CONFIG.models.chat)) {
      throw safeError("invalid_request");
    }
    headers.set("Content-Type", "application/json");
    const send = async (provider: string) => {
      const request = {
        ...parsed,
        provider: await routing(parsed.model, provider, signal),
        ...(!isEmbedding && { reasoning: { ...parsed.reasoning, effort: isSafetyCheck ? "low" : "minimal" } }),
      };
      // Bedrock accepts a JSON instruction. Both routes use the same SDK schema validation.
      if (provider === SAFETY_BACKUP) delete request.response_format;
      return fetch(url, {
        ...init, headers, body: JSON.stringify(request), signal, redirect: "error",
      });
    };
    // Retry a transient safety gateway failure once within the original deadline.
    let response = await send(isSafetyCheck ? "groq" : "azure").catch((error) => {
      if (!isSafetyCheck || signal.aborted || !(error instanceof TypeError)) throw error;
      return null;
    });
    const invalidSafetyJson = isSafetyCheck && response?.status === 400 && await isJsonValidationFailure(response);
    if (!response || invalidSafetyJson || (isSafetyCheck && [429, 500, 502, 503, 504].includes(response.status))) {
      if (response && !response.bodyUsed) await response.body?.cancel();
      if (response && (response.status === 429 || response.status === 503)) {
        const hint = response.headers.get("Retry-After");
        let waitMs = response.status === 429 ? 1000 : 0;
        if (hint !== null) {
          waitMs = /^\d+(?:\.\d+)?$/.test(hint)
            ? Math.ceil(Number(hint) * 1000)
            : Date.parse(hint) - Date.now();
        }
        if (!Number.isFinite(waitMs) || waitMs < 0 || waitMs > 2000) throw safeError(response.status);
        if (waitMs) await delay(waitMs, undefined, { signal });
      }
      response = await send(SAFETY_BACKUP);
    }
    if (!response.ok) {
      const status = response.status;
      if (!response.bodyUsed) await response.body?.cancel();
      throw safeError(status);
    }
    return response;
  } catch (error) {
    if (
      error instanceof Error &&
      /^OpenRouter request failed/.test(error.message)
    )
      throw error;
    throw safeError(signal.aborted ? "timeout" : "network_error");
  }
}

const openrouter = createOpenAI({
  baseURL: BASE_URL,
  apiKey: "openrouter-transport",
  fetch: openRouterFetch as FetchFunction,
});

export function getChatModel() {
  return openrouter.chat(AI_CONFIG.models.chat);
}

export function getModerationModel() {
  return openrouter.chat(AI_CONFIG.models.moderation);
}

export async function createEmbedding(
  input: string,
  options?: { signal?: AbortSignal }
): Promise<number[]> {
  return (await createEmbeddings([input], options))[0];
}

export async function createEmbeddings(
  input: string[],
  options?: { signal?: AbortSignal }
): Promise<number[][]> {
  if (!input.length) return [];
  if (!process.env.AI_API_KEY) throw safeError("missing_api_key");
  try {
    const response = await openRouterFetch(`${BASE_URL}/embeddings`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: AI_CONFIG.models.embedding,
        input,
        dimensions: 1536,
      }),
      signal: options?.signal,
    });
    const data: unknown = await response.json().catch(() => null);
    const rows = (data as { data?: Array<{ index?: unknown; embedding?: unknown }> } | null)?.data;
    if (!Array.isArray(rows) || rows.length !== input.length) throw safeError("invalid_embedding");
    const embeddings: number[][] = Array(input.length);
    for (const { index, embedding } of rows) {
      if (
        typeof index !== "number" || !Number.isInteger(index) ||
        index < 0 || index >= input.length || embeddings[index] ||
        !Array.isArray(embedding) || embedding.length !== 1536 ||
        !embedding.every((value) => typeof value === "number" && Number.isFinite(value))
      ) throw safeError("invalid_embedding");
      embeddings[index] = embedding;
    }
    return embeddings;
  } catch (error) {
    if (
      error instanceof Error &&
      /^OpenRouter request failed/.test(error.message)
    )
      throw error;
    throw safeError(options?.signal?.aborted ? "timeout" : "invalid_response");
  }
}
