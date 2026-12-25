import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { deleteR2Object, listR2Objects, uploadToR2 } from "@/lib/r2";
import sql from "@/lib/db";
import { apiError, containsManagedMediaReference, lockMediaReferences, readJson } from "@/lib/admin-content";
import { readBoundedFormData } from "@/lib/request-body";

const MAX_FILE_SIZE = 10 * 1024 * 1024;
const MAX_REQUEST_SIZE = MAX_FILE_SIZE + 1024 * 1024;
const FOLDERS = new Set(["uploads", "featured"]);
const EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg", "image/png": "png", "image/gif": "gif", "image/webp": "webp",
  "image/avif": "avif", "application/pdf": "pdf", "video/mp4": "mp4", "video/webm": "webm",
};

async function isMediaUsed(tx: typeof sql, key: string): Promise<boolean> {
  let after: string | null = null;
  while (true) {
    const rows: { id: string; content: string | null; image: string | null; videos: string[] | null }[] = await tx<{ id: string; content: string | null; image: string | null; videos: string[] | null }[]>`
      SELECT id::text AS id, content, featured_image AS image, videos FROM projects
      WHERE (${after}::uuid IS NULL OR id > ${after}::uuid) ORDER BY id LIMIT 50
    `;
    if (rows.some((row) => containsManagedMediaReference(key, row.image, row.content, row.videos))) return true;
    if (rows.length < 50) break;
    after = rows[rows.length - 1].id;
  }

  after = null;
  while (true) {
    const rows: { id: string; content: string; image: string | null }[] = await tx<{ id: string; content: string; image: string | null }[]>`
      SELECT id::text AS id, content, featured_image AS image FROM blogs
      WHERE (${after}::uuid IS NULL OR id > ${after}::uuid) ORDER BY id LIMIT 50
    `;
    if (rows.some((row) => containsManagedMediaReference(key, row.image, row.content))) return true;
    if (rows.length < 50) break;
    after = rows[rows.length - 1].id;
  }

  after = null;
  while (true) {
    const rows: { id: string; content: string | null; image: string | null }[] = await tx<{ id: string; content: string | null; image: string | null }[]>`
      SELECT id::text AS id, content, logo AS image FROM experiences
      WHERE (${after}::uuid IS NULL OR id > ${after}::uuid) ORDER BY id LIMIT 50
    `;
    if (rows.some((row) => containsManagedMediaReference(key, row.image, row.content))) return true;
    if (rows.length < 50) break;
    after = rows[rows.length - 1].id;
  }
  return false;
}

function detectMime(buffer: Buffer): string | null {
  if (buffer.length < 12) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return "image/jpeg";
  if (buffer[0] === 0x89 && buffer.subarray(1, 4).toString("ascii") === "PNG") return "image/png";
  if (buffer.subarray(0, 4).toString("ascii") === "GIF8") return "image/gif";
  if (buffer.subarray(0, 4).toString("ascii") === "%PDF") return "application/pdf";
  if (buffer.subarray(0, 4).toString("ascii") === "RIFF" && buffer.subarray(8, 12).toString("ascii") === "WEBP") return "image/webp";
  if (buffer.subarray(0, 4).toString("hex") === "1a45dfa3") return "video/webm";
  if (buffer.subarray(4, 8).toString("ascii") === "ftyp") {
    const brand = buffer.subarray(8, 12).toString("ascii");
    if (brand === "avif" || brand === "avis") return "image/avif";
    return "video/mp4";
  }
  return null;
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const prefix = searchParams.get("prefix") || undefined;
  const token = searchParams.get("token") || undefined;
  if (prefix && ![...FOLDERS, "resume"].some((folder) => prefix === `${folder}/`)) {
    return NextResponse.json({ error: "Invalid folder" }, { status: 400 });
  }
  try {
    return NextResponse.json(await listR2Objects(prefix, token));
  } catch (error) {
    return apiError(error, "admin/media GET");
  }
}

export async function POST(request: Request) {
  try {
    let form: FormData;
    try {
      form = await readBoundedFormData(request, MAX_REQUEST_SIZE);
    } catch (error) {
      if (error instanceof RangeError) return NextResponse.json({ error: "File too large. Max 10MB." }, { status: 413 });
      return NextResponse.json({ error: "Invalid upload" }, { status: 400 });
    }
    const file = form.get("file");
    const folder = form.get("folder") ?? "uploads";
    if (!(file instanceof File)) return NextResponse.json({ error: "No file provided" }, { status: 400 });
    if (typeof folder !== "string" || !FOLDERS.has(folder)) return NextResponse.json({ error: "Invalid folder" }, { status: 400 });
    if (!file.size || file.size > MAX_FILE_SIZE) return NextResponse.json({ error: "File too large or empty. Max 10MB." }, { status: 400 });
    const buffer = Buffer.from(await file.arrayBuffer());
    const contentType = detectMime(buffer);
    if (!contentType || !EXTENSIONS[contentType]) return NextResponse.json({ error: "Unsupported file type" }, { status: 415 });
    const baseName = file.name.replace(/\.[^.]+$/, "").replace(/[^a-zA-Z0-9-_]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").toLowerCase().slice(0, 80) || "file";
    const key = `${folder}/${baseName}-${randomUUID()}.${EXTENSIONS[contentType]}`;
    const url = await uploadToR2(key, buffer, contentType);
    return NextResponse.json({ key, url, size: buffer.length, contentType }, { status: 201 });
  } catch (error) {
    return apiError(error, "admin/media POST");
  }
}

export async function DELETE(request: Request) {
  const parsed = await readJson(request, z.object({ key: z.string().max(300) }).strict());
  if (!parsed.ok) return parsed.response;
  const { key } = parsed.data;
  if (!/^(uploads|featured|resume)\/[^/]+\.(jpg|jpeg|png|gif|webp|avif|pdf|mp4|webm)$/i.test(key)) return NextResponse.json({ error: "Invalid media key" }, { status: 400 });
  if (key.startsWith("resume/")) return NextResponse.json({ error: "Delete the active resume from the Resume page" }, { status: 409 });
  try {
    const result = await sql.begin(async (transaction) => {
      const tx = transaction as unknown as typeof sql;
      await lockMediaReferences(tx);
      if (await isMediaUsed(tx, key)) return "used";
      const listed = await listR2Objects(key);
      if (!listed.objects.some((object) => object.key === key)) return "missing";
      await deleteR2Object(key);
      return "deleted";
    });
    if (result === "used") return NextResponse.json({ error: "This file is used by published or saved content" }, { status: 409 });
    if (result === "missing") return NextResponse.json({ error: "Media file not found" }, { status: 404 });
    return NextResponse.json({ success: true });
  } catch (error) {
    return apiError(error, "admin/media DELETE");
  }
}
