import Link from "next/link";
import { Fingerprint, ScanFace, UsersRound } from "lucide-react";
import StatusDistribution from "@/components/ui/status-distribution";
import { Button } from "@/components/ui/button";
import { getVerificationCoverage } from "@/features/faces/services/zkteco-verification-coverage";
import ScannerInventoryForm from "@/app/scanner-devices/zkteco/inventory-form";
import SemanticStatusBadge from "@/components/ui/semantic-status-badge";

export default async function ScannerVerificationCoverage({ deviceId }: { deviceId?: string }) {
  const { devices, selected, rooms } = await getVerificationCoverage(deviceId);
  return (
    <section aria-labelledby="scanner-coverage-title" className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-line bg-card p-4 sm:p-5">
        <div className="min-w-0">
          <h2 id="scanner-coverage-title" className="text-lg font-bold text-ink-strong">สถานะการยืนยันรายห้อง</h2>
          <p className="mt-1 max-w-[65ch] text-sm text-muted">เทียบ User ID จากรายการที่นำเข้ากับทะเบียนรายห้อง และแสดงผลทดสอบใบหน้าหรือลายนิ้วมือแยกกัน</p>
        </div>
        <form action="/dashboard/kiosk" className="flex w-full flex-wrap items-end gap-2 sm:w-auto">
          <input type="hidden" name="view" value="verification" />
          <label className="grid min-w-0 flex-1 gap-1 text-xs font-medium text-muted">เครื่องสแกน
            <select name="device" defaultValue={selected?.id ?? ""} className="h-11 w-full max-w-60 rounded-lg border border-line bg-card px-2 text-sm text-ink">
              <option value="">ทุกเครื่องที่ลงทะเบียน</option>
              {devices.map((device) => <option value={device.id} key={device.id}>{device.name}</option>)}
            </select>
          </label>
          <Button type="submit" variant="outline" className="min-h-11">ดูผล</Button>
        </form>
      </div>
      {selected ? <ScannerInventoryForm key={selected.id} deviceId={selected.id} inventoryAt={selected.inventoryAt} />
        : <p className="text-sm text-muted">เลือกเครื่องเพื่ออัปเดตรายการ User ID ของเครื่องนั้น</p>}
      {!rooms.length && <p className="rounded-xl border border-line bg-card p-4 text-sm text-muted">ยังไม่มีนักเรียนในภาคเรียนปัจจุบัน</p>}
      <div className="grid items-start gap-3 xl:grid-cols-2">
        {rooms.map((room) => {
          const both = room.students.filter((student) => student.face && student.fingerprint).length;
          const face = room.students.filter((student) => student.face && !student.fingerprint).length;
          const finger = room.students.filter((student) => !student.face && student.fingerprint).length;
          const awaiting = room.students.length - both - face - finger;
          const accounts = room.students.filter((student) => student.account === "present").length;
          const missingAccounts = room.students.filter((student) => student.account === "missing").length;
          return <article key={room.id} className="min-w-0 rounded-2xl border border-line bg-card p-4 sm:p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-bold text-ink-strong">ห้อง {room.code}</h3>
              <span className="inline-flex items-center gap-1.5 text-sm text-brand-ink"><UsersRound className="size-4" aria-hidden="true" />{room.students.length} คน</span>
            </div>
            <p className="mb-3 text-sm text-muted">พบบัญชีในรายการ {accounts} คน · ไม่พบ {missingAccounts} คน · ไม่มีข้อมูลยืนยัน {room.students.length - accounts - missingAccounts} คน</p>
            <StatusDistribution label={`ผลยืนยันห้อง ${room.code}`} unit="คน" items={[
              { label: "ครบทั้งสองวิธี", value: both, tone: "success" },
              { label: "เฉพาะใบหน้า", value: face, tone: "blue" },
              { label: "เฉพาะลายนิ้วมือ", value: finger, tone: "violet" },
              { label: "ยังไม่ยืนยัน", value: awaiting, tone: "slate" },
            ]} />
            <details className="mt-3 border-t border-line">
              <summary className="min-h-11 cursor-pointer py-2.5 text-sm font-semibold text-brand-ink">ดูรายชื่อนักเรียน</summary>
              <ul className="max-h-80 divide-y divide-line overflow-y-auto">
                {room.students.map((student) => <li key={student.code} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                  <span className="wrap-anywhere"><strong>{student.name}</strong> <span className="text-muted">· {student.code}</span></span>
                  <div className="flex flex-wrap gap-1.5">
                    <SemanticStatusBadge tone={student.account === "present" ? "success" : student.account === "missing" ? "warning" : "neutral"}>
                      {student.account === "present" ? "พบบัญชี" : student.account === "missing" ? "ไม่พบในรายการ" : "ยังไม่มีข้อมูลบัญชี"}
                    </SemanticStatusBadge>
                    <SemanticStatusBadge tone={student.face ? "success" : "neutral"}><ScanFace className="size-3.5" aria-hidden="true" /> ใบหน้า {student.face ? "ยืนยันแล้ว" : "ยังไม่ยืนยัน"}</SemanticStatusBadge>
                    <SemanticStatusBadge tone={student.fingerprint ? "success" : "neutral"}><Fingerprint className="size-3.5" aria-hidden="true" /> นิ้ว {student.fingerprint ? "ยืนยันแล้ว" : "ยังไม่ยืนยัน"}</SemanticStatusBadge>
                  </div>
                </li>)}
              </ul>
            </details>
          </article>;
        })}
      </div>
      <Link href="/dashboard/kiosk#zkteco" className="inline-flex min-h-11 items-center text-sm font-semibold text-brand-ink underline-offset-4 hover:underline">ไปทดสอบจากเครื่อง ZKTeco</Link>
    </section>
  );
}
