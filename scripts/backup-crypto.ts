import { randomBytes, createCipheriv, createDecipheriv } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import type { Readable } from "node:stream";
import { appendFile, open, rm, stat, writeFile } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import { createGzip, createGunzip } from "node:zlib";

export function backupKey(): Buffer {
  const raw = process.env.BACKUP_KEY || "";
  const key = /^[a-f0-9]{64}$/i.test(raw) ? Buffer.from(raw, "hex") : Buffer.from(raw, "base64");
  if (key.length !== 32) throw new Error("BACKUP_KEY must be 32-byte hex or base64.");
  return key;
}

export async function encryptFile(source: string, target: string, key: Buffer) {
  await encryptStream(createReadStream(source), target, key);
}

export async function encryptStream(source: Readable, target: string, key: Buffer) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = `${target}.cipher`;
  try {
    await pipeline(source, createGzip(), cipher, createWriteStream(encrypted, { flags: "wx", mode: 0o600 }));
    await writeFile(target, iv, { mode: 0o600, flag: "wx" });
    await pipeline(createReadStream(encrypted), createWriteStream(target, { flags: "a", mode: 0o600 }));
    await appendFile(target, cipher.getAuthTag());
  } finally {
    await rm(encrypted, { force: true });
  }
}

export async function decryptFile(source: string, target: string, key: Buffer) {
  const info = await stat(source);
  if (info.size < 28) throw new Error("Backup file is invalid.");
  const handle = await open(source, "r");
  const iv = Buffer.alloc(12);
  const tag = Buffer.alloc(16);
  try {
    for (const [buffer, position] of [[iv, 0], [tag, info.size - 16]] as const) {
      let offset = 0;
      while (offset < buffer.length) {
        const result = await handle.read(buffer, offset, buffer.length - offset, position + offset);
        if (!result.bytesRead) throw new Error("Backup file is incomplete.");
        offset += result.bytesRead;
      }
    }
  } finally { await handle.close(); }
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  try {
    await pipeline(createReadStream(source, { start: 12, end: info.size - 17 }), decipher, createGunzip(), createWriteStream(target, { mode: 0o600, flags: "wx" }));
  } catch (error) {
    await rm(target, { force: true });
    throw error;
  }
}
