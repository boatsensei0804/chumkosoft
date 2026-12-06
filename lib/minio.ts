import "server-only";

import { Client } from "minio";

/**
 * Optional S3 access for reading or purging retired web face photos.
 */

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} environment variable is not set`);
  }
  return value;
}

let client: Client | null = null;
let presignClient: Client | null = null;

// Explicit region so the SDK never does a bucket-region discovery request. That
// lookup would otherwise hit the PRESIGN endpoint (localhost in Docker), which the
// app container can't reach — and it also keeps presigning fully offline.
const MINIO_REGION = process.env.MINIO_REGION ?? "us-east-1";

function getClient(): Client {
  if (!client) {
    client = new Client({
      endPoint: required("MINIO_ENDPOINT").replace(/^https?:\/\//, ""),
      port: Number(process.env.MINIO_PORT ?? 9000),
      useSSL: process.env.MINIO_USE_SSL === "true",
      region: MINIO_REGION,
      accessKey: required("MINIO_ROOT_USER"),
      secretKey: required("MINIO_ROOT_PASSWORD"),
    });
  }
  return client;
}

/**
 * A second client pointed at the PUBLIC endpoint, used only to sign browser URLs.
 * In Docker the app reaches MinIO at `minio:9000` (internal), but the browser can
 * only reach it at `localhost:9000` — a presigned URL must be signed for the host
 * the browser will hit, so its signature validates. Presigning is offline crypto,
 * so this client never actually connects. Falls back to the internal endpoint when
 * MINIO_PUBLIC_ENDPOINT is unset (local dev, where they are the same host).
 */
function getPresignClient(): Client {
  if (!presignClient) {
    const publicEndpoint = process.env.MINIO_PUBLIC_ENDPOINT ?? required("MINIO_ENDPOINT");
    presignClient = new Client({
      endPoint: publicEndpoint.replace(/^https?:\/\//, ""),
      port: Number(process.env.MINIO_PUBLIC_PORT ?? process.env.MINIO_PORT ?? 9000),
      useSSL: (process.env.MINIO_PUBLIC_USE_SSL ?? process.env.MINIO_USE_SSL) === "true",
      region: MINIO_REGION,
      accessKey: required("MINIO_ROOT_USER"),
      secretKey: required("MINIO_ROOT_PASSWORD"),
    });
  }
  return presignClient;
}

function getBucket(): string {
  return required("MINIO_BUCKET");
}

/** Short-lived signed URL for displaying a private object in the browser. */
export async function presignedGetUrl(key: string, expirySeconds = 3600): Promise<string> {
  return getPresignClient().presignedGetObject(getBucket(), key, expirySeconds);
}

/** Removes an object and lets callers handle storage failures. */
export async function removeObjectStrict(key: string): Promise<void> {
  await getClient().removeObject(getBucket(), key);
}

/** Removes an object. Best-effort: a storage hiccup must not fail the caller. */
export async function removeObject(key: string): Promise<void> {
  try {
    await removeObjectStrict(key);
  } catch (error) {
    console.error("[minio] failed to remove object", key, error);
  }
}
