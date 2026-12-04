import { scannerQueueHref } from "@/features/faces/zkteco-queue-view";
import SlideFilePicker from "./slide-file-picker";
import { reportWindows } from "@/features/kiosk/report-schedule";
import Link from "next/link";
import Image from "next/image";
import { Button } from "@/components/ui/button";
import SemanticStatusBadge from "@/components/ui/semantic-status-badge";
import { admsUploadResultSchema } from "@/features/faces/zkteco-upload-result";
import MascotEmptyState from "@/components/ui/mascot-empty-state";
import DeviceSettingsDialog from "@/features/kiosk/components/device-settings-dialog";
import ScannerDevicesAutoRefresh from "@/app/scanner-devices/auto-refresh";
import DisplayControlPreview from "./display-control-preview";
import DisplayModeButtons from "@/features/kiosk/components/display-mode-buttons";
import prisma from "@/lib/prisma";
import type { CurrentUser } from "@/lib/dal";
import { legacyAdmsDevice } from "@/features/faces/services/zkteco-devices";
import { getScanSetting } from "@/features/kiosk/repositories/kiosk-repository";
import { removeScannerDevice, saveScannerDevice, saveScannerTime } from "@/app/scanner-devices/actions";

export default async function ScannerDeviceManagement({ user }: { user: Pick<CurrentUser, "id" | "role"> }) {
  const legacyAdmsId = legacyAdmsDevice()?.id;
  const [devices, scanTime, clock] = await Promise.all([
    prisma.scannerDevice.findMany({
      where: { removedAt: null, ...(user.role === "KIOSK" && { kioskUserId: user.id }) },
      include: {
        slides: { select: { id: true }, orderBy: { position: "asc" } },
        kioskUser: { select: { email: true, role: true, isActive: true, isDeleted: true } },
        admsQueueItems: { where: { status: { in: ["PENDING", "PROCESSING", "FAILED"] } }, select: { id: true, status: true }, take: 100 },
      },
      orderBy: { createdAt: "desc" },
    }),
    getScanSetting(),
    prisma.$queryRaw<Array<{ now: Date }>>`SELECT NOW() AS now`,
  ]);
  const now = clock[0].now.getTime();
  const formatter = new Intl.DateTimeFormat("th-TH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bangkok" });
  const rows = devices.map((device) => {
    const adms = Boolean(device.admsSerial || device.id === legacyAdmsId);
    const lastSeen = adms ? device.admsLastSeenAt : device.lastSeenAt;
    const lastSync = adms ? device.admsLastSyncAt : device.lastSyncAt;
    const upload = admsUploadResultSchema.safeParse(device.admsLastUploadResult).data;
    const accountReady = device.kioskUser.role === "KIOSK" && device.kioskUser.isActive && !device.kioskUser.isDeleted;
    const online = Boolean(lastSeen && now - lastSeen.getTime() <= (adms ? 120_000 : 90_000));
    const connection = adms && !device.admsEnabled ? "หยุดรับบันทึก" : !accountReady ? "บัญชีไม่พร้อม" : !lastSeen ? "รอติดต่อ" : online ? "ออนไลน์" : "ออฟไลน์";
    const needsReview = connection !== "ออนไลน์" || (adms && (device.admsQueueItems.some(({ status }) => status === "FAILED") || !lastSync || Boolean(upload && upload.outcome !== "synced"))) || (!adms && (device.pendingCount > 0 || !device.cameraActive));
    const queuePending = device.admsQueueItems.filter(({ status }) => status === "PENDING").length;
    const queueProcessing = device.admsQueueItems.filter(({ status }) => status === "PROCESSING").length;
    const queueFailed = device.admsQueueItems.filter(({ status }) => status === "FAILED").length;
    return { device, adms, lastSeen, lastSync, upload, connection, needsReview, queuePending, queueProcessing, queueFailed };
  });
  const groups = [
    { id: "scanner-review", title: "เครื่องที่ต้องตรวจ", rows: rows.filter((row) => row.needsReview) },
    { id: "scanner-ready", title: "เครื่องพร้อมใช้งาน", rows: rows.filter((row) => !row.needsReview) },
  ];
  const field = "mt-1 w-full rounded-xl border border-line bg-white px-3 py-3 text-ink focus:border-brand focus:outline-none";
  return (
    <>
      <ScannerDevicesAutoRefresh fast={rows.some((row) => row.adms)} />
        <nav aria-label="สรุปสถานะอุปกรณ์" className="mb-5 flex flex-wrap items-center gap-3 rounded-xl border border-line bg-card px-4 py-3">
          <strong className="text-sm">ออนไลน์ {rows.filter((row) => row.connection === "ออนไลน์").length} จาก {rows.length} เครื่อง</strong>
          {groups.filter((group) => group.rows.length > 0).map((group) => <Link key={group.id} href={`#${group.id}`} className="inline-flex min-h-11 items-center rounded-lg bg-brand-soft px-3 text-sm font-semibold text-brand-ink hover:underline">{group.title} {group.rows.length} เครื่อง</Link>)}
        </nav>
        <div className="grid items-start gap-5 2xl:grid-cols-[minmax(0,1fr)_19rem]">
          <div className="min-w-0 space-y-5">
          {devices.length === 0 && (
            <MascotEmptyState pose="scan" title="ยังไม่มีเครื่องที่เชื่อมต่อ" description="ลงทะเบียนเครื่อง ZKTeco ในหน้าจัดการจุดสแกน หรือเชื่อมโปรแกรมสแกนผ่าน QR" />
          )}
          {groups.filter((group) => group.rows.length > 0).map((group) => (
            <section key={group.id} id={group.id} aria-labelledby={`${group.id}-title`} tabIndex={-1} className="scroll-mt-6 overflow-hidden rounded-2xl border border-line bg-card">
              <h2 id={`${group.id}-title`} className="border-b border-line bg-surface px-4 py-3 font-bold text-ink-strong">{group.title} <span className="text-sm font-normal text-muted">· {group.rows.length} เครื่อง</span></h2>
              <ul className="divide-y divide-line">
          {group.rows.map(({ device, adms, lastSeen, lastSync, upload, connection, queuePending, queueProcessing, queueFailed }) => {
            const displayMode = device.displayOverride === "REPORT" ? "รายงานเข้า–ออก" : device.displayOverride === "ON" ? "เปิดค้าง" : device.displayOverride === "OFF" ? "พักจอค้าง" : device.displayScheduleEnabled ? `${device.displayOnTime}–${device.displayOffTime} น.` : "ตามตาราง · ยังไม่เปิดตาราง";
            return (
              <li id={`equipment-${device.id}`} key={device.id} className="scroll-mt-24 px-4 py-4 sm:px-5">
                <header className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="wrap-anywhere text-lg font-bold text-ink-strong">{device.name}</h3>
                    <p className="mt-1 wrap-anywhere text-xs text-muted">{adms ? "ZKTeco" : "แอปสแกน"} · {device.admsSerial ?? device.modelVersion ?? device.id.slice(0, 8)}</p>
                  </div>
                  <SemanticStatusBadge tone={connection === "ออนไลน์" ? "success" : "warning"}>{connection}</SemanticStatusBadge>
                </header>
                <div className="mt-4 grid gap-4 rounded-xl bg-surface px-4 py-3 sm:grid-cols-2 xl:grid-cols-3">
                  <div><p className="mb-1 text-xs text-muted">ติดต่อครั้งล่าสุด</p>
                    <p className="text-sm font-semibold tabular-nums text-ink-strong">{lastSeen ? formatter.format(lastSeen) : "ยังไม่พบการติดต่อ"}</p>
                  </div>
                  <div><p className="mb-1 text-xs text-muted">ผลบันทึก</p>
                    <p className="text-sm font-semibold">{adms && upload && upload.outcome !== "synced" ? "รายการล่าสุดต้องตรวจ" : lastSync ? "มีบันทึกที่ซิงก์แล้ว" : "ยังไม่มีผลซิงก์"}</p>
                    {lastSync && <p className="text-xs text-muted">ซิงก์ล่าสุด {formatter.format(lastSync)}</p>}
                    {adms ? <div className="mt-2 flex flex-wrap gap-1.5" aria-label="สรุปคิวส่งข้อมูล">
                      <span className="rounded-full bg-warning-soft px-2.5 py-1 text-xs font-semibold text-warning">รอ {queuePending >= 100 ? "100+" : queuePending}</span>
                      <span className="rounded-full bg-brand-soft px-2.5 py-1 text-xs font-semibold text-brand-ink">กำลังทำ {queueProcessing >= 100 ? "100+" : queueProcessing}</span>
                      <span className="rounded-full bg-danger-soft px-2.5 py-1 text-xs font-semibold text-danger">ผิดพลาด {queueFailed >= 100 ? "100+" : queueFailed}</span>
                    </div> : <p className="text-xs text-muted">{!lastSeen ? "ยังไม่มีรายงานคิว" : `รอส่งตามรายงานล่าสุด ${device.pendingCount} รายการ`}</p>}
                    {adms && user.role === "ADMIN" && <Link href={scannerQueueHref(device.id, "ALL")} className="inline-flex min-h-11 items-center text-sm font-semibold text-brand-ink underline">เปิดรายการคิวและข้อมูลสแกน</Link>}
                  </div>
                  <div>
                    <p className="mb-1 text-xs text-muted">โหมดจอ Kiosk</p>
                    <p className="text-sm font-semibold">{displayMode}</p>
                    {device.displayOverride === "REPORT" ? (
                      <p className="mt-1 text-xs tabular-nums text-muted">{reportWindows(scanTime).map(({ start, end }) => `${start}–${end}`).join(" · ")} น.</p>
                    ) : device.slides.length > 0 && (
                      <p className="mt-1 text-xs text-muted">{device.slides.length} ภาพ · ภาพละ {device.slideSeconds} วินาที</p>
                    )}
                  </div>
                </div>
                {device.kioskUser.role === "KIOSK" && device.kioskUser.isActive && !device.kioskUser.isDeleted && (
                  <div className="mt-4 flex flex-wrap items-start gap-2 border-t border-line pt-4">
                    <DisplayModeButtons deviceId={device.id} />
                    <Button asChild variant="outline" className="min-h-11"><Link href={`/kiosk/login?device=${device.id}`} target="_blank" rel="noopener">เข้าสู่จอจากเครื่องอื่น</Link></Button>
                  </div>
                )}
                <details id={`display-${device.id}`} className="mt-3 scroll-mt-6 rounded-xl border border-line">
                  <summary className="min-h-11 cursor-pointer px-3 py-2.5 text-sm font-semibold text-brand-ink">การตั้งค่าและควบคุมจอ</summary>
                  <div className="border-t border-line px-3 pb-3">
                    <p className="mt-3 wrap-anywhere text-sm text-muted">บัญชีจุดสแกน {device.kioskUser.email}{!adms && connection === "ออนไลน์" ? ` · กล้อง${device.cameraActive ? "ทำงาน" : "หยุด"} · ${device.screenActive === null ? "ยังไม่รายงานสถานะจอ" : device.screenActive ? "จอเปิดอยู่" : "จอพักอยู่"}` : ""}</p>
                <DeviceSettingsDialog title={`แก้ไข ${device.name}`} action={saveScannerDevice}>
                  <input type="hidden" name="id" value={device.id} />
                  <label className="text-sm font-semibold">ชื่อเครื่อง<input name="name" defaultValue={device.name} required maxLength={80} className={field} /></label>
                  <div hidden={adms} className="contents" style={adms ? { display: "none" } : undefined}><label className="text-sm font-semibold">กล้อง<select name="cameraIndex" defaultValue={device.cameraIndex} className={field}>{Array.from({ length: 10 }, (_, i) => <option key={i} value={i}>กล้อง {i}</option>)}</select></label>
                  <label className="text-sm font-semibold">ตรวจใบหน้าทุก<select name="detectionIntervalSeconds" defaultValue={device.detectionIntervalSeconds} className={field}>{[0.5, 0.85, 1.5].map((v) => <option key={v} value={v}>{v} วินาที</option>)}</select></label>
                  <label className="text-sm font-semibold">พักก่อนตรวจคนเดิมซ้ำ<select name="repeatCooldownSeconds" defaultValue={device.repeatCooldownSeconds} className={field}>{[10, 30, 60].map((v) => <option key={v} value={v}>{v} วินาที</option>)}</select></label>
                  </div>
                  {([["showStudentName", "แสดงชื่อ–นามสกุล"], ["showScanTime", "แสดงเวลาสแกน"], ["showScanHistory", "แสดงรายการก่อนหน้าในโหมด 15 วินาที"]] as const).map(([key, label]) => <label key={key}><input type="checkbox" name={key} defaultChecked={device[key]} /> {label}</label>)}
                  <fieldset className="col-span-full grid gap-3 rounded-xl border border-line bg-surface p-4 sm:grid-cols-2">
                    <legend className="px-2 font-bold">ตารางเปิดและพักจอ</legend>
                    <p className="sm:col-span-2 text-sm text-muted">ใช้เวลาไทยทุกวัน เมื่อเปิดตาราง ให้เลือก “ตามตาราง” ในส่วนควบคุมหน้าจอ</p>
                  <label className="sm:col-span-2 text-sm font-semibold">ตารางพักหน้าจอ<select name="displayScheduleEnabled" defaultValue={String(device.displayScheduleEnabled)} className={field}><option value="true">เปิดใช้</option><option value="false">ปิดใช้</option></select></label>
                  <label className="text-sm font-semibold">เวลาเปิดหน้าจอ<input type="time" name="displayOnTime" defaultValue={device.displayOnTime} required className={field} /></label>
                  <label className="text-sm font-semibold">เวลาพักหน้าจอ<input type="time" name="displayOffTime" defaultValue={device.displayOffTime} required className={field} /></label>

                  </fieldset>
                  <fieldset className="col-span-full grid gap-4 rounded-xl border border-line p-4 sm:grid-cols-2">
                    <legend className="px-2 font-bold">การเล่นภาพระหว่างรอสแกน</legend>
                    <label className="text-sm font-semibold">ระยะเวลาแสดงแต่ละภาพ (วินาที)
                      <input type="number" name="slideSeconds" min={2} max={300} step={1} required defaultValue={device.slideSeconds} className={field} />
                    </label>
                    <p className="self-end pb-2 text-sm text-muted">ตั้งได้ 2–300 วินาที เมื่อถึงภาพสุดท้ายจะวนกลับไปภาพแรก</p>
                  <fieldset className="sm:col-span-2">
                    <legend className="mb-2 font-semibold">ภาพพักจอตามลำดับที่เล่น</legend>
                    {device.slides.length ? <ol className="grid grid-cols-2 gap-3">
                      {device.slides.map((slide, index) => <li key={slide.id} className="overflow-hidden rounded-lg border border-line">
                        <Image src={`/api/scanner/slides/${slide.id}?preview=manage`} alt={`ภาพพักจอลำดับที่ ${index + 1}`} width={640} height={360} unoptimized className="aspect-video w-full bg-surface object-contain" />
                        <label className="flex min-h-11 items-center gap-2 px-2 text-sm"><input type="checkbox" name="removeSlide" value={slide.id} /> ลบภาพที่ {index + 1}</label>
                      </li>)}
                    </ol> : <p className="text-sm text-muted">เครื่องนี้ยังไม่มีภาพพักจอ</p>}
                  </fieldset>
                  <SlideFilePicker />
                  {device.slides.length > 0 && <label><input type="checkbox" name="clearSlides" /> ล้างชุดภาพพักจอ</label>}
                  </fieldset>
                </DeviceSettingsDialog>
                {user.role === "ADMIN" && <details className="mt-3"><summary className="cursor-pointer text-sm font-semibold text-danger">ลบเครื่อง</summary>
                  <form action={removeScannerDevice} className="mt-2 flex flex-wrap items-center gap-3"><input type="hidden" name="id" value={device.id} />
                    <label><input type="checkbox" name="confirm" required /> ยืนยันนำเครื่องนี้ออกและหยุดรับข้อมูล โดยเก็บประวัติเดิม</label>
                    <Button variant="outline">ยืนยันลบเครื่อง</Button></form></details>}
                <DisplayControlPreview id={device.id} name={device.name} current={device.displayOverride}
                  scheduled={device.displayScheduleEnabled} on={device.displayOnTime} off={device.displayOffTime}
                  scanTime={scanTime} slideIds={device.slides.map(({ id }) => id)} showName={device.showStudentName} showTime={device.showScanTime} />
                  </div>
                </details>
              </li>
            );
          })}
              </ul>
            </section>
          ))}
          </div>
          <aside aria-label="ตารางเวลาโรงเรียน" className="rounded-2xl border border-line bg-card p-5">
            <h2 className="text-xl font-bold">เวลาสแกนของโรงเรียน</h2>
            <p className="mt-1 text-sm text-muted">ใช้เวลาไทยกับทุกเครื่อง สำหรับบันทึกเข้าโรงเรียนและกำหนดช่วงแสดงผลในโหมดรายงาน Kiosk</p>
            <dl className="mt-4 divide-y divide-line border-y border-line text-sm">
              {[
                ["เริ่มสแกน", scanTime.scanStartTime],
                ["เริ่มนับว่าสาย", scanTime.lateAfterTime],
                ["เวลากลับบ้าน", scanTime.dismissalTime],
              ].map(([label, time]) => (
                <div key={label} className="flex items-baseline justify-between gap-3 py-2.5">
                  <dt className="text-muted">{label}</dt>
                  <dd className="font-semibold tabular-nums text-ink-strong">{time ? `${time} น.` : "ยังไม่ได้กำหนด"}</dd>
                </div>
              ))}
            </dl>
            {user.role === "ADMIN" && (
              <DeviceSettingsDialog title="เวลาสแกนของโรงเรียน" description="เลือกเวลาไทยสำหรับทุกเครื่อง และช่วงแสดงผลของโหมดรายงาน Kiosk" action={saveScannerTime}>
                <label className="text-sm font-semibold">เริ่มสแกน<input type="time" name="scanStartTime" defaultValue={scanTime.scanStartTime} required className={field} /></label>
                <label className="text-sm font-semibold">เริ่มนับว่าสาย<input type="time" name="lateAfterTime" defaultValue={scanTime.lateAfterTime} required className={field} /></label>
                <label className="text-sm font-semibold">เวลากลับบ้าน<input type="time" name="dismissalTime" defaultValue={scanTime.dismissalTime ?? ""} className={field} /></label>
              </DeviceSettingsDialog>
            )}
          </aside>
        </div>
    </>
  );
}
