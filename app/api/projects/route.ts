import { NextResponse } from "next/server";
import { z } from "zod";
import { MAX_OFFSET, PAGE_SIZE } from "@/lib/pagination";
import { getProjectsPage } from "@/lib/content-service";
import { apiError, readJson } from "@/lib/admin-content";

const pageRequest = z.object({ first: z.number().int().min(1).max(100).default(PAGE_SIZE), after: z.string().regex(/^\d+$/).nullable().optional() }).strict();

/**
 * POST /api/projects — paginated project list
 * Body: { first: number, after: string|null }
 * `after` is treated as an offset (stringified number) for cursor-less pagination.
 */
export async function POST(request: Request) {
  try {
    const parsed = await readJson(request, pageRequest);
    if (!parsed.ok) return parsed.response;
    const offset = Number(parsed.data.after || 0);
    if (!Number.isSafeInteger(offset) || offset > MAX_OFFSET) return NextResponse.json({ error: "Invalid pagination cursor" }, { status: 400 });
    return NextResponse.json(await getProjectsPage(parsed.data.first, offset));
  } catch (error) {
    return apiError(error, "projects POST");
  }
}
