ALTER TABLE "LineAnnouncement"
  ADD COLUMN "imageOriginal" BYTEA,
  ADD COLUMN "imagePreview" BYTEA;

-- Allow existing announcements to be backfilled while rejecting new image
-- announcements without stored bytes, including writes from the previous app.
ALTER TABLE "LineAnnouncement" ADD CONSTRAINT "LineAnnouncement_image_bytes_required"
  CHECK ("isDeleted" OR "imageId" IS NULL OR
    (octet_length("imageOriginal") BETWEEN 1 AND 10485760 AND
     octet_length("imagePreview") BETWEEN 1 AND 1048576 AND
     "imageOriginal" IS NOT NULL AND "imagePreview" IS NOT NULL)) NOT VALID;
