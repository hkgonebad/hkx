// Real disposable Postgres dump/restore, fake R2 objects. No remote calls.
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, isAbsolute, join, relative, resolve, sep } from "node:path";
import { randomBytes } from "node:crypto";
import { mock } from "bun:test";
import postgres from "postgres";
import { getDatabaseOptions } from "../lib/db-config";
import type { ListObjectsV2CommandInput, PutObjectCommandInput } from "@aws-sdk/client-s3";
const source = process.env.DATABASE_URL;
if (!source) throw new Error("Use only 127.0.0.1:15439/portfolio_audit");
const sourceUrl = new URL(source);
if (!["postgres:", "postgresql:"].includes(sourceUrl.protocol) || sourceUrl.hostname !== "127.0.0.1" || sourceUrl.port !== "15439" || sourceUrl.pathname !== "/portfolio_audit") throw new Error("Use only 127.0.0.1:15439/portfolio_audit");
process.env.BACKUP_KEY = randomBytes(32).toString("hex");
process.env.R2_ACCOUNT_ID = "fixture"; process.env.R2_ACCESS_KEY_ID = "fixture";
process.env.R2_SECRET_ACCESS_KEY = "fixture"; process.env.R2_BUCKET_NAME = "fixture_source";
const restored = new Map<string, string>();
class ListObjectsV2Command { constructor(public input: ListObjectsV2CommandInput) {} }
class PutObjectCommand { constructor(public input: PutObjectCommandInput) {} }
class S3Client {
  async send(command: ListObjectsV2Command | PutObjectCommand) {
    if (command instanceof ListObjectsV2Command) return { Contents: command.input.Bucket === "fixture_source" ? [{ Key: "images/fixture.txt" }] : [...restored.keys()].map((Key) => ({ Key })), IsTruncated: false };
    const body: unknown = command.input.Body;
    if (!isByteStream(body)) throw new Error("Fixture upload body must be a byte stream.");
    if (!command.input.Key) throw new Error("Fixture upload key is missing.");
    const chunks: Buffer[] = []; for await (const chunk of body) chunks.push(Buffer.from(chunk));
    restored.set(command.input.Key, Buffer.concat(chunks).toString()); return {};
  }
  destroy() {}
}
function isByteStream(value: unknown): value is AsyncIterable<Uint8Array> {
  return typeof value === "object" && value !== null && Symbol.asyncIterator in value;
}
mock.module("@aws-sdk/client-s3", () => ({ ListObjectsV2Command, PutObjectCommand, S3Client }));
mock.module("../lib/r2", () => ({ readR2Object: async () => ({ body: new Blob(["Synthetic object content"]).stream(), contentType: "text/plain" }) }));
globalThis.fetch = Object.assign(
  async (_input: RequestInfo | URL, _init?: RequestInit): Promise<Response> => {
    throw new Error("Unexpected remote call");
  },
  { preconnect: globalThis.fetch.preconnect },
);
const tempRoot = resolve(tmpdir());
const folder = resolve(await mkdtemp(join(tempRoot, "portfolio-backup-check-")));
const isSafeFolder = () => {
  const folderRelativeToTemp = relative(tempRoot, resolve(folder));
  return isAbsolute(folder) && basename(folder).startsWith("portfolio-backup-check-") && !!folderRelativeToTemp && folderRelativeToTemp !== ".." && !folderRelativeToTemp.startsWith(`..${sep}`) && !isAbsolute(folderRelativeToTemp);
};
const archive = join(folder, "archive");
const restoreDatabase = `portfolio_restore_${randomBytes(8).toString("hex")}`;
const restoreUrl = new URL(source); restoreUrl.pathname = `/${restoreDatabase}`;
const sourceConnection = postgres(source, getDatabaseOptions(source, { max: 1 }));
const fixtureEmail = `${restoreDatabase}@example.test`;
let restoreDatabaseCreated = false;
try {
  if (!isSafeFolder()) throw new Error("Backup check temp folder is unsafe.");
  await sourceConnection`INSERT INTO contact_submissions (name, email, message)
    VALUES ('Restore fixture', ${fixtureEmail}, 'Synthetic test contact')`;
  const [original] = await sourceConnection`SELECT count(*)::int AS count FROM app_schema_migrations`;
  assert.ok(original.count > 0);
  await sourceConnection.unsafe(`CREATE DATABASE "${restoreDatabase}"`);
  restoreDatabaseCreated = true;
  process.argv = ["bun", "backup.ts", "--database-url=" + source, "--output=" + archive];
  await import("../scripts/backup");
  assert.ok((await readFile(join(archive, "database.dump.enc"))).length > 28);
  assert.ok(!(await readFile(join(archive, "manifest.enc"))).includes(Buffer.from("images/fixture.txt")));
  process.argv = ["bun", "restore.ts", "--archive=" + archive, "--database-url=" + restoreUrl.toString(), "--bucket=fixture_restore", "--confirm-isolated-target"];
  await import("../scripts/restore");
  assert.equal(restored.get("images/fixture.txt"), "Synthetic object content");
  const db = postgres(restoreUrl.toString(), getDatabaseOptions(restoreUrl.toString(), { max: 1 }));
  try {
    const [{ count }] = await db`SELECT count(*)::int AS count FROM app_schema_migrations`; assert.equal(count, original.count);
    const [{ contacts }] = await db`SELECT count(*)::int AS contacts FROM contact_submissions WHERE email = ${fixtureEmail}`; assert.equal(contacts, 1);
  } finally { await db.end(); }
  const { encryptFile, decryptFile } = await import("../scripts/backup-crypto");
  const plain = join(folder, "plain"); const encrypted = join(folder, "cipher"); const output = join(folder, "output");
  await writeFile(plain, "Synthetic secret"); const key = randomBytes(32);
  await encryptFile(plain, encrypted, key);
  await assert.rejects(decryptFile(encrypted, output, randomBytes(32)));
  await decryptFile(encrypted, output, key); assert.equal(await readFile(output, "utf8"), "Synthetic secret");
  console.log("Backup/restore passed: real local database and encryption, fake object service; no remote calls.");
} finally {
  try {
    await sourceConnection`DELETE FROM contact_submissions WHERE email = ${fixtureEmail}`;
    if (restoreDatabaseCreated) await sourceConnection.unsafe(`DROP DATABASE "${restoreDatabase}"`);
  } finally {
    try {
      await sourceConnection.end();
    } finally {
      if (isSafeFolder()) await rm(folder, { recursive: true, force: true });
    }
  }
}
