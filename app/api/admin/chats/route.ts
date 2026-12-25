import { NextResponse } from "next/server";
import { z } from "zod";
import sql from "@/lib/db";
import { apiError, idSchema } from "@/lib/admin-content";
import { readBoundedJson } from "@/lib/request-body";

const deleteSchema = z.object({ ids: z.array(idSchema).min(1).max(100) }).strict();

function pageValue(value: string | null, fallback: number, max: number): number | null {
  if (value === null) return fallback;
  if (!/^\d+$/.test(value)) return null;
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= 1 && number <= max ? number : null;
}

export async function DELETE(request: Request) {
  let body: unknown;
  try {
    body = await readBoundedJson(request, 16 * 1024);
  } catch (error) {
    const tooLarge = error instanceof Error && error.message === "body_too_large";
    return NextResponse.json({ error: tooLarge ? "Request body is too large" : "Invalid JSON body" }, { status: tooLarge ? 413 : 400 });
  }
  const parsed = deleteSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Select between 1 and 100 valid chats" }, { status: 400 });
  try {
    const ids = [...new Set(parsed.data.ids)];
    const deleted = await sql`DELETE FROM chat_sessions WHERE id = ANY(${ids}) RETURNING id`;
    return NextResponse.json({ deleted: deleted.length, requested: ids.length });
  } catch (error) {
    return apiError(error, "admin/chats DELETE");
  }
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const page = pageValue(searchParams.get("page"), 1, 10_000);
  const limit = pageValue(searchParams.get("limit"), 25, 50);
  if (!page || !limit) return NextResponse.json({ error: "Invalid page or limit" }, { status: 400 });
  const offset = (page - 1) * limit;
  try {
    const [sessions, [countRow]] = await Promise.all([
      sql`
        SELECT
          cs.id, cs.session_id, cs.conversation_id, cs.title,
          cs.ip_address, cs.user_agent, cs.device_type, cs.browser, cs.os,
          cs.referrer, cs.context, cs.message_count,
          cs.created_at, cs.updated_at,
          (SELECT count(*) FROM chat_messages WHERE chat_session_id = cs.id) AS actual_message_count
        FROM chat_sessions cs
        ORDER BY cs.updated_at DESC, cs.id DESC
        LIMIT ${limit} OFFSET ${offset}
      `,
      sql`SELECT count(*)::bigint AS total FROM chat_sessions`,
    ]);
    const total = Number(countRow.total);
    return NextResponse.json({
      sessions,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  } catch (error) {
    return apiError(error, "admin/chats GET");
  }
}
