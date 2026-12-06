import { createReadStream } from "node:fs";
import { resolve } from "node:path";
import { PrismaClient } from "@prisma/client";
import { Client } from "minio";

const prisma = new PrismaClient();
const pending = {
  isDeleted: false,
  imageId: { not: null },
  OR: [{ imageOriginal: null }, { imagePreview: null }],
};

function legacyReader() {
  const directory = process.env.LEGACY_ANNOUNCEMENT_IMAGE_DIR;
  if (directory) return (key) => createReadStream(resolve(directory, key));

  const { MINIO_BUCKET, MINIO_ROOT_USER, MINIO_ROOT_PASSWORD } = process.env;
  if (!MINIO_BUCKET || !MINIO_ROOT_USER || !MINIO_ROOT_PASSWORD) {
    throw new Error("Legacy announcement images require the old storage credentials or an exported image directory.");
  }
  const client = new Client({
    endPoint: (process.env.MINIO_ENDPOINT || "minio").replace(/^https?:\/\//, ""),
    port: Number(process.env.MINIO_PORT ?? 9000),
    useSSL: process.env.MINIO_USE_SSL === "true",
    region: process.env.MINIO_REGION ?? "us-east-1",
    accessKey: MINIO_ROOT_USER,
    secretKey: MINIO_ROOT_PASSWORD,
  });
  return (key) => client.getObject(MINIO_BUCKET, key);
}

async function readJpeg(read, key, limit) {
  const stream = await read(key);
  const chunks = [];
  let length = 0;
  for await (const chunk of stream) {
    length += chunk.length;
    if (length > limit) throw new Error("Legacy announcement image exceeds its size limit.");
    chunks.push(chunk);
  }
  const bytes = Buffer.concat(chunks, length);
  if (length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[length - 2] !== 0xff || bytes[length - 1] !== 0xd9) {
    throw new Error("Legacy announcement image is not a complete JPEG.");
  }
  return new Uint8Array(bytes);
}

async function main() {
  let read;
  let migrated = 0;
  for (;;) {
    const item = await prisma.lineAnnouncement.findFirst({
      where: pending,
      orderBy: { id: "asc" },
      select: { id: true, imageId: true, imageKey: true, imagePreviewKey: true },
    });
    if (!item) break;

    const prefix = `announcements/${item.imageId}/`;
    if (!/^[a-f0-9-]{36}$/i.test(item.imageId ?? "") || item.imageKey !== `${prefix}original.jpg` || item.imagePreviewKey !== `${prefix}preview.jpg`) {
      throw new Error("Legacy announcement has invalid or missing image references.");
    }
    read ??= legacyReader();
    const imageOriginal = await readJpeg(read, item.imageKey, 10 * 1024 * 1024);
    const imagePreview = await readJpeg(read, item.imagePreviewKey, 1024 * 1024);
    const result = await prisma.lineAnnouncement.updateMany({
      where: { id: item.id, ...pending },
      data: { imageOriginal, imagePreview },
    });
    migrated += result.count;
  }
  console.log(`Legacy LINE announcement images migrated: ${migrated}.`);
}

try {
  await main();
} catch (error) {
  console.error("Announcement image migration failed. Check the legacy storage connection and image export before deploying.",
    error?.code ?? (error?.constructor === Error ? error.message : ""));
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
