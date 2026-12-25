/** Track one bounded analytics event. */

import { NextResponse } from "next/server";
import { z } from "zod";
import sql from "@/lib/db";
import { ANALYTICS_EVENTS } from "@/lib/constants";
import { getClientIp, hashIp, hashUserAgent } from "@/lib/chat-hashing";
import { readBoundedJson } from "@/lib/request-body";
import { createRateLimiter } from "@/lib/rate-limit";
import { parseUserAgent } from "@/lib/ua-parser";

const analyticsLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 30 });
const scalar = z.union([z.string().max(512), z.number().finite(), z.boolean(), z.null()]);
const eventDataSchema = z.record(z.string().min(1).max(64), scalar).refine(
  (value) => Object.keys(value).length <= 20,
  "Too many event fields"
);
const requestSchema = z.object({
  sessionId: z.string().min(1).max(100),
  eventType: z.enum(Object.values(ANALYTICS_EVENTS) as [string, ...string[]]),
  eventData: eventDataSchema.optional().default({}),
  pageUrl: z.string().max(2048).optional().nullable(),
  referrer: z.string().max(2048).optional().nullable(),
  // These remain accepted for older clients, but the server never trusts them.
  deviceType: z.string().max(32).optional(),
  browser: z.string().max(100).optional(),
  os: z.string().max(100).optional(),
  userAgent: z.string().max(512).optional(),
}).strip();

function safeUrl(value: string | null | undefined, originOnly = false): string | null {
  if (!value) return null;
  if (value.startsWith("/") && !value.startsWith("//")) {
    const path = value.split(/[?#]/, 1)[0];
    return path || "/";
  }
  try {
    const url = new URL(value);
    if ((url.protocol !== "http:" && url.protocol !== "https:") || url.username || url.password) return null;
    return originOnly ? url.origin : `${url.origin}${url.pathname}`;
  } catch {
    return null;
  }
}

export async function POST(req: Request) {
  let parsed: z.infer<typeof requestSchema>;
  try {
    const body = await readBoundedJson(req, 16 * 1024);
    const result = requestSchema.safeParse(body);
    if (!result.success) return NextResponse.json({ error: "Invalid analytics event" }, { status: 400 });
    parsed = result.data;
  } catch (error) {
    const tooLarge = error instanceof RangeError || (error instanceof Error && error.message === "body_too_large");
    return NextResponse.json(
      { error: tooLarge ? "Request body too large" : "Invalid analytics event" },
      { status: tooLarge ? 413 : 400 }
    );
  }

  try {
    const ip = getClientIp(req.headers);
    const limit = await analyticsLimiter.checkPersistent(hashIp(ip));
    if (!limit.allowed) {
      return NextResponse.json(
        { error: "Too many requests" },
        { status: 429, headers: { "Retry-After": String(Math.ceil(limit.retryAfterMs / 1000)) } }
      );
    }

    const userAgent = req.headers.get("user-agent")?.slice(0, 512) ?? "";
    const parsedAgent = parseUserAgent(userAgent);
    await sql`
      INSERT INTO analytics_events (
        session_id, event_type, event_data, user_agent,
        ip_address, referrer, page_url, device_type, browser, os
      ) VALUES (
        ${parsed.sessionId}, ${parsed.eventType}, ${sql.json(parsed.eventData)},
        ${userAgent ? hashUserAgent(userAgent) : null}, ${hashIp(ip)},
        ${safeUrl(parsed.referrer, true)}, ${safeUrl(parsed.pageUrl)},
        ${parsedAgent.deviceType}, ${parsedAgent.browser}, ${parsedAgent.os}
      )
    `;
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: "Failed to track event" }, { status: 500 });
  }
}
