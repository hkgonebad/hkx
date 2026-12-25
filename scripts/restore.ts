import { createReadStream } from "node:fs";
import { chmod, mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { basename, isAbsolute, join, relative, resolve, sep } from "node:path";
import { tmpdir } from "node:os";
import { spawn } from "node:child_process";
import { pipeline } from "node:stream/promises";
import postgres from "postgres";
import { ListObjectsV2Command, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { decryptFile, backupKey } from "./backup-crypto";
import { getDatabaseOptions } from "../lib/db-config";

const arg = (name: string) => process.argv.find((value) => value.startsWith(`--${name}=`))?.slice(name.length + 3);
const archiveArg = arg("archive");
const databaseUrl = arg("database-url");
const bucket = arg("bucket");
if (!archiveArg || !databaseUrl || !bucket || !process.argv.includes("--confirm-isolated-target")) {
  throw new Error("Use --archive=BACKUP_DIRECTORY --database-url=EMPTY_TARGET --bucket=EMPTY_BUCKET --confirm-isolated-target.");
}
const archive = resolve(archiveArg);
const database = new URL(databaseUrl);
if (!/^postgres(?:ql)?:$/.test(database.protocol)) throw new Error("Restore target must be a Postgres URL.");
if (/prod/i.test(`${database.hostname}/${database.pathname}/${bucket}`)) throw new Error("Restore refuses a target that looks like production.");
if (process.env.DATABASE_URL) {
  const configured = new URL(process.env.DATABASE_URL);
  if (configured.hostname === database.hostname && (configured.port || "5432") === (database.port || "5432") && configured.pathname === database.pathname) {
    throw new Error("Restore target matches the configured application database.");
  }
}
const dbHost = database.hostname.replace(/^\[|\]$/g, "");
const target = decodeURIComponent(database.pathname.replace(/^\//, ""));
if (!target) throw new Error("Restore target database name is missing.");
const user = decodeURIComponent(database.username);
const password = decodeURIComponent(database.password);
const loopback = ["localhost", "127.0.0.1", "::1"].includes(dbHost);
const sslMode = loopback && ["development", "test"].includes(process.env.NODE_ENV || "") ? "disable" : "verify-full";
const connection = postgres(databaseUrl, getDatabaseOptions(databaseUrl, { max: 1 }));
const key = backupKey();
const tempRoot = resolve(tmpdir());
const temporary = resolve(await mkdtemp(join(tempRoot, "portfolio-restore-")));
const temporaryRelative = relative(tempRoot, temporary);
if (!isAbsolute(temporary) || !basename(temporary).startsWith("portfolio-restore-") || !temporaryRelative || temporaryRelative === ".." || temporaryRelative.startsWith(`..${sep}`) || isAbsolute(temporaryRelative)) throw new Error("Restore temp folder is unsafe.");
await chmod(temporary, 0o700);
let s3: S3Client | null = null;

try {
  const [tables] = await connection`SELECT count(*)::int AS count FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind IN ('r','p','v','m','S','f') AND c.relname NOT LIKE 'pg_%'`;
  if (tables.count) throw new Error("Restore target is not empty.");
  const account = process.env.R2_ACCOUNT_ID;
  const accessKey = process.env.R2_ACCESS_KEY_ID;
  const secret = process.env.R2_SECRET_ACCESS_KEY;
  if (!account || !accessKey || !secret) throw new Error("R2 credentials are required to restore object files.");
  s3 = new S3Client({ region: "auto", endpoint: `https://${account}.r2.cloudflarestorage.com`, credentials: { accessKeyId: accessKey, secretAccessKey: secret } });
  const bucketState = await s3.send(new ListObjectsV2Command({ Bucket: bucket, MaxKeys: 1 }));
  if ((bucketState.Contents || []).length) throw new Error("Restore target bucket is not empty.");
  const dump = join(temporary, "database.dump");
  const caCert = process.env.DATABASE_CA_CERT;
  const caFile = caCert ? join(temporary, "database-ca.pem") : undefined;
  if (caCert && caFile) await writeFile(caFile, caCert, { mode: 0o600, flag: "wx" });
  const manifestPath = join(temporary, "manifest.json");
  await decryptFile(join(archive, "database.dump.enc"), dump, key);
  await decryptFile(join(archive, "manifest.enc"), manifestPath, key);
  const manifest = JSON.parse(await readFile(manifestPath, "utf8")) as { version: number; objects: Array<{ key: string; file: string; contentType: string }> };
  if (manifest.version !== 1 || !Array.isArray(manifest.objects)) throw new Error("Backup manifest is invalid.");
  const allowedFiles = new Set(await readdir(join(archive, "objects")));
  for (const object of manifest.objects) {
    if (!/^[a-f0-9]{64}\.enc$/.test(object.file) || !allowedFiles.has(object.file) || !object.key || object.key.startsWith("/") || object.key.includes("..") || object.key.includes("\\")) {
      throw new Error("Backup object list is invalid.");
    }
  }

  const args = ["--single-transaction", "--exit-on-error", "--no-owner", "--no-privileges", "--host", dbHost, "--port", database.port || "5432", "--username", user, "--dbname", target];
  await runRestore("pg_restore", args, dump, password, sslMode, caFile).catch(async (error) => {
    if (!(error instanceof Error) || !("code" in error) || error.code !== "ENOENT") throw error;
    if (process.env.DATABASE_CA_CERT) throw new Error("Docker restore needs local pg_restore when a custom database certificate is set.");
    if (loopback && sslMode !== "disable") throw new Error("Docker restore cannot verify a production loopback database target.");
    const linuxLoopback = process.platform === "linux" && loopback;
    const dockerHost = loopback && !linuxLoopback ? "host.docker.internal" : dbHost;
    const dockerArgs = ["run", "-i", ...(linuxLoopback ? ["--network=host"] : []), "--rm", "-e", "PGPASSWORD", "-e", "PGSSLMODE", "postgres:17-alpine", "pg_restore", "--single-transaction", "--exit-on-error", "--no-owner", "--no-privileges", "--host", dockerHost, "--port", database.port || "5432", "--username", user, "--dbname", target];
    await runRestore("docker", dockerArgs, dump, password, sslMode);
  });

  for (let index = 0; index < manifest.objects.length; index++) {
    const object = manifest.objects[index];
    const file = join(temporary, `object-${index}`);
    await decryptFile(join(archive, "objects", object.file), file, key);
    const size = (await stat(file)).size;
    await s3.send(new PutObjectCommand({ Bucket: bucket, Key: object.key, Body: createReadStream(file), ContentLength: size, ContentType: object.contentType || "application/octet-stream" }));
    await rm(file, { force: true });
  }
  console.log("Database and object restore completed.");
} catch {
  throw new Error("Restore failed. The target may now contain restored database rows or objects; inspect it before retrying.");
} finally {
  await rm(temporary, { recursive: true, force: true });
  s3?.destroy();
  await connection.end();
}

function runRestore(executable: string, args: string[], dump: string, password: string, sslmode: string, caFile?: string): Promise<void> {
  return new Promise((resolveRun, rejectRun) => {
    const child = spawn(executable, args, { stdio: ["pipe", "ignore", "ignore"], env: { ...process.env, PGPASSWORD: password, PGSSLMODE: sslmode, ...(caFile ? { PGSSLROOTCERT: caFile } : {}) } });
    if (!child.stdin) {
      child.kill();
      rejectRun(new Error("pg_restore stdin is unavailable."));
      return;
    }
    const input = pipeline(createReadStream(dump), child.stdin);
    void input.catch(() => child.kill());
    child.once("error", rejectRun);
    child.once("close", (code) => code === 0 ? resolveRun() : rejectRun(new Error(`restore_exit_${code}`)));
  });
}
