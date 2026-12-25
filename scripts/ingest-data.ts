/**
 * Data Ingestion Pipeline (CLI wrapper)
 * Delegates to lib/ingest.ts for the actual work.
 *
 * Usage: bun run scripts/ingest-data.ts
 */

// The CLI runs on the server; Next.js's browser-only import guard is not needed.
import { mock } from "bun:test";
mock.module("server-only", () => ({}));

if (!process.env.DATABASE_URL) {
  console.error("❌ Missing DATABASE_URL in .env.local");
  process.exit(1);
}

if (!process.env.AI_API_KEY) {
  console.error("❌ Missing AI_API_KEY in .env.local");
  process.exit(1);
}

console.log("🚀 Starting data ingestion pipeline...\n");

const { runIngestion } = await import("@/lib/ingest");

runIngestion((msg) => console.log(`  ${msg}`))
  .then((result) => {
    console.log("\n" + "=".repeat(60));
    console.log(`✅ Successfully embedded: ${result.success}`);
    console.log(`❌ Failed:               ${result.failed}`);
    console.log(`📦 Total chunks:         ${result.total}`);
    console.log(`📊 Knowledge base rows:  ${result.finalCount}`);
    console.log("=".repeat(60));
    if (result.failed || result.success !== result.total || !result.total) {
      console.error(
        "\n❌ Ingestion did not complete; the existing index was kept.\n"
      );
      process.exit(1);
    }
    console.log("\n🎉 Data ingestion complete!\n");
    process.exit(0);
  })
  .catch(() => {
    console.error("❌ Ingestion failed; the existing index was kept.");
    process.exit(1);
  });
