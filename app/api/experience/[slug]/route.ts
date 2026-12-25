// app/api/experience/[slug]/route.ts
import { NextResponse } from "next/server";
import { getExperienceBySlug } from "@/lib/content-service";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  const { slug } = await params;

  try {
    const experience = await getExperienceBySlug(slug);

    if (!experience) {
      return NextResponse.json(
        { error: "Experience not found" },
        { status: 404 }
      );
    }

    return NextResponse.json(experience);
  } catch {
    console.error("Error fetching experience");
    return NextResponse.json(
      { error: "Failed to fetch experience" },
      { status: 500 }
    );
  }
}
