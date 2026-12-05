import { scannerQueueHref } from "@/features/faces/zkteco-queue-view";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, ClipboardCheck, Monitor, MessageSquare, ScanLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import PageHeader from "@/features/dashboard/components/page-header";
import SectionCard from "@/features/dashboard/components/section-card";
import { attendanceUrl } from "@/features/attendance/components/attendance-room-cards";
import { getSchoolEntryOverview } from "@/features/attendance/services/school-entry-service";
import { STAFF_ROLES } from "@/features/auth/roles";
import { registeredAdmsDevices } from "@/features/faces/services/zkteco-devices";
import { getScanSetting } from "@/features/kiosk/repositories/kiosk-repository";
import { validReportDate } from "@/features/leave/daily-report";
import { lineWorkspaceHref } from "@/features/line/workspace-links";
import { requireRoles } from "@/lib/dal";
import prisma from "@/lib/prisma";
import { formatBangkokTime, formatThaiDate } from "@/utils/thai-date";

export const metadata: Metadata = { title: "งานที่ต้องตรวจ · chumkosoft" };
export const dynamic = "force-dynamic";

async function getAdminSummary(dayStart: Date) {
  const [devices, queue, failedLine] = await Promise.all([
    prisma.scannerDevice.findMany({
      where: registeredAdmsDevices(),
      select: { id: true, name: true, admsEnabled: true, admsLastSeenAt: true },
      orderBy: { name: "asc" },
    }),
    prisma.scannerAdmsQueueItem.groupBy({
      by: ["deviceId", "status"],
      where: { device: registeredAdmsDevices(), status: { in: ["PENDING", "PROCESSING", "FAILED"] } },
      _count: { _all: true },
      _min: { receivedAt: true },
    }),
    prisma.lineOutboundMessage.groupBy({
      by: ["kind"],
      where: { status: "FAILED", kind: { not: "EMERGENCY" }, createdAt: {
        gte: dayStart, lt: new Date(dayStart.getTime() + 86_400_000),
      } },
      _count: { _all: true },
    }),
  ]);
  return { devices, queue, failedLine };
}

const number = new Intl.NumberFormat("th-TH");
const lineKinds: Record<string, string> = {
  ATTENDANCE: "แจ้งเวลาเข้า–ออก",
  TEACHER_DIGEST: "สรุปสำหรับครู",
  LEAVE_RESULT: "ผลคำขอลาและมาสาย",
  ANNOUNCEMENT: "ประกาศ",
};

function scannerHref(id: string) {
  return `/dashboard/kiosk?scanner=${encodeURIComponent(id)}#scanner-${id}`;
}

export default async function DailyReviewPage({ searchParams }: {
  searchParams: Promise<{ date?: string }>;
}) {
  const [user, params] = await Promise.all([requireRoles(STAFF_ROLES), searchParams]);
  const isAdmin = user.role === "ADMIN";
  const now = new Date();
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok" }).format(now);
  const date = typeof params.date === "string" && validReportDate(params.date) && params.date <= today ? params.date : today;
  const dayStart = new Date(`${date}T00:00:00+07:00`);
  const [rooms, setting, admin] = await Promise.all([
    getSchoolEntryOverview(date, isAdmin ? null : user.staffId ?? "__no_staff__"),
    getScanSetting(),
    isAdmin ? getAdminSummary(dayStart) : null,
  ]);
  const time = formatBangkokTime(now);
  const entryDue = date < today || time >= setting.lateAfterTime;
  const dismissal = setting.dismissalTime ?? "16:30";
  const exitDue = date < today || time >= dismissal;
  const needsReview = rooms.map(room => ({
    ...room,
    missingIn: entryDue ? room.total - room.present : 0,
    missingOut: exitDue ? room.present - room.left : 0,
  })).filter(room => room.missingIn > 0 || room.missingOut > 0)
    .sort((a, b) => b.missingIn + b.missingOut - a.missingIn - a.missingOut);
  const disconnected = admin?.devices.filter(device => device.admsEnabled &&
    (!device.admsLastSeenAt || now.getTime() - device.admsLastSeenAt.getTime() > 120_000)) ?? [];
  const pending = admin?.queue.filter(item => item.status === "PENDING").reduce((n, item) => n + item._count._all, 0) ?? 0;
  const processing = admin?.queue.filter(item => item.status === "PROCESSING").reduce((n, item) => n + item._count._all, 0) ?? 0;
  const failed = admin?.queue.filter(item => item.status === "FAILED").reduce((n, item) => n + item._count._all, 0) ?? 0;
  const failedLine = admin?.failedLine.reduce((n, item) => n + item._count._all, 0) ?? 0;
  const lineHref = `${lineWorkspaceHref("history", { date, status: "FAILED" })}#delivery-history`;
  const summaries = [
    { label: "ห้องที่ต้องตรวจ", count: needsReview.length, href: "#review-attendance", icon: ClipboardCheck },
    ...(admin ? [
      { label: "เครื่องไม่ติดต่อ", count: disconnected.length, href: "#review-scanners", icon: Monitor },
      { label: "ชุดข้อมูลที่รอในคิว", count: pending, href: "#review-queue", icon: ScanLine },
      { label: "LINE ส่งไม่สำเร็จ", count: failedLine, href: "#review-line", icon: MessageSquare },
    ] : []),
  ];

  return (
    <>
      <PageHeader layout="inline" pose="working" title="งานที่ต้องตรวจ" subtitle={isAdmin ? "ตรวจบันทึกเข้า–ออก เครื่องสแกน คิว และการส่ง LINE" : "ตรวจบันทึกเข้า–ออกของห้องที่คุณดูแล"}
        details={[{ label: "วันที่ตรวจ", value: formatThaiDate(new Date(`${date}T00:00:00Z`)) }]} />
      <form action="/dashboard/review" className="mb-5 flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-sm font-semibold text-ink-strong">วันที่เช็กชื่อ{isAdmin ? "และส่ง LINE" : ""}
          <input type="date" name="date" defaultValue={date} max={today} required className="h-11 rounded-xl border border-line bg-card px-3 text-ink" />
        </label>
        <Button type="submit" variant="outline" className="min-h-11">ดูรายการ</Button>
        {date !== today && <Button asChild variant="ghost" className="min-h-11"><Link href="/dashboard/review">กลับมาวันนี้</Link></Button>}
      </form>

      <nav aria-label="ไปยังรายการที่ต้องตรวจ" className={`mb-5 grid gap-px overflow-hidden rounded-2xl border border-line bg-line ${admin ? "sm:grid-cols-2 xl:grid-cols-4" : ""}`}>
        {summaries.map(({ label, count, href, icon: Icon }) => (
          <Link key={href} href={href} className="flex items-center gap-3 bg-card px-4 py-3 hover:bg-surface focus-visible:-outline-offset-2">
            <Icon className="size-5 shrink-0 text-brand" aria-hidden="true" />
            <span className="flex-1 text-sm font-semibold text-ink-strong">{label}</span>
            <span className="text-xl font-bold tabular-nums text-ink-strong">{number.format(count)}</span>
          </Link>
        ))}
      </nav>

      <div className={`grid items-start gap-5 ${admin ? "xl:grid-cols-[minmax(0,1fr)_minmax(19rem,0.75fr)]" : ""}`}>
        <div id="review-attendance" className="min-w-0 scroll-mt-24">
          <SectionCard title="ตรวจเวลาเข้า–ออกแยกตามห้อง" caption={formatThaiDate(dayStart)} bodyClassName="p-0">
            {date === today && (!entryDue || !exitDue) && (
              <p className="border-b border-line px-4 py-3 text-sm text-muted">
                เริ่มแสดงรายการไม่มีเวลาเข้าตั้งแต่ {setting.lateAfterTime} น. และรายการไม่มีเวลาออกตั้งแต่ {dismissal} น.
              </p>
            )}
            {needsReview.length > 0 ? (
              <ul className="divide-y divide-line">
                {needsReview.map(room => (
                  <li key={room.id}>
                    <Link href={attendanceUrl("school", date, date.slice(0, 7), { classroom: room.id, filter: "exceptions" })}
                      className="flex min-h-14 items-center gap-3 px-4 py-3 hover:bg-surface">
                      <span className="min-w-0 flex-1">
                        <span className="block font-semibold text-ink-strong">ห้อง {room.code}</span>
                        <span className="mt-1 flex flex-wrap gap-x-3 text-sm text-muted">
                          {room.missingIn > 0 && <span>ยังไม่มีเวลาเข้า {number.format(room.missingIn)} คน</span>}
                          {room.missingOut > 0 && <span>มีเวลาเข้า แต่ยังไม่มีเวลาออก {number.format(room.missingOut)} คน</span>}
                        </span>
                      </span>
                      <ArrowRight className="size-4 shrink-0 text-brand" aria-hidden="true" />
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="flex items-center gap-4 px-4 py-4 sm:gap-6 sm:px-6">
                <Image src="/mascot/dashboard/attendance.webp" alt="" width={128} height={128}
                  className="size-20 shrink-0 object-contain sm:size-28" />
                <div>
                  <p className="font-semibold text-ink-strong">{rooms.some(room => room.total > 0) ? "ยังไม่มีรายการที่ต้องตรวจในช่วงนี้" : "ไม่มีรายชื่อนักเรียนให้ตรวจในภาคเรียนปัจจุบัน"}</p>
                  <Link href={attendanceUrl("school", date, date.slice(0, 7))}
                    className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-brand-ink hover:underline">
                    เปิดปฏิทินเช็กชื่อ <ArrowRight className="size-4" aria-hidden="true" />
                  </Link>
                </div>
              </div>
            )}
            {needsReview.length > 0 && (
              <Link href={attendanceUrl("school", date, date.slice(0, 7))} className="inline-flex min-h-11 items-center gap-2 px-4 text-sm font-semibold text-brand-ink hover:underline">
                เปิดปฏิทินเช็กชื่อ <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            )}
          </SectionCard>
        </div>

        {admin && (
          <div className="min-w-0 space-y-5">
            <div id="review-scanners" className="scroll-mt-24">
              <SectionCard title="เครื่องสแกนที่ไม่ติดต่อ" caption="สถานะปัจจุบัน · เครื่องที่เปิดรับบันทึก" bodyClassName="p-0">
                {disconnected.length ? (
                  <ul className="divide-y divide-line">
                    {disconnected.map(device => (
                      <li key={device.id}>
                        <Link href={scannerHref(device.id)} className="flex min-h-11 items-center justify-between gap-3 px-4 py-3 hover:bg-surface">
                          <span className="wrap-anywhere text-sm font-semibold text-ink-strong">{device.name}</span>
                          <span className="text-right text-xs text-muted">{device.admsLastSeenAt
                            ? `ติดต่อล่าสุด ${formatThaiDate(device.admsLastSeenAt)} ${formatBangkokTime(device.admsLastSeenAt)} น.`
                            : "ยังไม่เคยติดต่อ"}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : <p className="px-4 py-4 text-sm text-muted">{admin.devices.some(device => device.admsEnabled) ? "ไม่มีเครื่องที่ขาดการติดต่อ" : "ไม่มีเครื่อง ZKTeco ที่เปิดรับบันทึก"}</p>}
              </SectionCard>
            </div>
            <div id="review-queue" className="scroll-mt-24">
              <SectionCard title="คิวรับข้อมูลจากเครื่อง" caption="สถานะปัจจุบัน · รวมรายการค้างจากวันก่อน" bodyClassName="p-0">
                <dl className="grid grid-cols-3 divide-x divide-line text-center">
                  {[["รอ", pending], ["กำลังทำ", processing], ["ผิดพลาด", failed]].map(([label, count]) => (
                    <div key={label} className="py-3"><dt className="text-xs text-muted">{label}</dt><dd className="mt-1 font-bold tabular-nums">{number.format(Number(count))}</dd></div>
                  ))}
                </dl>
                {admin.queue.length === 0 && <p className="border-t border-line px-4 py-4 text-sm text-muted">ไม่มีชุดข้อมูลค้างหรือผิดพลาด</p>}
                <ul className="divide-y divide-line border-t border-line empty:hidden">
                  {admin.devices.map(device => {
                    const queue = admin.queue.filter(row => row.deviceId === device.id);
                    if (!queue.length) return null;
                    const oldest = queue.flatMap(row => row._min.receivedAt ? [row._min.receivedAt.getTime()] : []).reduce((a, b) => Math.min(a, b), Infinity);
                    return (
                      <li key={device.id} className="px-4 py-3">
                        <p className="wrap-anywhere text-sm font-semibold text-ink-strong">{device.name}</p>
                        {Number.isFinite(oldest) && <p className="mt-1 text-xs text-muted">รับชุดเก่าสุด {formatThaiDate(new Date(oldest))} {formatBangkokTime(new Date(oldest))} น.</p>}
                        <div className="mt-2 flex flex-wrap gap-2">
                          {([
                            ["FAILED", "ผิดพลาด"],
                            ["PENDING", "รอประมวลผล"],
                            ["PROCESSING", "กำลังประมวลผล"],
                          ] as const).map(([status, label]) => {
                            const row = queue.find(item => item.status === status);
                            if (!row) return null;
                            return <Button key={status} asChild variant="outline" size="sm">
                              <Link href={scannerQueueHref(device.id, status)} prefetch={false} aria-label={`${device.name} · ${label} ${number.format(row._count._all)} ชุด`}>
                                {label} {number.format(row._count._all)} ชุด <ArrowRight aria-hidden="true" />
                              </Link>
                            </Button>;
                          })}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </SectionCard>
            </div>
            <div id="review-line" className="scroll-mt-24">
              <SectionCard title="LINE ส่งไม่สำเร็จ" caption={formatThaiDate(dayStart)} bodyClassName="p-0">
                {failedLine ? (
                  <ul className="divide-y divide-line">
                    {admin.failedLine.map(item => (
                      <li key={item.kind}>
                        <Link href={`${lineWorkspaceHref("history", { date, status: "FAILED", kind: item.kind })}#delivery-history`}
                          className="flex min-h-11 items-center gap-3 px-4 py-3 text-sm hover:bg-surface focus-visible:-outline-offset-2">
                          <span className="flex-1 font-medium">{lineKinds[item.kind] ?? "ข้อความอื่น"}</span>
                          <span className="shrink-0 font-semibold tabular-nums text-danger">{number.format(item._count._all)} รายการ</span>
                          <ArrowRight aria-hidden="true" className="size-4 shrink-0 text-brand" />
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : <p className="px-4 py-4 text-sm text-muted">ไม่พบรายการส่งไม่สำเร็จในวันที่เลือก</p>}
                <Link href={lineHref} className="inline-flex min-h-11 items-center gap-2 px-4 text-sm font-semibold text-brand-ink hover:underline">
                  ตรวจประวัติการส่งรายบัญชี <ArrowRight className="size-4" aria-hidden="true" />
                </Link>
              </SectionCard>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
