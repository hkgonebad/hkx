// types/experience.ts

/**
 * Experience Types
 * Shared interface for work experience data across the application
 */

export interface Experience {
  slug: string;
  company: string;
  role: string;
  location?: string;
  startDate: string;
  endDate?: string;
  content: string;
  title?: string;
  skills?: string[];
  logo?: string;
}

/**
 * Subset used by Sidebar (minimal fields for navigation)
 */
export type ExperienceSummary = Pick<
  Experience,
  "slug" | "company" | "role" | "title" | "logo"
>;
