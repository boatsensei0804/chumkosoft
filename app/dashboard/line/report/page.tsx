import type { Metadata } from "next";
import { notFound } from "next/navigation";
import PageHeader from "@/features/dashboard/components/page-header";
import LineLinkReportView from "@/features/line/components/line-link-report-view";
import { getLineLinkReport, InvalidReportClassroom } from "@/features/line/services/line-link-report-service";
import { requireRoles } from "@/lib/dal";
import { STAFF_ROLES } from "@/features/auth/roles";
export const metadata: Metadata = { title: "สรุปการผูกบัญชี LINE · chumkosoft" };
export const dynamic = "force-dynamic";
export default async function LineLinkReportPage({ searchParams }: { searchParams: Promise<{ classroom?: string }> }): Promise<React.ReactNode> {
  const user = await requireRoles(STAFF_ROLES);
  const advisorScope = user.role === "ADMIN" ? undefined : user.staffId ?? "__no_staff__";
  const { classroom } = await searchParams;
  const report = await getLineLinkReport(classroom ?? "all", advisorScope).catch(error => { if (error instanceof InvalidReportClassroom) notFound(); throw error; });
  const selectedRoom = report.rooms.find((room) => room.id === report.selectedId);
  return <>
    <PageHeader layout="inline" scene="communication" title="สรุปการผูกบัญชี LINE" subtitle="ตรวจบัญชีที่ผูกแล้วและดาวน์โหลดรายงานรายห้อง"
      details={[{ label: "ภาคเรียน", value: report.term }, { label: "ขอบเขตรายงาน", value: selectedRoom ? `ห้อง ${selectedRoom.code}` : "ทุกห้องที่มีสิทธิ์เข้าถึง" }]} />
    <LineLinkReportView key={report.selectedId} report={report} />
  </>;
}
