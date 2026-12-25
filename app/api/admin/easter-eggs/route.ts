import { NextResponse } from "next/server";
import { z } from "zod";
import sql from "@/lib/db";
import { apiError, idSchema, readJson } from "@/lib/admin-content";

const updateSchema = z.object({
  id: idSchema,
  status: z.enum(["pending", "verified", "in_progress", "completed", "rejected", "expired"]).optional(),
  adminNotes: z.string().max(20_000).nullable().optional(),
}).strict().refine((body) => body.status !== undefined || body.adminNotes !== undefined);

/** GET /api/admin/easter-eggs — aggregate stats for admin dashboard */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const claimsLimit = Number(searchParams.get("claimsLimit") ?? 50);
  const claimsOffset = Number(searchParams.get("claimsAfter") ?? 0);
  if (!Number.isSafeInteger(claimsLimit) || claimsLimit < 1 || claimsLimit > 100 || !Number.isSafeInteger(claimsOffset) || claimsOffset < 0) {
    return NextResponse.json({ error: "Invalid pagination" }, { status: 400 });
  }
  try {
    // Per-egg stats
    const eggStats = await sql`
      SELECT
        egg_id,
        COUNT(*)::int as total_completions,
        COUNT(DISTINCT session_id)::int as unique_completers,
        MIN(completed_at) as first_completed,
        MAX(completed_at) as last_completed,
        ROUND(AVG(attempt_count), 1)::float as avg_attempts
      FROM easter_egg_completions
      GROUP BY egg_id
      ORDER BY egg_id
    `;

    // Overall participation numbers
    const [overview] = await sql`
      SELECT
        COUNT(DISTINCT session_id)::int as total_participants,
        (SELECT COUNT(*)::int FROM easter_egg_full_completers) as full_completers,
        (SELECT COUNT(*)::int FROM easter_egg_reward_claims WHERE status = 'pending') as pending_claims
      FROM easter_egg_completions
    `;

    // Recent completions
    const recentCompletions = await sql`
      SELECT session_id, egg_id, evidence_kind, completed_at
      FROM easter_egg_completions
      ORDER BY completed_at DESC
      LIMIT 50
    `;

    // Reward claims are paged so the dashboard stays bounded as records grow.
    const claims = await sql`
      SELECT id, session_id, name, email, site_type, message,
             total_completion_time, status, approval_required, admin_notes,
             created_at, updated_at
      FROM easter_egg_reward_claims
      ORDER BY created_at DESC
      LIMIT ${claimsLimit + 1} OFFSET ${claimsOffset}
    `;

    const claimsHasMore = claims.length > claimsLimit;
    if (claimsHasMore) claims.pop();

    return NextResponse.json({
      overview: overview ?? {
        totalParticipants: 0,
        fullCompleters: 0,
        pendingClaims: 0,
      },
      eggStats,
      recentCompletions,
      claims,
      claimsPagination: { limit: claimsLimit, nextCursor: claimsHasMore ? String(claimsOffset + claimsLimit) : null },
    });
  } catch (error) {
    return apiError(error, "admin/easter-eggs GET");
  }
}

/** PUT /api/admin/easter-eggs — update claim status/notes */
export async function PUT(req: Request) {
  const parsed = await readJson(req, updateSchema);
  if (!parsed.ok) return parsed.response;
  const { id, ...body } = parsed.data;
  try {
    const [row] = await sql`
      UPDATE easter_egg_reward_claims SET
        status = CASE WHEN ${Object.hasOwn(body, "status")} THEN ${body.status ?? null} ELSE status END,
        admin_notes = CASE WHEN ${Object.hasOwn(body, "adminNotes")} THEN ${body.adminNotes ?? null} ELSE admin_notes END,
        updated_at = now()
      WHERE id = ${id} RETURNING id
    `;
    if (!row) return NextResponse.json({ error: "Claim not found" }, { status: 404 });
    return NextResponse.json({ success: true });
  } catch (error) {
    return apiError(error, "admin/easter-eggs PUT");
  }
}
