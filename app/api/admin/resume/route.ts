import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import sql from "@/lib/db";
import { clearRetrievalCache } from "@/lib/rag/cache";
import { deleteR2Object, getR2ObjectInfo, listR2Objects, uploadToR2 } from "@/lib/r2";
import { drainResumeCleanup, enqueueResumeCleanup } from "@/lib/resume-cleanup";
import { readBoundedFormData } from "@/lib/request-body";
import { extractResumeText } from "@/lib/resume-text";

const RESUME_FOLDER = "resume";
const MAX_FILE_SIZE = 10 * 1024 * 1024;
const MAX_REQUEST_SIZE = MAX_FILE_SIZE + 1024 * 1024;

async function listResumeFiles() {
  const files: Awaited<ReturnType<typeof listR2Objects>>["objects"] = [];
  let token: string | undefined;
  do {
    const page = await listR2Objects(`${RESUME_FOLDER}/`, token);
    files.push(...page.objects.filter((item) => item.key.toLowerCase().endsWith(".pdf")));
    token = page.nextToken;
  } while (token);
  return files;
}

async function activeResume() {
  const [stateRows, countRows] = await Promise.all([
    sql`SELECT active_key, initialized FROM resume_state WHERE singleton = true`,
    sql`SELECT count(*)::int AS count FROM experiences`,
  ]);
  const [state] = stateRows;
  const [{ count }] = countRows;
  if (state?.activeKey) {
    const file = await getR2ObjectInfo(state.activeKey);
    if (!file) throw new Error("The active resume file is missing");
    return { state, file, count, ambiguous: false };
  }
  if (state?.initialized) return { state, file: null, count, ambiguous: false };
  // A single legacy PDF is still available for download.
  const files = await listResumeFiles();
  return { state, file: files.length === 1 ? files[0] : null, count, ambiguous: files.length > 1 };
}

export async function GET() {
  try {
    const current = await activeResume();
    return NextResponse.json({
      hasResume: !!current.file,
      file: current.file,
      publicRoleCount: current.count,
      needsResolution: current.ambiguous,
    });
  } catch {
    console.error("[resume] GET failed");
    return NextResponse.json({ error: "Failed to fetch resume info" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  let uploadedKey: string | null = null;
  try {
    let form: FormData;
    try {
      form = await readBoundedFormData(request, MAX_REQUEST_SIZE);
    } catch (error) {
      if (error instanceof RangeError) return NextResponse.json({ error: "File too large. Max 10MB." }, { status: 413 });
      return NextResponse.json({ error: "Invalid upload" }, { status: 400 });
    }
    const file = form.get("file");
    if (!(file instanceof File)) return NextResponse.json({ error: "No file provided" }, { status: 400 });
    if (file.type !== "application/pdf") return NextResponse.json({ error: "Only PDF files are accepted" }, { status: 400 });
    if (!file.size || file.size > MAX_FILE_SIZE) return NextResponse.json({ error: "File too large or empty. Max 10MB." }, { status: 400 });
    const buffer = Buffer.from(await file.arrayBuffer());
    if (buffer.subarray(0, 5).toString("ascii") !== "%PDF-") return NextResponse.json({ error: "File is not a valid PDF" }, { status: 400 });
    try {
      await extractResumeText(new Uint8Array(buffer));
    } catch {
      return NextResponse.json({ error: "Could not read this PDF. Check that it is a text based PDF with no more than 100 pages." }, { status: 400 });
    }
    if (request.signal.aborted) throw new Error("Upload cancelled");

    const legacyFiles = await listResumeFiles();
    const version = randomUUID();
    const key = `${RESUME_FOLDER}/resume-${version}.pdf`;
    const url = await uploadToR2(key, buffer, "application/pdf");
    uploadedKey = key;
    if (request.signal.aborted) throw new Error("Upload cancelled");

    let previousKey: string | null = null;
    await sql.begin(async (transaction) => {
        const tx = transaction as unknown as typeof sql;
        const [state] = await tx`SELECT active_key AS "activeKey", initialized FROM resume_state WHERE singleton = true FOR UPDATE`;
        if (!state) throw new Error("Resume state is missing");
        previousKey = state.activeKey ?? (!state.initialized && legacyFiles.length === 1 ? legacyFiles[0].key : null);
        await tx`DELETE FROM knowledge_base WHERE type = 'resume'`;
        await tx`UPDATE resume_state SET active_key = ${key}, active_version = ${version}::uuid, initialized = true, updated_at = now() WHERE singleton = true`;
        if (previousKey !== key) await enqueueResumeCleanup(tx, previousKey);
    });
    uploadedKey = null;
    clearRetrievalCache();

    let cleanupPending = false;
    try { cleanupPending = (await drainResumeCleanup()).pending > 0; } catch { cleanupPending = !!previousKey; }
    return NextResponse.json({ success: true, url, key, cleanupPending }, { status: cleanupPending ? 202 : 200 });
  } catch {
    if (uploadedKey) {
      try {
        const [state] = await sql`SELECT active_key AS "activeKey" FROM resume_state WHERE singleton = true`;
        if (state?.activeKey !== uploadedKey) await deleteR2Object(uploadedKey);
      } catch {
        // Keep an upload if its database state cannot be confirmed.
      }
    }
    console.error("[resume] POST failed");
    return NextResponse.json({ error: "Failed to replace resume; the previous version remains active" }, { status: 500 });
  }
}

export async function DELETE() {
  try {
    const legacyFiles = await listResumeFiles();
    await sql.begin(async (transaction) => {
      const tx = transaction as unknown as typeof sql;
      const [state] = await tx`SELECT active_key AS "activeKey", initialized FROM resume_state WHERE singleton = true FOR UPDATE`;
      await tx`DELETE FROM knowledge_base WHERE type = 'resume'`;
      if (!state) throw new Error("Resume state is missing");
      await tx`UPDATE resume_state SET active_key = NULL, active_version = NULL, initialized = true, updated_at = now() WHERE singleton = true`;
      const previousKey = (state.activeKey ?? (!state.initialized && legacyFiles.length === 1 ? legacyFiles[0].key : null)) as string | null;
      await enqueueResumeCleanup(tx, previousKey);
    });
    clearRetrievalCache();
    let cleanupPending = false;
    try { cleanupPending = (await drainResumeCleanup()).pending > 0; } catch { cleanupPending = true; }
    return NextResponse.json({ success: true, cleanupPending, ...(cleanupPending ? { message: "Resume data is inactive, but its file still needs cleanup" } : {}) }, { status: cleanupPending ? 202 : 200 });
  } catch {
    console.error("[resume] DELETE failed");
    return NextResponse.json({ error: "Failed to delete resume" }, { status: 500 });
  }
}
