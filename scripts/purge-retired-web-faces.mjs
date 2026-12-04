import { createHash } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { Client } from "minio";

const prefix = "faces/";
const facePhotoKey = /^faces\/[\w-]+\/(?:scanner-)?[a-f0-9-]{36}\.jpg$/i;
const prisma = new PrismaClient();
const storage = new Client({
  endPoint: (process.env.MINIO_ENDPOINT ?? "").replace(/^https?:\/\//, ""),
  port: Number(process.env.MINIO_PORT ?? 9000),
  useSSL: process.env.MINIO_USE_SSL === "true",
  region: process.env.MINIO_REGION ?? "us-east-1",
  accessKey: process.env.MINIO_ROOT_USER,
  secretKey: process.env.MINIO_ROOT_PASSWORD,
});
const bucket = process.env.MINIO_BUCKET;

async function snapshot() {
  const versioning = await storage.getBucketVersioning(bucket);
  if (versioning.Status) throw new Error("Bucket has object versioning. This job only handles non-versioned storage.");

  const rows = await prisma.faceTemplate.findMany({
    select: { id: true, imageKey: true }, orderBy: { id: "asc" },
  });
  const objects = [];
  for await (const entry of storage.listObjectsV2(bucket, prefix, true)) {
    if (entry.name) objects.push({ key: entry.name, bytes: entry.size, etag: entry.etag });
  }
  objects.sort((left, right) => left.key.localeCompare(right.key));
  if (rows.some(row => !facePhotoKey.test(row.imageKey)) || objects.some(object => !facePhotoKey.test(object.key))) {
    throw new Error("Unexpected keys in the face collection. No data was removed.");
  }
  const token = createHash("sha256").update(JSON.stringify([rows, objects])).digest("hex");
  return { rows, objects, token, bytes: objects.reduce((sum, object) => sum + object.bytes, 0) };
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length && (args.length !== 2 || args[0] !== "--apply" || !/^[a-f0-9]{64}$/.test(args[1]))) {
    throw new Error("Run without arguments for a preview, or provide --apply and its token.");
  }
  const current = await snapshot();
  console.log(JSON.stringify({ records: current.rows.length, files: current.objects.length, bytes: current.bytes, token: current.token }));
  if (!args.length) return;
  if (args[1] !== current.token) throw new Error("The inventory changed. Run a new preview before applying.");

  const [guard] = await prisma.$queryRaw`
    SELECT EXISTS (SELECT 1 FROM pg_trigger
      WHERE tgrelid = '"FaceTemplate"'::regclass AND tgname = 'face_template_enrollment_disabled'
        AND tgenabled IN ('O', 'A')) AS enabled
  `;
  if (!guard?.enabled) throw new Error("Apply the legacy enrollment guard migration before deletion.");

  for (let offset = 0; offset < current.objects.length; offset += 500) {
    const keys = current.objects.slice(offset, offset + 500).map(object => object.key);
    const results = await storage.removeObjects(bucket, keys);
    if (results.some(result => result?.Error)) throw new Error("Some photos could not be removed. Run a new preview to retry.");
  }
  const remaining = await snapshot();
  if (remaining.objects.length) throw new Error("Photos are still present. Run a new preview to retry.");
  if (JSON.stringify(remaining.rows) !== JSON.stringify(current.rows)) throw new Error("Face records changed. Run a new preview to retry.");

  const result = await prisma.$transaction(async tx => {
    const removed = await tx.faceTemplate.deleteMany({});
    if (removed.count !== current.rows.length) throw new Error("Face records changed. The database deletion was reverted.");
    await tx.auditLog.create({ data: {
      action: "face.retired.purge",
      targetType: "face-template",
      detail: JSON.stringify({ records: removed.count, photos: current.objects.length, bytes: current.bytes }),
    } });
    return removed.count;
  }, { isolationLevel: "Serializable", timeout: 60_000 });
  console.log(JSON.stringify({ deletedRecords: result, deletedFiles: current.objects.length, bytes: current.bytes }));
}

void main().catch(error => {
  // Do not emit storage paths or database error details to the operator.
  console.error(error?.code ?? (error?.constructor === Error ? error.message : "Unexpected storage or database error"));
  process.exitCode = 1;
}).finally(() => prisma.$disconnect());
