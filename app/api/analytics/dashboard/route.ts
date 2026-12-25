import { NextResponse } from "next/server";
import { ANALYTICS_EVENTS } from "@/lib/constants";
import sql from "@/lib/db";

const MAX_EVENTS = 500;
const instantPattern = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}:\d{2})(?:\.(\d{1,6}))?Z$/;

function parseInstant(value: string | null): string | null | false {
  if (value === null) return null;
  const match = instantPattern.exec(value);
  if (!match || match[1].startsWith("0000")) return false;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 19) !== `${match[1]}T${match[2]}`) return false;
  return value;
}

function humanizeEvent(value: string): string {
  return value.replace(/_/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const fromValues = url.searchParams.getAll("from");
  const toValues = url.searchParams.getAll("to");
  if (fromValues.length > 1 || toValues.length > 1 || fromValues[0] === "" || toValues[0] === "") {
    return NextResponse.json({ error: "Invalid date range" }, { status: 400 });
  }

  const from = parseInstant(fromValues[0] ?? null);
  const to = parseInstant(toValues[0] ?? null);
  const fromKey = from && instantPattern.exec(from);
  const toKey = to && instantPattern.exec(to);
  const fromSortKey = fromKey && `${fromKey[1]}T${fromKey[2]}.${(fromKey[3] ?? "").padEnd(9, "0")}`;
  const toSortKey = toKey && `${toKey[1]}T${toKey[2]}.${(toKey[3] ?? "").padEnd(9, "0")}`;
  if (from === false || to === false || (fromSortKey && toSortKey && fromSortKey >= toSortKey)) {
    return NextResponse.json({ error: "Invalid date range" }, { status: 400 });
  }

  try {
    const result = await sql.begin(async (tx) => {
      await tx`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY`;
      const events = await tx`
        SELECT id, session_id, event_type, event_data, device_type, browser, os, page_url, created_at
        FROM analytics_events
        WHERE (${from}::timestamptz IS NULL OR created_at >= ${from}::timestamptz)
          AND (${to}::timestamptz IS NULL OR created_at < ${to}::timestamptz)
        ORDER BY created_at DESC, id DESC
        LIMIT ${MAX_EVENTS + 1}
      `;
      const [counts] = await tx`
        SELECT
          count(*) AS total_events,
          count(*) FILTER (WHERE event_type = ${ANALYTICS_EVENTS.PAGE_VIEW}) AS page_views,
          count(*) FILTER (WHERE event_type = ${ANALYTICS_EVENTS.CHAT_STARTED}) AS chat_started,
          count(*) FILTER (WHERE event_type = ${ANALYTICS_EVENTS.CHAT_MESSAGE_SENT}) AS messages_sent,
          count(*) FILTER (WHERE event_type = ${ANALYTICS_EVENTS.EXPERIENCE_CLICKED}) AS experience_clicks,
          count(*) FILTER (WHERE event_type = ${ANALYTICS_EVENTS.WA_SESSION_STARTED}) AS wa_sessions,
          count(*) FILTER (WHERE event_type = ${ANALYTICS_EVENTS.WA_AI_VERDICT}) AS wa_ai_verdicts,
          count(DISTINCT session_id) AS unique_sessions,
          count(*) FILTER (WHERE device_type = 'desktop') AS desktop,
          count(*) FILTER (WHERE device_type = 'mobile') AS mobile,
          count(*) FILTER (WHERE device_type = 'tablet') AS tablet,
          count(*) FILTER (WHERE device_type IS NULL OR device_type NOT IN ('desktop', 'mobile', 'tablet')) AS unknown_device
        FROM analytics_events
        WHERE (${from}::timestamptz IS NULL OR created_at >= ${from}::timestamptz)
          AND (${to}::timestamptz IS NULL OR created_at < ${to}::timestamptz)
      `;
      const [chatCount] = await tx`
        SELECT count(*) AS total FROM chat_sessions
        WHERE (${from}::timestamptz IS NULL OR created_at >= ${from}::timestamptz)
          AND (${to}::timestamptz IS NULL OR created_at < ${to}::timestamptz)
      `;
      const browserRows = await tx`
        SELECT coalesce(browser, 'unknown') AS name, count(*) AS value
        FROM analytics_events
        WHERE (${from}::timestamptz IS NULL OR created_at >= ${from}::timestamptz)
          AND (${to}::timestamptz IS NULL OR created_at < ${to}::timestamptz)
        GROUP BY coalesce(browser, 'unknown')
        ORDER BY count(*) DESC, coalesce(browser, 'unknown')
      `;
      const timeline = await tx`
        SELECT to_char((created_at AT TIME ZONE 'UTC')::date, 'YYYY-MM-DD') AS date, count(*) AS count
        FROM analytics_events
        WHERE (${from}::timestamptz IS NULL OR created_at >= ${from}::timestamptz)
          AND (${to}::timestamptz IS NULL OR created_at < ${to}::timestamptz)
        GROUP BY (created_at AT TIME ZONE 'UTC')::date
        ORDER BY (created_at AT TIME ZONE 'UTC')::date
      `;
      const eventTypes = await tx`
        SELECT event_type AS name, count(*) AS value
        FROM analytics_events
        WHERE (${from}::timestamptz IS NULL OR created_at >= ${from}::timestamptz)
          AND (${to}::timestamptz IS NULL OR created_at < ${to}::timestamptz)
        GROUP BY event_type
        ORDER BY count(*) DESC, event_type
      `;
      return { events, counts, chatCount, browserRows, timeline, eventTypes };
    });

    const { events, counts, chatCount, browserRows, timeline, eventTypes } = result;
    return NextResponse.json({
      events: events.slice(0, MAX_EVENTS),
      summary: {
        totalEvents: Number(counts.totalEvents),
        pageViews: Number(counts.pageViews),
        chatStarted: Number(counts.chatStarted),
        chatSessions: Number(chatCount.total),
        messagesSent: Number(counts.messagesSent),
        experienceClicks: Number(counts.experienceClicks),
        waSessions: Number(counts.waSessions),
        waAiVerdicts: Number(counts.waAiVerdicts),
        uniqueSessions: Number(counts.uniqueSessions),
        deviceBreakdown: {
          desktop: Number(counts.desktop),
          mobile: Number(counts.mobile),
          tablet: Number(counts.tablet),
          unknown: Number(counts.unknownDevice),
        },
        browserBreakdown: Object.fromEntries(browserRows.map((row) => [row.name, Number(row.value)])),
      },
      timeline: timeline.map((row) => ({ date: row.date, count: Number(row.count) })),
      eventTypes: eventTypes.map((row) => ({ name: humanizeEvent(row.name), value: Number(row.value) })),
      eventsTruncated: events.length > MAX_EVENTS,
    });
  } catch {
    return NextResponse.json({ error: "Failed to fetch analytics" }, { status: 500 });
  }
}
