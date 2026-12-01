import { z } from "zod";
import { requireRoles } from "@/lib/dal";
import prisma from "@/lib/prisma";
import { getDisplayViewer } from "@/features/faces/services/live-scan-service";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  let scope;
  if (new URL(request.url).searchParams.get("preview") === "manage") {
    const user = await requireRoles(["ADMIN", "KIOSK"]);
    scope = user.role === "ADMIN" ? {} : { kioskUserId: user.id };
  } else {
    const viewer = await getDisplayViewer();
    if (!viewer) return new Response(null, { status: 403 });
    scope = { kioskUserId: viewer.id, id: viewer.displayDeviceId };
  }
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) return new Response(null, { status: 404 });
  const slide = await prisma.scannerSlide.findFirst({
    where: { id: id.data, device: { ...scope, removedAt: null } },
    select: { image: true },
  });
  if (!slide) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(slide.image), { headers: { "Content-Type": "image/webp", "Cache-Control": "private, max-age=3600" } });
}
