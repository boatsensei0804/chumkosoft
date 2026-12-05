import { getNewLeaveRequestCounts } from "@/features/leave/services/leave-daily-report-service";
import { requireRoles } from "@/lib/dal";

const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: Request): Promise<Response> {
  const user = await requireRoles(["ADMIN", "TEACHER"]);
  const cursor = new URL(request.url).searchParams.get("since") ?? "";
  const since = new Date(cursor);
  const checkedAt = new Date();
  if (!Number.isFinite(since.getTime()) || since.toISOString() !== cursor || since > checkedAt) {
    return Response.json({ error: "Invalid cursor" }, { status: 400, headers });
  }
  const counts = await getNewLeaveRequestCounts(user, since, checkedAt);
  return Response.json({ counts, checkedAt: checkedAt.toISOString() }, { headers });
}
