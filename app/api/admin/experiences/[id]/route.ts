import { NextResponse } from "next/server";
import sql from "@/lib/db";
import { apiError, idSchema } from "@/lib/admin-content";

/** GET /api/admin/experiences/[id] — get single experience with full content */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {

  const { id } = await params;
  if (!idSchema.safeParse(id).success) return NextResponse.json({ error: "Invalid experience id" }, { status: 400 });
  try {
  const [row] = await sql`
    SELECT id, slug, title, company, role, location, start_date, end_date,
           content, skills, logo, created_at, updated_at
    FROM experiences WHERE id = ${id}
  `;

  if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(row);
  } catch (error) {
    return apiError(error, "admin/experiences item GET");
  }
}
