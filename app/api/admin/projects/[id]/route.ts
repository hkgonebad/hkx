import { NextResponse } from "next/server";
import sql from "@/lib/db";
import { apiError, idSchema } from "@/lib/admin-content";

/** GET /api/admin/projects/[id] — get single project with full content + categories */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {

  const { id } = await params;
  if (!idSchema.safeParse(id).success) return NextResponse.json({ error: "Invalid project id" }, { status: 400 });
  try {
  const [row] = await sql`
    SELECT id, slug, title, content, featured_image, status, featured, show,
           live_url, staging_url, github_url, videos, date, created_at, updated_at
    FROM projects WHERE id = ${id}
  `;

  if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const cats = await sql`
    SELECT c.id, c.slug, c.name
    FROM project_categories pc JOIN categories c ON c.id = pc.category_id
    WHERE pc.project_id = ${id}
  `;

  return NextResponse.json({ ...row, categories: cats });
  } catch (error) {
    return apiError(error, "admin/projects item GET");
  }
}
