import "server-only";
import { headers } from "next/headers";
import { z } from "zod";
import { SITE_ORIGIN } from "@/lib/site";

const dates = z.record(z.string().regex(/^[a-z0-9-]+$/), z.union([
  z.iso.date(),
  z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
]));
const loopback = new Set(["localhost", "127.0.0.1", "[::1]"]);

// Only the two blog pages opt in. The sitemap, homepage and chat stay public-only.
export async function getBlogPreviewDates(): Promise<Record<string, string> | undefined> {
  const input = process.env.LOCAL_BLOG_DATES;
  if (process.env.NODE_ENV !== "development" || !input || !process.env.DATABASE_URL) return;
  const site = new URL(SITE_ORIGIN);
  if (!loopback.has(site.hostname) || !loopback.has(new URL(process.env.DATABASE_URL).hostname)) return;
  if ((await headers()).get("host") !== site.host) return;
  return dates.parse(JSON.parse(input));
}
