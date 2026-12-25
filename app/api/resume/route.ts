import { NextResponse } from "next/server";
import sql from "@/lib/db";
import { getR2PublicUrl, listR2Objects, r2ObjectExists } from "@/lib/r2";

export async function GET() {
  try {
    const [state] = await sql`SELECT active_key, initialized FROM resume_state WHERE singleton = true`;
    if (state?.activeKey) {
      const found = await r2ObjectExists(state.activeKey);
      return found
        ? NextResponse.json({ url: getR2PublicUrl(state.activeKey) })
        : NextResponse.json({ error: "Resume is unavailable" }, { status: 503 });
    }
    if (state?.initialized) return NextResponse.json({ url: null }, { status: 404 });

    const files: string[] = [];
    let token: string | undefined;
    do {
      const page = await listR2Objects("resume/", token);
      files.push(...page.objects.filter((item) => item.key.toLowerCase().endsWith(".pdf")).map((item) => item.key));
      token = page.nextToken;
    } while (token);
    if (!files.length) return NextResponse.json({ url: null }, { status: 404 });
    if (files.length !== 1) return NextResponse.json({ error: "Resume file needs admin review" }, { status: 503 });
    return NextResponse.json({ url: getR2PublicUrl(files[0]) });
  } catch {
    console.error("[resume] public lookup failed");
    return NextResponse.json({ error: "Resume is unavailable" }, { status: 503 });
  }
}
