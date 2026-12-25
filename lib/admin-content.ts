import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { clearRetrievalCache } from "@/lib/rag/cache";
import { readBoundedJson } from "@/lib/request-body";
import { MEDIA_ORIGIN, SITE_ORIGIN } from "@/lib/site";
import { getR2ObjectInfo, getR2PublicUrl, canServePrivateMedia } from "@/lib/r2";
import type sql from "@/lib/db";
import { sanitizeHtml } from "@/lib/html";

// ponytail: one shared lock keeps media checks simple; split it only if writes contend.
const MEDIA_REFERENCE_LOCK = 740216031;
const MAX_MANAGED_MEDIA_REFERENCES = 100;
const MANAGED_MEDIA_KEY = /^(uploads|featured)\/[^/]+\.(jpg|jpeg|png|gif|webp|avif|pdf|mp4|webm)$/i;
const RELATIVE_MEDIA_KEY = /(?:^|[\s"'=(])\/?(?:api\/local-media\/)?((?:uploads|featured)\/[^/?#"'()<>\s]+)/g;

export async function lockMediaReferences(tx: typeof sql) {
  await tx`SELECT pg_advisory_xact_lock(${MEDIA_REFERENCE_LOCK}, 1)`;
}

function visitManagedMediaKeys(value: string, visit: (key: string) => boolean): boolean {
  const normalized = sanitizeHtml(value);
  const origins = new Set([MEDIA_ORIGIN, new URL(getR2PublicUrl(""), MEDIA_ORIGIN).origin]);
  const addKey = (candidate: string) => {
    try {
      const key = decodeURIComponent(candidate.replace(/[),.;]+$/, ""));
      return !MANAGED_MEDIA_KEY.test(key) || visit(key);
    } catch {
      return true;
    }
  };
  if (!addKey(normalized)) return false;
  for (const match of normalized.matchAll(/(?:https?:)?\/\/[^\s"'<>]+/g)) {
    try {
      const url = new URL(match[0].replace(/[),.;]+$/, ""), MEDIA_ORIGIN);
      if (url.origin === SITE_ORIGIN && url.pathname.startsWith("/api/local-media/") && !addKey(url.pathname.slice("/api/local-media/".length))) return false;
      if (origins.has(url.origin) && !addKey(url.pathname.slice(1))) return false;
    } catch {
      // Invalid URL fragments are not managed media references.
    }
  }
  for (const match of normalized.matchAll(RELATIVE_MEDIA_KEY)) {
    if (!addKey(match[1])) return false;
  }
  return true;
}

export function containsManagedMediaReference(target: string, ...values: (string | string[] | null | undefined)[]): boolean {
  for (const value of values.flatMap((item) => Array.isArray(item) ? item : item ? [item] : [])) {
    if (!visitManagedMediaKeys(value, (key) => key !== target)) return true;
  }
  return false;
}

export async function checkManagedMediaReferences(...values: (string | string[] | null | undefined)[]): Promise<"missing" | "too_many" | null> {
  const keys = new Set<string>();
  for (const value of values.flatMap((item) => Array.isArray(item) ? item : item ? [item] : [])) {
    if (!visitManagedMediaKeys(value, (key) => {
      keys.add(key);
      return keys.size <= MAX_MANAGED_MEDIA_REFERENCES;
    })) return "too_many";
  }
  for (const key of keys) {
    if (!(await getR2ObjectInfo(key))) return "missing";
  }
  return null;
}

export function managedMediaError(issue: "missing" | "too_many") {
  return NextResponse.json(
    { error: issue === "missing" ? "A managed media file is missing. Upload it again before saving." : "A save can include at most 100 managed media files." },
    { status: issue === "missing" ? 409 : 400 },
  );
}

const text = (max = 500_000) => z.string().max(max);
const optionalText = (max = 500_000) => text(max).nullable().optional();
const optionalUrl = z.preprocess((value) => value === "" ? null : value, z.string().url().refine((value) => /^https?:\/\//i.test(value)).nullable().optional());
const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
});
const projectDate = z.preprocess((value) => value === "" ? null : value, z.union([dateOnly, z.string().datetime()]).nullable().optional());
const optionalMediaRef = z.preprocess((value) => value === "" ? null : value, z.string().max(2048).refine(isSafeMediaRef).nullable().optional());

export function isSafeMediaRef(value: string): boolean {
  if (value.startsWith("/") && !value.startsWith("//")) return true;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return false;
    const origins = [SITE_ORIGIN, MEDIA_ORIGIN].filter(Boolean).map((origin) => new URL(origin).origin);
    return origins.includes(url.origin);
  } catch {
    return false;
  }
}

export const idSchema = z.string().uuid();
export const projectSchema = z.object({
  slug: z.string().trim().min(1).max(160).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  title: z.string().trim().min(1).max(300),
  content: optionalText(),
  featuredImage: optionalMediaRef,
  status: z.string().trim().min(1).max(80).optional(),
  featured: z.boolean().optional(),
  show: z.boolean().optional(),
  liveUrl: optionalUrl,
  stagingUrl: optionalUrl,
  githubUrl: optionalUrl,
  videos: z.array(z.union([
    z.string().url().refine((value) => /^https?:\/\//i.test(value)),
    z.string().regex(/^\/api\/local-media\/(uploads|featured)\/[\w-]+\.(mp4|webm)$/i)
      .refine(canServePrivateMedia),
  ])).nullable().optional(),
  date: projectDate,
  categoryIds: z.array(idSchema).refine((ids) => new Set(ids).size === ids.length).optional(),
}).strict();

export const experienceSchema = z.object({
  slug: z.string().trim().min(1).max(160).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  title: z.string().trim().min(1).max(300).optional(),
  company: z.string().trim().min(1).max(300),
  role: z.string().trim().min(1).max(300),
  location: optionalText(300),
  startDate: dateOnly,
  endDate: dateOnly.nullable().optional(),
  content: optionalText(),
  skills: z.array(z.string().trim().min(1).max(100)).nullable().optional(),
  logo: optionalMediaRef,
}).strict();

export const blogSchema = z.object({
  slug: z.string().trim().min(1).max(160).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  title: z.string().trim().min(1).max(300),
  content: z.string().min(1).max(500_000),
  excerpt: optionalText(10_000),
  featuredImage: optionalMediaRef,
  published: z.boolean().optional(),
  seoTitle: optionalText(300),
  seoDescription: optionalText(1000),
  readingTimeMinutes: z.number().int().min(1).max(1000).nullable().optional(),
}).strict();

export async function readJson<T>(request: Request, schema: z.ZodType<T>) {
  let body: unknown;
  try {
    body = await readBoundedJson(request, 1024 * 1024);
  } catch (error) {
    const tooLarge = error instanceof Error && error.message === "body_too_large";
    return { ok: false as const, response: NextResponse.json({ error: tooLarge ? "Request body is too large" : "Invalid JSON body" }, { status: tooLarge ? 413 : 400 }) };
  }
  const result = schema.safeParse(body);
  if (!result.success) {
    return { ok: false as const, response: NextResponse.json({ error: "Invalid request", fields: result.error.flatten().fieldErrors }, { status: 400 }) };
  }
  return { ok: true as const, data: result.data };
}

export function apiError(error: unknown, label: string) {
  const code = (error as { code?: string } | null)?.code;
  if (code === "23505") return NextResponse.json({ error: "A record with that name already exists" }, { status: 409 });
  console.error(`[${label}] request failed`);
  return NextResponse.json({ error: "Request failed" }, { status: 500 });
}

export function revalidateContent(kind: "project" | "blog" | "experience", ...slugs: (string | null | undefined)[]) {
  clearRetrievalCache();
  const route = kind === "project" ? "/projects" : kind === "blog" ? "/blogs" : "/experience";
  revalidatePath("/");
  revalidatePath(route);
  revalidatePath("/sitemap.xml");
  for (const slug of new Set(slugs.filter((value): value is string => !!value))) {
    revalidatePath(`${route}/${slug}`);
  }
}
