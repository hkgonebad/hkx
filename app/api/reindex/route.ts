/**
 * POST /api/reindex
 *
 * Rebuilds public content embeddings, then replaces them in one transaction.
 * Keeps the old index on failure and keeps resume rows on success.
 *
 * Requires admin access through proxy.ts.
 */

import { NextResponse } from "next/server";
import { runIngestion } from "@/lib/ingest";
import { clearRetrievalCache } from "@/lib/rag/cache";

export async function POST(req: Request) {
  if (!process.env.AI_API_KEY) {
    return NextResponse.json(
      { error: "AI_API_KEY is not configured" },
      { status: 500 }
    );
  }

  try {
    const logs: string[] = [];

    const result = await runIngestion((msg) => {
      logs.push(msg);
    }, req.signal);
    clearRetrievalCache();

    return NextResponse.json({
      success:
        result.failed === 0 &&
        result.success === result.total &&
        result.total > 0,
      embedded: result.success,
      failed: result.failed,
      total: result.total,
      knowledgeBaseCount: result.finalCount,
      logs,
    });
  } catch {
    console.error("[reindex] Fatal error");
    return NextResponse.json(
      { error: "Ingestion failed; the existing index was kept" },
      { status: 500 }
    );
  }
}
