import type { MetadataRoute } from "next";
import { getAllPosts, getAllProjects } from "@/lib/content-service";
import { SITE_ORIGIN } from "@/lib/site";

export const dynamic = "force-dynamic";

function validDate(value?: string): Date | undefined {
  if (!value) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

function latestDate(values: (string | undefined)[]): Date | undefined {
  return values.map(validDate).filter((date): date is Date => !!date).sort((a, b) => b.getTime() - a.getTime())[0];
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [posts, projects] = await Promise.all([getAllPosts(), getAllProjects()]);
  const blogLastModified = latestDate(posts.map((post) => post.modified || post.date));
  const projectLastModified = latestDate(projects.map((project) => project.modified || project.date));

  return [
    { url: SITE_ORIGIN, changeFrequency: "weekly", priority: 1 },
    { url: `${SITE_ORIGIN}/privacy`, changeFrequency: "yearly", priority: 0.2 },
    { url: `${SITE_ORIGIN}/about`, changeFrequency: "monthly", priority: 0.8 },
    {
      url: `${SITE_ORIGIN}/projects`,
      ...(projectLastModified ? { lastModified: projectLastModified } : {}),
      changeFrequency: "monthly",
      priority: 0.8,
    },
    {
      url: `${SITE_ORIGIN}/blogs`,
      ...(blogLastModified ? { lastModified: blogLastModified } : {}),
      changeFrequency: "weekly",
      priority: 0.9,
    },
    ...projects.map((project) => ({
      url: `${SITE_ORIGIN}/projects/${project.slug}`,
      ...(validDate(project.modified || project.date)
        ? { lastModified: validDate(project.modified || project.date) }
        : {}),
      changeFrequency: "monthly" as const,
      priority: 0.7,
    })),
    ...posts.map((post) => ({
      url: `${SITE_ORIGIN}/blogs/${post.slug}`,
      ...(validDate(post.modified || post.date)
        ? { lastModified: validDate(post.modified || post.date) }
        : {}),
      changeFrequency: "monthly" as const,
      priority: 0.7,
    })),
  ];
}
