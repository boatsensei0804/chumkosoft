import prisma from "@/lib/prisma";
import { ANNOUNCEMENT_IMAGE_ID } from "@/features/line/announcement-image";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** LINE's image fetcher cannot sign in. An unguessable UUID exposes only the
 * sanitized image of an existing, non-deleted announcement, never bucket paths. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await params;
  if (!ANNOUNCEMENT_IMAGE_ID.test(id)) return new Response(null, { status: 404 });
  const preview = new URL(request.url).searchParams.get("size") === "preview";
  try {
    const where = { imageId: id, isDeleted: false };
    const row = preview
      ? await prisma.lineAnnouncement.findFirst({ where, select: { imagePreview: true } })
      : await prisma.lineAnnouncement.findFirst({ where, select: { imageOriginal: true } });
    if (!row) return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
    const bytes = "imagePreview" in row ? row.imagePreview : row.imageOriginal;
    if (!bytes?.length || bytes.length > (preview ? 1024 * 1024 : 10 * 1024 * 1024)) throw new Error("Invalid image");
    return new Response(new Uint8Array(bytes), { headers: {
      "Content-Type": "image/jpeg", "Content-Length": String(bytes.length),
      "Cache-Control": "private, max-age=60", "X-Content-Type-Options": "nosniff",
      "Content-Disposition": 'inline; filename="announcement.jpg"',
    } });
  } catch {
    return new Response(null, { status: 503, headers: { "Cache-Control": "no-store", "Retry-After": "30" } });
  }
}
