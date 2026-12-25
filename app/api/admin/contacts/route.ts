import { NextResponse } from "next/server";
import { z } from "zod";
import sql from "@/lib/db";
import { apiError, idSchema, readJson } from "@/lib/admin-content";

const updateSchema = z.object({
  id: idSchema,
  status: z.enum(["new", "read", "replied", "archived"]).optional(),
  adminNotes: z.string().max(20_000).nullable().optional(),
}).strict().refine((body) => body.status !== undefined || body.adminNotes !== undefined);
const deleteSchema = z.object({ id: idSchema }).strict();

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const limitText = searchParams.get("limit");
  const afterText = searchParams.get("after");
  const limit = limitText === null ? 50 : Number(limitText);
  const offset = afterText === null ? 0 : Number(afterText);
  if ((limit !== null && (!Number.isSafeInteger(limit) || limit < 1 || limit > 100)) || !Number.isSafeInteger(offset) || offset < 0) {
    return NextResponse.json({ error: "Invalid pagination" }, { status: 400 });
  }
  try {
    const [rows, countRows] = await Promise.all([
      sql`
        SELECT id, name, email, message, referrer, conversation_id, status, admin_notes, notification_status, created_at, updated_at
        FROM contact_submissions ORDER BY created_at DESC, id DESC
        LIMIT ${limit + 1} OFFSET ${offset}
      `,
      sql`SELECT count(*)::int AS new_count FROM contact_submissions WHERE status = 'new'`,
    ]);
    const hasMore = rows.length > limit;
    if (hasMore) rows.pop();
    return NextResponse.json(rows, { headers: { "X-Has-More": String(hasMore), "X-Next-Cursor": hasMore ? String(offset + limit) : "", "X-New-Count": String(countRows[0]?.newCount ?? 0) } });
  } catch (error) {
    return apiError(error, "admin/contacts GET");
  }
}

export async function PUT(request: Request) {
  const parsed = await readJson(request, updateSchema);
  if (!parsed.ok) return parsed.response;
  const { id, ...body } = parsed.data;
  try {
    const [row] = await sql`
      UPDATE contact_submissions SET
        status = CASE WHEN ${Object.hasOwn(body, "status")} THEN ${body.status ?? null} ELSE status END,
        admin_notes = CASE WHEN ${Object.hasOwn(body, "adminNotes")} THEN ${body.adminNotes ?? null} ELSE admin_notes END,
        updated_at = now()
      WHERE id = ${id} RETURNING id, status, admin_notes
    `;
    if (!row) return NextResponse.json({ error: "Contact not found" }, { status: 404 });
    return NextResponse.json(row);
  } catch (error) {
    return apiError(error, "admin/contacts PUT");
  }
}

export async function DELETE(request: Request) {
  const parsed = await readJson(request, deleteSchema);
  if (!parsed.ok) return parsed.response;
  try {
    const [row] = await sql`DELETE FROM contact_submissions WHERE id = ${parsed.data.id} RETURNING id`;
    if (!row) return NextResponse.json({ error: "Contact not found" }, { status: 404 });
    return NextResponse.json({ success: true });
  } catch (error) {
    return apiError(error, "admin/contacts DELETE");
  }
}
