import { NextResponse } from "next/server";
import { z } from "zod";
import { getRewardSession } from "@/lib/reward-service";
import { createContactDraft, confirmContactDraft } from "@/lib/contact";
import { getClientIp, hashIp, hashUserAgent, logAbuse } from "@/lib/chat-hashing";
import { isAllowedChatOrigin } from "@/lib/chat-security";
import { readBoundedJson } from "@/lib/request-body";

const requestSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("draft"),
    name: z.unknown(),
    email: z.unknown(),
    message: z.unknown(),
    referrer: z.string().max(100).optional(),
    conversationId: z.string().max(100).optional(),
  }),
  z.object({ action: z.literal("confirm"), draftId: z.string().uuid() }),
]);

export const runtime = "nodejs";

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  const ip = getClientIp(request.headers);
  const ipHash = hashIp(ip);
  const uaHash = hashUserAgent(request.headers.get("user-agent") || "");
  if (origin && !isAllowedChatOrigin(origin)) {
    logAbuse(ipHash, uaHash, "cors_origin");
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const length = Number(request.headers.get("content-length"));
  if (Number.isFinite(length) && length > 16 * 1024) {
    logAbuse(ipHash, uaHash, "body_too_large");
    return NextResponse.json({ error: "Request body too large" }, { status: 413 });
  }

  let parsed: z.infer<typeof requestSchema>;
  try {
    const body = await readBoundedJson(request, 16 * 1024);
    const result = requestSchema.safeParse(body);
    if (!result.success) return NextResponse.json({ error: "Invalid contact request" }, { status: 400 });
    parsed = result.data;
  } catch (error) {
    const tooLarge = error instanceof Error && error.message === "body_too_large";
    if (tooLarge) logAbuse(ipHash, uaHash, "body_too_large");
    return NextResponse.json(
      { error: tooLarge ? "Request body too large" : "Invalid contact request" },
      { status: tooLarge ? 413 : 400 }
    );
  }

  try {
    if (parsed.action === "draft") {
      const draft = await createContactDraft({
        name: parsed.name,
        email: parsed.email,
        message: parsed.message,
      }, {
        ip,
        referrer: parsed.referrer,
        conversationId: parsed.conversationId,
        sessionId: getRewardSession(request),
      });
      return NextResponse.json(draft, { status: 201 });
    }
    const result = await confirmContactDraft(parsed.draftId, ip, getRewardSession(request));
    return NextResponse.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "rate_limited") {
      const retryAfterMs = Number((error as { retryAfterMs?: number }).retryAfterMs) || 0;
      logAbuse(ipHash, uaHash, "contact_spam");
      return NextResponse.json(
        { error: "Too many contact requests. Please try again later." },
        { status: 429, headers: { "Retry-After": String(Math.ceil(retryAfterMs / 1000)) } }
      );
    }
    if (message === "draft_not_found") return NextResponse.json({ error: "Contact draft was not found" }, { status: 404 });
    if (message === "draft_expired") return NextResponse.json({ error: "Contact draft expired. Please prepare it again." }, { status: 410 });
    if (error instanceof z.ZodError) return NextResponse.json({ error: "Please check your name, email, and message." }, { status: 400 });
    return NextResponse.json({ error: "Could not save this contact draft." }, { status: 500 });
  }
}
