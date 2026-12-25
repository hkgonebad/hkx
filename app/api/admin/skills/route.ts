import { NextResponse } from "next/server";
import { z } from "zod";
import sql from "@/lib/db";
import { apiError, idSchema, readJson } from "@/lib/admin-content";

const inputSchema = z.object({ name: z.string().trim().min(1).max(100), category: z.string().trim().min(1).max(100).optional(), sort_order: z.number().int().min(0).max(100_000).optional() }).strict();
const updateSchema = inputSchema.partial().extend({ id: idSchema }).refine((body) => Object.keys(body).some((key) => key !== "id"));
const deleteSchema = z.object({ id: idSchema }).strict();

export async function GET() {
  try {
    const [managed, experienceSkills] = await Promise.all([
      sql`SELECT id, name, category, sort_order, created_at FROM skills ORDER BY sort_order ASC, name ASC`,
      sql`SELECT DISTINCT unnest(skills) AS name FROM experiences WHERE skills IS NOT NULL ORDER BY name`,
    ]);
    return NextResponse.json({ managed, fromExperiences: experienceSkills.map((row) => row.name) });
  } catch (error) {
    return apiError(error, "admin/skills GET");
  }
}

export async function POST(request: Request) {
  const parsed = await readJson(request, inputSchema);
  if (!parsed.ok) return parsed.response;
  const body = parsed.data;
  try {
    const [row] = await sql`INSERT INTO skills (name, category, sort_order) VALUES (${body.name}, ${body.category ?? "general"}, ${body.sort_order ?? 0}) ON CONFLICT (name) DO NOTHING RETURNING id, name, category, sort_order, created_at`;
    if (!row) return NextResponse.json({ error: "Skill already exists" }, { status: 409 });
    return NextResponse.json(row, { status: 201 });
  } catch (error) {
    return apiError(error, "admin/skills POST");
  }
}

export async function PUT(request: Request) {
  const parsed = await readJson(request, updateSchema);
  if (!parsed.ok) return parsed.response;
  const { id, ...body } = parsed.data;
  try {
    const [row] = await sql`
      UPDATE skills SET
        name = CASE WHEN ${Object.hasOwn(body, "name")} THEN ${body.name ?? null} ELSE name END,
        category = CASE WHEN ${Object.hasOwn(body, "category")} THEN ${body.category ?? null} ELSE category END,
        sort_order = CASE WHEN ${Object.hasOwn(body, "sort_order")} THEN ${body.sort_order ?? null} ELSE sort_order END
      WHERE id = ${id} RETURNING id, name, category, sort_order, created_at
    `;
    if (!row) return NextResponse.json({ error: "Skill not found" }, { status: 404 });
    return NextResponse.json(row);
  } catch (error) {
    return apiError(error, "admin/skills PUT");
  }
}

export async function DELETE(request: Request) {
  const parsed = await readJson(request, deleteSchema);
  if (!parsed.ok) return parsed.response;
  try {
    const [row] = await sql`DELETE FROM skills WHERE id = ${parsed.data.id} RETURNING id`;
    if (!row) return NextResponse.json({ error: "Skill not found" }, { status: 404 });
    return NextResponse.json({ success: true });
  } catch (error) {
    return apiError(error, "admin/skills DELETE");
  }
}
