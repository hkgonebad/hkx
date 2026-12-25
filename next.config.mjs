import { getSiteConfig } from "./lib/site-config.mjs";

const site = getSiteConfig(process.env);

/** @type {import('next').NextConfig} */
const nextConfig = {
  agentRules: false,
  ...(process.env.APP_ENV === "staging" || process.env.NEXT_DOCKER_BUILD === "true" ? { output: "standalone" } : {}),
  experimental: { agentUpgrade: false },
  transpilePackages: ["lucide-react"],
  poweredByHeader: false,
  env: {
    NEXT_PUBLIC_APP_ENV: process.env.APP_ENV === "staging" ? "staging"
      : process.env.APP_ENV === "production" && site.mediaOrigin === site.siteOrigin ? "production" : "",
    NEXT_PUBLIC_APP_DOMAIN: site.siteOrigin,
    NEXT_PUBLIC_MEDIA_URL: site.mediaOrigin,
    NEXT_PUBLIC_GA_ID: site.gaId || "",
  },
  images: {
    remotePatterns: [{ hostname: site.mediaHost, protocol: "https", ...(site.mediaPort ? { port: site.mediaPort } : {}) }],
  },
  async headers() {
    return [
      {
        // Security headers for all routes
        source: "/(.*)",
        headers: [
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "X-Frame-Options",
            value: "DENY",
          },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "X-DNS-Prefetch-Control",
            value: "on",
          },
          {
            key: "Permissions-Policy",
            value:
              "camera=(), microphone=(), geolocation=(), browsing-topics=()",
          },
          {
            key: "Strict-Transport-Security",
            value: "max-age=31536000; includeSubDomains; preload",
          },
        ],
      },
      {
        // Ensure proper MIME types for manifest
        source: "/manifest",
        headers: [
          {
            key: "Content-Type",
            value: "application/manifest+json",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
