import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, CircleAlert, Monitor, ScanLine, UsersRound, Wifi } from "lucide-react";
import { Button } from "@/components/ui/button";
import ScannerVerificationCoverage from "@/features/kiosk/components/scanner-verification-coverage";
import ScannerDeviceManagement from "@/features/kiosk/components/scanner-device-management";
import WorkspaceNav from "@/features/dashboard/components/workspace-nav";
import PageHeader from "@/features/dashboard/components/page-header";
import SectionCard from "@/features/dashboard/components/section-card";
import ScanSettingForm from "@/features/kiosk/components/scan-setting-form";
import { admsKioskAccount, legacyAdmsDevice, listAdmsDevices, listAdmsQueuePage } from "@/features/faces/services/zkteco-devices";
import { getAdmsNetworks, readDeviceAdmsIps } from "@/features/faces/services/zkteco-networks";
import { admsUploadResultSchema, uploadHistorySchema } from "@/features/faces/zkteco-upload-result";
import { ADMS_QUEUE_PAGE_SIZE, scannerQueueView } from "@/features/faces/zkteco-queue-view";
import ZktecoRegistry from "@/app/scanner-devices/zkteco/registry";
import prisma from "@/lib/prisma";
import { requireRoles } from "@/lib/dal";
import { getScanSetting } from "@/features/kiosk/services/kiosk-service";

export const metadata: Metadata = { title: "จุดสแกนใบหน้า · chumkosoft" };
export const dynamic = "force-dynamic";

export default async function KioskPage({ searchParams }: { searchParams: Promise<{ view?: string; device?: string; scanner?: string; queue?: string; queuePage?: string }> }): Promise<React.ReactNode> {
  const user = await requireRoles(["ADMIN"]);
  const params = await searchParams;
  const view = params.view === "devices" || params.view === "verification" ? params.view : "points";
  return (
    <>
      <PageHeader layout="inline" pose="scan" title="จุดสแกนใบหน้า" subtitle="จัดการเครื่องสแกน เปิดจอ และตรวจบันทึกเข้า–ออก"
        details={[{ label: "มุมมอง", value: view === "devices" ? "อุปกรณ์และจอ" : view === "verification" ? "ยืนยันรายห้อง" : "จุดสแกน ZKTeco" }]}
        actions={<Button asChild variant="outline" className="h-11"><Link href="/dashboard/attendance?mode=school">ดูเช็กชื่อเข้า–ออก <ArrowRight aria-hidden="true" /></Link></Button>}
      />
      <WorkspaceNav label="เมนูจุดสแกนใบหน้า" active={view} items={[
        { id: "points", label: "จุดสแกน ZKTeco", href: "/dashboard/kiosk", icon: ScanLine },
        { id: "verification", label: "ยืนยันรายห้อง", href: "/dashboard/kiosk?view=verification", icon: UsersRound },
        { id: "devices", label: "อุปกรณ์และจอ", href: "/dashboard/kiosk?view=devices", icon: Monitor },
      ]} />
      {view === "devices" ? <ScannerDeviceManagement user={user} /> : view === "verification"
        ? <ScannerVerificationCoverage key={params.device ?? ""} deviceId={params.device} /> : <ScannerPoints selectedDeviceId={params.scanner} queueView={scannerQueueView(params.queue, params.queuePage)} /> }
    </>
  );
}

async function ScannerPoints({ selectedDeviceId, queueView }: { selectedDeviceId?: string; queueView: ReturnType<typeof scannerQueueView> }): Promise<React.ReactNode> {
  const [devices, kiosks, clock, setting, network] = await Promise.all([
    listAdmsDevices(),
    prisma.user.findMany({ where: admsKioskAccount, select: { id: true, email: true }, orderBy: { email: "asc" } }),
    prisma.$queryRaw<{ now: Date }[]>`SELECT NOW() AS now`,
    getScanSetting(),
    getAdmsNetworks(),
  ]);
  const legacy = legacyAdmsDevice();
  const studentIds = [...new Set(devices.flatMap(({ syncEvents }) => syncEvents.map(({ studentId }) => studentId)))];
  const selected = devices.find(device => device.id === selectedDeviceId) ?? devices[0];
  const counts = selected?.admsQueueCounts;
  const queueTotal = !counts ? 0 : queueView.filter === "ALL"
    ? Object.values(counts).reduce((sum, count) => sum + count, 0) : counts[queueView.filter];
  const queuePages = Math.max(1, Math.ceil(queueTotal / ADMS_QUEUE_PAGE_SIZE));
  const queuePage = Math.min(queueView.page, queuePages);
  const [students, queueItems] = await Promise.all([
    studentIds.length ? prisma.student.findMany({
      where: { id: { in: studentIds }, isDeleted: false },
      select: { id: true, studentCode: true, firstName: true, lastName: true },
    }) : [],
    selected ? listAdmsQueuePage(selected.id, queueView.filter, queuePage) : [],
  ]);
  const studentById = new Map(students.map((student) => [student.id, student]));
  const rows = devices.map(({ kioskUser, syncEvents, ...device }) => ({
    id: device.id,
    name: device.name,
    location: device.admsLocation ?? "",
    serial: device.admsSerial ?? legacy?.serial ?? "",
    enabled: device.admsEnabled,
    kioskUserId: kioskUser.id,
    kioskActive: kioskUser.role === "KIOSK" && kioskUser.isActive && !kioskUser.isDeleted,
    allowedIps: readDeviceAdmsIps(device.admsAllowedIps),
    lastSeen: device.admsLastSeenAt,
    lastSync: device.admsLastSyncAt,
    lastUpload: device.admsLastUploadAt,
    lastUploadResult: admsUploadResultSchema.safeParse(device.admsLastUploadResult).data ?? null,
    uploads: uploadHistorySchema.safeParse(device.admsUploadHistory).data ?? [],
    pendingQueueCount: device.admsQueueCounts.PENDING,
    processingQueueCount: device.admsQueueCounts.PROCESSING,
    failedQueueCount: device.admsQueueCounts.FAILED,
    doneQueueCount: device.admsQueueCounts.DONE,
    records: syncEvents.map((event) => {
      const student = studentById.get(event.studentId);
      return {
        id: event.eventId,
        studentCode: student?.studentCode ?? null,
        studentName: student ? `${student.firstName} ${student.lastName}` : null,
        capturedAt: event.capturedAt,
        receivedAt: event.createdAt,
        direction: event.result.endsWith("_out") ? "out" as const : "in" as const,
        duplicate: event.result.startsWith("already"),
      };
    }),
  }));

  const now = clock[0].now.getTime();
  const online = rows.filter((device) => device.enabled && device.kioskActive && device.lastSeen && now - device.lastSeen.getTime() <= 120_000);
  const paused = rows.filter((device) => !device.enabled);
  const disconnected = rows.length - online.length - paused.length;
  const needsReview = rows.filter((device) => device.enabled &&
    (!online.includes(device) || !device.lastSync || (device.lastUploadResult && device.lastUploadResult.outcome !== "synced")));
  const connectivity = [
    { label: "ออนไลน์", count: online.length, tone: "bg-success" },
    { label: "รอติดต่อ / ออฟไลน์", count: disconnected, tone: "bg-warning" },
    { label: "หยุดรับบันทึก", count: paused.length, tone: "bg-line-strong" },
  ];

  return (
    <>
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="min-w-0 space-y-5">
          <section aria-label="สถานะเครื่อง ZKTeco" className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-xl border border-line bg-card px-4 py-3">
            <dl className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
              <div className="flex items-center gap-2 font-semibold text-ink-strong">
                <dt>เครื่องทั้งหมด</dt><dd className="tabular-nums">{rows.length}</dd>
              </div>
              {connectivity.map(({ count, label, tone }) => (
                <div key={label} className="flex items-center gap-2 text-muted">
                  <dt className="flex items-center gap-2"><span className={`size-2 shrink-0 rounded-full ${tone}`} aria-hidden="true" />{label}</dt><dd className="font-semibold tabular-nums text-ink-strong">{count}</dd>
                </div>
              ))}
            </dl>
            <Link href="#kiosk-scan-times" className="inline-flex min-h-11 items-center rounded-md text-sm font-semibold text-brand-ink hover:underline xl:hidden">ตั้งค่าเวลาสแกน</Link>
          </section>
          <ZktecoRegistry devices={rows} kiosks={kiosks} inheritedIps={network.allowedIps} now={now} selectedDeviceId={selected?.id} queue={{ ...queueView, page: queuePage, pages: queuePages, items: queueItems }} />
        </div>

        <aside aria-label="สรุปและตั้งค่าจุดสแกน" className="min-w-0 space-y-5">
          {needsReview.length > 0 && <SectionCard title="เครื่องที่ต้องตรวจ" caption={`${needsReview.length} เครื่อง`} bodyClassName="p-0">
            <ul className="divide-y divide-line">{needsReview.map((device) => (
              <li key={device.id}>
                <Link href={`?scanner=${encodeURIComponent(device.id)}#scanner-${device.id}`} className="flex min-h-11 items-center gap-2 px-4 py-3 text-sm font-medium text-ink hover:bg-surface">
                  <CircleAlert className="size-4 shrink-0 text-warning" aria-hidden="true" />
                  <span className="flex-1 wrap-anywhere">{device.name}<span className="block text-xs text-muted">{!device.kioskActive ? "สิทธิ์เปิดจอไม่พร้อม" : !device.lastSeen ? "รอเครื่องติดต่อ" : !online.includes(device) ? "ออฟไลน์" : !device.lastSync ? "ยังไม่มีผลซิงก์" : "ตรวจผลรับบันทึกล่าสุด"}</span></span>
                  <ArrowRight className="size-4 shrink-0 text-muted" aria-hidden="true" />
                </Link>
              </li>
            ))}</ul>
          </SectionCard>}
          <div id="kiosk-scan-times" tabIndex={-1} className="scroll-mt-24"><ScanSettingForm setting={setting} /></div>
          <SectionCard title="ตั้งค่าการแสดงผล" bodyClassName="p-2">
            <Link href="/dashboard/kiosk?view=devices" className="flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm font-medium hover:bg-surface"><Monitor className="size-4 shrink-0 text-brand" aria-hidden="true" /> ตั้งค่าจอและแอปสแกน <ArrowRight className="ml-auto size-4 shrink-0 text-muted" aria-hidden="true" /></Link>
            <Link href="#zkteco" className="flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm font-medium hover:bg-surface"><Wifi className="size-4 shrink-0 text-brand" aria-hidden="true" /> ตั้งเครือข่ายแยกตามเครื่อง <ArrowRight className="ml-auto size-4 shrink-0 text-muted" aria-hidden="true" /></Link>
          </SectionCard>
        </aside>
      </div>
    </>
  );
}
