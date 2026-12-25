import { getSiteConfig } from "@/lib/site-config.mjs";

const config = getSiteConfig({
  NODE_ENV: process.env.NODE_ENV,
  NEXT_PUBLIC_APP_DOMAIN: process.env.NEXT_PUBLIC_APP_DOMAIN,
  NEXT_PUBLIC_MEDIA_URL: process.env.NEXT_PUBLIC_MEDIA_URL,
  NEXT_PUBLIC_GA_ID: process.env.NEXT_PUBLIC_GA_ID,
  ...(typeof window === "undefined"
    ? { APP_DOMAIN: process.env.APP_DOMAIN, R2_PUBLIC_URL: process.env.R2_PUBLIC_URL }
    : {}),
});

export const SITE_ORIGIN = config.siteOrigin;
export const MEDIA_ORIGIN = config.mediaOrigin;
export const MEDIA_HOST = config.mediaHost;
export const MEDIA_PORT = config.mediaPort;
export const GA_ID = config.gaId;
export const IS_VERCEL_HOSTED = typeof window === "undefined" && process.env.VERCEL === "1";

export const ALLOWED_ORIGINS = new Set([
  SITE_ORIGIN,
  ...(process.env.NODE_ENV === "production"
    ? []
    : ["http://localhost:3000", "http://localhost:3002"]),
]);

export function isAllowedOrigin(origin: string): boolean {
  return ALLOWED_ORIGINS.has(origin);
}
