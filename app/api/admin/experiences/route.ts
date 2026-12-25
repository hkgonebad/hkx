import { NextResponse } from "next/server";
import sql from "@/lib/db";
import { apiError, checkManagedMediaReferences, experienceSchema, idSchema, lockMediaReferences, managedMediaError, readJson, revalidateContent } from "@/lib/admin-content";
import { listPageHeaders, parseListPage } from "@/lib/list-page";

const createSchema = experienceSchema.refine((body) => !body.endDate || body.endDate >= body.startDate, { path: ["endDate"], message: "End date must be on or after the start date" });
const updateSchema = experienceSchema.partial().extend({ id: idSchema }).refine((body) => !body.endDate || !body.startDate || body.endDate >= body.startDate, { path: ["endDate"], message: "End date must be on or after the start date" });
const deleteSchema = idSchema;

export async function GET(request: Request) {
  try {
    const parsed = parseListPage(request);
    if (!parsed.page) return NextResponse.json({ error: parsed.error }, { status: 400 });
    const { limit, after } = parsed.page;
    const rows = await sql`SELECT id, slug, title, company, role, location, start_date, end_date, skills, logo, created_at, updated_at FROM experiences ORDER BY start_date DESC, id ASC LIMIT ${limit + 1} OFFSET ${after}`;
    const hasMore = rows.length > limit;
    return NextResponse.json(hasMore ? rows.slice(0, limit) : rows, { headers: listPageHeaders(after, limit, hasMore) });
  } catch (error) {
    return apiError(error, "admin/experiences GET");
  }
}

export async function POST(request: Request) {
  const parsed = await readJson(request, createSchema);
  if (!parsed.ok) return parsed.response;
  const body = parsed.data;
  try {
    const row = await sql.begin(async (transaction) => {
      const tx = transaction as unknown as typeof sql;
      await lockMediaReferences(tx);
      const mediaIssue = await checkManagedMediaReferences(body.content, body.logo);
      if (mediaIssue) return { mediaIssue };
      const [created] = await tx`
        INSERT INTO experiences (slug, title, company, role, location, start_date, end_date, content, skills, logo)
        VALUES (${body.slug}, ${body.title || body.company}, ${body.company}, ${body.role}, ${body.location ?? null}, ${body.startDate}, ${body.endDate ?? null}, ${body.content ?? null}, ${body.skills ?? null}, ${body.logo ?? null})
        RETURNING id, slug, company
      `;
      for (const name of body.skills ?? []) await tx`INSERT INTO skills (name, category) VALUES (${name}, 'general') ON CONFLICT (name) DO NOTHING`;
      return { row: created };
    });
    if ("mediaIssue" in row && row.mediaIssue) return managedMediaError(row.mediaIssue);
    revalidateContent("experience", row.row.slug);
    return NextResponse.json(row.row, { status: 201 });
  } catch (error) {
    return apiError(error, "admin/experiences POST");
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
      const [before] = await tx`SELECT slug, content, logo, start_date::text AS "startDate", end_date::text AS "endDate" FROM experiences WHERE id = ${id} FOR UPDATE`;
      if (!before) return null;
      const mediaIssue = await checkManagedMediaReferences(
        Object.hasOwn(body, "content") && body.content !== before.content ? body.content : undefined,
        Object.hasOwn(body, "logo") && body.logo !== before.logo ? body.logo : undefined,
      );
      if (mediaIssue) return { mediaIssue };
      const start = body.startDate ?? before.startDate;
      const rawEnd = body.endDate === undefined ? before.endDate : body.endDate;
      const end = rawEnd ?? null;
      if (end && end < start) throw new Error("INVALID_DATES");
      const [row] = await tx`
        UPDATE experiences SET
          slug = CASE WHEN ${Object.hasOwn(body, "slug")} THEN ${body.slug ?? null} ELSE slug END,
          title = CASE WHEN ${Object.hasOwn(body, "title")} THEN ${body.title ?? null} ELSE title END,
          company = CASE WHEN ${Object.hasOwn(body, "company")} THEN ${body.company ?? null} ELSE company END,
          role = CASE WHEN ${Object.hasOwn(body, "role")} THEN ${body.role ?? null} ELSE role END,
          location = CASE WHEN ${Object.hasOwn(body, "location")} THEN ${body.location ?? null} ELSE location END,
          start_date = CASE WHEN ${Object.hasOwn(body, "startDate")} THEN ${body.startDate ?? null}::date ELSE start_date END,
          end_date = CASE WHEN ${Object.hasOwn(body, "endDate")} THEN ${body.endDate ?? null}::date ELSE end_date END,
          content = CASE WHEN ${Object.hasOwn(body, "content")} THEN ${body.content ?? null} ELSE content END,
          skills = CASE WHEN ${Object.hasOwn(body, "skills")} THEN ${body.skills ?? null} ELSE skills END,
          logo = CASE WHEN ${Object.hasOwn(body, "logo")} THEN ${body.logo ?? null} ELSE logo END,
          updated_at = now()
        WHERE id = ${id} RETURNING id, slug, company
      `;
      if (body.skills !== undefined) {
        for (const name of body.skills ?? []) await tx`INSERT INTO skills (name, category) VALUES (${name}, 'general') ON CONFLICT (name) DO NOTHING`;
      }
      return { row, oldSlug: before.slug };
    });
    if (!result) return NextResponse.json({ error: "Experience not found" }, { status: 404 });
    if ("mediaIssue" in result && result.mediaIssue) return managedMediaError(result.mediaIssue);
    revalidateContent("experience", result.oldSlug, result.row.slug);
    return NextResponse.json(result.row);
  } catch (error) {
    if (error instanceof Error && error.message === "INVALID_DATES") return NextResponse.json({ error: "End date must be on or after the start date" }, { status: 400 });
    return apiError(error, "admin/experiences PUT");
  }
}

export async function DELETE(request: Request) {
  const parsed = await readJson(request, deleteSchema);
  if (!parsed.ok) return parsed.response;
  try {
    const [row] = await sql`DELETE FROM experiences WHERE id = ${parsed.data} RETURNING slug`;
    if (!row) return NextResponse.json({ error: "Experience not found" }, { status: 404 });
    revalidateContent("experience", row.slug);
    return NextResponse.json({ success: true });
  } catch (error) {
    return apiError(error, "admin/experiences DELETE");
  }
}
