/**
 * RAG Ingestion Module
 * Shared logic for generating and storing embeddings from DB content.
 * Used by scripts/ingest-data.ts (CLI) and /api/reindex (API).
 */

import sql from "@/lib/db";
import TurndownService from "turndown";
import { createEmbeddings } from "@/lib/ai-service";
import { AI_CONFIG } from "@/lib/constants";
import { clearRetrievalCache } from "@/lib/rag/cache";
import { BIO_TEXT, BIO_VERSION } from "@/lib/rag/bio";

const turndown = new TurndownService();

interface ContentChunk {
  content: string;
  type: "experience" | "project" | "skill" | "blog" | "personal";
  source: string;
  title: string;
  metadata: Record<string, unknown>;
}

function plainText(html: string): string {
  return turndown.turndown(
    html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
  );
}

function splitChunks(content: string): string[] {
  const chars = Array.from(content.replace(/\s+/g, " ").trim());
  const size = AI_CONFIG.rag.chunkSize;
  const overlap = AI_CONFIG.rag.chunkOverlap;
  const chunks: string[] = [];
  for (let start = 0; start < chars.length;) {
    let end = Math.min(start + size, chars.length);
    if (end < chars.length) {
      const boundary = chars.lastIndexOf(" ", end);
      if (boundary > start + size * 0.75) end = boundary;
    }
    const chunk = chars.slice(start, end).join("").trim();
    if (chunk) chunks.push(chunk);
    if (end >= chars.length) break;
    start = Math.max(start + 1, end - overlap);
  }
  return chunks;
}

function chunkSource(source: ContentChunk): ContentChunk[] {
  const chunks = splitChunks(source.content);
  return chunks.map((content, chunkIndex) => ({
    ...source,
    content,
    metadata: { ...source.metadata, chunkIndex, totalChunks: chunks.length },
  }));
}

// ─── Content Fetchers ───────────────────────────────────────────────────────

async function fetchExperiences(): Promise<ContentChunk[]> {
  const rows = await sql`
    SELECT slug, title, company, role, location, start_date, end_date, content, skills,
      to_char(updated_at AT TIME ZONE 'UTC', 'YYYYMMDDHH24MISS.US') AS source_version
    FROM experiences ORDER BY start_date DESC
  `;

  return rows.map((exp) => {
    const content = `
Experience at ${exp.company}
Position: ${exp.role}
Duration: ${exp.startDate} to ${exp.endDate || "Present"}
Location: ${exp.location || "N/A"}

Responsibilities:
${plainText(exp.content || "No details provided")}

Skills: ${((exp.skills as string[]) || []).join(", ") || "N/A"}
    `.trim();

    return {
      content,
      type: "experience" as const,
      source: `db:experience:${exp.slug}`,
      title: `${exp.role} at ${exp.company}`,
      metadata: {
        slug: exp.slug,
        company: exp.company,
        role: exp.role,
        startDate: exp.startDate,
        endDate: exp.endDate,
        skills: exp.skills,
        sourceVersion: exp.sourceVersion,
      },
    };
  });
}

async function fetchProjects(): Promise<ContentChunk[]> {
  const rows = await sql`
    SELECT slug, title, content, status, live_url, github_url, staging_url,
      to_char(updated_at AT TIME ZONE 'UTC', 'YYYYMMDDHH24MISS.US') AS source_version
    FROM projects WHERE show = true ORDER BY date DESC
  `;

  return rows.map((proj) => {
    const content = `
Project: ${proj.title}
Description: ${plainText(proj.content || "No description")}
Status: ${proj.status}
${proj.liveUrl ? `Live URL: ${proj.liveUrl}` : ""}
${proj.githubUrl ? `GitHub: ${proj.githubUrl}` : ""}
    `.trim();

    return {
      content,
      type: "project" as const,
      source: `db:project:${proj.slug}`,
      title: proj.title,
      metadata: {
        slug: proj.slug,
        title: proj.title,
        status: proj.status,
        liveUrl: proj.liveUrl,
        githubUrl: proj.githubUrl,
        sourceVersion: proj.sourceVersion,
      },
    };
  });
}

async function fetchBlogs(): Promise<ContentChunk[]> {
  const rows = await sql`
    SELECT slug, title, content, excerpt,
      to_char(updated_at AT TIME ZONE 'UTC', 'YYYYMMDDHH24MISS.US') AS source_version
    FROM blogs WHERE published = true ORDER BY published_at DESC
  `;

  return rows.map((post) => {
    const content = `
Blog Post: ${post.title}
${post.excerpt ? `Summary: ${plainText(post.excerpt)}` : ""}

${plainText(post.content || "")}
    `.trim();

    return {
      content,
      type: "blog" as const,
      source: `db:blog:${post.slug}`,
      title: post.title,
      metadata: { slug: post.slug, title: post.title, sourceVersion: post.sourceVersion },
    };
  });
}

function getPersonalInfo(): ContentChunk[] {
  return [
    {
      content: BIO_TEXT,
      type: "personal",
      source: "bio:intro",
      title: "Introduction",
      metadata: { category: "introduction", sourceVersion: BIO_VERSION },
    },
  ];
}

async function fetchSkills(): Promise<ContentChunk[]> {
  const rows = await sql`
    SELECT id, name, category,
      to_char(updated_at AT TIME ZONE 'UTC', 'YYYYMMDDHH24MISS.US') AS source_version
    FROM skills ORDER BY sort_order, name
  `;
  return rows.map((skill) => ({
    content: `${skill.name} (${skill.category})`,
    type: "skill",
    source: `db:skill:${skill.id}`,
    title: skill.name,
    metadata: { category: skill.category, sourceVersion: skill.sourceVersion },
  }));
}

// ─── Embedding Generator ────────────────────────────────────────────────────

interface IngestionResult {
  success: number;
  failed: number;
  total: number;
  finalCount: number;
}

export async function runIngestion(
  onProgress?: (msg: string) => void,
  signal?: AbortSignal
): Promise<IngestionResult> {
  // eslint-disable-next-line no-console -- fallback logger when no progress callback provided
  const log = onProgress ?? console.log;
  // Fetch all content
  log("Fetching content from database...");
  const [experiences, projects, blogs, skills, personalInfo] = await Promise.all([
    fetchExperiences(),
    fetchProjects(),
    fetchBlogs(),
    fetchSkills(),
    Promise.resolve(getPersonalInfo()),
  ]);

  const allChunks = [...experiences, ...projects, ...blogs, ...skills, ...personalInfo]
    .flatMap(chunkSource);
  log(
    `Fetched ${experiences.length} experiences, ${projects.length} projects, ${blogs.length} blogs, ${skills.length} skills, ${personalInfo.length} personal chunks`
  );

  if (!allChunks.length) throw new Error("No content to index");

  const prepared: { chunk: ContentChunk; embedding: number[] }[] = [];
  const batchSize = 16;
  for (let start = 0; start < allChunks.length; start += batchSize) {
    if (signal?.aborted) throw new Error("Ingestion cancelled");
    const chunks = allChunks.slice(start, start + batchSize);
    const embeddings = await createEmbeddings(chunks.map((chunk) => chunk.content), { signal });
    prepared.push(...chunks.map((chunk, index) => ({ chunk, embedding: embeddings[index] })));
  }

  const finalCount = await sql.begin(async (transaction) => {
    // postgres.js transaction types omit the callable tag signature.
    const tx = transaction as unknown as typeof sql;
    await tx`DELETE FROM knowledge_base WHERE type <> 'resume' OR type IS NULL`;
    for (const { chunk, embedding } of prepared) {
      await tx`
        INSERT INTO knowledge_base (content, embedding, type, source, title, metadata)
        VALUES (
          ${chunk.content},
          ${`[${embedding.join(",")}]`}::vector,
          ${chunk.type},
          ${chunk.source},
          ${chunk.title},
          ${tx.json({ ...chunk.metadata, embeddingModel: AI_CONFIG.models.embedding })}
        )
      `;
    }
    const [{ count }] =
      await tx`SELECT count(*)::int as count FROM knowledge_base WHERE type IS DISTINCT FROM 'resume'`;
    return count as number;
  });
  clearRetrievalCache();

  return {
    success: prepared.length,
    failed: 0,
    total: allChunks.length,
    finalCount,
  };
}
