import { z } from "zod";

const text = (max: number) => z.string().max(max);
const strings = z.array(text(2_000)).max(200);
const content = z.string().max(2_000_000);
const format = z.enum(["markdown", "html"]).default("markdown");

const blogDraftSchema = z.object({
  title: text(500), slug: text(500), content, contentFormat: format,
  excerpt: text(10_000), featuredImage: text(4_000), published: z.boolean(),
  seoTitle: text(1_000), seoDescription: text(4_000), readingTime: text(100),
});

const projectDraftSchema = z.object({
  title: text(500), slug: text(500), content, contentFormat: format,
  featuredImage: text(4_000), status: text(200), featured: z.boolean(), show: z.boolean(),
  liveUrl: text(4_000), stagingUrl: text(4_000), githubUrl: text(4_000),
  videos: text(100_000), date: text(200), categoryIds: strings,
});

const experienceDraftSchema = z.object({
  title: text(500), slug: text(500), company: text(500), role: text(500),
  location: text(500), startDate: text(200), endDate: text(200), content,
  contentFormat: format, skillsList: strings, skillInput: text(500), logo: text(4_000),
});

export type BlogDraft = z.infer<typeof blogDraftSchema>;
export type ProjectDraft = z.infer<typeof projectDraftSchema>;
export type ExperienceDraft = z.infer<typeof experienceDraftSchema>;

export const parseBlogDraft = (value: unknown): BlogDraft | null => {
  const result = blogDraftSchema.safeParse(value);
  return result.success ? result.data : null;
};

export const parseProjectDraft = (value: unknown): ProjectDraft | null => {
  const result = projectDraftSchema.safeParse(value);
  return result.success ? result.data : null;
};

export const parseExperienceDraft = (value: unknown): ExperienceDraft | null => {
  const result = experienceDraftSchema.safeParse(value);
  return result.success ? result.data : null;
};
