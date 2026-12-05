import { z } from "zod";
import { getDailyClassRoster, getDailyRollCallOverview, saveDailyRollCall } from "@/features/attendance/services/daily-roll-call-service";
import { DAILY_ROLL_CALL_STATUSES } from "@/features/attendance/types";
import { bangkokToday } from "@/features/leave/daily-report";
import { getAttendanceLiffConfig } from "@/features/line/services/attendance-liff-config";
import { linkedTeacher } from "@/features/line/services/linked-teacher";

const id = z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/u);
const status = z.enum(DAILY_ROLL_CALL_STATUSES);
const payload = z.discriminatedUnion("action", [
  z.object({ action: z.literal("rooms") }),
  z.object({ action: z.literal("roster"), classroomId: id }),
  z.object({
    action: z.literal("save"),
    classroomId: id,
    date: z.string(),
    entries: z.array(z.object({ studentId: id, status, expectedStatus: status.nullable() })).min(1).max(300),
  }),
]);
const identity = z.object({ iss: z.literal("https://access.line.me"), aud: z.string(),
  sub: z.string().regex(/^U[0-9a-f]{32}$/u), exp: z.number() });

function json(value: object, status = 200) {
  return Response.json(value, { status, headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const config = getAttendanceLiffConfig();
  if (!config) return json({ message: "ยังไม่ได้เปิดใช้งานหน้าเช็กชื่อใน LINE" }, 503);
  const authorization = request.headers.get("Authorization") ?? "";
  const token = authorization.length < 4096 && /^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/u.exec(authorization)?.[1];
  if (!token) return json({ message: "กรุณาเปิดหน้าเช็กชื่อจากเมนูครูใน LINE" }, 401);
  const parsed = payload.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ message: "ข้อมูลเช็กชื่อไม่ถูกต้อง" }, 400);

  try {
    const verification = await fetch("https://api.line.me/oauth2/v2.1/verify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ id_token: token, client_id: config.channelId }),
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    if (!verification.ok && verification.status !== 400 && verification.status !== 401) {
      return json({ message: "ระบบยืนยันตัวตน LINE ยังไม่พร้อม กรุณาลองอีกครั้ง" }, 503);
    }
    const verified = identity.safeParse(verification.ok ? await verification.json() : null);
    if (!verified.success || verified.data.aud !== config.channelId || verified.data.exp <= Date.now() / 1000) {
      return json({ message: "กรุณาปิดแล้วเปิดหน้าเช็กชื่อจาก LINE อีกครั้ง" }, 401);
    }
    const teacher = await linkedTeacher(verified.data.sub);
    if (!teacher) return json({ message: "กรุณาผูก LINE กับบัญชีครูก่อนเข้าใช้งาน" }, 403);

    const today = bangkokToday();
    const input = parsed.data;
    if (input.action === "rooms") {
      const rooms = await getDailyRollCallOverview(today, teacher.staffId);
      return json({ rooms: (rooms ?? []).map(({ classroomId, classroomCode, total }) => ({ classroomId, classroomCode, total })) });
    }
    if (input.action === "roster") {
      const roster = await getDailyClassRoster(today, input.classroomId, teacher.staffId);
      return roster ? json({ roster }) : json({ message: "ห้องนี้ไม่อยู่ในความรับผิดชอบของคุณ" }, 404);
    }
    if (input.date !== today) return json({ message: "เปลี่ยนวันแล้ว กรุณาโหลดรายชื่อใหม่" }, 409);
    const expected = new Map(input.entries.map(({ studentId, expectedStatus }) => [studentId, expectedStatus]));
    if (expected.size !== input.entries.length) return json({ message: "พบรายการนักเรียนซ้ำ" }, 400);
    const entries = input.entries.map(({ studentId, status }) => ({ studentId, status }));
    const result = await saveDailyRollCall(teacher.id, today, input.classroomId, entries, teacher.staffId, undefined, expected);
    return json(result, result.ok ? 200 : 409);
  } catch {
    return json({ message: "ติดต่อระบบเช็กชื่อไม่ได้ กรุณาลองอีกครั้ง" }, 503);
  }
}
