// Test PostgreSQL over TLS on a disposable local volume. No app env URLs.
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join, relative, resolve, sep } from "node:path";
import { randomBytes } from "node:crypto";
import postgres from "postgres";
import { getDatabaseOptions } from "../lib/db-config";

const image = "pgvector/pgvector:0.8.6-pg17-bookworm";
const name = `portfolio-tls-check-${randomBytes(6).toString("hex")}`;
const folder = await mkdtemp(join(tmpdir(), "portfolio-tls-check-"));
const volume = `${name}-data`;
const password = randomBytes(24).toString("hex");
const command = (args: string[]) => {
  const result = Bun.spawnSync(["docker", ...args], { stdout: "pipe", stderr: "pipe" });
  if (result.exitCode !== 0) throw new Error(`Docker ${args[0]} failed (${result.exitCode})`);
  return result.stdout.toString().trim();
};
const script = await readFile(new URL("./start-postgres-tls.sh", import.meta.url), "utf8");
await writeFile(join(folder, "start.sh"), script.replace(/\r\n/g, "\n"));
await writeFile(join(folder, "leaf.ext"), "basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\nsubjectAltName=DNS:localhost,IP:127.0.0.1\n");
const openssl = (args: string[]) => command(["run", "--rm", "--network", "none", "--mount", `type=bind,source=${folder},target=/work`, "--workdir", "/work", "--entrypoint", "openssl", image, ...args]);
let created = false;
let running = false;
let db: ReturnType<typeof postgres> | undefined;
try {
  openssl(["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-keyout", "ca.key", "-out", "ca.crt", "-subj", "/CN=Local fixture CA", "-addext", "basicConstraints=critical,CA:TRUE"]);
  openssl(["req", "-new", "-newkey", "rsa:2048", "-nodes", "-keyout", "server.key", "-out", "server.csr", "-subj", "/CN=localhost"]);
  openssl(["x509", "-req", "-in", "server.csr", "-CA", "ca.crt", "-CAkey", "ca.key", "-CAcreateserial", "-days", "1", "-out", "server.crt", "-extfile", "leaf.ext"]);
  command(["volume", "create", volume]); created = true;
  const start = (tls: boolean) => {
    command(["run", "-d", "--name", name, "-p", "127.0.0.1::5432", "-e", `POSTGRES_PASSWORD=${password}`, "-e", "POSTGRES_DB=portfolio_tls_fixture", "-v", `${volume}:/var/lib/postgresql/data`, ...(tls ? ["--mount", `type=bind,source=${folder},target=/fixture,readonly`, "--entrypoint", "sh", "-e", "PGPORT=9876", "-e", "DATABASE_SERVER_CERT=fixture-unused", "-e", "DATABASE_SERVER_KEY=fixture-unused"] : []), image, ...(tls ? ["-ec", 'export DATABASE_SERVER_CERT="$(cat /fixture/server.crt)" DATABASE_SERVER_KEY="$(cat /fixture/server.key)"; exec sh /fixture/start.sh'] : [])]);
    running = true;
  };
  const connect = async (tls: boolean) => {
    const port = Number(command(["port", name, "5432/tcp"]).split(":").at(-1));
    assert.ok(port > 0 && port <= 65535);
    const url = `postgresql://postgres:${password}@127.0.0.1:${port}/portfolio_tls_fixture`;
    if (tls) {
      Object.assign(process.env, { NODE_ENV: "production" });
      delete process.env.DATABASE_SSL_MODE;
      delete process.env.DATABASE_READ_ONLY;
      process.env.DATABASE_CA_CERT = await readFile(join(folder, "ca.crt"), "utf8");
    }
    for (let attempt = 0; attempt < 30; attempt++) {
      const client = postgres(url, tls ? getDatabaseOptions(url, { max: 1 }) : { ssl: false, max: 1, connect_timeout: 1 });
      try { await client`SELECT 1`; return { client, url }; }
      catch { await client.end({ timeout: 1 }); await Bun.sleep(500); }
    }
    throw new Error("Local fixture failed to start");
  };
  start(false);
  db = (await connect(false)).client;
  await db`CREATE EXTENSION vector`;
  await db`CREATE TABLE tls_keep (value text NOT NULL)`;
  await db`INSERT INTO tls_keep VALUES ('keep this fixture row')`;
  await db.end(); db = undefined;
  command(["stop", name]); command(["rm", name]); running = false;
  start(true);
  const secure = await connect(true); db = secure.client;
  const [row] = await db`SELECT value, (SELECT ssl FROM pg_stat_ssl WHERE pid = pg_backend_pid()) AS encrypted FROM tls_keep`;
  assert.equal(row.value, "keep this fixture row"); assert.equal(row.encrypted, true);
  assert.equal((await db`SELECT count(*)::int AS count FROM pg_extension WHERE extname='vector'`)[0]?.count, 1);
  const untrusted = postgres(secure.url, { ...getDatabaseOptions(secure.url), ssl: { rejectUnauthorized: true }, connect_timeout: 2 });
  try { await assert.rejects(untrusted`SELECT 1`, /certificate|self.signed|issuer/i); } finally { await untrusted.end({ timeout: 1 }); }
  assert.equal(command(["exec", name, "sh", "-ec", "stat -c '%a:%U' /tmp/portfolio-tls/server.key"]), "600:postgres");
  assert.equal(command(["exec", name, "sh", "-ec", "if tr '\\0' '\\n' < /proc/1/environ | grep -q '^DATABASE_SERVER_'; then exit 1; fi"]), "");
  console.log("PASS TLS start preserves existing data and pgvector, verifies trusted TLS, rejects untrusted TLS, protects key permissions and removes secret env values");
} finally {
  if (db) await db.end({ timeout: 1 });
  if (running) { command(["stop", name]); command(["rm", name]); }
  if (created) command(["volume", "rm", volume]);
  const insideTemp = relative(resolve(tmpdir()), resolve(folder));
  assert.ok(basename(folder).startsWith("portfolio-tls-check-") && insideTemp && !insideTemp.startsWith(`..${sep}`) && insideTemp !== "..");
  await rm(folder, { recursive: true, force: true });
}
