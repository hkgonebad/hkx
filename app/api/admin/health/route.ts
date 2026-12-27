import { NextResponse } from "next/server";
import { generateText } from "ai";
import { createHash } from "node:crypto";
import { z } from "zod";
import { AI_CONFIG } from "@/lib/constants";
import { getClientIp, hashIp } from "@/lib/chat-hashing";
import { getChatModel, createEmbedding } from "@/lib/ai-service";
import { moderateContent } from "@/lib/content-moderation";
import { readBoundedJson } from "@/lib/request-body";
import { canServePrivateMedia, isSharedProductionMedia } from "@/lib/r2";
import { BIO_VERSION } from "@/lib/rag/bio";
import { getDatabaseOptions } from "@/lib/db-config";

export const runtime = "nodejs";
export const maxDuration = 60;

const emptyBody = z.object({}).strict();
const status = (ready: boolean): "configured" | "missing" => ready ? "configured" : "missing";

function configStatus() {
  const mailSet = Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS && process.env.NOTIFICATION_EMAIL);
  const hashLength = process.env.CHAT_HASH_SECRET ? Buffer.byteLength(process.env.CHAT_HASH_SECRET, "utf8") : 0;
  return {
    aiApiKey: status(Boolean(process.env.AI_API_KEY)),
    mail: status(mailSet),
    ...(isSharedProductionMedia()
      ? { sharedMedia: status(canServePrivateMedia()) }
      : process.env.NODE_ENV === "development" && process.env.LOCAL_MEDIA === "true"
      ? { localMedia: status(Boolean(!process.env.R2_ACCOUNT_ID && process.env.LOCAL_MEDIA_USER && process.env.LOCAL_MEDIA_PASSWORD)) }
      : process.env.APP_ENV === "staging"
        ? { stagingMedia: status(canServePrivateMedia()) }
      : { r2: status(Boolean(process.env.R2_ACCOUNT_ID && process.env.R2_BUCKET_NAME && process.env.R2_ACCESS_KEY_ID && process.env.R2_SECRET_ACCESS_KEY && process.env.R2_PUBLIC_URL)) }),
    chatHashSecret: hashLength >= 32 ? "configured" : "missing_or_short",
    cronSecret: (process.env.CRON_SECRET ? Buffer.byteLength(process.env.CRON_SECRET, "utf8") : 0) >= 32 ? "configured" : "missing_or_short",
  };
}

async function databaseHealth() {
  if (!process.env.DATABASE_URL) return { status: "unavailable", tls: "unknown" } as const;
  try {
    const { default: sql } = await import("@/lib/db");
    const [row] = await sql`SELECT current_database() AS database, (SELECT ssl FROM pg_stat_ssl WHERE pid = pg_backend_pid()) AS ssl`;
    const ssl = getDatabaseOptions(process.env.DATABASE_URL).ssl;
    const tls = row.ssl !== true ? row.ssl === false ? "unencrypted" as const : "unknown" as const
      : typeof ssl === "object" && ssl.rejectUnauthorized === true ? "verified" as const : "encrypted" as const;
    return { status: tls === "verified" ? "healthy" as const : "degraded" as const, tls };
  } catch {
    return { status: "unavailable" as const, tls: "unknown" as const };
  }
}

async function knowledgeHealth() {
  try {
    const { default: sql } = await import("@/lib/db");
    const [row] = await sql`
      WITH eligible AS (
        SELECT 'project'::text AS type, 'db:project:' || slug AS source, to_char(updated_at AT TIME ZONE 'UTC','YYYYMMDDHH24MISS.US') AS version FROM projects WHERE show = true
        UNION ALL SELECT 'blog', 'db:blog:' || slug, to_char(updated_at AT TIME ZONE 'UTC','YYYYMMDDHH24MISS.US') FROM blogs WHERE published = true
        UNION ALL SELECT 'experience', 'db:experience:' || slug, to_char(updated_at AT TIME ZONE 'UTC','YYYYMMDDHH24MISS.US') FROM experiences
        UNION ALL SELECT 'skill', 'db:skill:' || id::text, to_char(updated_at AT TIME ZONE 'UTC','YYYYMMDDHH24MISS.US') FROM skills
        UNION ALL SELECT 'personal', 'bio:intro', ${BIO_VERSION}::text
      ), indexed AS (
        SELECT k.id, k.created_at, e.source AS matched,
          k.metadata->>'embeddingModel' = ${AI_CONFIG.models.embedding} AS current_model
        FROM knowledge_base k LEFT JOIN eligible e ON k.type = e.type
          AND k.source = e.source AND k.metadata->>'sourceVersion' = e.version
        WHERE k.type IS DISTINCT FROM 'resume'
      )
      SELECT count(*)::int AS total_chunks,
        count(*) FILTER (WHERE current_model)::int AS current_model_chunks,
        count(*) FILTER (WHERE current_model IS NOT TRUE)::int AS model_mismatch_chunks,
        count(*) FILTER (WHERE matched IS NULL)::int AS stale_source_chunks,
        max(created_at) AS last_indexed_at,
        (SELECT count(*) FROM eligible) - count(DISTINCT matched) FILTER (WHERE current_model) AS missing_source_count
      FROM indexed
    `;
    const current = Number(row.currentModelChunks);
    const total = Number(row.totalChunks);
    const stale = Number(row.staleSourceChunks);
    const missing = Number(row.missingSourceCount);
    return {
      status: total > 0 && current === total && stale === 0 && missing === 0 ? "healthy" as const : "degraded" as const,
      totalChunks: total,
      currentModelChunks: current,
      modelMismatchChunks: Number(row.modelMismatchChunks),
      staleSourceChunks: stale,
      missingSourceCount: missing,
      embeddingModel: AI_CONFIG.models.embedding,
      lastIndexedAt: row.lastIndexedAt ? new Date(row.lastIndexedAt).toISOString() : null,
    };
  } catch {
    return { status: "unavailable" as const, totalChunks: null, currentModelChunks: null, modelMismatchChunks: null, staleSourceChunks: null, missingSourceCount: null, embeddingModel: AI_CONFIG.models.embedding, lastIndexedAt: null };
  }
}

export async function GET() {
  const [database, knowledge] = await Promise.all([databaseHealth(), knowledgeHealth()]);
  const config = configStatus();
  const configReady = Object.entries(config).every(([key, value]) => key === "mail" || value === "configured");
  const overall = database.status === "unavailable" ? "unavailable" : database.status === "healthy" && knowledge.status === "healthy" && configReady ? "healthy" : "degraded";
  return NextResponse.json({ overall, database, knowledge, config, provider: "not checked" }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await readBoundedJson(request, 2 * 1024);
  } catch (error) {
    const tooLarge = error instanceof Error && error.message === "body_too_large";
    return NextResponse.json({ error: tooLarge ? "Request is too large" : "Invalid request" }, { status: tooLarge ? 413 : 400, headers: { "Cache-Control": "private, no-store" } });
  }
  if (!emptyBody.safeParse(body).success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  if (!process.env.DATABASE_URL) return NextResponse.json({ error: "Admin checks are unavailable" }, { status: 503 });
  if (!process.env.CHAT_HASH_SECRET || Buffer.byteLength(process.env.CHAT_HASH_SECRET, "utf8") < 32) return NextResponse.json({ error: "Admin checks are unavailable" }, { status: 503 });

  const ipHash = hashIp(getClientIp(request.headers));
  try {
    const { default: sql } = await import("@/lib/db");
    const windowMs = 60 * 60_000;
    const windowStart = new Date(Math.floor(Date.now() / windowMs) * windowMs);
    const keyHash = createHash("sha256").update(`admin-health-check\0${ipHash}`).digest("hex");
    const allowed = await sql`
      INSERT INTO chat_rate_limits (key_hash, window_started_at, request_count)
      VALUES (${keyHash}, ${windowStart}, 1)
      ON CONFLICT (key_hash, window_started_at)
      DO UPDATE SET request_count = chat_rate_limits.request_count + 1
      WHERE chat_rate_limits.request_count < 2
      RETURNING request_count
    `;
    if (!allowed.length) return NextResponse.json({ error: "AI check limit reached. Try again in an hour." }, { status: 429 });
  } catch {
    return NextResponse.json({ error: "Admin checks are unavailable" }, { status: 503 });
  }

  const signal = AbortSignal.timeout(18_000);
  const [safety, chat, embedding] = await Promise.all([
    moderateContent("I enjoy building accessible websites and helping teams.", { signal }).then((result) => result.available && !result.flagged ? "healthy" as const : "unavailable" as const).catch(() => "unavailable" as const),
    generateText({ model: getChatModel(), instructions: "This is a synthetic service check. Do not use outside information.", prompt: "Reply exactly: HEALTHY", maxOutputTokens: 8, maxRetries: 0, abortSignal: signal }).then((result) => result.text.trim() === "HEALTHY" ? "healthy" as const : "unavailable" as const).catch(() => "unavailable" as const),
    createEmbedding("Synthetic health check text. No visitor or portfolio data.", { signal }).then((vector) => vector.length === 1536 ? "healthy" as const : "unavailable" as const).catch(() => "unavailable" as const),
  ]);
  const ok = safety === "healthy" && chat === "healthy" && embedding === "healthy";
  return NextResponse.json({ status: ok ? "healthy" : "degraded", provider: ok ? "checked" : "unavailable", checks: { safety, chat, embedding } }, { headers: { "Cache-Control": "private, no-store" } });
}
