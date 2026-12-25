import { createHash } from "node:crypto";
import { mkdir, chmod, rm, writeFile } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { spawn } from "node:child_process";
import { Readable } from "node:stream";
import { ListObjectsV2Command, S3Client } from "@aws-sdk/client-s3";
import { encryptStream, backupKey } from "./backup-crypto";
import { readR2Object } from "../lib/r2";
import { getDatabaseOptions } from "../lib/db-config";

const arg = (name: string) => process.argv.find((value) => value.startsWith(`--${name}=`))?.slice(name.length + 3);
const databaseUrl = arg("database-url");
const outputArg = arg("output");
if (!databaseUrl || !outputArg) throw new Error("Use --database-url=TARGET --output=NEW_DIRECTORY.");
const output = resolve(outputArg);
const key = backupKey();
const db = new URL(databaseUrl);
if (!/^postgres(?:ql)?:$/.test(db.protocol)) throw new Error("Database target must be a Postgres URL.");
getDatabaseOptions(databaseUrl, { max: 1 });
const dbHost = db.hostname.replace(/^\[|\]$/g, "");
const directory = decodeURIComponent(db.pathname.replace(/^\//, ""));
if (!directory) throw new Error("Database name is missing.");
const port = db.port || "5432";
const username = decodeURIComponent(db.username);
const password = decodeURIComponent(db.password);
const loopback = ["localhost", "127.0.0.1", "::1"].includes(dbHost);
const sslMode = loopback && ["development", "test"].includes(process.env.NODE_ENV || "") ? "disable" : "verify-full";

function runDump(executable: string, args: string[], dumpPath: string, caFile?: string): Promise<void> {
  return new Promise((resolveRun, rejectRun) => {
    const child = spawn(executable, args, { stdio: ["ignore", "pipe", "ignore"], env: { ...process.env, PGPASSWORD: password, PGSSLMODE: sslMode, ...(caFile ? { PGSSLROOTCERT: caFile } : {}) } });
    if (!child.stdout) {
      child.kill();
      rejectRun(new Error("pg_dump stdout is unavailable."));
      return;
    }
    const streamed = encryptStream(child.stdout, dumpPath, key);
    const exited = new Promise<void>((resolveClose, rejectClose) => {
      child.once("error", rejectClose);
      child.once("close", (exitCode) => exitCode === 0 ? resolveClose() : rejectClose(new Error(`dump_exit_${exitCode}`)));
    });
    void Promise.allSettled([streamed, exited]).then(([streamResult, exitResult]) => {
      if (exitResult.status === "rejected") rejectRun(exitResult.reason);
      else if (streamResult.status === "rejected") rejectRun(streamResult.reason);
      else resolveRun();
    });
  });
}

const bucket = process.env.R2_BUCKET_NAME || "media";
const account = process.env.R2_ACCOUNT_ID;
const accessKey = process.env.R2_ACCESS_KEY_ID;
const secret = process.env.R2_SECRET_ACCESS_KEY;
if (!account || !accessKey || !secret) throw new Error("R2 credentials are required for a complete backup.");
const s3 = new S3Client({ region: "auto", endpoint: `https://${account}.r2.cloudflarestorage.com`, credentials: { accessKeyId: accessKey, secretAccessKey: secret } });

await mkdir(output, { mode: 0o700 });
await chmod(output, 0o700);
const work = resolve(output, ".working");
if (dirname(work) !== output || basename(work) !== ".working") throw new Error("Backup work folder is unsafe.");
await mkdir(work, { mode: 0o700 });
const objectDir = join(output, "objects");
await mkdir(objectDir, { mode: 0o700 });
try {
  const dump = join(output, "database.dump.enc");
  const caCert = process.env.DATABASE_CA_CERT;
  const caFile = caCert ? join(work, "database-ca.pem") : undefined;
  if (caCert && caFile) await writeFile(caFile, caCert, { mode: 0o600, flag: "wx" });
  try {
    await runDump("pg_dump", ["--format=custom", "--no-owner", "--no-privileges", "--host", dbHost, "--port", port, "--username", username, "--dbname", directory], dump, caFile);
  } catch (error) {
    if (!(error instanceof Error) || !("code" in error) || error.code !== "ENOENT") throw error;
    await rm(dump, { force: true });
    if (process.env.DATABASE_CA_CERT) throw new Error("Docker backup needs local pg_dump when a custom database certificate is set.");
    if (loopback && sslMode !== "disable") throw new Error("Docker backup cannot verify a production loopback database target.");
    const linuxLoopback = process.platform === "linux" && loopback;
    const dockerDb = loopback && !linuxLoopback ? "host.docker.internal" : dbHost;
    await runDump("docker", ["run", ...(linuxLoopback ? ["--network=host"] : []), "--rm", "-e", "PGPASSWORD", "-e", "PGSSLMODE", "postgres:17-alpine", "pg_dump", "--format=custom", "--no-owner", "--no-privileges", "--host", dockerDb, "--port", port, "--username", username, "--dbname", directory], dump);
  }

  const manifest: Array<{ key: string; file: string; contentType: string }> = [];
  let token: string | undefined;
  do {
    const page = await s3.send(new ListObjectsV2Command({ Bucket: bucket, MaxKeys: 1000, ContinuationToken: token }));
    for (const entry of page.Contents || []) {
      if (!entry.Key) continue;
      const file = `${createHash("sha256").update(entry.Key).digest("hex")}.enc`;
      const result = await readR2Object(entry.Key);
      await encryptStream(Readable.from(readWebStream(result.body)), join(objectDir, file), key);
      manifest.push({ key: entry.Key, file, contentType: result.contentType });
    }
    token = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (token);
  await encryptStream(Readable.from([JSON.stringify({ version: 1, createdAt: new Date().toISOString(), objects: manifest })]), join(output, "manifest.enc"), key);
  await rm(work, { recursive: true, force: true });
  console.log("Encrypted database and object backup completed.");
} catch {
  await rm(work, { recursive: true, force: true });
  throw new Error("Backup failed. The output directory may contain incomplete encrypted files; remove it before retrying.");
} finally {
  s3.destroy();
}

async function* readWebStream(stream: ReadableStream<Uint8Array>): AsyncGenerator<Uint8Array> {
  const reader = stream.getReader();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return;
      yield value;
    }
  } finally {
    reader.releaseLock();
  }
}
