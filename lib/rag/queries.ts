import { AI_CONFIG } from "@/lib/constants";
import sql from "@/lib/db";
import { BIO_VERSION } from "./bio";

export interface KnowledgeBaseMatch {
  id: string;
  content: string;
  type: string | null;
  source: string | null;
  title: string | null;
  metadata: Record<string, unknown> | null;
  similarity: number;
}

export interface KnowledgeBaseQueryOptions {
  filterType?: string | null;
  maxResults: number;
  source?: string | null;
  threshold: number;
}

export async function queryKnowledgeBase(
  queryEmbedding: number[],
  { filterType, maxResults, source, threshold }: KnowledgeBaseQueryOptions
): Promise<KnowledgeBaseMatch[]> {
  const embedding = `[${queryEmbedding.join(",")}]`;
  return sql`
    SELECT k.id, k.content, k.type, k.source, k.title, k.metadata,
      (1 - (k.embedding <=> ${embedding}::vector)) AS similarity
    FROM knowledge_base k
    WHERE (${filterType ?? null}::text IS NULL OR k.type = ${filterType ?? null})
      AND (${source ?? null}::text IS NULL OR k.source = ${source ?? null})
      AND k.metadata->>'embeddingModel' = ${AI_CONFIG.models.embedding}
      AND (
        (k.type = 'project' AND EXISTS (
          SELECT 1 FROM projects p
          WHERE p.slug = substring(k.source FROM '^db:project:(.+)$')
            AND p.show = true
            AND k.metadata->>'sourceVersion' = to_char(p.updated_at AT TIME ZONE 'UTC', 'YYYYMMDDHH24MISS.US')
        )) OR
        (k.type = 'blog' AND EXISTS (
          SELECT 1 FROM blogs b
          WHERE b.slug = substring(k.source FROM '^db:blog:(.+)$')
            AND b.published = true
            AND k.metadata->>'sourceVersion' = to_char(b.updated_at AT TIME ZONE 'UTC', 'YYYYMMDDHH24MISS.US')
        )) OR
        (k.type = 'experience' AND EXISTS (
          SELECT 1 FROM experiences e
          WHERE e.slug = substring(k.source FROM '^db:experience:(.+)$')
            AND k.metadata->>'sourceVersion' = to_char(e.updated_at AT TIME ZONE 'UTC', 'YYYYMMDDHH24MISS.US')
        )) OR
        (k.type = 'skill' AND EXISTS (
          SELECT 1 FROM skills s
          WHERE s.id::text = substring(k.source FROM '^db:skill:(.+)$')
            AND k.metadata->>'sourceVersion' = to_char(s.updated_at AT TIME ZONE 'UTC', 'YYYYMMDDHH24MISS.US')
        )) OR
        (k.type = 'personal' AND k.source = 'bio:intro' AND k.metadata->>'sourceVersion' = ${BIO_VERSION})
      )
      AND (1 - (k.embedding <=> ${embedding}::vector)) > ${threshold}
    -- ponytail: exact scan preserves filtered recall; revisit only with measured large-corpus need and recall checks.
    ORDER BY similarity DESC
    LIMIT ${maxResults}
  ` as Promise<KnowledgeBaseMatch[]>;
}
