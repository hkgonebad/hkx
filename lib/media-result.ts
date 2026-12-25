import { MEDIA_ORIGIN } from "@/lib/site";

export function usesSiteMedia() {
  return process.env.NODE_ENV === "development" || process.env.NEXT_PUBLIC_APP_ENV === "staging" || process.env.NEXT_PUBLIC_APP_ENV === "production";
}

export function isMediaResult(value: unknown): value is { url: string; key: string } {
  if (!value || typeof value !== "object") return false;
  const { url, key } = value as { url?: unknown; key?: unknown };
  if (typeof url !== "string" || typeof key !== "string" || !/^(uploads|featured)\/[A-Za-z0-9_-]+\.(jpg|jpeg|png|gif|webp|avif)$/i.test(key) || !MEDIA_ORIGIN) return false;
  if (url === `/api/local-media/${key}`) {
    return usesSiteMedia();
  }
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && !parsed.username && !parsed.password && parsed.origin === new URL(MEDIA_ORIGIN).origin && parsed.pathname === `/${key}` && !parsed.search && !parsed.hash;
  } catch {
    return false;
  }
}
