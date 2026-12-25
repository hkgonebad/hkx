import { canServePrivateMedia, isSharedProductionMedia, readR2Object } from "@/lib/r2";
import sql from "@/lib/db";
import { containsManagedMediaReference } from "@/lib/admin-content";

async function isPublicMediaReference(key: string) {
  const rows = await sql<{ value: string }[]>`
    SELECT value FROM (
      SELECT featured_image AS value FROM projects WHERE show = true AND strpos(featured_image, ${key}) > 0
      UNION ALL SELECT content FROM projects WHERE show = true AND strpos(content, ${key}) > 0
      UNION ALL SELECT array_to_string(videos, ' ') FROM projects WHERE show = true AND strpos(array_to_string(videos, ' '), ${key}) > 0
      UNION ALL SELECT featured_image FROM blogs WHERE published = true AND strpos(featured_image, ${key}) > 0
      UNION ALL SELECT content FROM blogs WHERE published = true AND strpos(content, ${key}) > 0
      UNION ALL SELECT logo FROM experiences WHERE strpos(logo, ${key}) > 0
      UNION ALL SELECT content FROM experiences WHERE strpos(content, ${key}) > 0
      UNION ALL SELECT active_key FROM resume_state WHERE singleton = true AND active_key = ${key}
    ) AS public_media
  `;
  return rows.some(({ value }) => value === key || containsManagedMediaReference(key, value));
}

// Keep the local S3 port private. Only serve the file types accepted by the app.
export async function GET(_request: Request, { params }: { params: Promise<{ folder: string; name: string }> }) {
  if (!canServePrivateMedia()) {
    return new Response(null, { status: 404 });
  }
  const { folder, name } = await params;
  const key = `${folder}/${name}`;
  if (!/^(?:(?:uploads|featured)\/[\w-]+\.(?:jpe?g|png|webp|gif|avif|mp4|webm|pdf)|resume\/resume-[a-f0-9-]+\.pdf)$/i.test(key)) {
    return new Response(null, { status: 404 });
  }
  try {
    if (isSharedProductionMedia() && !(await isPublicMediaReference(key))) return new Response(null, { status: 404 });
    const file = await readR2Object(key);
    return new Response(file.body, { headers: {
      "Content-Type": file.contentType,
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    } });
  } catch (error) {
    return new Response(null, { status: error instanceof Error && error.name === "NoSuchKey" ? 404 : 503 });
  }
}
