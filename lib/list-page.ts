export type ListPage = { limit: number; after: number };

export function parseListPage(request: Request): { page?: ListPage; error?: string } {
  const params = new URL(request.url).searchParams;
  const value = (key: string, fallback: number) => {
    const raw = params.get(key);
    if (raw === null) return fallback;
    if (!/^\d+$/.test(raw)) return null;
    const number = Number(raw);
    return Number.isSafeInteger(number) ? number : null;
  };
  const limit = value("limit", 50);
  const after = value("after", 0);
  if (limit === null || limit < 1 || limit > 100 || after === null || after > Number.MAX_SAFE_INTEGER - limit) return { error: "limit must be between 1 and 100, and after must be a non-negative safe integer with room for the next cursor" };
  return { page: { limit, after } };
}

export function listPageHeaders(after: number, limit: number, hasMore: boolean): HeadersInit {
  return {
    "X-Has-More": String(hasMore),
    "X-Next-Cursor": hasMore ? String(after + limit) : "",
  };
}
