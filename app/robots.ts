import type { MetadataRoute } from "next";
import { SITE_ORIGIN } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: ["/", "/_next/static/", "/_next/image/"],
      disallow: ["/api/", "/admin$", "/admin/", "/chat$", "/chat?", "/chat/"],
    },
    sitemap: `${SITE_ORIGIN}/sitemap.xml`,
  };
}
