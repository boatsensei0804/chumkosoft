import { timingSafeEqual } from "node:crypto";
import { runAbsenceRound } from "@/features/behavior/services/absence-service";

export async function POST(request: Request): Promise<Response> {
  // Uses the credential already provisioned for the school's minute worker.
  const secret = process.env.ADVISOR_LINE_DIGEST_SECRET;
  const supplied = request.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  if (!secret || !supplied || Buffer.byteLength(secret) !== Buffer.byteLength(supplied) ||
      !timingSafeEqual(Buffer.from(secret), Buffer.from(supplied))) {
    return new Response("Unauthorized", { status: 401 });
  }
  try {
    return Response.json(await runAbsenceRound());
  } catch (error) {
    console.error("[Behavior absence] Could not process the attendance round", error);
    return new Response("Attendance round unavailable", { status: 503 });
  }
}
