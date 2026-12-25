import { NextResponse } from "next/server";
import { z } from "zod";
import { getClientIp, hashIp } from "@/lib/chat-hashing";
import { readBoundedJson } from "@/lib/request-body";
import { createRateLimiter } from "@/lib/rate-limit";
import { isAllowedChatOrigin } from "@/lib/chat-security";
import { EASTER_EGG_CONFIG } from "@/lib/constants";
import { EGG_IDS } from "@/lib/easter-eggs";
import {
  beginRewardTask,
  newRewardSession,
  finishRewardTask,
  getRewardSession,
  rewardSnapshot,
  visitRewardRoute,
} from "@/lib/reward-service";
const limiter = createRateLimiter({ scope: "easter-egg-progress", windowMs: 60_000, maxRequests: 60 });
const headers = { "Cache-Control": "no-store" };
const schema = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("visit"),
      route: z.enum(EASTER_EGG_CONFIG.requiredRoutes),
      proof: z.string().length(54),
    })
    .strict(),
  z.object({ action: z.literal("begin"), eggId: z.enum(EGG_IDS) }).strict(),
  z
    .object({
      action: z.literal("finish"),
      eggId: z.enum(EGG_IDS),
      token: z.string().regex(/^[\w-]{32}$/),
      answer: z.string().max(32).optional(),
    })
    .strict(),
]);
function allowedOrigin(request: Request) {
  const origin = request.headers.get("origin");
  return !!origin && isAllowedChatOrigin(origin);
}
export async function GET(request: Request) {
  if (
    request.headers.get("sec-fetch-site") === "cross-site" ||
    (request.headers.has("origin") && !allowedOrigin(request))
  ) {
    return NextResponse.json({ error: "Origin not allowed" }, { status: 403, headers });
  }
  try {
    const limit = await limiter.checkPersistent(hashIp(getClientIp(request.headers)));
    if (!limit.allowed) return NextResponse.json({ error: "Too many requests" }, { status: 429, headers });
    const sessionId = getRewardSession(request);
    if (sessionId) return NextResponse.json(await rewardSnapshot(sessionId), { headers });
    const { cookie } = newRewardSession();
    return NextResponse.json(
      { completions: [], claimedAt: null, routes: [] },
      {
        headers: { ...headers, "Set-Cookie": cookie },
      }
    );
  } catch {
    return NextResponse.json({ error: "Progress is unavailable" }, { status: 503, headers });
  }
}

export async function POST(request: Request) {
  if (!allowedOrigin(request))
    return NextResponse.json({ error: "Origin not allowed" }, { status: 403, headers });
  const sessionId = getRewardSession(request);
  if (!sessionId) return NextResponse.json({ error: "Refresh progress first" }, { status: 400, headers });
  let body: unknown;
  try {
    body = await readBoundedJson(request, 2048);
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400, headers });
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400, headers });
  try {
    const limit = await limiter.checkPersistent(hashIp(getClientIp(request.headers)));
    if (!limit.allowed)
      return NextResponse.json(
        { error: "Too many requests" },
        { status: 429, headers: { ...headers, "Retry-After": String(Math.ceil(limit.retryAfterMs / 1000)) } }
      );
    const action = parsed.data;
    if (action.action === "visit") await visitRewardRoute(sessionId, action.route, action.proof);
    else if (action.action === "begin")
      return NextResponse.json(await beginRewardTask(sessionId, action.eggId), { headers });
    else await finishRewardTask(sessionId, action.eggId, action.token, action.answer);
    return NextResponse.json(await rewardSnapshot(sessionId), { headers });
  } catch (error) {
    const code = error instanceof Error ? error.message : "";
    const status =
      code === "invalid_task" || code === "invalid_route" || code === "wrong_answer"
        ? 400
        : code === "stale_token"
          ? 409
          : code === "too_fast"
            ? 422
            : 503;
    return NextResponse.json(
      { error: status === 503 ? "Could not save progress" : code.replaceAll("_", " ") },
      { status, headers }
    );
  }
}
