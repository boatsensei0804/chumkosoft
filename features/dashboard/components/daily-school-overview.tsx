"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, BriefcaseMedical, CalendarDays, CircleHelp, Clock3, Search, UserRoundCheck, X } from "lucide-react";
import type { DailyClassSummary } from "@/features/attendance/types";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import StatusDistribution from "@/components/ui/status-distribution";
import { cn } from "@/lib/utils";

const metrics = [
  { key: "present", tone: "success", filter: "PRESENT", label: "มาตรงเวลา", icon: UserRoundCheck, chip: "bg-emerald-100 text-emerald-700" },
  { key: "late", tone: "warning", filter: "LATE", label: "มาสาย", icon: Clock3, chip: "bg-amber-100 text-amber-700" },
  { key: "absent", tone: "danger", filter: "ABSENT", label: "ขาดเรียน", icon: X, chip: "bg-rose-100 text-rose-700" },
  { key: "sickLeave", tone: "blue", filter: "SICK_LEAVE", label: "ลาป่วย", icon: BriefcaseMedical, chip: "bg-sky-100 text-sky-700" },
  { key: "personalLeave", tone: "violet", filter: "PERSONAL_LEAVE", label: "ลากิจ", icon: CalendarDays, chip: "bg-violet-100 text-violet-800" },
  { key: "unchecked", tone: "slate", filter: "unchecked", label: "ยังไม่เช็ก", icon: CircleHelp, chip: "bg-slate-100 text-slate-700" },
] as const;
const number = (value: number) => value.toLocaleString("th-TH");

export default function DailySchoolOverview({ rooms, date, scope, classroomId }: { rooms: DailyClassSummary[]; date: string; scope: string; classroomId?: string }): React.ReactNode {
  const [query, setQuery] = useState("");
  const [attentionOnly, setAttentionOnly] = useState(false);
  const [selected, setSelected] = useState<DailyClassSummary | null>(null);
  const [selectedMetric, setSelectedMetric] = useState<(typeof metrics)[number] | null>(null);
  const metricTrigger = useRef<HTMLButtonElement>(null);
  const total = rooms.reduce((sum, room) => sum + room.total, 0);
  const unchecked = rooms.reduce((sum, room) => sum + room.unchecked, 0);
  const checked = Math.max(0, total - unchecked);
  const pct = total ? Math.round(checked / total * 100) : 0;
  const distribution = metrics.map((metric) => ({ ...metric, value: rooms.reduce((sum, room) => sum + room[metric.key], 0) }));
  const pendingRooms = rooms.filter((room) => room.unchecked > 0).length;
  const visible = rooms.filter((room) => `${room.classroomCode} ${room.gradeLevel}`.includes(query.trim()) && (!attentionOnly || room.unchecked > 0));
  const rosterUrl = (id: string) => `/dashboard/attendance?mode=homeroom&date=${date}&classroom=${encodeURIComponent(id)}`;

  return <div className="space-y-5">
    <section aria-labelledby="daily-attendance-heading" className="@container overflow-hidden rounded-2xl border border-line bg-card shadow-school-panel">
      <header className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-5">
        <div>
          <h2 id="daily-attendance-heading" className="text-lg font-bold text-ink-strong">สรุปเช็กชื่อประจำห้อง</h2>
          <p className="mt-0.5 text-sm text-muted">{scope}</p>
        </div>
        <Button asChild variant="outline" className="h-11">
          <Link href={`/dashboard/attendance?${new URLSearchParams({ mode: "homeroom", date, ...(classroomId ? { classroom: classroomId } : {}) })}#attendance-calendar`}>
            <CalendarDays aria-hidden="true" /> ปฏิทินเช็คชื่อ
          </Link>
        </Button>
      </header>

      <div className="px-4 pb-4 sm:px-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="text-sm font-semibold text-ink">สัดส่วนสถานะการมาเรียน</p>
          <p className="text-xs text-muted">บันทึกแล้ว <strong className="tabular-nums text-ink-strong">{number(checked)} / {number(total)} คน{total > 0 && ` (${pct}%)`}</strong></p>
        </div>
        <StatusDistribution label="สัดส่วนสถานะการมาเรียน" items={distribution} unit="คน" hideLegend className="mt-2.5" />
      </div>

      <div className="grid grid-cols-2 gap-2 border-t border-line p-3 @sm:grid-cols-3 @sm:p-4 @2xl:grid-cols-6">
        {distribution.map((metric) => (
          <button key={metric.key} type="button" aria-haspopup="dialog"
            onClick={(event) => {
              metricTrigger.current = event.currentTarget;
              setSelectedMetric(metric);
            }}
            className={cn(
              "group min-w-0 rounded-xl p-2.5 text-left motion-safe:transition-colors hover:bg-brand-soft focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand",
              metric.key === "unchecked" && metric.value > 0 ? "bg-warning-soft hover:bg-amber-100" : "bg-surface",
            )}>
            <span className={`grid size-8 place-items-center rounded-lg ${metric.chip}`}><metric.icon className="size-4" aria-hidden="true" /></span>
            <span className="mt-2 block text-xs leading-5 font-semibold text-ink">{metric.label}</span>
            <span className="mt-1 flex items-baseline gap-1">
              <span className="text-xl font-bold tabular-nums text-ink-strong">{number(metric.value)}</span>
              <span className="text-xs text-muted">คน</span>
              <ArrowUpRight className="ml-auto size-3 shrink-0 self-center text-muted group-hover:text-brand" aria-hidden="true" />
            </span>
          </button>
        ))}
      </div>
    </section>

    <section aria-labelledby="classroom-tracking-heading" className="@container overflow-hidden rounded-2xl border border-line bg-card shadow-school-panel">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3 sm:px-5">
        <h2 id="classroom-tracking-heading" className="text-base font-bold text-ink-strong">ติดตามรายห้อง</h2>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <Button type="button" variant={attentionOnly ? "secondary" : "outline"} aria-pressed={attentionOnly} onClick={() => setAttentionOnly(!attentionOnly)} className="h-11">
            ยังเช็คไม่ครบ ({number(pendingRooms)})
          </Button>
          <label className="flex min-w-0 flex-1 items-center gap-2 rounded-md border border-line bg-card px-2.5 focus-within:ring-2 focus-within:ring-brand sm:w-40">
            <Search className="size-4 shrink-0 text-muted" aria-hidden="true" />
            <input aria-label="ค้นหาห้องในภาพรวม" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="ค้นหาห้องเรียน" className="h-11 w-full min-w-0 bg-transparent text-base outline-none sm:text-sm" />
          </label>
        </div>
      </header>

      {visible.length ? (
        <div role="region" tabIndex={0} aria-label="ตารางติดตามผลเช็กชื่อรายห้อง" className="max-h-80 overflow-auto focus-visible:-outline-offset-2">
          <table className="w-full text-left text-sm">
            <thead className="sticky top-0 z-10">
              <tr>
                <th scope="col" className="px-4 sm:px-5">ห้องเรียน</th>
                <th scope="col" className="hidden px-2 text-right @lg:table-cell">ทั้งหมด</th>
                <th scope="col" className="hidden px-2 text-right @lg:table-cell">ตรงเวลา</th>
                <th scope="col" className="hidden px-2 text-right @lg:table-cell">มาสาย</th>
                <th scope="col" className="hidden px-2 text-right @lg:table-cell">ขาดเรียน</th>
                <th scope="col" className="px-4 text-right sm:px-5">สถานะเช็กชื่อ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {visible.map((room) => {
                const roomPct = room.total ? Math.round((room.total - room.unchecked) / room.total * 100) : 0;
                return (
                  <tr key={room.classroomId}>
                    <td className="px-4 sm:px-5">
                      <button type="button" aria-haspopup="dialog" onClick={() => setSelected(room)} className="block min-h-11 max-w-full rounded-md py-1.5 text-left hover:text-brand">
                        <span className="block font-semibold">ห้อง {room.classroomCode}</span>
                        <span className="block text-xs text-muted">{room.gradeLevel}<span className="@lg:hidden"> · {number(room.total)} คน</span></span>
                        <span className="sr-only">บันทึกแล้ว {roomPct}% เปิดรายละเอียด</span>
                      </button>
                    </td>
                    <td className="hidden px-2 text-right tabular-nums @lg:table-cell">{number(room.total)}</td>
                    <td className="hidden px-2 text-right tabular-nums text-success @lg:table-cell">{number(room.present)}</td>
                    <td className="hidden px-2 text-right tabular-nums text-warning @lg:table-cell">{number(room.late)}</td>
                    <td className="hidden px-2 text-right tabular-nums text-danger @lg:table-cell">{number(room.absent)}</td>
                    <td className="px-4 text-right sm:px-5">
                      {room.unchecked > 0 ? (
                        <Link href={`${rosterUrl(room.classroomId)}&filter=unchecked#daily-roster`} aria-label={`ดูนักเรียนที่ยังไม่เช็กชื่อห้อง ${room.classroomCode} ${number(room.unchecked)} คน`} className="inline-flex min-h-11 items-center gap-1 rounded-lg px-2 text-xs font-semibold whitespace-nowrap text-warning hover:bg-warning-soft">
                          รอ {number(room.unchecked)} คน <ArrowUpRight className="size-3.5" aria-hidden="true" />
                        </Link>
                      ) : <span className={room.total ? "text-xs font-semibold whitespace-nowrap text-success" : "text-xs font-semibold whitespace-nowrap text-muted"}>{room.total ? "เช็คครบแล้ว" : "ไม่มีนักเรียน"}</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="px-4 py-6 text-sm text-muted sm:px-5">
          {rooms.length ? "ไม่มีห้องที่ตรงกับตัวกรอง" : "ยังไม่มีห้องเรียนในขอบเขตนี้ กรุณาตรวจภาคเรียนและห้องที่ปรึกษา"}
        </p>
      )}
    </section>
    <Dialog open={selectedMetric !== null} onOpenChange={(open) => { if (!open) setSelectedMetric(null); }}>
      {selectedMetric && <DialogContent className="sm:max-w-lg" onCloseAutoFocus={(event) => {
        if (!metricTrigger.current?.isConnected) return;
        event.preventDefault();
        metricTrigger.current.focus();
      }}>
        <DialogHeader>
          <DialogTitle>{selectedMetric.label} · แยกตามห้อง</DialogTitle>
          <DialogDescription>
            {number(rooms.reduce((sum, room) => sum + room[selectedMetric.key], 0))} จาก {number(total)} คน
            {' · '}{scope}
          </DialogDescription>
        </DialogHeader>
        {rooms.some((room) => room[selectedMetric.key] > 0) ? (
          <ul className="max-h-[50dvh] divide-y divide-line overflow-y-auto">
            {rooms.filter((room) => room[selectedMetric.key] > 0).sort((a, b) => b[selectedMetric.key] - a[selectedMetric.key]).map((room) => (
              <li key={room.classroomId}>
                <Link href={`${rosterUrl(room.classroomId)}&filter=${selectedMetric.filter}#daily-roster`}
                  className="flex min-h-11 items-center justify-between gap-3 rounded-lg px-3 py-2 hover:bg-school-panel-tint">
                  <span className="text-sm font-semibold text-brand-ink">ห้อง {room.classroomCode}</span>
                  <span className="inline-flex items-center gap-2 text-sm text-ink">{number(room[selectedMetric.key])} คน <ArrowUpRight className="size-3.5" aria-hidden="true" /></span>
                </Link>
              </li>
            ))}
          </ul>
        ) : <p className="rounded-xl bg-school-panel-tint p-4 text-sm text-muted">ไม่มีนักเรียนในสถานะนี้</p>}
      </DialogContent>}
    </Dialog>
    <Dialog open={selected !== null} onOpenChange={(open) => { if (!open) setSelected(null); }}><DialogContent className="sm:max-w-xl"><DialogHeader><DialogTitle>สรุปห้อง {selected?.classroomCode}</DialogTitle><DialogDescription>ผลเช็คชื่อประจำห้อง วันที่ {new Date(`${date}T00:00:00+07:00`).toLocaleDateString("th-TH", { dateStyle: "long", timeZone: "Asia/Bangkok" })}</DialogDescription></DialogHeader>{selected && <><div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{metrics.map((metric) => <div key={metric.key} className="rounded-2xl bg-surface p-4"><p className="text-xs text-muted">{metric.label}</p><p className="mt-2 text-2xl font-bold">{selected[metric.key]} <span className="text-xs font-normal text-muted">คน</span></p><p className="mt-1 text-xs text-muted">{selected.total ? (selected[metric.key] / selected.total * 100).toFixed(1) : "0"}%</p></div>)}</div><Link href={rosterUrl(selected.classroomId)} className="mt-2 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand px-4 text-sm font-semibold text-white">เปิดรายชื่อนักเรียนและแก้ไขสถานะ <ArrowUpRight className="size-4" /></Link></>}</DialogContent></Dialog>
  </div>;
}
