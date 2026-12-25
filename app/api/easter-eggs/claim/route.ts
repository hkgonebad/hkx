import { EGG_IDS } from "@/lib/easter-eggs";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getClientIp, hashIp } from "@/lib/chat-hashing";
import { readBoundedJson } from "@/lib/request-body";
import { createRateLimiter } from "@/lib/rate-limit";
import { isAllowedChatOrigin } from "@/lib/chat-security";
import { createRewardClaim, getRewardSession } from "@/lib/reward-service";
const limiter = createRateLimiter({ scope: "easter-egg-claim", windowMs: 60_000, maxRequests: 3 });
const schema = z
  .object({
    name: z.string().trim().min(2).max(200),
    email: z.string().trim().min(3).max(320).email(),
    siteType: z.string().trim().max(500).optional().default(""),
    message: z.string().trim().max(5000).optional().default(""),
    website: z.string().max(500).optional(),
  })
  .strict();
const headers = { "Cache-Control": "no-store" };
export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin || !isAllowedChatOrigin(origin))
    return NextResponse.json({ error: "Origin not allowed" }, { status: 403, headers });
  const sessionId = getRewardSession(request);
  if (!sessionId) return NextResponse.json({ error: "Refresh progress first" }, { status: 400, headers });
  let body: unknown;
  try {
    body = await readBoundedJson(request, 16 * 1024);
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400, headers });
  }
  const p = schema.safeParse(body);
  if (!p.success)
    return NextResponse.json({ error: "Please check the request details" }, { status: 400, headers });
  if (p.data.website?.trim())
    return NextResponse.json({ error: "Unable to submit this request" }, { status: 400, headers });
  try {
    const l = await limiter.checkPersistent(hashIp(getClientIp(request.headers)));
    if (!l.allowed)
      return NextResponse.json(
        { error: "Too many requests" },
        { status: 429, headers: { ...headers, "Retry-After": String(Math.ceil(l.retryAfterMs / 1000)) } }
      );
    const claim = await createRewardClaim({
      sessionId,
      name: p.data.name,
      email: p.data.email,
      siteType: p.data.siteType || null,
      message: p.data.message || null,
      ip: getClientIp(request.headers),
    });
    return NextResponse.json(
      {
        saved: true,
        claimId: claim.id,
        status: claim.status,
        approvalRequired: true,
        duplicate: claim.duplicate,
        message: "Request saved. Hari will review it. A reward is not guaranteed.",
      },
      { status: claim.duplicate ? 200 : 201, headers }
    );
  } catch (e) {
    const code = e instanceof Error ? e.message : "";
    const status = code === "not_eligible" ? 400 : code === "rate_limited" ? 429 : 503;
    return NextResponse.json(
      {
        error:
          status === 400
            ? `Complete all ${EGG_IDS.length} activities within 30 days, including an AI reply and a confirmed contact message.`
            : status === 429
              ? "A review request was already saved recently. Please try again later."
              : "Could not save the review request",
      },
      { status, headers }
    );
  }
}
