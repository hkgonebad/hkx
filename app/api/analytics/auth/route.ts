import { type NextRequest, NextResponse } from "next/server";
import {
  ADMIN_COOKIE,
  adminCookieOptions,
  changeAdminPassword,
  checkAdminAttempt,
  createAdminSession,
  getAdminSession,
  passwordMatches,
  verifyAdminCredentials,
} from "@/lib/admin-auth";
import { isAllowedOrigin } from "@/lib/site";
import { readBoundedJson } from "@/lib/request-body";

function error(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}

function unavailable() {
  return error("Authentication is temporarily unavailable", 503);
}

function sameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  return !!origin && isAllowedOrigin(origin);
}

function session(req: NextRequest) {
  return getAdminSession(req.cookies.get(ADMIN_COOKIE)?.value);
}

export async function GET(req: NextRequest) {
  try {
    return NextResponse.json({ authenticated: !!(await session(req)) });
  } catch {
    return unavailable();
  }
}

async function authBody(req: Request) {
  if (!sameOrigin(req)) return error("Forbidden", 403);
  let body: unknown;
  try {
    body = await readBoundedJson(req, 4096);
  } catch (err) {
    return err instanceof RangeError && err.message === "body_too_large"
      ? error("Request too large", 413) : error("Invalid request", 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return error("Invalid request", 400);
  const limit = await checkAdminAttempt(req.headers);
  if (!limit.allowed) {
    const response = error("Too many attempts. Try again later.", 429);
    response.headers.set("Retry-After", String(Math.ceil(limit.retryAfterMs / 1000)));
    return response;
  }
  return body as Record<string, unknown>;
}

export async function POST(req: Request) {
  try {
    const body = await authBody(req);
    if (body instanceof NextResponse) return body;
    if (!process.env.ANALYTICS_USERNAME) return error("Admin sign-in is not configured", 503);
    const admin = await verifyAdminCredentials(body.username, body.password);
    if (!admin) return error("Invalid credentials", 401);
    const value = createAdminSession(admin);
    if (!value) return unavailable();
    const response = NextResponse.json({ success: true });
    response.cookies.set(ADMIN_COOKIE, value, adminCookieOptions);
    return response;
  } catch {
    return unavailable();
  }
}

function signOut() {
  const response = NextResponse.json({ success: true });
  response.cookies.set(ADMIN_COOKIE, "", { ...adminCookieOptions, maxAge: 0 });
  return response;
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await authBody(req);
    if (body instanceof NextResponse) return body;
    const admin = await session(req);
    if (!admin) return error("Sign in again", 401);
    const { currentPassword, newPassword } = body;
    if (typeof currentPassword !== "string" || typeof newPassword !== "string") return error("Invalid request", 400);
    const length = Array.from(newPassword).length;
    if (length < 15 || length > 128 || !newPassword.isWellFormed() || newPassword === currentPassword) {
      return error("Choose a different password with 15 to 128 characters.", 400);
    }
    if (!(await passwordMatches(admin, currentPassword))) return error("Current password is incorrect", 403);
    if (!(await changeAdminPassword(admin, newPassword))) return error("Password changed in another request", 409);
    return signOut();
  } catch {
    return unavailable();
  }
}

export async function DELETE(req: Request) {
  return sameOrigin(req) ? signOut() : error("Forbidden", 403);
}
