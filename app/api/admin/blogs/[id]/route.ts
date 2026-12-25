import { NextResponse } from "next/server";
import sql from "@/lib/db";
import { apiError, idSchema } from "@/lib/admin-content";

/** GET /api/admin/blogs/[id] — get single blog with full content */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {

  const { id } = await params;
  if (!idSchema.safeParse(id).success) return NextResponse.json({ error: "Invalid blog id" }, { status: 400 });
  try {
  const [row] = await sql`
    SELECT id, slug, title, content, excerpt, featured_image,
           published, seo_title, seo_description, reading_time_minutes,
           author, created_at, updated_at
    FROM blogs WHERE id = ${id}
  `;

  if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(row);
  } catch (error) {
    return apiError(error, "admin/blogs item GET");
  }
}
