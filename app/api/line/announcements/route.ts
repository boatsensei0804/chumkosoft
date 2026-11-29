import { z } from "zod";
import { getCurrentUser } from "@/lib/dal";
import { announcementAudienceSchema } from "@/features/line/announcement-audience";
import { MAX_ANNOUNCEMENT_IMAGE_BYTES } from "@/features/line/announcement-image";
import { createAndSendLineAnnouncement } from "@/features/line/services/line-announcements";

const MAX_BODY_BYTES = MAX_ANNOUNCEMENT_IMAGE_BYTES + 1024 * 1024;
const announcementInput = z.object({
  requestKey: z.uuid(),
  title: z.string().trim().max(120),
  body: z.string().trim().max(3000),
  expectedRecipients: z.number().int().positive(),
  audience: announcementAudienceSchema,
  expectedRecipientFingerprint: z.string().regex(/^[a-f0-9]{64}$/u),
});

function canSubmitFrom(request: Request): boolean {
  const originHeader = request.headers.get("origin");
  const fetchSite = request.headers.get("sec-fetch-site");
  if (!originHeader || (fetchSite && fetchSite !== "same-origin")) return false;
  try {
    const origin = new URL(originHeader);
    const requestUrl = new URL(request.url);
    const configured = process.env.APP_ALLOWED_ORIGINS?.split(",").map((host) => host.trim()) ?? [];
    return origin.origin === requestUrl.origin ||
      (origin.protocol === requestUrl.protocol && origin.host === request.headers.get("host")) ||
      (origin.protocol === "https:" && (origin.host === "chumkosoft.com" || configured.includes(origin.host)));
  } catch {
    return false;
  }
}

const errorResponse = (message: string, status: number) => Response.json({ ok: false, message }, { status });

export async function POST(request: Request): Promise<Response> {
  if (!canSubmitFrom(request)) return errorResponse("กรุณาส่งประกาศจากหน้าเว็บ Chumkosoft โดยตรง", 403);
  const user = await getCurrentUser();
  if (user.role !== "ADMIN") return errorResponse("บัญชีนี้ไม่มีสิทธิ์ส่งประกาศ", 403);

  const contentType = request.headers.get("content-type");
  if (!contentType?.toLowerCase().startsWith("multipart/form-data;") || !request.body) {
    return errorResponse("รูปแบบข้อมูลประกาศไม่ถูกต้อง", 400);
  }
  let exceeded = Number(request.headers.get("content-length")) > MAX_BODY_BYTES;
  const tooLarge = () => errorResponse("ข้อมูลประกาศใหญ่เกินที่ระบบรองรับ กรุณาแนบรูปขนาดไม่เกิน 3 MB", 413);
  if (exceeded) return tooLarge();

  let received = 0;
  const body = request.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      received += chunk.byteLength;
      if (received > MAX_BODY_BYTES) {
        exceeded = true;
        controller.error(new RangeError("Announcement upload exceeds body limit"));
      } else {
        controller.enqueue(chunk);
      }
    },
  }));
  let form: FormData;
  try {
    form = await new Response(body, { headers: { "content-type": contentType } }).formData();
  } catch {
    return exceeded ? tooLarge() : errorResponse("อ่านข้อมูลประกาศไม่สำเร็จ กรุณาลองใหม่", 400);
  }

  const data = form.get("announcement");
  const image = form.get("image");
  if (typeof data !== "string" || (image !== null && !(image instanceof File))) {
    return errorResponse("ข้อมูลประกาศหรือรูปแนบไม่ถูกต้อง", 400);
  }
  let payload: unknown;
  try {
    payload = JSON.parse(data);
  } catch {
    return errorResponse("รูปแบบข้อมูลประกาศไม่ถูกต้อง", 400);
  }
  const parsed = announcementInput.safeParse(payload);
  if (!parsed.success) return errorResponse("กรุณาตรวจหัวข้อ ข้อความ และผู้รับก่อนส่งอีกครั้ง", 422);
  if (!parsed.data.body && !image) return errorResponse("กรุณาแนบรูปหรือกรอกรายละเอียดประกาศ", 422);
  if (parsed.data.body && !parsed.data.title) return errorResponse("กรุณากรอกหัวข้อประกาศ", 422);

  try {
    const result = await createAndSendLineAnnouncement({ ...parsed.data, kind: "NEWS" }, user.id, image ?? undefined);
    return Response.json(result, { status: result.ok || result.id ? 200 : 422 });
  } catch (error) {
    console.error("[LINE announcement] Submit failed", error instanceof Error ? error.name : "UnknownError");
    return errorResponse("เซิร์ฟเวอร์ยังยืนยันผลการส่งไม่ได้ กรุณาตรวจรายการส่งล่าสุดก่อนลองใหม่", 500);
  }
}
