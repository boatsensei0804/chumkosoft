"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { CalendarX2, Clock3, Settings2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { reviewAbsenceRoundAction, updateAbsenceSettingsAction } from "@/features/behavior/actions";
import type { getAbsenceSettings } from "@/features/behavior/services/absence-service";
import type { ActionResult } from "@/types/form";

export type AbsenceSettingsData = Awaited<ReturnType<typeof getAbsenceSettings>>;
const field = "min-h-11 min-w-0 rounded-lg border border-line bg-card px-3 py-2 text-sm";
const thaiDate = new Intl.DateTimeFormat("th-TH", { dateStyle: "medium", timeZone: "UTC" });
const displayDate = (date: string) => thaiDate.format(new Date(`${date}T00:00:00Z`));

export default function AbsenceSettings({ data, canManage }: { data: AbsenceSettingsData; canManage: boolean }): React.ReactNode {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [enabled, setEnabled] = useState(data.enabled);
  const [points, setPoints] = useState(String(data.points));
  const [cutoffTime, setCutoffTime] = useState(data.cutoffTime);
  const [dates, setDates] = useState(data.excludedDates);
  const [dateDraft, setDateDraft] = useState("");
  const [feedback, setFeedback] = useState<ActionResult | null>(null);
  const [formFeedback, setFormFeedback] = useState<ActionResult | null>(null);
  const [pending, startTransition] = useTransition();

  function changeOpen(next: boolean): void {
    if (pending) return;
    if (next) {
      setEnabled(data.enabled);
      setPoints(String(data.points));
      setCutoffTime(data.cutoffTime);
      setDates(data.excludedDates);
      setDateDraft("");
      setFormFeedback(null);
    }
    setOpen(next);
  }

  function save(event: React.FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    startTransition(async () => {
      const result = await updateAbsenceSettingsAction({
        enabled, points: Number(points), cutoffTime, excludedDates: [...new Set(dateDraft ? [...dates, dateDraft] : dates)],
      });
      if (result.ok) {
        setOpen(false);
        setFeedback(result);
        router.refresh();
      } else {
        setFormFeedback(result);
      }
    });
  }

  function recheck(date: string): void {
    startTransition(async () => {
      setFeedback(await reviewAbsenceRoundAction(date));
      router.refresh();
    });
  }

  const roundText = data.latest?.completed
    ? `ปิดรอบแล้ว หักคะแนนตอนปิดรอบ ${data.latest.deductions} คน`
    : data.latest ? "รอตรวจสอบการซิงก์ของเครื่อง" : "ยังไม่ปิดรอบวันนี้";

  return <section aria-labelledby="absence-rule-heading" className="min-w-0 rounded-2xl border border-line bg-card p-4 shadow-school-panel sm:p-5">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <CalendarX2 className="size-5 text-brand" aria-hidden="true" />
          <h2 id="absence-rule-heading" className="font-bold text-ink-strong">กฎหักคะแนนขาดเรียน</h2>
          <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${data.enabled ? "bg-success-soft text-success" : "bg-surface text-muted"}`}>{data.enabled ? "เปิดใช้งาน" : "ปิดใช้งาน"}</span>
        </div>
        <p className="mt-2 text-sm text-muted">ตัดรอบ {data.cutoffTime} น. เวลาไทย · หัก {data.points} คะแนนต่อคนต่อวันเรียน</p>
      </div>
      {canManage && <Dialog open={open} onOpenChange={changeOpen}>
        <DialogTrigger asChild><Button variant="outline" className="min-h-11"><Settings2 aria-hidden="true" /> ตั้งค่ากฎ</Button></DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>ตั้งค่าการหักคะแนนขาดเรียน</DialogTitle>
            <DialogDescription>ตั้งเวลาหลังเลิกเรียนและเพิ่มวันหยุดพิเศษของโรงเรียนก่อนเปิดใช้กฎ</DialogDescription>
          </DialogHeader>
          <form className="space-y-4" onSubmit={save}>
            <fieldset disabled={pending} className="space-y-4">
              <label className="flex items-center gap-3 rounded-lg bg-surface p-3 text-sm font-semibold">
                <input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} className="size-5 accent-brand" />
                เปิดหักคะแนนอัตโนมัติ
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="grid min-w-0 gap-1.5 text-sm font-medium">เวลาตัดรอบ
                  <input required type="time" value={cutoffTime} onChange={(event) => setCutoffTime(event.target.value)} className={`w-full ${field}`} />
                </label>
                <label className="grid min-w-0 gap-1.5 text-sm font-medium">จำนวนคะแนนที่หัก
                  <input required type="number" min={1} max={100} value={points} onChange={(event) => setPoints(event.target.value)} className={`w-full ${field}`} />
                </label>
              </div>
              <div className="rounded-lg border border-line p-3">
                <label htmlFor="absence-holiday" className="text-sm font-semibold">วันหยุดของโรงเรียน</label>
                <div className="mt-2 flex flex-wrap items-end gap-2">
                  <input id="absence-holiday" type="date" value={dateDraft} onChange={(event) => setDateDraft(event.target.value)} className={field} />
                  <Button type="button" variant="outline" className="min-h-11" disabled={!dateDraft || dates.length >= 120}
                    onClick={() => { setDates([...new Set([...dates, dateDraft])].sort()); setDateDraft(""); }}>เพิ่มวันหยุด</Button>
                </div>
                {dates.length > 0 && <ul className="mt-3 flex max-h-40 flex-wrap gap-2 overflow-y-auto">
                  {dates.map((date) => <li key={date} className="flex items-center gap-1 rounded-lg bg-surface px-2 text-xs text-muted">
                    {displayDate(date)}
                    <Button type="button" size="icon-sm" variant="ghost" aria-label={`นำวันหยุด ${displayDate(date)} ออก`}
                      onClick={() => setDates(dates.filter((value) => value !== date))}><X aria-hidden="true" /></Button>
                  </li>)}
                </ul>}
              </div>
            </fieldset>
            {formFeedback && <p role="alert" className="text-sm text-danger">{formFeedback.message}</p>}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => changeOpen(false)} disabled={pending} className="min-h-11">ยกเลิก</Button>
              <Button type="submit" disabled={pending} className="min-h-11">{pending ? "กำลังบันทึก…" : "บันทึกกฎ"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>}
    </div>
    <p className="mt-3 text-sm leading-relaxed text-muted">
      ก่อนตัดรอบ นักเรียนที่ยังไม่สแกนจะแสดงว่ายังไม่มีบันทึกเข้าโรงเรียน ระบบตรวจเฉพาะวันจันทร์–ศุกร์ที่ห้องมีคาบเรียน ข้ามวันหยุด นักเรียนที่มีใบลาอนุมัติ ครูยืนยันสถานะแล้ว หรือยังไม่ได้บันทึกความยินยอมให้สแกนใบหน้า หากผลเข้าโรงเรียนส่งมาทีหลัง ระบบคืนคะแนนให้อัตโนมัติ
    </p>
    {data.enabled && <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-brand-softer px-3 py-2">
      <p className="flex items-center gap-2 text-sm text-brand-ink"><Clock3 className="size-4 shrink-0" aria-hidden="true" />{displayDate(data.today)} · {roundText}</p>
      {canManage && !data.latest?.completed && <div className="flex flex-wrap gap-2">
        {data.latest && <Button asChild variant="ghost" className="min-h-11"><Link href="/dashboard/kiosk">ดูสถานะเครื่อง</Link></Button>}
        <Button type="button" variant="outline" className="min-h-11" disabled={pending} onClick={() => recheck(data.today)}>ตรวจรอบวันนี้</Button>
      </div>}
    </div>}
    {data.held.some((date) => date !== data.today) && <details className="mt-3 text-sm text-ink">
      <summary className="min-h-10 cursor-pointer py-2 text-brand-ink">รอบที่ผ่านมาและยังรอตรวจ</summary>
      <ul className="divide-y divide-line rounded-lg border border-line px-3">
        {data.held.filter((date) => date !== data.today).map((date) => <li key={date} className="flex flex-wrap items-center justify-between gap-2 py-2">
          <span>{displayDate(date)} · รอตรวจการซิงก์</span>
          {canManage && data.enabled && <Button type="button" variant="outline" className="min-h-11" disabled={pending} onClick={() => recheck(date)}>ตรวจซ้ำ</Button>}
        </li>)}
      </ul>
    </details>}
    {feedback && <p role="status" className={`mt-3 text-sm ${feedback.ok ? "text-success" : "text-danger"}`}>{feedback.message}</p>}
  </section>;
}
