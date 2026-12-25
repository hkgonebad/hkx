// lib/r2.ts

/**
 * Cloudflare R2 Storage Client
 * S3-compatible object storage for media files
 */

import {
  S3Client,
  PutObjectCommand,
  ListObjectsV2Command,
  DeleteObjectCommand,
  HeadObjectCommand,
  GetObjectCommand,
} from "@aws-sdk/client-s3";

const local = process.env.LOCAL_MEDIA === "true";
const staging = process.env.APP_ENV === "staging";
const sharedProduction = isSharedProductionMedia();
const privateMedia = staging || local || sharedProduction;
const R2_ACCOUNT_ID = process.env.R2_ACCOUNT_ID;
const R2_ACCESS_KEY_ID = staging ? process.env.STAGING_MEDIA_USER : local ? process.env.LOCAL_MEDIA_USER : sharedProduction ? process.env.MEDIA_USER : process.env.R2_ACCESS_KEY_ID;
const R2_SECRET_ACCESS_KEY = staging ? process.env.STAGING_MEDIA_PASSWORD : local ? process.env.LOCAL_MEDIA_PASSWORD : sharedProduction ? process.env.MEDIA_PASSWORD : process.env.R2_SECRET_ACCESS_KEY;
const R2_BUCKET_NAME = privateMedia ? "portfolio" : process.env.R2_BUCKET_NAME || "media";
const R2_PUBLIC_URL = process.env.R2_PUBLIC_URL || process.env.NEXT_PUBLIC_MEDIA_URL || "";

export function isSharedProductionMedia() {
  return process.env.APP_ENV === "production" && process.env.NODE_ENV === "production" && Boolean(process.env.MEDIA_USER || process.env.MEDIA_PASSWORD);
}

function hasConflictingMediaConfig() {
  return Boolean(process.env.R2_ACCOUNT_ID || process.env.R2_ACCESS_KEY_ID || process.env.R2_SECRET_ACCESS_KEY || process.env.R2_BUCKET_NAME || process.env.R2_PUBLIC_URL ||
    process.env.LOCAL_MEDIA === "true" || process.env.LOCAL_MEDIA_USER || process.env.LOCAL_MEDIA_PASSWORD ||
    process.env.STAGING_MEDIA_USER || process.env.STAGING_MEDIA_PASSWORD);
}

export function canServePrivateMedia() {
  if (isSharedProductionMedia()) return !hasConflictingMediaConfig() && Boolean(process.env.MEDIA_USER && process.env.MEDIA_PASSWORD);
  if (process.env.APP_ENV !== "staging") {
    return process.env.NODE_ENV === "development" && process.env.LOCAL_MEDIA === "true";
  }
  return Boolean(process.env.NODE_ENV === "production" && process.env.LOCAL_MEDIA !== "true" &&
    process.env.STAGING_MEDIA_USER && process.env.STAGING_MEDIA_PASSWORD &&
    !process.env.R2_ACCOUNT_ID && !process.env.R2_ACCESS_KEY_ID && !process.env.R2_SECRET_ACCESS_KEY);
}

let r2Client: S3Client | null = null;

function getR2Client(): S3Client {
  if (!r2Client) {
    if (privateMedia && (!canServePrivateMedia() || ((local || staging) && R2_ACCOUNT_ID))) {
      throw new Error("Check the private media credentials and remove conflicting storage settings");
    }
    if ((!privateMedia && !R2_ACCOUNT_ID) || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY) {
      throw new Error("R2 credentials not configured in environment variables");
    }
    r2Client = new S3Client({
      region: privateMedia ? "us-east-1" : "auto",
      endpoint: local ? "http://127.0.0.1:18333" : privateMedia ? "http://media:8333" : `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      forcePathStyle: privateMedia,
      credentials: {
        accessKeyId: R2_ACCESS_KEY_ID,
        secretAccessKey: R2_SECRET_ACCESS_KEY,
      },
    });
  }
  return r2Client;
}

/**
 * Upload a file to R2 and return its public URL
 */
export async function uploadToR2(
  key: string,
  body: Buffer | Uint8Array | ReadableStream,
  contentType: string
): Promise<string> {
  const client = getR2Client();

  await client.send(
    new PutObjectCommand({
      Bucket: R2_BUCKET_NAME,
      Key: key,
      Body: body,
      ContentType: contentType,
    })
  );

  return getR2PublicUrl(key);
}

/**
 * Get the public URL for an R2 object
 */
export function getR2PublicUrl(key: string): string {
  if (privateMedia) return `/api/local-media/${key}`;
  return `${R2_PUBLIC_URL}/${key}`;
}

export interface R2Object {
  key: string;
  size: number;
  lastModified: Date;
  url: string;
}

/**
 * List objects in the R2 bucket with optional prefix
 */
export async function listR2Objects(
  prefix?: string,
  continuationToken?: string
): Promise<{ objects: R2Object[]; nextToken?: string }> {
  const client = getR2Client();

  const res = await client.send(
    new ListObjectsV2Command({
      Bucket: R2_BUCKET_NAME,
      Prefix: prefix || undefined,
      MaxKeys: 100,
      ContinuationToken: continuationToken || undefined,
    })
  );

  const objects: R2Object[] = (res.Contents || []).flatMap((obj) =>
    obj.Key ? [{
      key: obj.Key,
      size: obj.Size || 0,
      lastModified: obj.LastModified || new Date(),
      url: getR2PublicUrl(obj.Key),
    }] : []
  );

  return {
    objects,
    nextToken: res.IsTruncated ? res.NextContinuationToken : undefined,
  };
}

/**
 * Delete an object from the R2 bucket
 */
export async function deleteR2Object(key: string): Promise<void> {
  const client = getR2Client();

  await client.send(
    new DeleteObjectCommand({
      Bucket: R2_BUCKET_NAME,
      Key: key,
    })
  );
}

/** Check one known object without listing the bucket. */
export async function r2ObjectExists(key: string): Promise<boolean> {
  try {
    await getR2Client().send(new HeadObjectCommand({ Bucket: R2_BUCKET_NAME, Key: key }));
    return true;
  } catch (error) {
    if (error && typeof error === "object" && "name" in error && error.name === "NotFound") return false;
    throw error;
  }
}

export async function getR2ObjectInfo(key: string): Promise<Pick<R2Object, "key" | "size" | "lastModified" | "url"> | null> {
  try {
    const result = await getR2Client().send(new HeadObjectCommand({ Bucket: R2_BUCKET_NAME, Key: key }));
    return { key, size: result.ContentLength || 0, lastModified: result.LastModified || new Date(), url: getR2PublicUrl(key) };
  } catch (error) {
    if (error && typeof error === "object" && "name" in error && error.name === "NotFound") return null;
    throw error;
  }
}

export async function readR2Object(key: string) {
  const result = await getR2Client().send(new GetObjectCommand({ Bucket: R2_BUCKET_NAME, Key: key }));
  if (!result.Body) throw new Error("Storage object has no body");
  return { body: result.Body.transformToWebStream(), contentType: result.ContentType || "application/octet-stream" };
}
