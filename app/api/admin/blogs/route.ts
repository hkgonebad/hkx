import { NextResponse } from "next/server";
import sql from "@/lib/db";
import { apiError, blogSchema, checkManagedMediaReferences, idSchema, lockMediaReferences, managedMediaError, readJson, revalidateContent } from "@/lib/admin-content";
import { listPageHeaders, parseListPage } from "@/lib/list-page";

const updateSchema = blogSchema.partial().extend({ id: idSchema });
const deleteSchema = idSchema;

export async function GET(request: Request) {
  try {
    const parsed = parseListPage(request);
    if (!parsed.page) return NextResponse.json({ error: parsed.error }, { status: 400 });
    const { limit, after } = parsed.page;
    const rows = await sql`SELECT id, slug, title, excerpt, published, author, reading_time_minutes, created_at, updated_at FROM blogs ORDER BY updated_at DESC NULLS LAST, created_at DESC, id ASC LIMIT ${limit + 1} OFFSET ${after}`;
    const hasMore = rows.length > limit;
    return NextResponse.json(hasMore ? rows.slice(0, limit) : rows, { headers: listPageHeaders(after, limit, hasMore) });
  } catch (error) {
    return apiError(error, "admin/blogs GET");
  }
}

export async function POST(request: Request) {
  const parsed = await readJson(request, blogSchema);
  if (!parsed.ok) return parsed.response;
  const body = parsed.data;
  try {
    const result = await sql.begin(async (transaction) => {
      const tx = transaction as unknown as typeof sql;
      await lockMediaReferences(tx);
      const mediaIssue = await checkManagedMediaReferences(body.content, body.featuredImage);
      if (mediaIssue) return { mediaIssue };
      const [row] = await tx`
        INSERT INTO blogs (slug, title, content, excerpt, featured_image, published, seo_title, seo_description, reading_time_minutes)
        VALUES (${body.slug}, ${body.title}, ${body.content}, ${body.excerpt ?? null}, ${body.featuredImage ?? null}, ${body.published ?? false}, ${body.seoTitle ?? null}, ${body.seoDescription ?? null}, ${body.readingTimeMinutes ?? null})
        RETURNING id, slug, title
      `;
      return { row };
    });
    if ("mediaIssue" in result && result.mediaIssue) return managedMediaError(result.mediaIssue);
    revalidateContent("blog", result.row.slug);
    return NextResponse.json(result.row, { status: 201 });
  } catch (error) {
    return apiError(error, "admin/blogs POST");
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
      const [before] = await tx`SELECT slug, content, featured_image AS "featuredImage" FROM blogs WHERE id = ${id} FOR UPDATE`;
      if (!before) return null;
      const mediaIssue = await checkManagedMediaReferences(
        Object.hasOwn(body, "content") && body.content !== before.content ? body.content : undefined,
        Object.hasOwn(body, "featuredImage") && body.featuredImage !== before.featuredImage ? body.featuredImage : undefined,
      );
      if (mediaIssue) return { mediaIssue };
      const [row] = await tx`
        UPDATE blogs SET
          slug = CASE WHEN ${Object.hasOwn(body, "slug")} THEN ${body.slug ?? null} ELSE slug END,
          title = CASE WHEN ${Object.hasOwn(body, "title")} THEN ${body.title ?? null} ELSE title END,
          content = CASE WHEN ${Object.hasOwn(body, "content")} THEN ${body.content ?? null} ELSE content END,
          excerpt = CASE WHEN ${Object.hasOwn(body, "excerpt")} THEN ${body.excerpt ?? null} ELSE excerpt END,
          featured_image = CASE WHEN ${Object.hasOwn(body, "featuredImage")} THEN ${body.featuredImage ?? null} ELSE featured_image END,
          published = CASE WHEN ${Object.hasOwn(body, "published")} THEN ${body.published ?? null} ELSE published END,
          seo_title = CASE WHEN ${Object.hasOwn(body, "seoTitle")} THEN ${body.seoTitle ?? null} ELSE seo_title END,
          seo_description = CASE WHEN ${Object.hasOwn(body, "seoDescription")} THEN ${body.seoDescription ?? null} ELSE seo_description END,
          reading_time_minutes = CASE WHEN ${Object.hasOwn(body, "readingTimeMinutes")} THEN ${body.readingTimeMinutes ?? null} ELSE reading_time_minutes END,
          updated_at = now()
        WHERE id = ${id} RETURNING id, slug, title
      `;
      return { row, oldSlug: before.slug };
    });
    if (!result) return NextResponse.json({ error: "Blog not found" }, { status: 404 });
    if ("mediaIssue" in result && result.mediaIssue) return managedMediaError(result.mediaIssue);
    revalidateContent("blog", result.oldSlug, result.row.slug);
    return NextResponse.json(result.row);
  } catch (error) {
    return apiError(error, "admin/blogs PUT");
  }
}

export async function DELETE(request: Request) {
  const parsed = await readJson(request, deleteSchema);
  if (!parsed.ok) return parsed.response;
  try {
    const [row] = await sql`DELETE FROM blogs WHERE id = ${parsed.data} RETURNING slug`;
    if (!row) return NextResponse.json({ error: "Blog not found" }, { status: 404 });
    revalidateContent("blog", row.slug);
    return NextResponse.json({ success: true });
  } catch (error) {
    return apiError(error, "admin/blogs DELETE");
  }
}
