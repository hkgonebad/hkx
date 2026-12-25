const DEFAULT_APP_DOMAIN = "https://example.com";
const DEFAULT_MEDIA_URL = "https://media.example.com";

export function getSiteConfig(env = process.env) {
  const appUrl = new URL(env.NEXT_PUBLIC_APP_DOMAIN || env.APP_DOMAIN || DEFAULT_APP_DOMAIN);
  const localHost = ["localhost", "127.0.0.1", "::1"].includes(appUrl.hostname.toLowerCase());
  const allowedProtocol = appUrl.protocol === "https:" ||
    (env.NODE_ENV !== "production" && appUrl.protocol === "http:" && localHost);
  if (!allowedProtocol || appUrl.username || appUrl.password || appUrl.pathname !== "/" || appUrl.search || appUrl.hash) {
    throw new Error("APP_DOMAIN must be an http(s) origin");
  }

  const mediaUrl = new URL(env.NEXT_PUBLIC_MEDIA_URL || env.R2_PUBLIC_URL || DEFAULT_MEDIA_URL);
  if (mediaUrl.protocol !== "https:" || mediaUrl.username || mediaUrl.password || mediaUrl.pathname !== "/" || mediaUrl.search || mediaUrl.hash) {
    throw new Error("R2_PUBLIC_URL must be an https origin");
  }

  return {
    siteOrigin: appUrl.origin,
    mediaOrigin: mediaUrl.origin,
    mediaHost: mediaUrl.hostname,
    mediaPort: mediaUrl.port,
    gaId: /^[A-Z0-9-]+$/i.test(env.NEXT_PUBLIC_GA_ID || "") ? env.NEXT_PUBLIC_GA_ID : undefined,
  };
}
