import { requireRoles } from "@/lib/dal";
import { STAFF_ROLES } from "@/features/auth/roles";
import { getSchoolEntryStudentExportRows } from "@/features/attendance/services/school-entry-student-export";
import { createSchoolEntryStudentExportPdf } from "@/features/attendance/services/school-entry-student-export-pdf";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function validDate(value: string | null): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function csvCell(value: string | number): string {
  const text = String(value);
  return `"${text.replaceAll('"', '""')}"`;
}

export async function GET(request: Request): Promise<Response> {
  const user = await requireRoles(STAFF_ROLES);
  const params = new URL(request.url).searchParams;
  const from = params.get("from");
  const to = params.get("to");
  const classroomId = params.get("classroom") || undefined;
  const groupBy = params.get("groupBy");
  const format = params.get("format") ?? "csv";
  const weekdays = params.getAll("weekdays").map(Number);
  if (!validDate(from) || !validDate(to) || from > to || (groupBy && !["day", "week", "month", "term", "year"].includes(groupBy)) || !["csv", "pdf"].includes(format)) {
    return new Response("กรุณาระบุช่วงวันที่ให้ถูกต้อง", { status: 400 });
  }
  if (groupBy === "week" && (!weekdays.length || weekdays.some((day) => !Number.isInteger(day) || day < 0 || day > 6))) {
    return new Response("กรุณาเลือกวันในสัปดาห์อย่างน้อยหนึ่งวัน", { status: 400 });
  }
  const rows = await getSchoolEntryStudentExportRows(from, to, user.role === "ADMIN" ? null : user.staffId ?? "__no_staff__", classroomId, groupBy === "week" ? weekdays : undefined);
  if (!rows) return new Response("ไม่พบห้องเรียนในขอบเขตสิทธิ์ของคุณ", { status: 403 });
  if (format === "pdf") {
    const classroomLabel = classroomId ? `ห้อง ${rows[0]?.classroomCode ?? "ที่เลือก"}` : "ทุกห้อง";
    const data = new Uint8Array(await createSchoolEntryStudentExportPdf({ rows, from, to, classroomLabel, generatedAt: new Date() }));
    return new Response(data, { headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="chumkosoft-attendance-details-${classroomId ? "classroom" : "all-classrooms"}-${from}-${to}.pdf"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    } });
  }
  const header = ["ห้องเรียน", "รหัสนักเรียน", "ชื่อ-นามสกุล", "สแกนเข้า (ครั้ง)", "สแกนออก (ครั้ง)", "ไม่สแกนเลย", "ขาด (วัน)", "ลาป่วย (วัน)", "ลากิจ (วัน)", "มาสายจากเช็กชื่อ (วัน)", "สแกนมาสาย (ครั้ง)"];
  const lines = [header, ...rows.map((row) => [row.classroomCode, row.studentCode, row.studentName, row.checkIns, row.checkOuts, row.neverScanned ? "ใช่" : "ไม่ใช่", row.absences, row.sickLeaves, row.personalLeaves, row.rollCallLates, row.scanLates])];
  const csv = `\uFEFF${lines.map((line) => line.map(csvCell).join(",")).join("\r\n")}`;
  const roomSuffix = classroomId ? "classroom" : "all-classrooms";
  return new Response(csv, { headers: {
    "Content-Type": "text/csv; charset=utf-8",
    "Content-Disposition": `attachment; filename="chumkosoft-attendance-details-${roomSuffix}-${from}-${to}.csv"`,
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
  } });
}
