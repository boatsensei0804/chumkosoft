import { z } from "zod";
import { getDisplayViewer, getLiveReportRooms } from "@/features/faces/services/live-scan-service";

const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: Request): Promise<Response> {
  const viewer = await getDisplayViewer();
  if (!viewer) return Response.json({ ok: false }, { status: 403, headers });

  const device = z.uuid().safeParse(new URL(request.url).searchParams.get("device"));
  if (!device.success) return Response.json({ ok: false }, { status: 400, headers });

  const rooms = await getLiveReportRooms(viewer, device.data);
  return rooms ? Response.json(rooms, { headers }) : new Response(null, { status: 204, headers });
}
