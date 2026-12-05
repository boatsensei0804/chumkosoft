import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { lineWorkspaceHref } from "@/features/line/workspace-links";
import { ArrowRight, Bell, CalendarDays, ShieldCheck } from "lucide-react";
import PageHeader from "@/features/dashboard/components/page-header";
import SectionCard from "@/features/dashboard/components/section-card";
import EditorDialog from "@/features/dashboard/components/editor-dialog";
import AdminRecordsWorkspace, { type AdminRecordsFilters } from "@/features/settings/components/admin-records-workspace";
import AcademicSettings from "@/features/settings/components/academic-settings";
import PeriodSettings from "@/features/settings/components/period-settings";
import { getAcademicSettings, getPeriodSettings } from "@/features/settings/services/settings-service";
import { requireRoles } from "@/lib/dal";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "ตั้งค่าระบบ · chumkosoft" };
export const dynamic = "force-dynamic";

const sections = [
  { id: "academic", label: "ปีการศึกษาและคาบเรียน", icon: CalendarDays },
  { id: "notifications", label: "การแจ้งเตือน LINE", icon: Bell },
  { id: "administration", label: "บัญชีแอดมินและถังขยะ", icon: ShieldCheck },
] as const;

export default async function SettingsPage({ searchParams }: { searchParams: Promise<AdminRecordsFilters & { section?: string }> }) {
  const actor = await requireRoles(["ADMIN"]);
  const params = await searchParams;
  const { section } = params;
  if (section === "notifications") redirect(lineWorkspaceHref("notifications"));
  const selected = sections.find(({ id }) => id === section)?.id ?? "academic";

  return (
    <>
      <PageHeader layout="inline" pose="settings" title="ตั้งค่าระบบ" subtitle="จัดการภาคเรียน คาบเรียน และสิทธิ์ผู้ดูแล"
        details={[{ label: "หมวดที่เปิด", value: sections.find(({ id }) => id === selected)?.label ?? sections[0].label }]} />
      <div className="grid items-start gap-5 lg:grid-cols-[14rem_minmax(0,1fr)]">
        <nav aria-label="หมวดตั้งค่าระบบ" className="grid gap-1 rounded-xl border border-line bg-card p-2">
        {sections.map(({ id, label, icon: Icon }) => (
          <Link key={id} href={id === "notifications" ? lineWorkspaceHref("notifications") : id === "academic" ? "/dashboard/settings" : "/dashboard/settings?section=" + id}
            aria-current={selected === id ? "page" : undefined}
            className={cn("flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-brand",
              selected === id ? "bg-brand-soft text-brand-ink" : "text-muted hover:bg-card hover:text-ink")}>
            <Icon className="size-4 shrink-0" aria-hidden="true" />
            {label}
          </Link>
        ))}
        </nav>
        <div className="min-w-0">
        {selected === "academic" && <AcademicSection />}
        {selected === "administration" && <div className="space-y-5">
          <AdminRecordsWorkspace actorId={actor.id} params={params} />
          <AdministrationSection />
        </div>}
        </div>
      </div>
    </>
  );
}

async function AcademicSection() {
  const [years, periods] = await Promise.all([getAcademicSettings(), getPeriodSettings()]);

  return (
    <div className="grid items-start gap-5 2xl:grid-cols-2">
      <AcademicSettings years={years} />
      <SectionCard
        title="เวลาคาบเรียน"
        caption="ใช้กับตารางสอนและการเช็คชื่อรายคาบ"
        action={<EditorDialog title="จัดการคาบเรียน" description="เพิ่ม แก้ไข เรียงลำดับ หรือลบคาบ แล้วกดบันทึก" label="จัดการคาบเรียน">
          <PeriodSettings initialPeriods={periods} />
        </EditorDialog>}
        bodyClassName="p-0"
      >
        {periods.length > 0 ? <ul className="divide-y divide-line">
          {periods.map((period) => (
            <li key={period.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm sm:px-5">
              <span className={period.isBreak ? "text-muted" : "font-medium text-ink"}>{period.label}</span>
              <span className="shrink-0 tabular text-muted">{period.startTime}–{period.endTime}</span>
            </li>
          ))}
        </ul> : <p className="px-4 py-5 text-sm text-muted sm:px-5">ยังไม่มีคาบเรียน กดจัดการคาบเรียนเพื่อเพิ่มคาบแรก</p>}
      </SectionCard>
    </div>
  );
}

const administrationLinks = [
  { href: "/dashboard/kiosk", label: "จุดสแกนใบหน้า", description: "จัดการเครื่องสแกน บัญชีจุดสแกน และเวลาเข้าโรงเรียน" },
  { href: "/dashboard/kiosk#zkteco", label: "เครือข่ายที่อนุญาต", description: "ตั้ง IP ที่อนุญาตในข้อมูลเครื่อง ZKTeco แต่ละเครื่อง" },
];

function AdministrationSection() {
  return (
    <ul className="divide-y divide-line rounded-xl border border-line bg-card">
      {administrationLinks.map(({ href, label, description }) => (
        <li key={href}>
          <Link href={href} className="flex items-center gap-4 px-4 py-4 hover:bg-school-panel-tint sm:px-5">
            <div className="flex-1"><p className="font-semibold text-ink-strong">{label}</p><p className="mt-1 text-sm text-muted">{description}</p></div>
            <ArrowRight className="size-4 shrink-0 text-brand-ink" aria-hidden="true" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
