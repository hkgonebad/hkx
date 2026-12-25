import { SITE_CONFIG } from "@/lib/constants";
import { SITE_ORIGIN } from "@/lib/site";

export const safeJsonLd = (value: unknown) => JSON.stringify(value).replace(/</g, "\\u003c");

export const absoluteUrl = (value: string) => {
  try {
    const url = new URL(value, SITE_ORIGIN);
    return url.protocol === "http:" || url.protocol === "https:"
      ? url.toString()
      : new URL(SITE_CONFIG.ogImage.url, SITE_ORIGIN).toString();
  } catch {
    return new URL(SITE_CONFIG.ogImage.url, SITE_ORIGIN).toString();
  }
};
