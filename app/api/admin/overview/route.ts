import { NextResponse } from "next/server";

export const runtime = "nodejs";

export async function GET() {
  const headers = { "Cache-Control": "private, no-store" };
  try {
    const { default: sql } = await import("@/lib/db");
    const [[counts], recentContacts] = await Promise.all([
      sql`SELECT (SELECT count(*)::int FROM blogs) AS blogs, (SELECT count(*)::int FROM projects) AS projects, (SELECT count(*)::int FROM experiences) AS experiences, (SELECT count(*)::int FROM contact_submissions WHERE status = 'new') AS new_contacts`,
      sql`SELECT id, name, email, message, status, notification_status, created_at FROM contact_submissions ORDER BY created_at DESC, id DESC LIMIT 5`,
    ]);
    return NextResponse.json({ status: "available", counts: { blogs: Number(counts.blogs), projects: Number(counts.projects), experiences: Number(counts.experiences), newContacts: Number(counts.newContacts) }, recentContacts }, { headers });
  } catch {
    return NextResponse.json({ status: "unavailable", counts: null, recentContacts: null }, { headers });
  }
}
