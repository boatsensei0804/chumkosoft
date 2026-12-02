import { timingSafeEqual } from "node:crypto";
import { drainScannerAdmsQueue } from "@/features/faces/services/zkteco-adms";

export async function POST(request: Request): Promise<Response> {
  const secret = process.env.ADVISOR_LINE_DIGEST_SECRET;
  const supplied = request.headers.get("authorization")?.replace(/^Bearer /u, "") ?? "";
  if (!secret || !supplied || Buffer.byteLength(secret) !== Buffer.byteLength(supplied) ||
      !timingSafeEqual(Buffer.from(secret), Buffer.from(supplied))) {
    return new Response("Unauthorized", { status: 401 });
  }

  try {
    return Response.json(await drainScannerAdmsQueue(1));
  } catch {
    console.error("[ZKTeco ADMS] Queue worker could not claim batches");
    return new Response("Scanner queue unavailable", { status: 503 });
  }
}
