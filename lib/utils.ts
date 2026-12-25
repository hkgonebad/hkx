import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import type { Metadata } from "next";
import { PAGE_METADATA } from "./constants";
import { SITE_ORIGIN } from "@/lib/site";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Format a date string with preset formats
 * @param dateStr - ISO date string or date-parseable string
 * @param format - "short" (Mon Year) or "full" (Day Mon Year)
 */
export function formatDate(
  dateStr?: string,
  format: "short" | "full" = "full"
): string {
  if (!dateStr) return "";
  const date = new Date(dateStr);
  const options: Intl.DateTimeFormatOptions =
    format === "short"
      ? { month: "short", year: "numeric" }
      : { day: "numeric", month: "short", year: "numeric" };
  return date.toLocaleDateString("en-US", options);
}

// Show the same calendar date during server rendering and browser hydration.
export function formatBlogDate(value: string): string {
  if (!value) return "";
  const monthOnly = value.length === 7;
  return new Date(monthOnly ? `${value}-01` : value).toLocaleDateString("en-US", {
    year: "numeric", month: "short", day: monthOnly ? undefined : "numeric", timeZone: "UTC",
  });
}

/**
 * Strip HTML tags from a string
 */
export function stripHtml(html: string): string {
  return html.replace(/<[^>]*>?/gm, "");
}

/**
 * Check if code is running in the browser (not SSR)
 */
export function isBrowser(): boolean {
  return typeof window !== "undefined";
}

/**
 * Convert a string into a URL-friendly slug
 */
export function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, "")
    .replace(/[\s_]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

/**
 * Animated underline link class — reusable across components
 */
export const animatedUnderline = cn(
  "relative text-sm text-red-600 transition-all duration-300 dark:text-red-500",
  "after:absolute after:bottom-0 after:left-0 after:h-[1px] after:w-0",
  "after:bg-red-400 after:transition-all after:duration-300",
  "hover:text-red-400 hover:after:w-full"
);

/**
 * Build consistent page metadata from PAGE_METADATA constants
 */
export function buildPageMetadata(
  key: keyof typeof PAGE_METADATA,
  path: string
): Metadata {
  const meta = PAGE_METADATA[key];
  return {
    title: meta.title,
    description: meta.description,
    alternates: { canonical: path },
    openGraph: {
      title: meta.title,
      description: meta.description,
      url: `${SITE_ORIGIN}${path}`,
      type: "website",
    },
  };
}
