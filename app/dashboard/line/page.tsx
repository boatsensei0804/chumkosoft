import LineAnnouncementsPanel from "@/features/line/components/line-announcements-panel";
import LineMessagesPanel, { type MessageFilters } from "@/features/line/components/line-messages-panel";
import LineNotificationsPanel from "@/features/line/components/line-notifications-panel";
import WorkspaceNav from "@/features/dashboard/components/workspace-nav";
import { LINE_WORKSPACE_PATH, lineWorkspaceHref } from "@/features/line/workspace-links";
import { formatLinkPercentage, lineLinkPercentage } from "@/features/line/line-link-report";
import LineWorkspace from "@/features/line/components/line-workspace";
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, Bell, ChartNoAxesColumnIncreasing, CircleCheck, CircleMinus, Clock, History, Megaphone, UsersRound } from "lucide-react";
import PageHeader from "@/features/dashboard/components/page-header";
import StatStrip from "@/components/ui/stat-strip";
import LineManager from "@/features/line/components/line-manager";
import LineClassroomOverview from "@/features/line/components/line-classroom-overview";
import { requireRoles } from "@/lib/dal";
import { listStudentGuardians, listGuardianClassrooms, getStudentLineStats, listClassroomLineStats } from "@/features/guardians/services/guardian-service";
import type { StudentLineFilter } from "@/features/guardians/repositories/guardian-repository";
import { isLineConfigured } from "@/lib/line";
import { parsePage } from "@/types/pagination";

export const metadata: Metadata = {
  title: "การแจ้งเตือนและประกาศ LINE · chumkosoft",
};

export const dynamic = "force-dynamic";

type LineFilters = MessageFilters & { view?: string; page?: string; q?: string; classroom?: string; filter?: string };

const items = [
  { id: "overview", label: "บัญชีและภาพรวม", href: LINE_WORKSPACE_PATH, icon: UsersRound },
  { id: "notifications", label: "แจ้งเตือนอัตโนมัติ", href: lineWorkspaceHref("notifications"), icon: Bell },
  { id: "announcements", label: "ส่งประกาศ", href: lineWorkspaceHref("announcements"), icon: Megaphone },
  { id: "history", label: "ประวัติการส่ง", href: lineWorkspaceHref("history"), icon: History },
];

export default async function LinePage({ searchParams }: { searchParams: Promise<LineFilters> }): Promise<React.ReactNode> {
  await requireRoles(["ADMIN"]);
  const params = await searchParams;
  const view = items.find((item) => item.id === params.view)?.id ?? "overview";
  return (
    <>
      <PageHeader layout="inline" compact scene="communication" title="การแจ้งเตือนและประกาศ LINE"
        subtitle="จัดการบัญชี ตั้งค่าแจ้งเตือน ส่งประกาศ และติดตามผลการส่ง"
        details={[{ label: "หมวดที่เปิด", value: items.find((item) => item.id === view)?.label ?? items[0].label }]} />
      <WorkspaceNav label="เมนูจัดการ LINE" active={view} items={items} />
      {view === "overview" && <LineOverview params={params} />}
      {view === "notifications" && <LineNotificationsPanel />}
      {view === "announcements" && <LineAnnouncementsPanel />}
      {view === "history" && <LineMessagesPanel key={`${params.date ?? ""}:${params.kind ?? ""}:${params.status ?? ""}`}
        filters={{ date: params.date, kind: params.kind, status: params.status }} />}
    </>
  );
}

async function LineOverview({ params }: { params: LineFilters }) {
  const query = params.q ?? "";
  const classroomId = params.classroom ?? "";
  const filter: StudentLineFilter | "all" = params.filter === "linked" || params.filter === "pending" || params.filter === "unprepared" ? params.filter : "all";
  const [result, classrooms, stats, roomStats] = await Promise.all([
    listStudentGuardians({ page: parsePage(params.page), search: query, classroomId: classroomId || undefined, includeLineProfiles: true, lineFilter: filter === "all" ? undefined : filter, currentTermOnly: true }),
    listGuardianClassrooms(),
    getStudentLineStats({ search: query, classroomId: classroomId || undefined, currentTermOnly: true }),
    listClassroomLineStats(),
  ]);

  const reportHref = `/dashboard/line/report?${new URLSearchParams({ classroom: classroomId || "all" })}`;
  const tasks = [
    { href: "/dashboard/line/teachers", label: "สถานะ LINE ครู", icon: UsersRound },
    { href: reportHref, label: "สรุปและส่งออกรายห้อง", icon: ChartNoAxesColumnIncreasing },
  ];

  return (
    <>
      <nav aria-label="งาน LINE" className="mb-5 grid grid-cols-2 divide-line overflow-hidden rounded-xl border border-line bg-card">
        {tasks.map(({ href, label, icon: Icon }) => (
          <Link key={href} href={href} className="flex min-h-13 items-center gap-2 border-line px-3 py-2 text-sm font-semibold text-brand-ink even:border-l hover:bg-brand-soft focus-visible:-outline-offset-2 sm:px-4">
            <Icon aria-hidden="true" className="size-4 shrink-0" />
            <span className="min-w-0 flex-1">{label}</span>
            <ArrowUpRight aria-hidden="true" className="hidden size-4 shrink-0 text-muted sm:block" />
          </Link>
        ))}
      </nav>
      <section aria-labelledby="guardian-line-heading" className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="guardian-line-heading" className="text-lg font-bold text-ink-strong">บัญชี LINE ผู้ปกครอง</h2>
          <p className="mt-1 text-sm text-muted">เชื่อมแล้ว <strong className="font-semibold text-brand-ink">{formatLinkPercentage(lineLinkPercentage(stats.linked, stats.total))}</strong> · {stats.linked}/{stats.total} คนในขอบเขตที่เลือก</p>
        </div>
      </section>
      <StatStrip distribution={{ label: "สัดส่วนสถานะการเชื่อม LINE", unit: "คน", skipTotal: true, }}
        items={[
          { label: "นักเรียนในรายการ", value: stats.total, hint: "คน", icon: UsersRound, tone: "brand" },
          { label: "มี LINE เชื่อมแล้ว", value: stats.linked, hint: "คน", icon: CircleCheck, tone: "success" },
          { label: "มีรหัสรอผูก", value: stats.pending, hint: "คน", icon: Clock, tone: "warning" },
          { label: "ยังไม่มีรหัส", value: stats.unprepared, hint: "คน", icon: CircleMinus, tone: "default" },
        ]}
      />
      <p className="mb-5 text-xs text-muted">ตัวเลขด้านบนนับนักเรียนคนละ 1 ครั้งตามห้องและคำค้นที่เลือก แม้นักเรียนจะมีผู้ปกครองเชื่อม LINE หลายบัญชี</p>
      <LineWorkspace key={`${classroomId}:${query}:${filter}:${result.page}`} initialView={classroomId || query || filter !== "all" || params.page ? "accounts" : "overview"}
        overview={<LineClassroomOverview rooms={roomStats} selectedId={classroomId} />}
        accounts={<LineManager page={result} query={query} configured={isLineConfigured()} classrooms={classrooms} classroomId={classroomId} filter={filter} />}
      />
    </>
  );
}
