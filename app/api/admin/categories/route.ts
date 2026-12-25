import { NextResponse } from "next/server";
import { z } from "zod";
import sql from "@/lib/db";
import { apiError, idSchema, readJson, revalidateContent } from "@/lib/admin-content";
import { slugify } from "@/lib/utils";

const inputSchema = z.object({ name: z.string().trim().min(1).max(100), taxonomy: z.string().trim().min(1).max(100).optional() }).strict();
const updateSchema = inputSchema.extend({ id: idSchema });
const deleteSchema = z.object({ id: idSchema }).strict();

export async function GET() {
  try {
    return NextResponse.json(await sql`SELECT id, slug, name, taxonomy FROM categories ORDER BY name`);
  } catch (error) {
    return apiError(error, "admin/categories GET");
  }
}

export async function POST(request: Request) {
  const parsed = await readJson(request, inputSchema);
  if (!parsed.ok) return parsed.response;
  const { name, taxonomy } = parsed.data;
  if (!slugify(name)) return NextResponse.json({ error: "Name must include letters or numbers" }, { status: 400 });
  try {
    const [row] = await sql`INSERT INTO categories (slug, name, taxonomy) VALUES (${slugify(name)}, ${name}, ${taxonomy ?? "portfolio-category"}) RETURNING id, slug, name, taxonomy`;
    revalidateContent("project");
    return NextResponse.json(row, { status: 201 });
  } catch (error) {
    return apiError(error, "admin/categories POST");
  }
}

export async function PUT(request: Request) {
  const parsed = await readJson(request, updateSchema);
  if (!parsed.ok) return parsed.response;
  const { id, name, taxonomy } = parsed.data;
  if (!slugify(name)) return NextResponse.json({ error: "Name must include letters or numbers" }, { status: 400 });
  try {
    const [row] = await sql`UPDATE categories SET name = ${name}, slug = ${slugify(name)}, taxonomy = ${taxonomy ?? "portfolio-category"} WHERE id = ${id} RETURNING id, slug, name, taxonomy`;
    if (!row) return NextResponse.json({ error: "Category not found" }, { status: 404 });
    revalidateContent("project");
    return NextResponse.json(row);
  } catch (error) {
    return apiError(error, "admin/categories PUT");
  }
}

export async function DELETE(request: Request) {
  const parsed = await readJson(request, deleteSchema);
  if (!parsed.ok) return parsed.response;
  try {
    const [row] = await sql`DELETE FROM categories WHERE id = ${parsed.data.id} RETURNING id`;
    if (!row) return NextResponse.json({ error: "Category not found" }, { status: 404 });
    revalidateContent("project");
    return NextResponse.json({ success: true });
  } catch (error) {
    return apiError(error, "admin/categories DELETE");
  }
}
