import { randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { ADMIN_COOKIE, checkAdminAttempt, getAdminSession, verifyAdminCredentials } from "@/lib/admin-auth";
import { isAllowedOrigin, MEDIA_ORIGIN, GA_ID, IS_VERCEL_HOSTED } from "@/lib/site";

const protectedPath = (path: string) =>
  path.startsWith("/api/admin/") ||
  path === "/api/analytics/dashboard" ||
  path === "/api/reindex";

function makeCsp(nonce: string): string {
  const analytics = GA_ID ? " https://www.googletagmanager.com https://www.google-analytics.com https://region1.google-analytics.com" : "";
  const devEval = process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : "";
  const vercelAnalytics = IS_VERCEL_HOSTED ? " https://va.vercel-scripts.com https://cdn.vercel-insights.com" : "";
  const vercelConnect = IS_VERCEL_HOSTED ? " https://vitals.vercel-insights.com https://va.vercel-scripts.com" : "";
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${devEval}${vercelAnalytics}${analytics}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob:${MEDIA_ORIGIN ? ` ${MEDIA_ORIGIN}` : ""} https://i.ytimg.com`,
    "font-src 'self' data:",
    `connect-src 'self'${vercelConnect}${analytics}`,
    `media-src 'self' blob:${MEDIA_ORIGIN ? ` ${MEDIA_ORIGIN}` : ""}`,
    "frame-src https://www.youtube.com https://www.youtube-nocookie.com",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");
}

function secureApiResponse(response: NextResponse): NextResponse {
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("X-Frame-Options", "DENY");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  response.headers.set("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'");
  return response;
}

function basicCredentials(header: string | null): { username: string; password: string } | null {
  if (!header?.startsWith("Basic ")) return null;
  const encoded = header.slice(6);
  if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(encoded)) return null;
  const decoded = Buffer.from(encoded, "base64").toString("utf8");
  const colon = decoded.indexOf(":");
  if (colon <= 0) return null;
  return { username: decoded.slice(0, colon), password: decoded.slice(colon + 1) };
}

export async function proxy(request: NextRequest) {
  const nonce = randomBytes(16).toString("base64");
  const csp = makeCsp(nonce);
  const requestHeaders = new Headers(request.headers);
  requestHeaders.delete("x-nonce");
  requestHeaders.delete("content-security-policy");
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("content-security-policy", csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  // Keep proxies from adding scripts outside the visitor's analytics choice.
  response.headers.set("Cache-Control", "private, no-store, no-transform");
  response.headers.set("Content-Security-Policy", csp);
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("X-Frame-Options", "DENY");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");

  if (request.nextUrl.pathname === "/api/analytics/auth") {
    return secureApiResponse(response);
  }
  if (!protectedPath(request.nextUrl.pathname)) return response;

  const origin = request.headers.get("origin");
  if (origin && !isAllowedOrigin(origin)) {
    return secureApiResponse(new NextResponse("Forbidden", { status: 403 }));
  }

  try {
    if (await getAdminSession(request.cookies.get(ADMIN_COOKIE)?.value)) {
      if (request.method !== "GET" && !origin) {
        return secureApiResponse(new NextResponse("Forbidden", { status: 403 }));
      }
      return secureApiResponse(response);
    }

    const credentials = basicCredentials(request.headers.get("authorization"));
    if (credentials) {
      const attempt = await checkAdminAttempt(request.headers);
      if (!attempt.allowed) {
        return secureApiResponse(new NextResponse("Too many requests", {
          status: 429,
          headers: { "Retry-After": String(Math.ceil(attempt.retryAfterMs / 1000)) },
        }));
      }
      if (await verifyAdminCredentials(credentials.username, credentials.password)) {
        return secureApiResponse(response);
      }
    }
  } catch {
    return secureApiResponse(new NextResponse("Service unavailable", { status: 503 }));
  }
  return secureApiResponse(new NextResponse("Unauthorized", {
    status: 401,
    headers: { "WWW-Authenticate": 'Basic realm="Admin"' },
  }));
}

export const config = {
  matcher: [
    "/((?!api|_next/static|_next/image|favicon.ico|manifest.webmanifest|robots.txt|sitemap.xml|.*\\..*).*)",
    "/api/admin/:path*",
    "/api/analytics/auth",
    "/api/analytics/dashboard",
    "/api/reindex",
  ],
};
