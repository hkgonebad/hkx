/**
 * Generic blog seeder: reads a markdown file with YAML frontmatter
 * and inserts/updates it in the selected Postgres database.
 *
 * Usage:
 *   bun run scripts/seed-blog.ts posts/my-post.md --database-url=<url>
 *   bun run scripts/seed-blog.ts posts/my-post.md --dry-run
 *   bun run scripts/seed-blog.ts posts/my-post.md --database-url=<url> --update
 */

import postgres from "postgres";
import { marked } from "marked";
import matter from "gray-matter";
import { readFileSync, existsSync } from "node:fs";
import { getDatabaseOptions } from "../lib/db-config";

// ─── Args ──────────────────────────────────────────────────

const args = process.argv.slice(2);
const filePath = args.find((a) => !a.startsWith("--"));
const isDryRun = args.includes("--dry-run");
const isUpdate = args.includes("--update");
const target = args.find((a) => a.startsWith("--database-url="))?.slice("--database-url=".length);

if (!filePath) {
  console.error("Usage: bun run scripts/seed-blog.ts <path-to-markdown> (--dry-run | --database-url=<url>) [--update]");
  console.error("Example: bun run scripts/seed-blog.ts posts/my-post.md --dry-run");
  process.exit(1);
}

if (!existsSync(filePath)) {
  console.error(`❌ File not found: ${filePath}`);
  process.exit(1);
}

if (!isDryRun && !target) {
  console.error("❌ Pass an explicit --database-url target.");
  process.exit(1);
}
if (!isDryRun && process.env.DATABASE_READ_ONLY === "true") {
  console.error("Import refused while DATABASE_READ_ONLY is enabled.");
  process.exit(1);
}
const sql = !isDryRun && target ? postgres(target, { ...getDatabaseOptions(target), transform: postgres.toCamel }) : null;

// ─── Parse ─────────────────────────────────────────────────

const raw = readFileSync(filePath, "utf-8");
const { data: fm, content: markdown } = matter(raw);

// Validate required fields
const required = ["slug", "title", "excerpt", "readingTime", "published"] as const;
const missing = required.filter((k) => fm[k] === undefined);
if (missing.length > 0) {
  console.error(`❌ Missing frontmatter fields: ${missing.join(", ")}`);
  console.error("Required: slug, title, excerpt, readingTime, published");
  process.exit(1);
}

const slug: string = fm.slug;
const title: string = fm.title;
const excerpt: string = fm.excerpt;
const published: boolean = fm.published ?? false;
const readingTime: number = fm.readingTime;
const seoTitle: string | null = fm.seoTitle || null;
const seoDescription: string | null = fm.seoDescription || null;
const featuredImage: string | null = fm.featuredImage || null;

// ─── Convert & Insert ──────────────────────────────────────

async function main() {
  const htmlContent = await marked(markdown.trim(), { gfm: true });

  console.log(`📝 ${isUpdate ? "Updating" : "Seeding"}: ${title}`);
  console.log(`   Slug: ${slug}`);
  console.log(`   Published: ${published}`);
  console.log(`   Reading time: ${readingTime} min`);
  console.log(`   Content: ${htmlContent.length} chars (HTML)`);

  if (isDryRun) {
    console.log("\n--- DRY RUN (no database writes) ---");
    console.log("Frontmatter:", JSON.stringify(fm, null, 2));
    console.log("\n--- HTML Preview (first 500 chars) ---");
    console.log(htmlContent.substring(0, 500));
    console.log("...\n");
    return;
  }
  if (!sql) throw new Error("Database target is required");

  // Check if exists
  const existing = await sql`SELECT id FROM blogs WHERE slug = ${slug} LIMIT 1`;

  if (existing.length > 0 && !isUpdate) {
    console.log(`⚠️  Blog "${slug}" already exists (id: ${existing[0].id}).`);
    console.log("   Use --update to overwrite, or change the slug.");
    await sql.end();
    return;
  }

  if (existing.length > 0 && isUpdate) {
    // Update
    const [row] = await sql`
      UPDATE blogs SET
        title = ${title},
        content = ${htmlContent},
        excerpt = ${excerpt},
        featured_image = CASE WHEN ${Object.hasOwn(fm, "featuredImage")} THEN ${featuredImage} ELSE featured_image END,
        published = ${published},
        seo_title = ${seoTitle},
        seo_description = ${seoDescription},
        reading_time_minutes = ${readingTime},
        updated_at = now()
      WHERE slug = ${slug}
      RETURNING id, slug, title
    `;
    console.log(`✅ Updated: ${row.title} (id: ${row.id})`);
  } else {
    // Insert
    const [row] = await sql`
      INSERT INTO blogs (slug, title, content, excerpt, featured_image, published, seo_title, seo_description, reading_time_minutes)
      VALUES (${slug}, ${title}, ${htmlContent}, ${excerpt}, ${featuredImage}, ${published}, ${seoTitle}, ${seoDescription}, ${readingTime})
      RETURNING id, slug, title
    `;
    console.log(`✅ Inserted: ${row.title} (id: ${row.id})`);
  }

  console.log(`   URL: /blogs/${slug}`);
  await sql.end();
}

main().catch(async () => {
  console.error("❌ Blog seed failed. No database credentials or SQL values were printed.");
  await sql?.end();
  process.exit(1);
});
