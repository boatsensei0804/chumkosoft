import { requireRoles } from "@/lib/dal";
import { STAFF_ROLES } from "@/features/auth/roles";
import { getSchoolEntrySummary } from "@/features/attendance/services/school-entry-service";
import { createSchoolEntrySummaryPdf } from "@/features/attendance/services/school-entry-summary-pdf";
import type { SchoolEntryGroupBy } from "@/features/attendance/services/school-entry-summary";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const groups: SchoolEntryGroupBy[] = ["day", "week", "month", "term", "year"];

function validDate(value: string | null): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export async function GET(request: Request): Promise<Response> {
  const user = await requireRoles(STAFF_ROLES);
  const params = new URL(request.url).searchParams;
  const from = params.get("from");
  const to = params.get("to");
  const groupBy = params.get("groupBy");
  const rawWeekdays = params.getAll("weekdays");
  const weekdays = rawWeekdays.length ? rawWeekdays.map(Number) : [1, 2, 3, 4, 5];
  if (!validDate(from) || !validDate(to) || from > to || !groups.includes(groupBy as SchoolEntryGroupBy)) {
    return new Response("กรุณาระบุช่วงวันที่และรูปแบบสรุปให้ถูกต้อง", { status: 400 });
  }
  if (groupBy === "week" && (!weekdays.length || weekdays.some((day) => !Number.isInteger(day) || day < 0 || day > 6))) {
    return new Response("กรุณาเลือกวันในสัปดาห์อย่างน้อยหนึ่งวัน", { status: 400 });
  }
  const isAdmin = user.role === "ADMIN";
  const report = await getSchoolEntrySummary(from, to, groupBy as SchoolEntryGroupBy, isAdmin ? null : user.staffId ?? "__no_staff__", weekdays);
  if (!report) return new Response("ไม่สามารถสร้างรายงานจากช่วงวันที่นี้ได้", { status: 400 });
  const generatedAt = new Date();
  const data = new Uint8Array(await createSchoolEntrySummaryPdf({ report, from, to, groupBy: groupBy as SchoolEntryGroupBy,
    generatedAt, scope: isAdmin ? "ทั้งโรงเรียน" : "ห้องที่ครูดูแล", weekdays }));
  return new Response(data, { headers: {
    "Content-Type": "application/pdf",
    "Content-Disposition": `attachment; filename="chumkosoft-attendance-summary-${from}-${to}.pdf"`,
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
  } });
}
