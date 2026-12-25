const RETRIEVAL_CACHE_TTL_MS = 5 * 60_000;
const RETRIEVAL_CACHE_MAX = 250;

interface RetrievalCacheEntry {
  expiresAt: number;
  embedding: number[];
}

const retrievalCache = new Map<string, RetrievalCacheEntry>();

export function normalizeQuery(query: string): string {
  return query.toLowerCase().replace(/\s+/g, " ").trim();
}

export function getCachedEmbedding(cacheKey: string): number[] | null {
  const cached = retrievalCache.get(cacheKey);
  if (!cached) return null;

  if (cached.expiresAt <= Date.now()) {
    retrievalCache.delete(cacheKey);
    return null;
  }
  retrievalCache.delete(cacheKey);
  retrievalCache.set(cacheKey, cached);
  return cached.embedding;
}

export function setCachedEmbedding(
  cacheKey: string,
  embedding: number[]
): void {
  const now = Date.now();
  for (const [key, entry] of retrievalCache) {
    if (entry.expiresAt <= now) retrievalCache.delete(key);
  }
  if (retrievalCache.has(cacheKey)) retrievalCache.delete(cacheKey);
  while (retrievalCache.size >= RETRIEVAL_CACHE_MAX) {
    const oldest = retrievalCache.keys().next().value;
    if (!oldest) break;
    retrievalCache.delete(oldest);
  }
  retrievalCache.set(cacheKey, {
    expiresAt: now + RETRIEVAL_CACHE_TTL_MS,
    embedding,
  });
}

export function clearRetrievalCache(): void {
  retrievalCache.clear();
}
