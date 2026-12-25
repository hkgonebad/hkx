import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { cleanupExpiredRecords } from "@/lib/retention";
import { drainContactNotifications } from "@/lib/contact";
import { drainResumeCleanup } from "@/lib/resume-cleanup";

export const runtime = "nodejs";

async function handle(request: Request) {
  const secret = process.env.CRON_SECRET;
  const authorization = request.headers.get("authorization") || "";
  const expected = secret ? `Bearer ${secret}` : "";
  const actualBytes = Buffer.from(authorization);
  const expectedBytes = Buffer.from(expected);
  if (!secret || Buffer.byteLength(secret, "utf8") < 32 || actualBytes.length !== expectedBytes.length || !timingSafeEqual(actualBytes, expectedBytes)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const deleted = await cleanupExpiredRecords();
    const [notifications, resumeCleanup] = await Promise.all([
      drainContactNotifications(),
      drainResumeCleanup(),
    ]);
    return NextResponse.json({ notificationsProcessed: notifications, resumeCleanup, deleted });
  } catch {
    return NextResponse.json({ error: "Maintenance unavailable" }, { status: 503 });
  }
}

export const GET = handle;
export const POST = handle;
