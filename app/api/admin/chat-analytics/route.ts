import { NextResponse } from "next/server";
import sql from "@/lib/db";
import { apiError } from "@/lib/admin-content";

export async function GET(request: Request) {
  const rawDays = new URL(request.url).searchParams.get("days") ?? "30";
  if (!/^\d+$/.test(rawDays)) return NextResponse.json({ error: "Invalid date range" }, { status: 400 });
  const days = Number(rawDays);
  if (!Number.isSafeInteger(days) || days < 1 || days > 90) {
    return NextResponse.json({ error: "Date range must be between 1 and 90 days" }, { status: 400 });
  }

  try {
    const [summaryRows, modelBreakdown, dailyUsage, recentMetrics] = await Promise.all([
      sql`
        SELECT
          count(*) AS total_requests,
          count(*) FILTER (WHERE outcome = 'success') AS successful,
          count(*) FILTER (WHERE outcome = 'degraded') AS degraded,
          count(*) FILTER (WHERE outcome = 'log_failed') AS log_failures,
          count(*) FILTER (WHERE outcome IN ('request_error', 'generation_error', 'safety_unavailable') OR (outcome IS NULL AND error IS NOT NULL)) AS errors,
          count(*) FILTER (WHERE outcome = 'safety_unavailable') AS safety_unavailable,
          count(*) FILTER (WHERE outcome = 'generation_error') AS generation_errors,
          count(*) FILTER (WHERE outcome = 'request_error') AS request_errors,
          count(*) FILTER (WHERE was_injection_blocked OR outcome = 'blocked') AS injection_blocked,
          count(*) FILTER (WHERE was_rate_limited OR outcome = 'rate_limited') AS rate_limited,
          count(*) FILTER (WHERE outcome IS NULL) AS unknown_outcome,
          coalesce(sum(prompt_tokens), 0) AS total_prompt_tokens,
          coalesce(sum(completion_tokens), 0) AS total_completion_tokens,
          coalesce(sum(total_tokens), 0) AS total_tokens,
          round(avg(response_time_ms)) AS avg_response_ms,
          round(percentile_cont(0.95) WITHIN GROUP (ORDER BY response_time_ms)) AS p95_response_ms,
          count(DISTINCT session_id) AS unique_sessions
        FROM chat_metrics
        WHERE created_at >= now() - make_interval(days => ${days})
      `,
      sql`
        SELECT model, provider, count(*) AS requests,
               coalesce(sum(total_tokens), 0) AS tokens,
               round(avg(response_time_ms)) AS avg_ms,
               count(*) FILTER (WHERE outcome = 'success') AS successful,
               count(*) FILTER (WHERE outcome = 'degraded') AS degraded,
               count(*) FILTER (WHERE outcome IN ('request_error', 'generation_error', 'safety_unavailable', 'log_failed')) AS errors
        FROM chat_metrics
        WHERE created_at >= now() - make_interval(days => ${days}) AND model <> 'none'
        GROUP BY model, provider
        ORDER BY count(*) DESC
      `,
      sql`
        SELECT date_trunc('day', created_at)::date AS day,
               count(*) AS requests, coalesce(sum(total_tokens), 0) AS tokens,
               round(avg(response_time_ms)) AS avg_ms,
               count(*) FILTER (WHERE outcome = 'success') AS successful,
               count(*) FILTER (WHERE outcome = 'degraded') AS degraded,
               count(*) FILTER (WHERE outcome IN ('request_error', 'generation_error', 'safety_unavailable', 'log_failed')) AS errors
        FROM chat_metrics
        WHERE created_at >= now() - make_interval(days => ${days})
        GROUP BY day ORDER BY day ASC
      `,
      sql`
        SELECT id, model, provider, prompt_tokens, completion_tokens, total_tokens,
               response_time_ms, rag_matches, rag_strategy, was_injection_blocked,
               error, outcome, error_code, created_at
        FROM chat_metrics
        WHERE created_at >= now() - make_interval(days => ${days})
        ORDER BY created_at DESC LIMIT 50
      `,
    ]);
    return NextResponse.json({ period: { days }, summary: summaryRows[0], modelBreakdown, dailyUsage, recentMetrics });
  } catch (error) {
    return apiError(error, "admin/chat-analytics GET");
  }
}
