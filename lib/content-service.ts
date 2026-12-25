// lib/content-service.ts

/**
 * Unified Content Service
 *
 * Fetches content from Postgres.
 * Transforms flat DB rows into existing type shapes to avoid breaking consumers.
 */

import "server-only";
import { cache } from "react";
import sql from "./db";
import type { Post } from "@/types/blog";
import type { IProject } from "@/types/project";
import type { Experience } from "@/types/experience";
import { SITE_CONFIG } from "@/lib/constants";
import { buildProfileFacts, type ProfileFacts } from "@/lib/profile";

const isDbAvailable = !!process.env.DATABASE_URL;
const noDbBuild = process.env.NEXT_BUILD_NO_DATABASE === "true";

function formatDate(value: Date | string | null): string {
  if (!value) return "";
  return value instanceof Date ? value.toISOString() : value;
}

/** Use fallbacks only when Next builds without a configured database. */
async function safeQuery<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
  if (!isDbAvailable && noDbBuild) return fallback;
  if (!isDbAvailable) throw new Error("Database is not configured");
  return fn();
}

// ─── Blog Queries ──────────────────────────────────────────

/**
 * Get all published blog posts
 */
export async function getAllPosts(): Promise<Post[]> {
  return safeQuery(() => fetchPosts(), []);
}

export async function getPublishedPostsPage(first: number, offset: number, dates?: Record<string, string>) {
  const preview = process.env.NODE_ENV === "development" ? dates : undefined;
  const totalCount = await safeQuery(async () => {
    const [row] = await sql<{ count: number }[]>`SELECT count(*)::int AS count FROM blogs WHERE published OR ${!!preview}`;
    return row.count;
  }, 0);
  if (offset >= totalCount) return { posts: [], hasNextPage: false, totalCount };
  const posts = await fetchPosts(first, offset, preview, process.env.FEATURED_BLOG_SLUG);
  return { posts, hasNextPage: offset + first < totalCount, totalCount };
}

export async function getRecentPosts(): Promise<Post[]> {
  return safeQuery(() => fetchPosts(3), []);
}

async function fetchPosts(limit?: number, offset = 0, dates?: Record<string, string>, featured = ""): Promise<Post[]> {
  const rows = await sql<BlogRow[]>`
      SELECT
        b.slug, b.title, b.excerpt,
        b.published, coalesce(b.published_at, b.created_at) as date, b.updated_at as modified,
        b.author, b.featured_image, b.seo_title, b.seo_description
      FROM blogs b
      WHERE b.published OR ${!!dates}
      ORDER BY (b.slug = ${featured}) DESC,
        CASE WHEN b.published THEN b.published_at
             ELSE coalesce(to_date(${JSON.stringify(dates ?? {})}::text::jsonb ->> b.slug, 'YYYY-MM-DD'), b.created_at)
        END DESC, b.slug ASC, b.id ASC
      LIMIT ${limit ?? null} OFFSET ${offset}
  `;
  return rows.map((row) => ({ ...transformBlogRow(row, dates), featured: row.slug === featured }));
}

/**
 * Get a single blog post by slug
 */
export async function getPostBySlug(slug: string, dates?: Record<string, string>): Promise<Post | null> {
  return safeQuery(async () => {
    const [row] = await sql<BlogRow[]>`
    SELECT
      b.slug, b.title, b.content, b.excerpt,
      b.published, coalesce(b.published_at, b.created_at) as date, b.updated_at as modified,
      b.author, b.featured_image, b.seo_title, b.seo_description
    FROM blogs b
    WHERE b.slug = ${slug} AND (b.published = true OR ${dates !== undefined && process.env.NODE_ENV === "development"})
    `;
    return row ? transformBlogRow(row, dates) : null;
  }, null);
}

type BlogRow = {
  published: boolean;
  slug: string;
  title: string;
  content?: string | null;
  excerpt: string | null;
  seoTitle?: string | null;
  seoDescription?: string | null;
  date: Date | string | null;
  modified: Date | string | null;
  author?: string | null;
  featuredImage?: string | null;
};

function transformBlogRow(row: BlogRow, dates?: Record<string, string>): Post {
  const event = !row.published && dates && Object.hasOwn(dates, row.slug) ? dates[row.slug] : undefined;
  return {
    draft: !row.published,
    slug: row.slug,
    title: row.title,
    content: row.content || "",
    excerpt: row.excerpt || "",
    seoTitle: row.seoTitle || undefined,
    seoDescription: row.seoDescription || undefined,
    date: event || formatDate(row.date),
    modified: formatDate(row.modified),
    author: {
      node: {
        name: row.author || SITE_CONFIG.author.name,
      },
    },
    featuredImage: row.featuredImage
      ? {
          node: {
            sourceUrl: row.featuredImage,
            altText: row.title || "Featured image",
          },
        }
      : undefined,
  };
}

// ─── Project Queries ───────────────────────────────────────

/**
 * Get all projects
 */
export async function getAllProjects(): Promise<IProject[]> {
  return safeQuery(() => fetchProjects(null, 0), []);
}

export async function getPublicProjectCount(): Promise<number> {
  return safeQuery(async () => {
    const [row] = await sql<{ count: number }[]>`
      SELECT count(*)::int AS count FROM projects WHERE show = true
    `;
    return row.count;
  }, 0);
}

export async function getProjectsPage(first: number, offset: number) {
  const projects = await safeQuery(() => fetchProjects(first + 1, offset), []);
  const hasNextPage = projects.length > first;
  if (hasNextPage) projects.pop();
  return { projects, hasNextPage, endCursor: hasNextPage ? String(offset + first) : null };
}

async function fetchProjects(limit: number | null, offset: number): Promise<IProject[]> {
    const rows = await sql<ProjectRow[]>`
    SELECT
      p.id, p.slug, p.title, p.date, p.updated_at as modified,
      p.featured_image, p.status, p.featured, p.show,
      p.live_url, p.staging_url, p.github_url, p.videos
    FROM projects p
    WHERE p.show = true
    ORDER BY p.sort_order ASC NULLS LAST, p.date DESC, p.id ASC
    LIMIT ${limit} OFFSET ${offset}
  `;

    // Fetch categories for all projects in one query
    const projectIds = rows.map((r) => r.id);
    const cats =
      projectIds.length > 0
        ? await sql<ProjectCategoryJoinRow[]>`
          SELECT pc.project_id, c.id as cat_id, c.slug, c.name
          FROM project_categories pc
          JOIN categories c ON c.id = pc.category_id
          WHERE pc.project_id IN ${sql(projectIds)}
        `
        : [];

    // Group categories by project
    const catMap = new Map<
      string,
      { id: string; slug: string; name: string }[]
    >();
    for (const cat of cats) {
      const list = catMap.get(cat.projectId) || [];
      list.push({ id: cat.catId, slug: cat.slug, name: cat.name });
      catMap.set(cat.projectId, list);
    }

    return rows.map((row) =>
      transformProjectRow(row, catMap.get(row.id) || [])
    );
}

/**
 * Get a single project by slug
 */
export async function getProjectBySlug(slug: string): Promise<IProject | null> {
  return safeQuery(async () => {
    const [row] = await sql<ProjectRow[]>`
    SELECT
      p.id, p.slug, p.title, p.content, p.date, p.updated_at as modified,
      p.featured_image, p.status, p.featured, p.show,
      p.live_url, p.staging_url, p.github_url, p.videos
    FROM projects p
    WHERE p.slug = ${slug} AND p.show = true
  `;

    if (!row) return null;

    const cats = await sql<ProjectCategoryRow[]>`
    SELECT c.id, c.slug, c.name
    FROM project_categories pc
    JOIN categories c ON c.id = pc.category_id
    WHERE pc.project_id = ${row.id}
  `;

    return transformProjectRow(
      row,
      cats.map((c) => ({ id: c.id, slug: c.slug, name: c.name }))
    );
  }, null);
}

type ProjectRow = {
  id: string;
  slug: string;
  title: string;
  content?: string | null;
  date: Date | string | null;
  modified: Date | string | null;
  featuredImage: string | null;
  status: string | null;
  featured: boolean | null;
  show: boolean | null;
  stagingUrl: string | null;
  liveUrl: string | null;
  githubUrl: string | null;
  videos: string[] | null;
};

type ProjectCategoryRow = { id: string; slug: string; name: string };

type ProjectCategoryJoinRow = {
  projectId: string;
  catId: string;
  slug: string;
  name: string;
};

function transformProjectRow(row: ProjectRow, categories: { id: string; slug: string; name: string }[]): IProject {
  return {
    id: row.id,
    title: row.title,
    date: formatDate(row.date),
    modified: formatDate(row.modified),
    slug: row.slug,
    content: row.content || "",
    featuredImage: {
      node: {
        mediaItemUrl: row.featuredImage || SITE_CONFIG.ogImage.url,
      },
    },
    project: {
      status: row.status || "Live",
      featured: row.featured || false,
      show: row.show !== false,
      staging: row.stagingUrl || "",
      live: row.liveUrl || "",
      github: row.githubUrl || "",
      videos: (row.videos || []).map((filePath) => ({ node: { filePath } })),
    },
    portfolioCategories: {
      edges: categories.map((cat) => ({
        node: {
          id: cat.id,
          slug: cat.slug,
          name: cat.name,
        },
      })),
    },
  };
}

// ─── Experience Queries ────────────────────────────────────

/**
 * Get all experiences (sorted by start date descending)
 */
export const getAllExperiences = cache(async (): Promise<Experience[]> => {
  return safeQuery(async () => {
    const rows = await sql<ExperienceRow[]>`
    SELECT
      slug, title, company, role, location,
      start_date, end_date, content, skills, logo
    FROM experiences
    ORDER BY start_date DESC
  `;

    return rows.map(transformExperienceRow);
  }, []);
});

export async function getExperienceBySlug(slug: string): Promise<Experience | null> {
  return safeQuery(async () => {
    const [row] = await sql<ExperienceRow[]>`
      SELECT slug, title, company, role, location, start_date, end_date, content, skills, logo
      FROM experiences WHERE slug = ${slug} LIMIT 1
    `;
    return row ? transformExperienceRow(row) : null;
  }, null);
}

type ExperienceRow = {
  slug: string;
  title: string | null;
  company: string;
  role: string;
  location: string | null;
  startDate: Date | string | null;
  endDate: Date | string | null;
  content: string | null;
  skills: string[] | null;
  logo: string | null;
};

function transformExperienceRow(row: ExperienceRow): Experience {
  return {
    slug: row.slug,
    title: row.title || row.company,
    company: row.company,
    role: row.role,
    location: row.location || undefined,
    startDate: formatDate(row.startDate),
    endDate: row.endDate ? formatDate(row.endDate) : undefined,
    content: row.content || "",
    skills: row.skills || [],
    logo: row.logo || undefined,
  };
}

// ─── Skills Queries ────────────────────────────────────────

export interface Skill {
  id: string;
  name: string;
  category: string;
}

export const getAllSkills = cache(async (): Promise<Skill[]> => {
  return safeQuery(async () => {
    const rows = await sql`
      SELECT id, name, category
      FROM skills
      ORDER BY sort_order ASC, name ASC
    `;
    return rows as unknown as Skill[];
  }, []);
});

export async function getChatProfileFacts(): Promise<ProfileFacts> {
  const [row] = await sql`
    SELECT current_job.*, (
      SELECT coalesce(json_agg(json_build_object('name', s.name, 'category', s.category) ORDER BY s.sort_order, s.name), '[]')
      FROM (SELECT name, category, sort_order FROM skills ORDER BY sort_order, name LIMIT 30) s
    ) AS skills
    FROM (VALUES (1)) AS profile(n)
    LEFT JOIN LATERAL (
      SELECT slug, role, company, start_date AS "startDate" FROM experiences
      WHERE end_date IS NULL AND start_date <= now()
      ORDER BY start_date DESC, slug LIMIT 1
    ) AS current_job ON true
  `;
  const skills: { name: string; category: string }[] = row.skills;
  const facts = buildProfileFacts(row.slug ? [{
    slug: row.slug, role: row.role, company: row.company, startDate: formatDate(row.startDate),
  }] : [], skills.map((skill) => skill.name));
  return { ...facts, skillRows: skills };
}
