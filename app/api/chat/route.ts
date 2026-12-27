import { isDeepStrictEqual } from "node:util";
import {
  createUIMessageStream,
  createUIMessageStreamResponse,
  toUIMessageStream,
  streamText,
  tool,
  isStepCount,
  type ModelMessage,
} from "ai";
import { NextResponse } from "next/server";
import { z } from "zod";
import { AI_CONFIG } from "@/lib/constants";
import sql from "@/lib/db";
import { createRateLimiter } from "@/lib/rate-limit";
import {
  containsInjection,
  INJECTION_RESPONSE,
  applySecurityHeaders,
  isAllowedChatOrigin,
  MAX_SINGLE_MESSAGE_CHARS,
  MAX_OUTPUT_TOKENS,
  MAX_BODY_SIZE_BYTES,
  MAX_CONVERSATION_CHARS,
  MAX_MESSAGE_COUNT,
} from "@/lib/chat-security";
import { getClientIp, hashIp, hashUserAgent, isChatHashSecretReady, logAbuse } from "@/lib/chat-hashing";
import { moderateContent } from "@/lib/content-moderation";
import { answerText, trimMessages, type ChatTextMessage } from "@/lib/chat-messages";
import { retrieveContext, type RetrievalResult } from "@/lib/rag";
import { publicFact, publicScopedFact } from "@/lib/chat-facts";
import { buildSystemPrompt } from "@/lib/system-prompt";
import { getChatProfileFacts } from "@/lib/content-service";
import { parseUserAgent } from "@/lib/ua-parser";
import { getChatModel } from "@/lib/ai-service";
import { filterChatFollowups, profileQuestions } from "@/lib/chat-followups";
import { createContactDraft } from "@/lib/contact";
import { getRewardSession, recordServerEgg } from "@/lib/reward-service";
import { readBoundedJson } from "@/lib/request-body";
import { safeErrorCode } from "@/lib/error-code";

export const runtime = "nodejs";
export const maxDuration = 30;
const CHAT_TIMEOUT_MS = 25_000;
const chatLimiter = createRateLimiter({ scope: "chat", windowMs: 60_000, maxRequests: 10 });

const requestSchema = z.object({
  messages: z.array(z.unknown()).min(1).max(50),
  sessionId: z.string().max(100).regex(/^[\w-]+$/).optional(),
  conversationId: z.string().max(100).regex(/^[\w-]+$/).optional(),
  context: z.string().max(200).optional().nullable(),
  referrer: z.string().max(100).optional().nullable(),
  regenerate: z.boolean().optional(),
  suggestionClicks: z.number().int().min(0).max(99).optional(),
}).passthrough();

function textResponse(text: string, fact?: { suggestions: string[]; save: () => Promise<void> }, headers?: HeadersInit) {
  const stream = createUIMessageStream({
    execute: async ({ writer }) => {
      const id = crypto.randomUUID();
      writer.write({ type: "text-start", id });
      writer.write({ type: "text-delta", id, delta: text });
      writer.write({ type: "text-end", id });
      if (fact) await fact.save();
      writer.write({
        type: "finish", finishReason: "stop",
        ...(fact ? { messageMetadata: { publicFact: true, suggestions: fact.suggestions } } : {}),
      });
    },
  });
  return applySecurityHeaders(createUIMessageStreamResponse({ stream, headers }));
}

function parseTextMessages(input: unknown[]): ChatTextMessage[] {
  const messages: ChatTextMessage[] = [];
  for (const raw of input) {
    if (!raw || typeof raw !== "object") throw new Error("invalid_input");
    const message = raw as { role?: unknown; parts?: unknown };
    if (message.role !== "user" && message.role !== "assistant") throw new Error("invalid_input");
    if (!Array.isArray(message.parts)) throw new Error("invalid_input");
    if (message.role === "user") {
      if (message.parts.some((part) => !part || typeof part !== "object" || (part as { type?: unknown }).type !== "text" || typeof (part as { text?: unknown }).text !== "string")) {
        throw new Error("invalid_input");
      }
      const content = (message.parts as Array<{ text: string }>).map((part) => part.text).join("").trim();
      if (content.length > MAX_SINGLE_MESSAGE_CHARS) throw new Error("message_too_long");
      if (!content) throw new Error("invalid_input");
      messages.push({ role: "user", content });
    } else {
      // Client assistant text and typed tool results are never trusted as model history.
      // Validate plain text parts and use only database history for generation.
      for (const part of message.parts) {
        if (part && typeof part === "object" && (part as { type?: unknown }).type === "text" && typeof (part as { text?: unknown }).text !== "string") {
          throw new Error("invalid_input");
        }
      }
    }
  }
  const lastRaw = input.at(-1) as { role?: unknown } | undefined;
  if (lastRaw?.role !== "user") throw new Error("invalid_input");
  if (messages.at(-1)?.role !== "user") throw new Error("invalid_input");
  return messages;
}

function toModelMessages(messages: ChatTextMessage[]): ModelMessage[] {
  const merged: ChatTextMessage[] = [];
  for (const message of messages) {
    const previous = merged.at(-1);
    if (previous?.role === message.role) previous.content += `\n${message.content}`;
    else merged.push({ ...message });
  }
  return merged.map(({ role, content }) => ({ role, content }));
}

function toStoredMessages(rows: unknown[]): ChatTextMessage[] {
  return rows.flatMap((row): ChatTextMessage[] => {
    if (typeof row !== "object" || row === null || !("role" in row) || !("content" in row)) return [];
    const { role, content } = row;
    return (role === "user" || role === "assistant") && typeof content === "string"
      ? [{ role, content: role === "assistant" ? answerText(content) : content }]
      : [];
  });
}

async function loadServerHistory(turnId: string, sessionId?: string, conversationId?: string, db: typeof sql = sql) {
  if (!sessionId || !conversationId) return { version: null, messages: [] };
  const rows = await db`
    SELECT s.updated_at::text AS version, m.role, m.content
    FROM chat_sessions s LEFT JOIN LATERAL (
      SELECT role, content, created_at, id FROM chat_messages q
      WHERE chat_session_id = s.id AND created_at > now() - interval '30 days'
        AND turn_id IS DISTINCT FROM ${turnId}
        AND (turn_id IS NULL OR role = 'assistant' OR EXISTS (
          SELECT 1 FROM chat_messages a WHERE a.chat_session_id = s.id
            AND a.turn_id = q.turn_id AND a.role = 'assistant'
        ))
      ORDER BY created_at DESC, id DESC LIMIT ${MAX_MESSAGE_COUNT}
    ) m ON true
    WHERE s.session_id = ${sessionId} AND s.conversation_id = ${conversationId}
    ORDER BY m.created_at DESC, m.id DESC LIMIT ${MAX_MESSAGE_COUNT}
  `;
  return { version: rows[0]?.version ?? null, messages: toStoredMessages(rows.reverse()) };
}

async function isPublicContext(type: string, slug: string | null): Promise<boolean> {
  if (type === "resume") {
    if (slug) return false;
    const [row] = await sql`SELECT 1 FROM resume_state WHERE singleton = true AND active_version IS NOT NULL`;
    return Boolean(row);
  }
  if (!slug) return false;
  if (type === "experience") {
    const [row] = await sql`SELECT 1 FROM experiences WHERE slug = ${slug}`;
    return Boolean(row);
  }
  if (type === "project") {
    const [row] = await sql`SELECT 1 FROM projects WHERE slug = ${slug} AND show = true`;
    return Boolean(row);
  }
  if (type === "blog") {
    const [row] = await sql`SELECT 1 FROM blogs WHERE slug = ${slug} AND published = true`;
    return Boolean(row);
  }
  return false;
}

export async function POST(req: Request) {
  if (process.env.NODE_ENV === "production" && !isChatHashSecretReady()) {
    console.error("chat_config_missing");
    return NextResponse.json({ error: "Chat is temporarily unavailable" }, { status: 503 });
  }
  const requestId = crypto.randomUUID();
  const requestStartMs = Date.now();
  const timingStart = performance.now();
  const elapsedMs = () => Math.round(performance.now() - timingStart);
  let initialPrepMs: number | null = null;
  let moderationMs: number | null = null;
  let retrievalMs: number | null = null;
  let saveMs: number | null = null;
  let saveBeginWaitMs: number | null = null;
  let saveLockWaitMs: number | null = null;
  let saveSessionMs: number | null = null;
  let saveUserWriteMs: number | null = null;
  let saveHistoryReadMs: number | null = null;
  let firstTextMs: number | null = null;
  let generationStart = 0;
  const ip = getClientIp(req.headers);
  let ipHash: string | null = null;
  let uaHash: string | null = null;
  let sessionRowId: string | null = null;
  async function releaseTurn() {
    if (!sessionRowId) return;
    await sql`UPDATE chat_sessions SET active_request = NULL, request_started_at = NULL
      WHERE id = ${sessionRowId} AND active_request = ${requestId}`
      .catch(() => console.error("chat_turn_release_failed"));
  }
  let sessionId: string | null = null;
  let direct = false;
  let ragMatches = 0;
  let ragStrategy = "not_started";

  const record = async (data: {
    outcome: string;
    errorCode?: string | null;
    inputTokens?: number | null;
    outputTokens?: number | null;
  }) => {
    await sql`
      INSERT INTO chat_metrics (
        request_id, chat_session_id, session_id, model, provider, prompt_tokens,
        completion_tokens, total_tokens, response_time_ms, rag_matches, rag_strategy,
        ip_address, outcome, error_code
      ) VALUES (
        ${requestId}, ${sessionRowId}, ${sessionId}, ${direct ? "portfolio-facts" : AI_CONFIG.models.chat}, ${direct ? "local" : "openrouter"},
        ${data.inputTokens ?? null}, ${data.outputTokens ?? null},
        ${(data.inputTokens ?? 0) + (data.outputTokens ?? 0)},
        ${Date.now() - requestStartMs}, ${ragMatches}, ${ragStrategy}, ${ipHash},
        ${data.outcome}, ${data.errorCode ?? null}
      )
      ON CONFLICT (request_id) WHERE request_id IS NOT NULL DO UPDATE SET
        chat_session_id = EXCLUDED.chat_session_id,
        prompt_tokens = EXCLUDED.prompt_tokens,
        completion_tokens = EXCLUDED.completion_tokens,
        total_tokens = EXCLUDED.total_tokens,
        response_time_ms = EXCLUDED.response_time_ms,
        rag_matches = EXCLUDED.rag_matches,
        rag_strategy = EXCLUDED.rag_strategy,
        outcome = EXCLUDED.outcome,
        error_code = EXCLUDED.error_code
    `.catch((error: unknown) => {
      const code = safeErrorCode(error);
      console.error("chat_metrics_write_failed", code ?? "unknown_error");
    });
  };

  const errorResponse = async (message: string, status: number, outcome = "invalid_input", errorCode: string | null = null) => {
    await record({ outcome, errorCode });
    const code = errorCode === "turn_conflict" || errorCode === "context_unavailable" ? errorCode : undefined;
    return NextResponse.json({ error: message, code }, { status });
  };

  try {
    ipHash = hashIp(ip);
    uaHash = hashUserAgent(req.headers.get("user-agent") || "");
    const origin = req.headers.get("origin");
    if (origin && !isAllowedChatOrigin(origin)) {
      await logAbuse(ipHash, uaHash, "cors_origin");
      return errorResponse("Forbidden", 403, "blocked", "cors_origin");
    }

    const contentLength = Number(req.headers.get("content-length"));
    if (Number.isFinite(contentLength) && contentLength > MAX_BODY_SIZE_BYTES) {
      await logAbuse(ipHash, uaHash, "body_too_large");
      return errorResponse("Request body too large", 413, "invalid_input", "body_too_large");
    }
    let rawBody: unknown;
    try {
      rawBody = await readBoundedJson(req, MAX_BODY_SIZE_BYTES);
    } catch (error) {
      const tooLarge = error instanceof Error && error.message === "body_too_large";
      if (tooLarge) await logAbuse(ipHash, uaHash, "body_too_large");
      return errorResponse(tooLarge ? "Request body too large" : "Invalid request body", tooLarge ? 413 : 400, "invalid_input", tooLarge ? "body_too_large" : "invalid_json");
    }
    const bodyResult = requestSchema.safeParse(rawBody);
    if (!bodyResult.success) return errorResponse("Invalid request body", 400, "invalid_input", "invalid_shape");
    const body = bodyResult.data;
    sessionId = body.sessionId ?? null;
    const rewardSession = getRewardSession(req);

    const limit = await chatLimiter.checkPersistent(ipHash);
    if (!limit.allowed) {
      await logAbuse(ipHash, uaHash, "rate_limited", sessionId);
      await record({ outcome: "rate_limited", errorCode: "rate_limited" });
      return NextResponse.json(
        { error: "Too many requests. Please try again shortly.", code: "rate_limited" },
        { status: 429, headers: { "Retry-After": String(Math.ceil(limit.retryAfterMs / 1000)) } }
      );
    }

    let clientMessages: ChatTextMessage[];
    try {
      clientMessages = parseTextMessages(body.messages);
    } catch (error) {
      const message = error instanceof Error ? error.message : "invalid_input";
      return errorResponse(message === "message_too_long" ? "Message exceeds maximum length" : "Invalid messages", 400, "invalid_input", message);
    }
    const currentUser = clientMessages.at(-1);
    if (currentUser?.role !== "user") {
      return errorResponse("Invalid messages", 400, "invalid_input", "invalid_input");
    }
    const contextValue = body.context?.trim() || null;
    let contextType: string | null = null;
    let contextSlug: string | null = null;
    if (contextValue) {
      const parts = contextValue.split(":");
      if (parts.length === 1 && parts[0] === "resume") contextType = "resume";
      else if (parts.length === 2 && ["experience", "project", "blog"].includes(parts[0]) && /^[a-z0-9-]+$/i.test(parts[1])) {
        [contextType, contextSlug] = parts;
      } else return errorResponse("Invalid context", 400, "invalid_input", "invalid_context");
      try {
        if (!(await isPublicContext(contextType, contextSlug))) return errorResponse("Context is unavailable", 404, "invalid_input", "context_unavailable");
      } catch {
        return errorResponse("Context is temporarily unavailable", 503, "request_error", "context_lookup_failed");
      }
    }

    const timeoutSignal = AbortSignal.timeout(CHAT_TIMEOUT_MS);
    const signal = AbortSignal.any([req.signal, timeoutSignal]);
    const messageId = (body.messages.at(-1) as { id?: unknown }).id;
    if (messageId !== undefined && (typeof messageId !== "string" || !/^[\w-]{1,100}$/.test(messageId))) {
      return errorResponse("Invalid message ID", 400);
    }
    const turnId = messageId ?? requestId;
    const readStart = performance.now();
    const trusted = await loadServerHistory(turnId, body.sessionId, body.conversationId);
    saveHistoryReadMs = Math.round(performance.now() - readStart);
    const history = trimMessages([...trusted.messages, currentUser]);
    const userHistory = history.filter((message) => message.role === "user");
    if (userHistory.some((message) => containsInjection(message.content))) {
      await logAbuse(ipHash, uaHash, "injection_blocked", sessionId);
      ragStrategy = "not_started";
      await record({ outcome: "blocked", errorCode: "injection" });
      return textResponse(INJECTION_RESPONSE);
    }

    initialPrepMs = elapsedMs();
    const profileFactsPromise = getChatProfileFacts().catch(() => null);
    const queryContext = userHistory.slice(-3).reverse().map((message) => message.content).join("\n");
    // Only these scopes use local SQL alone. Embeddings and generation wait for safety.
    const localSource = contextType === "resume" || contextType === "experience" || contextType === "project"
      ? retrieveContext(queryContext, contextType, contextSlug, { signal })
      : undefined;

    const moderationText = userHistory.map((message) => message.content).join("\n\n").slice(-MAX_CONVERSATION_CHARS);
    const moderationStart = performance.now();
    const moderation = await moderateContent(moderationText, { signal });
    moderationMs = Math.round(performance.now() - moderationStart);
    if (!moderation.available) {
      await logAbuse(ipHash, uaHash, "moderation_unavailable", sessionId);
      await record({ outcome: "safety_unavailable", errorCode: moderation.errorCode ?? "moderation_unavailable" });
      return NextResponse.json({ error: "Chat safety check is unavailable. Please try again shortly.", code: "safety_unavailable" }, { status: 503 });
    }
    if (moderation.flagged) {
      await logAbuse(ipHash, uaHash, "moderation_flagged", sessionId, moderation.categories.join(", "));
      await record({ outcome: "blocked", errorCode: "moderation_flagged" });
      return textResponse("I’m here to discuss the portfolio and professional work. Please rephrase your question.");
    }

    const retrievalStart = performance.now();
    const [profileFacts, source] = await Promise.all([profileFactsPromise, localSource]);
    const useLuna = body.regenerate || userHistory.length >= 5 || (body.suggestionClicks ?? 0) >= 5;
    let fact = profileFacts && !source?.error && !useLuna
      ? publicFact(currentUser.content, contextType, profileFacts, source?.role)
      : undefined;
    const retrieval: RetrievalResult = source ?? (fact
      ? { context: "", matches: 0, strategy: "public-facts" }
      : await retrieveContext(queryContext, contextType, contextSlug, { signal }));
    if (!useLuna && !retrieval.error) {
      fact ??= publicScopedFact(currentUser.content, retrieval.directAnswers);
    }
    if (!useLuna && !contextType && userHistory.length === 1 && profileFacts && !retrieval.error) {
      fact ??= retrieval.projectIntro;
      if (retrieval.strategy === "profile-only") {
        fact = "Hey! What would you like to know about my work?";
      }
    }
    retrievalMs = Math.round(performance.now() - retrievalStart);
    if (!profileFacts && !fact) retrieval.error = retrieval.error ?? "profile_unavailable";
    ragMatches = retrieval.matches;
    ragStrategy = retrieval.strategy;
    if (retrieval.error) await logAbuse(ipHash, uaHash, "retrieval_error", sessionId, retrieval.error);

    const referrer = body.referrer && ["projects", "about", "blogs", "home", "404"].includes(body.referrer)
      ? body.referrer
      : null;
    const userAgent = req.headers.get("x-real-ua") || req.headers.get("user-agent") || "";
    const { browser, os, deviceType } = parseUserAgent(userAgent);
    const visitorSessionId = body.sessionId;
    const activeConversationId = body.conversationId;
    const saveStart = performance.now();
    if (visitorSessionId && activeConversationId) {
      const saved = await sql.begin(async (transaction) => {
        saveBeginWaitMs = Math.round(performance.now() - saveStart);
        const tx = transaction as unknown as typeof sql;
        let stageStart = performance.now();
        await tx`SELECT pg_advisory_xact_lock(hashtextextended(${visitorSessionId + ":" + activeConversationId}, 0))`;
        saveLockWaitMs = Math.round(performance.now() - stageStart);
        stageStart = performance.now();
        let [row] = await tx`
          SELECT id, updated_at::text AS version,
            active_request IS NOT NULL AND request_started_at > now() - interval '30 seconds' AS busy
          FROM chat_sessions
          WHERE session_id = ${visitorSessionId} AND conversation_id = ${activeConversationId}
          LIMIT 1 FOR UPDATE
        `;
        // Stop can reach the browser before the server. Only retry the same last
        // question, and never use a history different from the one we moderated.
        const changed = (row?.version ?? null) !== trusted.version;
        const retryOnly = changed || Boolean(row?.busy);
        if (retryOnly && (!row || !body.regenerate)) return null;
        if (changed) {
          const current = await loadServerHistory(turnId, visitorSessionId, activeConversationId, tx);
          if (!isDeepStrictEqual(current.messages, trusted.messages)) return null;
        }
        if (!row) {
          [row] = await tx`
            INSERT INTO chat_sessions (session_id, conversation_id, ip_address, user_agent, browser, os, device_type, referrer, context, notification_status)
            VALUES (${visitorSessionId}, ${activeConversationId}, ${ipHash}, ${uaHash}, ${browser}, ${os}, ${deviceType}, ${referrer}, ${contextValue}, 'disabled')
            RETURNING id
          `;
        }
        saveSessionMs = Math.round(performance.now() - stageStart);
        stageStart = performance.now();
        const [claimed] = await tx`
          WITH inserted AS (
            INSERT INTO chat_messages (chat_session_id, role, content, turn_id)
            SELECT ${row.id}, 'user', ${currentUser.content}, ${turnId} WHERE NOT ${retryOnly}
            ON CONFLICT DO NOTHING
            RETURNING chat_session_id
          ), last_question AS (
            SELECT turn_id, content FROM chat_messages
            WHERE chat_session_id = ${row.id} AND role = 'user'
            ORDER BY created_at DESC, id DESC LIMIT 1
          )
          UPDATE chat_sessions
          SET message_count = coalesce(message_count, 0) + (SELECT count(*) FROM inserted),
              active_request = ${requestId}, request_started_at = now()
          WHERE id = ${row.id} AND (EXISTS (SELECT FROM inserted) OR EXISTS (
            SELECT FROM last_question WHERE turn_id = ${turnId} AND content = ${currentUser.content}
          )) RETURNING id
        `;
        saveUserWriteMs = Math.round(performance.now() - stageStart);
        return claimed?.id as string | undefined;
      });
      if (!saved) return errorResponse("Conversation changed. Please retry.", 409, "request_error", "turn_conflict");
      sessionRowId = saved;
    }
    saveMs = Math.round(performance.now() - saveStart);
    const suggestionsFor = (text: string) => filterChatFollowups(
      contextType ? retrieval.followUps ?? [] : profileQuestions(profileFacts),
      userHistory.map((message) => message.content),
      text,
      contextType,
      history.filter((turn) => turn.role === "assistant").map((turn) => turn.content),
      retrieval.location
    );

    const finishTurn = async (text: string, finishReason: string, totalUsage?: { inputTokens?: number; outputTokens?: number }) => {
      const finishStart = performance.now();
      const failed = signal.aborted || (finishReason !== "stop" && finishReason !== "tool-calls");
      let historyWriteFailed = false;
      let rewardWriteFailed = false;
      await Promise.all([
        sessionRowId && !failed && text
          ? sql`
              WITH finished AS (
                UPDATE chat_sessions
                SET active_request = NULL, request_started_at = NULL,
                    message_count = coalesce(message_count, 0) + CASE WHEN EXISTS (
                      SELECT FROM chat_messages WHERE chat_session_id = ${sessionRowId}
                        AND turn_id = ${turnId} AND role = 'assistant'
                    ) THEN 0 ELSE 1 END
                WHERE id = ${sessionRowId} AND active_request = ${requestId}
                RETURNING id
              )
              INSERT INTO chat_messages (chat_session_id, role, content, turn_id)
              SELECT id, 'assistant', ${text.slice(0, 10000)}, ${turnId} FROM finished
              ON CONFLICT (chat_session_id, turn_id, role) WHERE turn_id IS NOT NULL
              DO UPDATE SET content = EXCLUDED.content
            `
              .catch(async (error: unknown) => {
                historyWriteFailed = true;
                await releaseTurn();
                console.error("chat_history_write_failed", safeErrorCode(error) ?? "unknown_error");
              })
          : releaseTurn(),
        !direct && !failed && text.trim() && rewardSession
          ? recordServerEgg(rewardSession, "conversationalist").catch((error: unknown) => {
              rewardWriteFailed = true;
              console.error("reward_chat_event_failed", safeErrorCode(error) ?? "unknown_error");
            })
          : Promise.resolve(),
      ]);
      await record({
        outcome: failed ? "generation_error" : historyWriteFailed || rewardWriteFailed ? "log_failed" : retrieval.error ? "degraded" : "success",
        errorCode: failed ? (signal.aborted ? "cancelled" : "provider_error") : historyWriteFailed ? "history_write_failed" : rewardWriteFailed ? "reward_event_failed" : retrieval.error ?? null,
        inputTokens: totalUsage?.inputTokens ?? null,
        outputTokens: totalUsage?.outputTokens ?? null,
      });
      // eslint-disable-next-line no-console -- Numeric phase timings contain no chat content or secrets.
      console.info("chat_timing", {
        requestId,
        initialPrepMs,
        moderationMs,
        retrievalMs,
        embeddingMs: retrieval.embeddingMs ?? null,
        saveMs,
        saveBeginWaitMs,
        saveLockWaitMs,
        saveSessionMs,
        saveUserWriteMs,
        saveHistoryReadMs,
        firstTextMs,
        generationToFirstTextMs: direct || firstTextMs === null ? null : firstTextMs - generationStart,
        finishMs: Math.round(performance.now() - finishStart),
        totalMs: elapsedMs(),
      });
    };

    const timingHeaders = process.env.APP_ENV === "staging"
      ? { "Server-Timing": `prep;dur=${initialPrepMs}, safety;dur=${moderationMs}, search;dur=${retrievalMs}, save;dur=${saveMs}` }
      : undefined;
    if (fact) {
      direct = true;
      firstTextMs = elapsedMs();
      return textResponse(fact, { suggestions: suggestionsFor(fact), save: () => finishTurn(fact, "stop") }, timingHeaders);
    }

    const systemPrompt = buildSystemPrompt(
      retrieval.context,
      contextType,
      contextSlug,
      referrer,
      Boolean(retrieval.error),
      profileFacts,
      body.suggestionClicks
    );
    const selectedModel = getChatModel();
    let finishSuggestions: string[] | null = null;
    let usedTool = false;
    generationStart = elapsedMs();
    const result = streamText({
      model: selectedModel,
      instructions: systemPrompt,
      messages: toModelMessages(history),
      maxOutputTokens: MAX_OUTPUT_TOKENS,
      abortSignal: signal,
      maxRetries: 0,
      onChunk: ({ chunk }) => {
        if (firstTextMs === null && chunk.type === "text-delta" && chunk.text.trim()) firstTextMs = elapsedMs();
      },
      onStepEnd: ({ toolCalls, text, finishReason }) => {
        usedTool ||= toolCalls.length > 0;
        if (usedTool || finishReason !== "stop" || signal.aborted || retrieval.error) return;
        const suggestions = suggestionsFor(text);
        if (suggestions.length) finishSuggestions = suggestions;
      },
      onError: async () => {
        await releaseTurn();
        await record({ outcome: "generation_error", errorCode: signal.aborted ? "cancelled" : "provider_error" });
      },
      onAbort: releaseTurn,
      tools: {
        submitContactForm: tool({
          description: "Prepare a contact draft for the visitor to review. This tool never submits it or sends email. The visitor must confirm the exact draft in the UI.",
          inputSchema: z.object({
            name: z.string().trim().min(2).max(200),
            email: z.string().trim().min(3).max(320).email(),
            message: z.string().trim().min(10).max(5000),
          }).strict(),
          execute: async ({ name, email, message }) => {
            try {
              return await createContactDraft({ name, email, message }, {
                ip,
                referrer,
                conversationId: body.conversationId ?? null,
                sessionId: rewardSession,
              });
            } catch (error) {
              return { kind: "contact-draft-error", message: error instanceof Error && error.message === "rate_limited" ? "Please wait before preparing another contact draft." : "Please check the contact details and try again." };
            }
          },
        }),
      },
      stopWhen: isStepCount(2),
      onEnd: ({ text, usage, finishReason }) => finishTurn(text, finishReason, usage),
      telemetry: { isEnabled: false, functionId: `chat:${ragStrategy}` },
    });

    const stream = toUIMessageStream({
      stream: result.stream,
      sendReasoning: false,
      sendSources: false,
      messageMetadata: ({ part }) => part.type === "finish" && part.finishReason === "stop"
        ? { aiGenerated: true, ...(finishSuggestions ? { suggestions: finishSuggestions } : {}) }
        : undefined,
      onError: () => "Sorry, there was a problem generating the response.",
    });
    return applySecurityHeaders(createUIMessageStreamResponse({ stream, headers: timingHeaders }));
  } catch (error) {
    await releaseTurn();
    const code = safeErrorCode(error);
    console.error("chat_request_failed", code ?? "unknown_error");
    await record({ outcome: "request_error", errorCode: "request_failed" });
    return NextResponse.json({ error: "Failed to process chat request" }, { status: 500 });
  }
}
