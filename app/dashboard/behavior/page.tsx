import type { Metadata } from "next";
import PageHeader from "@/features/dashboard/components/page-header";
import BehaviorBrowser from "@/features/behavior/components/behavior-browser";
import { getBehaviorOverview } from "@/features/behavior/services/behavior-service";
import { requireRoles } from "@/lib/dal";
import { getAbsenceSettings } from "@/features/behavior/services/absence-service";
import { behaviorWindows } from "@/features/behavior/behavior-trend";

export const metadata: Metadata = { title: "คะแนนความประพฤติ · chumkosoft" };
export const dynamic = "force-dynamic";

export default async function BehaviorPage({ searchParams }: { searchParams: Promise<{ student?: string; window?: string }> }): Promise<React.ReactNode> {
  const user = await requireRoles(["ADMIN", "TEACHER"]);
  const params = await searchParams;
  const window = behaviorWindows.find((days) => String(days) === params.window) ?? 30;
  const data = await getBehaviorOverview(params.student, user, window);
  const absence = await getAbsenceSettings(data.term?.id);
  return <>
    <PageHeader layout="inline" pose="conduct" title="คะแนนความประพฤติ" subtitle="ดูคะแนนรวม การเปลี่ยนแปลงคะแนน และประวัติรายคน"
      details={[{ label: "ภาคเรียน", value: data.term?.name ?? "ยังไม่มีภาคเรียนปัจจุบัน" }, { label: "ช่วงแนวโน้ม", value: `${window} วัน` }]} />
    <BehaviorBrowser data={data} absence={absence} canManageRule={user.role === "ADMIN"} />
  </>;
}
