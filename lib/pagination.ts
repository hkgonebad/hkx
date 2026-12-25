export const PAGE_SIZE = 12;
export const MAX_OFFSET = 2_147_483_647;
const MAX_PAGE = Math.floor(MAX_OFFSET / PAGE_SIZE) + 1;

export function pageHref(path: "/blogs" | "/projects", page: number): string {
  return page === 1 ? path : `${path}?page=${page}`;
}

export function readPage(value: string | string[] | undefined): number | null {
  if (value === undefined) return 1;
  if (typeof value !== "string" || !/^\d+$/.test(value)) return null;
  const page = Number(value);
  return Number.isSafeInteger(page) && page >= 1 && page <= MAX_PAGE ? page : null;
}
