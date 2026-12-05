import type { Metadata } from "next";
import PageHeader from "@/features/dashboard/components/page-header";
import LeaveRequestsBrowser from "@/features/leave/components/leave-requests-browser";
import TeacherLateRequestDialog from "@/features/leave/components/teacher-late-request-dialog";
import { getTeacherLateForm } from "@/features/leave/services/teacher-late-request";
import { getLeaveDailyReport } from "@/features/leave/services/leave-daily-report-service";
import { formatThaiDate } from "@/utils/thai-date";
import { bangkokToday, validReportDate } from "@/features/leave/daily-report";
import { requireRoles } from "@/lib/dal";

export const metadata: Metadata = { title: "คำขอลา / ขอมาสาย · chumkosoft" };
export const dynamic = "force-dynamic";

export default async function LeaveRequestsPage({ searchParams }: { searchParams: Promise<{ date?: string; view?: string; status?: string; submit?: string }> }): Promise<React.ReactNode> {
  const user = await requireRoles(["ADMIN", "TEACHER"]);
  const params = await searchParams;
  const date = typeof params.date === "string" && validReportDate(params.date) ? params.date : bangkokToday();
  const notificationsSince = new Date().toISOString();
  const [report, lateForm] = await Promise.all([getLeaveDailyReport(user, date, params.view === "all"), getTeacherLateForm(user)]);
  const initialFilter = params.status === "pending" || (!params.view && params.status !== "all") ? "PENDING" : "ALL";
  return <>
    <PageHeader layout="inline" pose="working" title="คำขอลา / ขอมาสาย" subtitle="ตรวจคำขอจากผู้ปกครองและยื่นขอมาสายแทนนักเรียน"
      details={[
        { label: "ช่วงที่แสดง", value: report.allDates ? "ทุกวัน" : formatThaiDate(new Date(`${date}T00:00:00Z`)) },
        { label: "รอพิจารณา", value: `${report.items.filter((item) => item.status === "PENDING").length.toLocaleString("th-TH")} รายการ` },
      ]}
      actions={lateForm?.students.length ? <TeacherLateRequestDialog date={date} initiallyOpen={params.submit === "late"} {...lateForm} /> : undefined} />
    <LeaveRequestsBrowser key={`${date}-${report.allDates}-${initialFilter}`} report={report} initialFilter={initialFilter}
      isAdmin={user.role === "ADMIN"} notificationsSince={notificationsSince} />
  </>;
}
