import { NextResponse } from "next/server";
import { z } from "zod";
import sql from "@/lib/db";
import { apiError, checkManagedMediaReferences, idSchema, lockMediaReferences, managedMediaError, projectSchema, readJson, revalidateContent } from "@/lib/admin-content";
import { listPageHeaders, parseListPage } from "@/lib/list-page";

const createSchema = projectSchema.extend({ slug: projectSchema.shape.slug, title: projectSchema.shape.title });
const updateSchema = projectSchema.partial().extend({ id: idSchema });
const reorderSchema = z.object({ items: z.array(z.object({ id: idSchema, sortOrder: z.number().int().min(0) }).strict()).min(1).max(500).refine((items) => new Set(items.map((item) => item.id)).size === items.length) }).strict();
const deleteSchema = z.object({ id: idSchema }).strict();

export async function GET(request: Request) {
  try {
    const mode = new URL(request.url).searchParams.get("mode");
    if (mode !== null && mode !== "reorder") return NextResponse.json({ error: "Invalid mode" }, { status: 400 });
    if (mode === "reorder") {
      const rows = await sql`SELECT id, slug, title, status, featured, show, date, created_at, updated_at, sort_order FROM projects ORDER BY sort_order ASC NULLS LAST, title ASC, id ASC LIMIT 501 OFFSET 0`;
      return NextResponse.json(rows, { headers: listPageHeaders(0, 500, rows.length > 500) });
    }
    const parsed = parseListPage(request);
    if (!parsed.page) return NextResponse.json({ error: parsed.error }, { status: 400 });
    const { limit, after } = parsed.page;
    const rows = await sql`SELECT id, slug, title, status, featured, show, date, created_at, updated_at, sort_order FROM projects ORDER BY sort_order ASC NULLS LAST, title ASC, id ASC LIMIT ${limit + 1} OFFSET ${after}`;
    const hasMore = rows.length > limit;
    return NextResponse.json(hasMore ? rows.slice(0, limit) : rows, { headers: listPageHeaders(after, limit, hasMore) });
  } catch (error) {
    return apiError(error, "admin/projects GET");
  }
}

export async function POST(request: Request) {
  const parsed = await readJson(request, createSchema);
  if (!parsed.ok) return parsed.response;
  const body = parsed.data;
  try {
    const result = await sql.begin(async (transaction) => {
      const tx = transaction as unknown as typeof sql;
      await lockMediaReferences(tx);
      const mediaIssue = await checkManagedMediaReferences(body.content, body.featuredImage, body.videos);
      if (mediaIssue) return { mediaIssue };
      const [row] = await tx`
        INSERT INTO projects (slug, title, content, featured_image, status, featured, show, live_url, staging_url, github_url, videos, date)
        VALUES (${body.slug}, ${body.title}, ${body.content ?? null}, ${body.featuredImage ?? null}, ${body.status ?? "Live"}, ${body.featured ?? false}, ${body.show ?? true}, ${body.liveUrl ?? null}, ${body.stagingUrl ?? null}, ${body.githubUrl ?? null}, ${body.videos ?? null}, ${body.date ?? null})
        RETURNING id, slug, title
      `;
      if (body.categoryIds?.length) {
        const [{ count }] = await tx`SELECT count(*)::int AS count FROM categories WHERE id IN ${tx(body.categoryIds)}`;
        if (count !== body.categoryIds.length) throw new Error("INVALID_CATEGORIES");
        for (const categoryId of body.categoryIds) await tx`INSERT INTO project_categories (project_id, category_id) VALUES (${row.id}, ${categoryId})`;
      }
      return { row };
    });
    if ("mediaIssue" in result && result.mediaIssue) return managedMediaError(result.mediaIssue);
    revalidateContent("project", result.row.slug);
    return NextResponse.json(result.row, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message === "INVALID_CATEGORIES") return NextResponse.json({ error: "One or more categories do not exist" }, { status: 400 });
    return apiError(error, "admin/projects POST");
  }
}

export async function PUT(request: Request) {
  const parsed = await readJson(request, updateSchema);
  if (!parsed.ok) return parsed.response;
  const { id, ...body } = parsed.data;
  if (!Object.keys(body).length) return NextResponse.json({ error: "At least one field is required" }, { status: 400 });
  try {
    const result = await sql.begin(async (transaction) => {
      const tx = transaction as unknown as typeof sql;
      await lockMediaReferences(tx);
      const [before] = await tx`SELECT slug, content, featured_image AS "featuredImage", videos FROM projects WHERE id = ${id} FOR UPDATE`;
      if (!before) return null;
      const mediaIssue = await checkManagedMediaReferences(
        Object.hasOwn(body, "content") && body.content !== before.content ? body.content : undefined,
        Object.hasOwn(body, "featuredImage") && body.featuredImage !== before.featuredImage ? body.featuredImage : undefined,
        Object.hasOwn(body, "videos") && JSON.stringify(body.videos) !== JSON.stringify(before.videos) ? body.videos : undefined,
      );
      if (mediaIssue) return { mediaIssue };
      if (body.categoryIds !== undefined) {
        if (body.categoryIds.length) {
          const [{ count }] = await tx`SELECT count(*)::int AS count FROM categories WHERE id IN ${tx(body.categoryIds)}`;
          if (count !== body.categoryIds.length) throw new Error("INVALID_CATEGORIES");
        }
        await tx`DELETE FROM project_categories WHERE project_id = ${id}`;
        for (const categoryId of body.categoryIds) await tx`INSERT INTO project_categories (project_id, category_id) VALUES (${id}, ${categoryId})`;
      }
      const [row] = await tx`
        UPDATE projects SET
          slug = CASE WHEN ${Object.hasOwn(body, "slug")} THEN ${body.slug ?? null} ELSE slug END,
          title = CASE WHEN ${Object.hasOwn(body, "title")} THEN ${body.title ?? null} ELSE title END,
          content = CASE WHEN ${Object.hasOwn(body, "content")} THEN ${body.content ?? null} ELSE content END,
          featured_image = CASE WHEN ${Object.hasOwn(body, "featuredImage")} THEN ${body.featuredImage ?? null} ELSE featured_image END,
          status = CASE WHEN ${Object.hasOwn(body, "status")} THEN ${body.status ?? null} ELSE status END,
          featured = CASE WHEN ${Object.hasOwn(body, "featured")} THEN ${body.featured ?? null} ELSE featured END,
          show = CASE WHEN ${Object.hasOwn(body, "show")} THEN ${body.show ?? null} ELSE show END,
          live_url = CASE WHEN ${Object.hasOwn(body, "liveUrl")} THEN ${body.liveUrl ?? null} ELSE live_url END,
          staging_url = CASE WHEN ${Object.hasOwn(body, "stagingUrl")} THEN ${body.stagingUrl ?? null} ELSE staging_url END,
          github_url = CASE WHEN ${Object.hasOwn(body, "githubUrl")} THEN ${body.githubUrl ?? null} ELSE github_url END,
          videos = CASE WHEN ${Object.hasOwn(body, "videos")} THEN ${body.videos ?? null} ELSE videos END,
          date = CASE WHEN ${Object.hasOwn(body, "date")} THEN ${body.date ?? null}::timestamptz ELSE date END,
          updated_at = now()
        WHERE id = ${id} RETURNING id, slug, title
      `;
      return { row, oldSlug: before.slug };
    });
    if (!result) return NextResponse.json({ error: "Project not found" }, { status: 404 });
    if ("mediaIssue" in result && result.mediaIssue) return managedMediaError(result.mediaIssue);
    revalidateContent("project", result.oldSlug, result.row.slug);
    return NextResponse.json(result.row);
  } catch (error) {
    if (error instanceof Error && error.message === "INVALID_CATEGORIES") return NextResponse.json({ error: "One or more categories do not exist" }, { status: 400 });
    return apiError(error, "admin/projects PUT");
  }
}

export async function PATCH(request: Request) {
  const parsed = await readJson(request, reorderSchema);
  if (!parsed.ok) return parsed.response;
  try {
    await sql.begin(async (transaction) => {
      const tx = transaction as unknown as typeof sql;
      const result = await tx`
        UPDATE projects AS p
        SET sort_order = input."sortOrder", updated_at = now()
        FROM jsonb_to_recordset(${tx.json(parsed.data.items)}::jsonb) AS input(id uuid, "sortOrder" integer)
        WHERE p.id = input.id
        RETURNING p.id
      `;
      if (result.length !== parsed.data.items.length) throw new Error("PROJECT_NOT_FOUND");
    });
    revalidateContent("project");
    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof Error && error.message === "PROJECT_NOT_FOUND") return NextResponse.json({ error: "One or more projects were not found" }, { status: 404 });
    return apiError(error, "admin/projects PATCH");
  }
}

export async function DELETE(request: Request) {
  const parsed = await readJson(request, deleteSchema);
  if (!parsed.ok) return parsed.response;
  try {
    const [row] = await sql`DELETE FROM projects WHERE id = ${parsed.data.id} RETURNING slug`;
    if (!row) return NextResponse.json({ error: "Project not found" }, { status: 404 });
    revalidateContent("project", row.slug);
    return NextResponse.json({ success: true });
  } catch (error) {
    return apiError(error, "admin/projects DELETE");
  }
}
