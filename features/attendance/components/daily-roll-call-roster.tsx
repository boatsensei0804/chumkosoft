"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowLeft, Check, RefreshCw, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { saveDailyRollCallAction } from "@/features/attendance/daily-roll-call-actions";
import {
  DAILY_ROLL_CALL_LABELS,
  DAILY_ROLL_CALL_STATUSES,
  type DailyClassRoster,
  type DailyRollCallStatusKey,
} from "@/features/attendance/types";
import { cn } from "@/lib/utils";

const STATUS_STYLE: Record<DailyRollCallStatusKey, { idle: string; active: string }> = {
  PRESENT: { idle: "text-success hover:bg-success-soft", active: "bg-success-soft text-success ring-1 ring-success" },
  LATE: { idle: "text-warning hover:bg-warning-soft", active: "bg-warning-soft text-warning ring-1 ring-warning" },
  ABSENT: { idle: "text-danger hover:bg-danger-soft", active: "bg-danger-soft text-danger ring-1 ring-danger" },
  SICK_LEAVE: { idle: "text-brand-ink hover:bg-brand-soft", active: "bg-brand-soft text-brand-ink ring-1 ring-brand" },
  PERSONAL_LEAVE: { idle: "text-muted hover:bg-surface-2", active: "bg-surface-2 text-ink-strong ring-1 ring-line-strong" },
};

type RosterFilter = "all" | "unchecked" | DailyRollCallStatusKey;

export default function DailyRollCallRoster({ roster, month = roster.date.slice(0, 7), initialFilter }: { roster: DailyClassRoster; month?: string; initialFilter?: string }): React.ReactNode {
  const filter = initialFilter === "unchecked"
    ? "unchecked"
    : DAILY_ROLL_CALL_STATUSES.find((status) => status === initialFilter) ?? "all";
  const rosterKey = `${roster.date}:${roster.classroomId}:${roster.students.map((student) => `${student.studentId}:${student.status ?? "unchecked"}`).join(",")}`;
  return <DailyRollCallRosterEditor key={`${rosterKey}:${filter}`} roster={roster} month={month} initialFilter={filter} />;
}

function DailyRollCallRosterEditor({ roster, month, initialFilter }: { roster: DailyClassRoster; month: string; initialFilter: RosterFilter }): React.ReactNode {
  const router = useRouter();
  const [statuses, setStatuses] = useState<Record<string, DailyRollCallStatusKey | null>>(() =>
    Object.fromEntries(roster.students.map((student) => [student.studentId, student.status])),
  );
  const [isSaving, startSaving] = useTransition();
  const [isRefreshing, startRefresh] = useTransition();
  const [filter, setFilter] = useState(initialFilter);
  // Use saved statuses so a row stays visible while the teacher edits it.
  const visibleStudents = roster.students.filter((student) =>
    filter === "all" || (filter === "unchecked" ? student.status === null : student.status === filter),
  );
  const uncheckedIds = visibleStudents.filter((student) => statuses[student.studentId] === null).map((student) => student.studentId);
  const changedEntries = roster.students.flatMap((student) => {
    const status = statuses[student.studentId];
    return status && status !== student.status ? [{ studentId: student.studentId, status }] : [];
  });

  const counts = useMemo(() => {
    const result: Record<DailyRollCallStatusKey, number> = { PRESENT: 0, LATE: 0, ABSENT: 0, SICK_LEAVE: 0, PERSONAL_LEAVE: 0 };
    for (const status of Object.values(statuses)) if (status) result[status] += 1;
    return { ...result, unchecked: roster.students.length - Object.values(statuses).filter(Boolean).length };
  }, [roster.students.length, statuses]);

  function markUncheckedPresent(): void {
    const present = Object.fromEntries(uncheckedIds.map((id) => [id, "PRESENT" as const]));
    setStatuses((previous) => ({ ...previous, ...present }));
  }

  function save(): void {
    startSaving(async () => {
      const result = await saveDailyRollCallAction(roster.date, roster.classroomId, changedEntries);
      if (result.ok) {
        toast.success(result.message ?? "บันทึกแล้ว");
        router.refresh();
      } else {
        toast.error(result.message ?? "บันทึกไม่สำเร็จ");
      }
    });
  }

  const dateLabel = new Intl.DateTimeFormat("th-TH", { dateStyle: "long", timeZone: "UTC" }).format(new Date(`${roster.date}T00:00:00.000Z`));

  if (roster.students.length === 0) {
    return <div className="rounded-xl border border-line bg-bg px-6 py-12 text-center text-sm text-muted">ห้องนี้ยังไม่มีรายชื่อนักเรียนในภาคเรียนปัจจุบัน</div>;
  }

  return (
    <section id="daily-roster" className="scroll-mt-4 rounded-2xl border border-school-panel-border bg-school-panel shadow-school-panel">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3.5 sm:px-5">
        <div>
          <p className="text-xs text-muted">{dateLabel}</p>
          <h2 className="mt-0.5 text-base font-semibold text-ink-strong">ห้อง {roster.classroomCode}</h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => router.push(`/dashboard/attendance?${new URLSearchParams({ mode: "homeroom", date: roster.date, month })}`)}>
            <ArrowLeft className="size-4" /> ภาพรวมห้อง
          </Button>
          <Button variant="outline" size="sm" disabled={isRefreshing || isSaving || changedEntries.length > 0} onClick={() => startRefresh(() => router.refresh())}>
            <RefreshCw className="size-4" /> {isRefreshing ? "กำลังอัปเดต…" : "อัปเดตผลสแกน"}
          </Button>
          <Button variant="ghost" size="sm" disabled={isSaving || isRefreshing || uncheckedIds.length === 0} onClick={markUncheckedPresent}>
            <Check className="size-4" /> ระบุว่ามาเรียนให้ {uncheckedIds.length} คนที่ยังไม่เช็ก
          </Button>
        </div>
      </header>

      <div className="grid grid-cols-2 divide-x divide-y divide-line bg-school-panel-tint sm:grid-cols-3 lg:grid-cols-6">
        <Count label="นักเรียน" count={roster.students.length} />
        <Count label="มา" count={counts.PRESENT} color="text-success" />
        <Count label="มาสาย" count={counts.LATE} color="text-warning" />
        <Count label="ขาดเรียน" count={counts.ABSENT} color="text-danger" />
        <Count label="ลาป่วย / ลากิจ" count={counts.SICK_LEAVE + counts.PERSONAL_LEAVE} color="text-brand-ink" />
        <Count label="ยังไม่เช็ค" count={counts.unchecked} color="text-muted" />
      </div>

      <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3">
        <label className="flex flex-wrap items-center gap-2 text-sm font-medium text-ink">
          กรองตามสถานะที่บันทึก
          <select className="min-h-10 rounded-lg border border-line bg-card px-3" value={filter} onChange={(event) => setFilter(event.target.value as RosterFilter)}>
            <option value="all">ทุกสถานะ</option>
            <option value="unchecked">ยังไม่เช็ก</option>
            {DAILY_ROLL_CALL_STATUSES.map((status) => <option key={status} value={status}>{status === "PRESENT" ? "มาตรงเวลา" : DAILY_ROLL_CALL_LABELS[status]}</option>)}
          </select>
        </label>
        <p className="text-xs text-muted" aria-live="polite">แสดง {visibleStudents.length} จาก {roster.students.length} คน</p>
      </div>
      {visibleStudents.length === 0 && <p className="px-4 py-8 text-center text-sm text-muted">ไม่มีนักเรียนในสถานะนี้</p>}
      <div className="grid gap-3 p-3 md:hidden">
        {visibleStudents.map((student, index) => {
          const selected = statuses[student.studentId];
          return <article key={student.studentId} className="rounded-xl border border-line bg-bg p-3">
            <div className="flex items-start justify-between gap-2"><div><p className="text-sm font-semibold text-ink-strong">{index + 1}. {student.name}</p><p className="text-xs text-muted">รหัส {student.code}</p>
              {student.faceCheckInAt && <p className="tabular text-xs text-brand-ink">สแกนใบหน้า {student.faceCheckInAt} น.</p>}
              {student.autoAbsence && <p className="text-xs text-danger">ระบบระบุขาดหลังตัดรอบ</p>}
            </div><span className="text-xs font-semibold text-brand-ink">{selected ? DAILY_ROLL_CALL_LABELS[selected] : "ยังไม่เช็ค"}</span></div>
            <div role="group" aria-label={`เลือกสถานะ ${student.name}`} className="mt-3 grid grid-cols-2 gap-1.5">
              {DAILY_ROLL_CALL_STATUSES.map((status) => <button key={status} type="button" aria-pressed={selected === status} disabled={isSaving || isRefreshing} onClick={() => setStatuses((previous) => ({ ...previous, [student.studentId]: status }))} className={cn("min-h-10 rounded-lg px-2 text-xs font-semibold transition-colors disabled:opacity-50", selected === status ? STATUS_STYLE[status].active : STATUS_STYLE[status].idle)}>{DAILY_ROLL_CALL_LABELS[status]}</button>)}
            </div>
          </article>;
        })}
      </div>
      <div className={cn("overflow-x-auto", visibleStudents.length ? "hidden md:block" : "hidden")}>
        <table className="w-full min-w-[970px] border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-line bg-surface text-xs font-semibold text-muted">
              <th className="w-12 px-4 py-3 text-right">ลำดับ</th>
              <th className="px-4 py-3">นักเรียน</th>
              <th className="px-4 py-3">เลือกสถานะ</th>
              <th className="w-32 px-4 py-3 text-center">สถานะปัจจุบัน</th>
            </tr>
          </thead>
          <tbody>
            {visibleStudents.map((student, index) => {
              const selected = statuses[student.studentId];
              return (
                <tr key={student.studentId} className="border-b border-line last:border-0 hover:bg-brand-softer">
                  <td className="tabular px-4 py-3 text-right text-xs text-muted">{index + 1}</td>
                  <td className="px-4 py-3">
                    <p className="font-medium text-ink-strong">{student.name}</p>
                    <p className="mt-0.5 tabular text-xs text-muted">รหัส {student.code}</p>
                    {student.faceCheckInAt && <p className="mt-0.5 tabular text-xs text-brand-ink">สแกนใบหน้า {student.faceCheckInAt} น.</p>}
                    {student.autoAbsence && <p className="mt-0.5 text-xs text-danger">ระบบระบุขาดหลังตัดรอบ</p>}
                  </td>
                  <td className="px-4 py-3">
                    <div role="group" aria-label={`เลือกสถานะ ${student.name}`} className="flex flex-wrap gap-1.5">
                      {DAILY_ROLL_CALL_STATUSES.map((status) => {
                        const active = selected === status;
                        return (
                          <button
                            key={status}
                            type="button"
                            aria-pressed={active}
                            disabled={isSaving || isRefreshing}
                            onClick={() => setStatuses((previous) => ({ ...previous, [student.studentId]: status }))}
                            className={cn(
                              "rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors disabled:opacity-50",
                              active ? STATUS_STYLE[status].active : STATUS_STYLE[status].idle,
                            )}
                          >
                            {DAILY_ROLL_CALL_LABELS[status]}
                          </button>
                        );
                      })}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-center">
                    {selected ? (
                      <span className={cn("inline-flex rounded-full px-2.5 py-1 text-xs font-semibold", STATUS_STYLE[selected].active)}>{DAILY_ROLL_CALL_LABELS[selected]}</span>
                    ) : (
                      <span className="inline-flex rounded-full bg-surface-2 px-2.5 py-1 text-xs font-medium text-muted">ยังไม่เช็ค</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <footer className="sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-2 rounded-b-2xl border-t border-school-panel-border bg-school-panel px-4 py-3 shadow-[0_-3px_12px_#234f7a14] sm:px-5 md:static md:shadow-none">
        <div className="text-xs text-muted">
          <p className="font-semibold text-ink">ห้อง {roster.classroomCode} · {dateLabel}</p>
          <p>เปลี่ยนสถานะ {changedEntries.length} คน · ยังไม่เช็ค {counts.unchecked} คน</p>
        </div>
        <Button className="min-h-11" onClick={save} disabled={isSaving || isRefreshing || changedEntries.length === 0}>
          <Save className="size-4" /> {isSaving ? "กำลังบันทึก…" : "บันทึกการเช็คชื่อ"}
        </Button>
      </footer>
    </section>
  );
}

function Count({ label, count, color = "text-ink-strong" }: { label: string; count: number; color?: string }): React.ReactNode {
  return (
    <div className="flex flex-col gap-0.5 px-3 py-2.5 sm:px-4">
      <span className="text-[11px] text-muted">{label}</span>
      <span className={cn("tabular text-sm font-semibold", color)}>{count.toLocaleString("th-TH")} คน</span>
    </div>
  );
}
