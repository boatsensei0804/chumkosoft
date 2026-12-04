"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition, type FormEvent } from "react";
import { ChevronDown, Plus, RefreshCw, ScanLine, Settings2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { AdmsUploadResult, UploadHistory } from "@/features/faces/zkteco-upload-result";
import { scannerQueueHref, type ScannerQueueFilter } from "@/features/faces/zkteco-queue-view";
import { idleAction } from "@/types/form";
import { manageAdmsDevice, retryFailedAdmsQueueAction } from "./actions";
import LiveVerificationDialog from "./live-verification-dialog";
import UserIdCheckDialog from "./user-id-check-dialog";
import DisplayModeButtons from "@/features/kiosk/components/display-mode-buttons";

type ScanRecord = {
  id: string;
  studentCode: string | null;
  studentName: string | null;
  capturedAt: Date;
  receivedAt: Date;
  direction: "in" | "out";
  duplicate: boolean;
};

type Device = {
  id: string;
  name: string;
  location: string;
  serial: string;
  enabled: boolean;
  kioskUserId: string;
  kioskActive: boolean;
  allowedIps: string[] | null;
  lastSeen: Date | null;
  lastSync: Date | null;
  lastUpload: Date | null;
  lastUploadResult: AdmsUploadResult | null;
  uploads: UploadHistory;
  pendingQueueCount: number;
  processingQueueCount: number;
  failedQueueCount: number;
  doneQueueCount: number;
  records: ScanRecord[];
};

type DisplayAccount = { id: string; email: string };

const format = new Intl.DateTimeFormat("th-TH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bangkok" });
const formatQueueTime = new Intl.DateTimeFormat("th-TH", { dateStyle: "medium", timeStyle: "medium", timeZone: "Asia/Bangkok" });
const timestamp = (date: Date | null) => date ? format.format(date) : "—";
const queueTimestamp = (date: Date) => `${formatQueueTime.format(date)}.${String(date.getMilliseconds()).padStart(3, "0")}`;
const selectClass = "h-11 w-full min-w-0 rounded-lg border border-input bg-card px-3 text-sm";

const uploadLabels = {
  synced: "รับบันทึกเข้า–ออกโรงเรียนแล้ว",
  before_mapping: "รายการเก่าจากก่อนเปลี่ยนวิธีตรวจรหัส",
  invalid_body: "ข้อมูลที่เครื่องส่งมาว่างหรืออ่านไม่ได้",
  invalid_row: "รูปแบบบันทึกไม่ถูกต้อง",
  invalid_timestamp: "วันที่หรือเวลาที่เครื่องส่งมาไม่ถูกต้อง",
  ambiguous_pin: "พบรหัสนักเรียนที่ตรงกันมากกว่าหนึ่งรายการ",
  unmapped_pin: "ไม่พบรหัสนักเรียนที่ตรงกับ User ID โปรดตรวจเลขที่ตั้งไว้บนเครื่อง",
  attendance_rule: "ไม่ผ่านเงื่อนไขเช็กชื่อ เช่น ความยินยอม การลงทะเบียน หรือเวลาสแกน",
  unavailable: "ระบบรับบันทึกขัดข้อง",
  status_or_verification: "สถานะเข้า–ออกหรือวิธียืนยันตัวตนอยู่นอกเงื่อนไขของระบบ",
} satisfies Record<AdmsUploadResult["outcome"], string>;

const queueStatus: Record<string, { label: string; className: string }> = {
  PENDING: { label: "รอประมวลผล", className: "bg-warning-soft text-warning" },
  PROCESSING: { label: "กำลังประมวลผล", className: "bg-brand-soft text-brand-ink" },
  FAILED: { label: "ผิดพลาด · ต้องตรวจ", className: "bg-danger-soft text-danger" },
  DONE: { label: "ประมวลผลแล้ว", className: "bg-success-soft text-success" },
};

type QueueView = {
  filter: ScannerQueueFilter;
  open: boolean;
  page: number;
  pages: number;
  items: { id: string; status: string; attempts: number; lastError: string | null; receivedAt: Date; processedAt: Date | null; payload: string }[];
};

function QueueStatusFilters({ device, filter }: {
  device: Device;
  filter: ScannerQueueFilter;
}) {
  const options: { id: ScannerQueueFilter; label: string; count: number; className: string }[] = [
    { id: "ALL", label: "ทั้งหมด", count: device.pendingQueueCount + device.processingQueueCount + device.failedQueueCount + device.doneQueueCount, className: "bg-surface text-ink-strong" },
    { id: "PENDING", label: "รอประมวลผล", count: device.pendingQueueCount, className: "bg-warning-soft text-warning" },
    { id: "PROCESSING", label: "กำลังประมวลผล", count: device.processingQueueCount, className: "bg-brand-soft text-brand-ink" },
    { id: "FAILED", label: "ผิดพลาด", count: device.failedQueueCount, className: "bg-danger-soft text-danger" },
    { id: "DONE", label: "ประมวลผลแล้ว", count: device.doneQueueCount, className: "bg-success-soft text-success" },
  ];
  return <>
    <p className="mt-3 text-xs text-muted">แตะสถานะเพื่อกรองรายการด้านล่าง</p>
    <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3 2xl:grid-cols-5">
      {options.map(({ id, label, count, className }) => <Link key={id} href={scannerQueueHref(device.id, id)} prefetch={false} scroll={false} aria-current={filter === id ? "true" : undefined} className={`rounded-lg px-3 py-2 text-left ${className} ${filter === id ? "ring-2 ring-brand ring-offset-1" : ""}`}>
        <span className="block text-xs font-semibold">{label}</span>
        <span className="mt-0.5 block text-lg font-bold tabular-nums">{count.toLocaleString("th-TH")} ชุด</span>
      </Link>)}
    </div>
  </>;
}

function QueueItemsList({ items }: { items: QueueView["items"] }) {
  if (!items.length) return <p className="mt-3 rounded-lg bg-surface px-3 py-3 text-sm text-muted">ไม่มีรายการในสถานะที่เลือก</p>;

  return <ol className="mt-3 space-y-2">
    {items.map((item) => {
      const state = queueStatus[item.status] ?? { label: item.status, className: "bg-surface text-muted" };
      const rows = item.payload.split(/\r?\n/u).filter((line) => line.trim());
      return <li key={item.id} className="overflow-hidden rounded-lg border border-line">
        <details>
          <summary className="flex min-h-11 cursor-pointer flex-wrap items-center gap-2 px-3 py-2">
            <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${state.className}`}>{state.label}</span>
            <time dateTime={item.receivedAt.toISOString()} className="text-xs tabular-nums text-muted">รับเมื่อ {queueTimestamp(item.receivedAt)}</time>
            <span className="text-xs text-muted">{rows.length} รายการ · ลองประมวลผล {item.attempts} ครั้ง</span>
          </summary>
          <div className="space-y-2 border-t border-line bg-surface px-3 py-2">
            {item.processedAt && <time dateTime={item.processedAt.toISOString()} className="block text-xs tabular-nums text-muted">ประมวลผลเมื่อ {queueTimestamp(item.processedAt)}</time>}
            {item.lastError && <p className="wrap-anywhere rounded-md bg-danger-soft px-2 py-1 text-xs text-danger">สาเหตุ: {item.lastError}</p>}
            <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-all rounded-md bg-card p-2 text-xs">{item.payload || "ไม่มีข้อมูลคงเหลือในชุดนี้"}</pre>
          </div>
        </details>
      </li>;
    })}
  </ol>;
}

function status(device: Device, now: number) {
  if (!device.enabled) return { label: "หยุดรับบันทึก", className: "bg-surface text-muted" };
  if (!device.kioskActive) return { label: "สิทธิ์เปิดจอไม่พร้อม", className: "bg-warning-soft text-warning" };
  if (!device.lastSeen) return { label: "รอเครื่องติดต่อ", className: "bg-surface text-muted" };
  if (now - device.lastSeen.getTime() > 120_000) return { label: "ออฟไลน์", className: "bg-warning-soft text-warning" };
  return { label: "ออนไลน์", className: "bg-success-soft text-success" };
}

export default function ZktecoRegistry({ devices, kiosks, inheritedIps, now, selectedDeviceId, queue }: {
  devices: Device[];
  kiosks: DisplayAccount[];
  inheritedIps: string[];
  now: number;
  selectedDeviceId?: string;
  queue: QueueView;
}) {
  const [statusMessage, setStatusMessage] = useState<typeof idleAction | null>(null);
  const [editor, setEditor] = useState<Device | "new" | null>(null);
  const [refreshing, startRefresh] = useTransition();
  const [updating, startUpdate] = useTransition();
  const trigger = useRef<HTMLButtonElement>(null);
  const router = useRouter();

  function update(form: FormData) {
    startUpdate(async () => setStatusMessage(await manageAdmsDevice(idleAction, form)));
  }

  return (
    <section id="zkteco" className="min-w-0 scroll-mt-24 overflow-hidden rounded-2xl border border-line bg-card" aria-labelledby="scanner-registry-heading">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-4 sm:px-5">
        <div>
          <h2 id="scanner-registry-heading" className="text-lg font-bold text-ink-strong">เครื่องสแกน ZKTeco</h2>
          <p className="mt-1 text-sm text-muted">ใช้รหัสนักเรียนเป็น User ID บนเครื่อง</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {devices.length > 0 && (
            <Button type="button" variant="outline" className="h-11" disabled={refreshing} onClick={() => startRefresh(() => router.refresh())}>
              <RefreshCw aria-hidden="true" className={refreshing ? "motion-safe:animate-spin" : undefined} />
              {refreshing ? "กำลังรีเฟรช…" : "รีเฟรชสถานะ"}
            </Button>
          )}
          <Button type="button" className="h-11" onClick={(event) => { trigger.current = event.currentTarget; setEditor("new"); }}>
            <Plus aria-hidden="true" /> เพิ่มเครื่อง
          </Button>
        </div>
      </header>

      {statusMessage?.message && (
        <p role={statusMessage.ok ? "status" : "alert"} className={`mx-4 mt-4 rounded-xl px-4 py-3 text-sm ${statusMessage.ok ? "bg-success-soft text-success" : "bg-danger-soft text-danger"}`}>
          {statusMessage.message}
        </p>
      )}

      {devices.length ? (() => {
        const selected = devices.find((device) => device.id === selectedDeviceId) ?? devices[0];
        const selectedStatus = status(selected, now);
        return <div className="grid items-start min-[1400px]:grid-cols-[minmax(12rem,0.32fr)_minmax(0,1fr)]">
          <nav aria-label="เลือกเครื่องสแกน" className="min-w-0 border-b border-line bg-surface p-3 min-[1400px]:self-stretch min-[1400px]:border-r min-[1400px]:border-b-0">
            <h3 className="px-2 pb-2 text-sm font-bold text-ink-strong">เครื่องที่ลงทะเบียน <span className="font-normal text-muted">({devices.length})</span></h3>
            <ul className="flex gap-2 overflow-x-auto pb-1 min-[1400px]:max-h-[60vh] min-[1400px]:flex-col min-[1400px]:overflow-y-auto">
              {devices.map((device) => {
                const current = status(device, now);
                const active = selected.id === device.id;
                return <li key={device.id} className="min-w-48 shrink-0 min-[1400px]:min-w-0">
                  <Link href={`?scanner=${encodeURIComponent(device.id)}`} scroll={false} prefetch={false} aria-current={active ? "true" : undefined} className={`block w-full rounded-xl border p-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${active ? "border-brand bg-brand-soft" : "border-line bg-card hover:bg-surface"}`}>
                    <span className="flex items-start gap-2">
                      <ScanLine className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden="true" />
                      <span className="min-w-0 flex-1">
                        <span className="block wrap-anywhere text-sm font-semibold text-ink-strong">{device.name}</span>
                        <span className="mt-0.5 block truncate text-xs text-muted">{device.location || "ยังไม่ระบุจุดติดตั้ง"}</span>
                      </span>
                      <span aria-label={current.label} className={`mt-1 size-2.5 shrink-0 rounded-full ${current.className.includes("success") ? "bg-success" : current.className.includes("warning") ? "bg-warning" : "bg-line-strong"}`} />
                    </span>
                    <span className="mt-2 flex flex-wrap gap-1.5 pl-6 text-[11px] text-muted">
                      <span>{current.label}</span>
                      {device.pendingQueueCount > 0 && <span className="rounded-full bg-warning-soft px-2 text-warning">รอ {device.pendingQueueCount}</span>}
                      {device.failedQueueCount > 0 && <span className="rounded-full bg-danger-soft px-2 text-danger">ผิดพลาด {device.failedQueueCount}</span>}
                    </span>
                  </Link>
                </li>;
              })}
            </ul>
          </nav>

          <article key={selected.id} id={`scanner-${selected.id}`} tabIndex={-1} className="scroll-mt-24 min-w-0 space-y-4 p-4 sm:p-5">
            <header className="flex flex-wrap items-start gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand-ink"><ScanLine className="size-5" aria-hidden="true" /></span>
              <div className="min-w-0 flex-1 basis-32">
                <h3 className="wrap-anywhere text-base font-bold text-ink-strong">{selected.name}</h3>
                <p className="wrap-anywhere text-sm text-muted">{selected.location || "ยังไม่ระบุจุดติดตั้ง"} · Serial {selected.serial}</p>
              </div>
              <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${selectedStatus.className}`}>{selectedStatus.label}</span>
            </header>

            <dl className="grid gap-3 rounded-xl bg-surface px-4 py-3 text-sm sm:grid-cols-2">
              <div><dt className="text-xs text-muted">ติดต่อครั้งล่าสุด</dt><dd className="mt-1 tabular-nums">{timestamp(selected.lastSeen)}</dd></div>
              <div><dt className="text-xs text-muted">ซิงก์บันทึกล่าสุด</dt><dd className="mt-1 tabular-nums">{timestamp(selected.lastSync)}</dd></div>
              <div className="min-w-0 sm:col-span-2"><dt className="text-xs text-muted">เครือข่ายที่อนุญาต</dt><dd className="mt-1 wrap-anywhere">{selected.allowedIps === null ? "ใช้ค่าเดิมของโรงเรียน" : selected.allowedIps.join(" · ") || "ไม่มีเครือข่ายที่อนุญาต"}</dd></div>
            </dl>

            {selected.kioskActive && (
              <div className="flex flex-wrap items-start gap-2">
                <DisplayModeButtons deviceId={selected.id} from="points" />
                <Button asChild variant="outline" className="h-11">
                  <Link href={`/kiosk/login?device=${selected.id}`} target="_blank" rel="noopener">เข้าสู่จอจากเครื่องอื่น</Link>
                </Button>
              </div>
            )}

            <ScanRecords device={selected} queue={queue} />

            <details className="group rounded-xl border border-line">
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 font-semibold text-ink-strong [&::-webkit-details-marker]:hidden">
                ทดสอบและตั้งค่าเครื่อง
                <ChevronDown className="size-4 shrink-0 text-brand group-open:rotate-180" aria-hidden="true" />
              </summary>
              <div className="flex flex-wrap gap-2 border-t border-line p-4">
                {selected.enabled && selected.kioskActive && <LiveVerificationDialog deviceId={selected.id} deviceName={selected.name} />}
                <UserIdCheckDialog deviceId={selected.id} deviceName={selected.name} />
                <Button type="button" variant="outline" className="h-11" onClick={(event) => { trigger.current = event.currentTarget; setEditor(selected); }}><Settings2 aria-hidden="true" /> ตั้งค่าเครื่อง</Button>
                <form action={update}>
                  <input type="hidden" name="id" value={selected.id} />
                  <input type="hidden" name="operation" value={selected.enabled ? "disable" : "enable"} />
                  <Button type="submit" variant="outline" className="h-11" disabled={updating}>{selected.enabled ? "หยุดรับบันทึก" : "เปิดรับบันทึก"}</Button>
                </form>
              </div>
            </details>
          </article>
        </div>;
      })() : <p className="p-5 text-sm text-muted">ยังไม่มีเครื่อง ZKTeco ที่ลงทะเบียน</p>}

      {editor !== null && (
        <DeviceEditor
          device={editor === "new" ? undefined : editor}
          accounts={kiosks}
          inheritedIps={inheritedIps}
          onClose={() => setEditor(null)}
          onSave={(result) => { setStatusMessage(result); setEditor(null); }}
          restoreFocus={() => trigger.current?.focus()}
        />
      )}
    </section>
  );
}

function ScanRecords({ device, queue }: { device: Device; queue: QueueView }) {
  const [retrying, startRetry] = useTransition();
  const [retryMessage, setRetryMessage] = useState("");
  const router = useRouter();
  const upload = device.lastUploadResult;
  const uploadMessage = device.lastUpload ? upload ? uploadLabels[upload.outcome] : "ได้รับข้อมูลจากเครื่องแล้ว" : "ยังไม่พบการส่งบันทึก";
  return (
    <div className="space-y-4">
      <section aria-label="บันทึกเข้า–ออกล่าสุด" className="overflow-hidden rounded-xl border border-line">
        <header className="bg-surface px-4 py-3">
          <h4 className="font-bold text-ink-strong">บันทึกเข้า–ออกล่าสุด</h4>
          <p className="mt-1 text-xs text-muted">{uploadMessage}{device.lastUpload && ` · ${timestamp(device.lastUpload)}`}</p>
        </header>
        {device.records.length ? (
          <div tabIndex={0} role="region" aria-label={`ตารางบันทึกเข้า–ออก ${device.name}`} className="max-h-72 overflow-auto border-t border-line focus-visible:-outline-offset-2">
            <table className="w-full min-w-[36rem] border-collapse text-left text-sm">
              <caption className="sr-only">รายการเข้า–ออกล่าสุดจาก {device.name} สูงสุด 20 รายการ</caption>
              <thead className="sticky top-0 bg-surface-2 text-muted">
                <tr>
                  {["เวลาสแกน", "นักเรียน", "ประเภท", "ผลรับบันทึก", "เวลาที่ระบบรับ"].map((name) => (
                    <th key={name} scope="col" className="px-3 py-2 font-semibold">{name}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {device.records.map((record) => (
                  <tr key={record.id}>
                    <td className="px-3 py-2 whitespace-nowrap"><time dateTime={record.capturedAt.toISOString()}>{timestamp(record.capturedAt)}</time></td>
                    <td className="px-3 py-2">
                      <span className="block wrap-anywhere font-medium">{record.studentName ?? "ไม่พบข้อมูลนักเรียนปัจจุบัน"}</span>
                      {record.studentCode && <span className="block text-xs text-muted">{record.studentCode}</span>}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">{record.direction === "in" ? "เข้าโรงเรียน" : "ออกโรงเรียน"}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{record.duplicate ? "มีบันทึกแล้ว" : "บันทึกสำเร็จ"}</td>
                    <td className="px-3 py-2 whitespace-nowrap"><time dateTime={record.receivedAt.toISOString()}>{timestamp(record.receivedAt)}</time></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="border-t border-line px-4 py-4 text-sm text-muted">ยังไม่มีรายการเข้า–ออกจากเครื่องนี้</p>}
      </section>
      <details id={`queue-details-${device.id}`} open={queue.open || undefined} className="group scroll-mt-24 rounded-xl border border-line">
        <summary className="flex min-h-11 cursor-pointer list-none flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 [&::-webkit-details-marker]:hidden">
          <span className="font-semibold text-ink-strong">คิวรับข้อมูล</span>
          <span className="flex flex-1 flex-wrap gap-x-3 gap-y-1 text-xs text-muted">
            <span>รอ {device.pendingQueueCount}</span>
            <span>กำลังประมวลผล {device.processingQueueCount}</span>
            <span className={device.failedQueueCount ? "font-semibold text-danger" : undefined}>ผิดพลาด {device.failedQueueCount}</span>
          </span>
          <ChevronDown className="ml-auto size-4 shrink-0 text-brand group-open:rotate-180" aria-hidden="true" />
        </summary>
        <div className="border-t border-line p-4">
          {device.failedQueueCount > 0 && <div className="my-3 flex flex-wrap items-center gap-3 rounded-lg bg-danger-soft px-3 py-2 text-danger">
            <span className="text-xs font-semibold">มีข้อมูลในคิวที่ประมวลผลไม่สำเร็จ</span>
            <button type="button" disabled={retrying} onClick={() => startRetry(async () => {
              const result = await retryFailedAdmsQueueAction(device.id);
              setRetryMessage(result.message);
              router.refresh();
            })} className="min-h-9 rounded-lg border border-danger/30 bg-card px-3 text-xs font-semibold disabled:opacity-50">{retrying ? "กำลังนำกลับเข้าคิว…" : "ลองประมวลผลซ้ำ"}</button>
          </div>}
          {retryMessage && <p role="status" className="my-2 text-sm text-ink-strong">{retryMessage}</p>}
          <QueueStatusFilters device={device} filter={queue.filter} />
          <div className="max-h-72 overflow-auto"><QueueItemsList items={queue.items} /></div>
          {queue.pages > 1 && <nav aria-label="หน้ารายการคิว" className="mt-3 flex flex-wrap items-center gap-2 text-sm">
            <span className="mr-auto text-muted">หน้า {queue.page} จาก {queue.pages}</span>
            {queue.page > 1 && <Button asChild variant="outline" size="sm"><Link prefetch={false} href={scannerQueueHref(device.id, queue.filter, queue.page - 1)}>หน้าก่อนหน้า</Link></Button>}
            {queue.page < queue.pages && <Button asChild variant="outline" size="sm"><Link prefetch={false} href={scannerQueueHref(device.id, queue.filter, queue.page + 1)}>หน้าถัดไป</Link></Button>}
          </nav>}
        </div>
      </details>
      <details className="group rounded-xl border border-line">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 font-semibold text-ink-strong [&::-webkit-details-marker]:hidden">
          ข้อมูลดิบจากเครื่อง (ATTLOG)
          <ChevronDown className="size-4 shrink-0 text-brand group-open:rotate-180" aria-hidden="true" />
        </summary>
        <div className="max-h-72 overflow-auto border-t border-line px-4 py-3 text-sm">
          <p className="mb-2 text-xs text-muted">100 ชุดล่าสุด แสดงสูงสุด 20 แถวต่อชุด</p>
          {device.uploads.length === 0 && <p>รอเครื่องส่งบันทึกชุดใหม่</p>}
          {device.uploads.map((batch, index) => <details key={batch.at + index} className="border-b border-line py-2">
            <summary className="cursor-pointer">{timestamp(new Date(batch.at + (/Z$|[+-]\d\d:\d\d$/.test(batch.at) ? "" : "Z")))} · {uploadLabels[batch.result.outcome]}</summary>
            {batch.rows.length ? <table className="w-full text-left"><thead><tr>{["เวลาที่เครื่องบันทึก", "User ID", "Status", "วิธีสแกน"].map(label => <th key={label}>{label}</th>)}</tr></thead>
            <tbody>{batch.rows.map((row, i) => <tr key={i}><td>{row.timestamp}</td><td>{row.pin}</td><td>{row.status}</td><td>{row.verification === "15" ? "ใบหน้า (15)" : row.verification === "1" ? "ลายนิ้วมือ (1)" : row.verification}</td></tr>)}</tbody></table> : <p>ไม่มีแถวข้อมูลที่อ่านได้</p>}
          </details>)}
        </div>
      {upload?.outcome === "status_or_verification" && <p className="border-t border-line px-4 py-2 text-xs text-muted">Status {upload.status ?? "—"} · Verify {upload.verification ?? "—"}</p>}
      </details>
    </div>
  );
}

function DeviceEditor({ device, accounts, inheritedIps, onClose, onSave, restoreFocus }: {
  device?: Device;
  accounts: DisplayAccount[];
  inheritedIps: string[];
  onClose: () => void;
  onSave: (result: typeof idleAction) => void;
  restoreFocus: () => void;
}) {
  const [networkMode, setNetworkMode] = useState(device?.allowedIps ? "custom" : "inherit");
  const initialAccount = accounts.find(({ id }) => id === device?.kioskUserId)?.id ?? (accounts.length ? "" : "create");
  const [accountId, setAccountId] = useState(initialAccount);
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    startTransition(async () => {
      const result = await manageAdmsDevice(idleAction, form);
      if (result.ok) onSave(result);
      else setMessage(result.message ?? "บันทึกเครื่องไม่สำเร็จ กรุณาตรวจข้อมูลอีกครั้ง");
    });
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !pending) onClose(); }}>
      <DialogContent className="sm:max-w-xl" onCloseAutoFocus={(event) => { event.preventDefault(); restoreFocus(); }}>
        <DialogHeader>
          <DialogTitle className="wrap-anywhere">{device ? `ตั้งค่า ${device.name}` : "เพิ่มเครื่องสแกน ZKTeco"}</DialogTitle>
          <DialogDescription>กรอกข้อมูลเครื่อง เครือข่ายที่ใช้รับบันทึก และสิทธิ์สำหรับจอแสดงผล</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <input type="hidden" name="operation" value="save" />
          {device && <input type="hidden" name="id" value={device.id} />}
          <fieldset disabled={pending} className="grid min-w-0 gap-3 sm:grid-cols-2">
            <div className="space-y-1"><Label htmlFor="adms-name">ชื่อเครื่อง</Label>
              <Input id="adms-name" name="name" className="h-11" maxLength={80} defaultValue={device?.name} placeholder="MB10-VL ประตูหน้า" required />
            </div>
            <div className="space-y-1"><Label htmlFor="adms-location">จุดติดตั้ง</Label>
              <Input id="adms-location" name="location" className="h-11" maxLength={100} defaultValue={device?.location} placeholder="ประตูโรงเรียน" required />
            </div>
            <div className="space-y-1"><Label htmlFor="adms-serial">เลข Serial</Label>
              <Input id="adms-serial" name="serial" className="h-11" pattern={String.raw`[A-Za-z0-9\-]{1,64}`} maxLength={64} defaultValue={device?.serial} readOnly={Boolean(device)} required />
            </div>
            <div className="space-y-1">
              <Label htmlFor="adms-kiosk">สิทธิ์เปิดจอแสดงผล</Label>
              <select id="adms-kiosk" name="kioskUserId" value={accountId} onChange={(event) => setAccountId(event.target.value)} className={selectClass} required>
                <option value="">เลือกบัญชีสำหรับเปิดจอ</option>
                {accounts.map(({ id, email }) => <option value={id} key={id}>{email}</option>)}
                <option value="create">สร้างบัญชีใหม่สำหรับเครื่องนี้</option>
              </select>
            </div>
            {accountId === "create" && (
              <>
                <div className="space-y-1"><Label htmlFor="adms-kiosk-email">อีเมลสำหรับเปิดจอ</Label>
                  <Input id="adms-kiosk-email" name="kioskEmail" type="email" className="h-11" maxLength={150} autoComplete="off" required />
                </div>
                <div className="space-y-1"><Label htmlFor="adms-kiosk-password">รหัสผ่านสำหรับเปิดจอ</Label>
                  <Input id="adms-kiosk-password" name="kioskPassword" type="password" className="h-11" minLength={8} maxLength={100} autoComplete="new-password" required />
                </div>
              </>
            )}
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="adms-network-mode">เครือข่ายที่อนุญาตสำหรับ ZKTeco</Label>
              <select id="adms-network-mode" name="networkMode" value={networkMode} onChange={(event) => setNetworkMode(event.target.value)} className={selectClass}>
                <option value="inherit">ใช้ค่าเดิมของโรงเรียน</option>
                <option value="custom">ระบุ IP เฉพาะเครื่องนี้</option>
              </select>
              {networkMode === "custom" ? (
                <>
                  <Label htmlFor="adms-ips">IP ที่อนุญาต</Label>
                  <Textarea id="adms-ips" name="allowedIpsText" rows={3} maxLength={8000} defaultValue={(device?.allowedIps ?? inheritedIps).join("\n")} required />
                  <p className="text-xs text-muted">ใส่ทีละบรรทัด ใช้ Public IP สำหรับ Tunnel หรือ IP เครื่องสแกนสำหรับ LAN Gateway</p>
                </>
              ) : <p className="wrap-anywhere text-xs text-muted">{inheritedIps.length ? inheritedIps.join(" · ") : "โรงเรียนยังไม่มีรายการ IP สำหรับ Tunnel"}</p>}
            </div>
          </fieldset>
          {message && <p role="alert" className="text-sm text-danger">{message}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={pending} onClick={onClose}>ยกเลิก</Button>
            <Button type="submit" disabled={pending}>{pending ? "กำลังบันทึก…" : device ? "บันทึกการตั้งค่า" : "เพิ่มเครื่อง"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
