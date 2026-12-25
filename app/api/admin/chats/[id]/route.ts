import { NextResponse } from "next/server";
import { z } from "zod";
import sql from "@/lib/db";
import { apiError } from "@/lib/admin-content";

const idSchema = z.string().uuid();
const pageSchema = z.string().regex(/^\d+$/).transform(Number).refine((value) => Number.isSafeInteger(value) && value >= 1 && value <= 10_000);
const limitSchema = z.string().regex(/^\d+$/).transform(Number).refine((value) => Number.isSafeInteger(value) && value >= 1 && value <= 100);

function pagination(params: URLSearchParams, name: string, defaultValue: number, schema: typeof pageSchema | typeof limitSchema) {
  const raw = params.get(name);
  if (raw === null) return defaultValue;
  const result = schema.safeParse(raw);
  return result.success ? result.data : null;
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id: rawId } = await params;
  const valid = idSchema.safeParse(rawId);
  if (!valid.success) return NextResponse.json({ error: "Invalid chat id" }, { status: 400 });
  try {
    const deleted = await sql`DELETE FROM chat_sessions WHERE id = ${valid.data} RETURNING id`;
    if (!deleted.length) return NextResponse.json({ error: "Chat not found" }, { status: 404 });
    return NextResponse.json({ deleted: deleted.length });
  } catch (error) {
    return apiError(error, "admin/chats DELETE item");
  }
}

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id: rawId } = await params;
  const parsedId = idSchema.safeParse(rawId);
  if (!parsedId.success) return NextResponse.json({ error: "Invalid chat id" }, { status: 400 });
  const url = new URL(request.url);
  const messagesPage = pagination(url.searchParams, "messagesPage", 1, pageSchema);
  const messagesLimit = pagination(url.searchParams, "messagesLimit", 50, limitSchema);
  const metricsPage = pagination(url.searchParams, "metricsPage", 1, pageSchema);
  const metricsLimit = pagination(url.searchParams, "metricsLimit", 50, limitSchema);
  if (!messagesPage || !messagesLimit || !metricsPage || !metricsLimit) {
    return NextResponse.json({ error: "Invalid detail page or limit" }, { status: 400 });
  }

  try {
    const id = parsedId.data;
    const [[session]] = await Promise.all([
      sql`SELECT id, session_id, conversation_id, title, ip_address, user_agent, device_type, browser, os, referrer, context, message_count, created_at, updated_at FROM chat_sessions WHERE id = ${id}`,
    ]);
    if (!session) return NextResponse.json({ error: "Chat not found" }, { status: 404 });

    const messageOffset = (messagesPage - 1) * messagesLimit;
    const metricOffset = (metricsPage - 1) * metricsLimit;
    const [[messages, [messageCount]], [metrics, [metricCount]]] = await Promise.all([
      Promise.all([
        sql`SELECT id, role, content, created_at FROM chat_messages WHERE chat_session_id = ${id} ORDER BY created_at ASC, id ASC LIMIT ${messagesLimit + 1} OFFSET ${messageOffset}`,
        sql`SELECT count(*)::bigint AS total FROM chat_messages WHERE chat_session_id = ${id}`,
      ]),
      Promise.all([
        sql`SELECT id, model, provider, prompt_tokens, completion_tokens, total_tokens, response_time_ms, rag_matches, rag_strategy, was_injection_blocked, error, outcome, error_code, created_at FROM chat_metrics WHERE chat_session_id = ${id} ORDER BY created_at ASC, id ASC LIMIT ${metricsLimit + 1} OFFSET ${metricOffset}`,
        sql`SELECT count(*)::bigint AS total FROM chat_metrics WHERE chat_session_id = ${id}`,
      ]),
    ]);
    const messagesHasMore = messages.length > messagesLimit;
    const metricsHasMore = metrics.length > metricsLimit;
    if (messagesHasMore) messages.pop();
    if (metricsHasMore) metrics.pop();
    return NextResponse.json({
      session,
      messages,
      metrics,
      messagesPagination: { page: messagesPage, limit: messagesLimit, total: Number(messageCount.total), hasMore: messagesHasMore },
      metricsPagination: { page: metricsPage, limit: metricsLimit, total: Number(metricCount.total), hasMore: metricsHasMore },
    });
  } catch (error) {
    return apiError(error, "admin/chats GET item");
  }
}
