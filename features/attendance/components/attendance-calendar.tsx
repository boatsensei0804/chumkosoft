import Link from "next/link";
import { CalendarDays, Check, ChevronLeft, ChevronRight, CircleAlert } from "lucide-react";
import type { AttendanceCalendarDay } from "@/features/attendance/types";
import { isNonInstructionDay } from "@/features/behavior/absence-policy";
import { attendanceUrl } from "./attendance-room-cards";

export interface AttendanceCalendarProps {
  mode: "class" | "school" | "homeroom" | "appointments";
  month: string;
  selectedDate: string;
  days: AttendanceCalendarDay[];
  holidays?: readonly string[];
  appointments?: ReadonlyMap<string, number>;
}

const WEEKDAYS = ["อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."];
const denseNumber = new Intl.NumberFormat("th-TH", { useGrouping: false });
const dayCell = "min-h-20 @lg/calendar:min-h-24 border-b border-r border-line";

function dayPresentation(day: AttendanceCalendarDay | undefined, mode: AttendanceCalendarProps["mode"], future: boolean) {
  const noSessionLabel = mode === "class" ? "ไม่มีคาบ" : "ไม่มีรอบ";
  if (!day) return { kind: "neutral", label: future ? "ยังไม่ถึงวัน" : "ไม่มีข้อมูล" } as const;
  if (day.state === "no-session") return { kind: "neutral", label: noSessionLabel } as const;
  if (day.total === 0) return { kind: "neutral", label: "ไม่มีรายชื่อ" } as const;
  if (future && day.checked === 0) return { kind: "neutral", label: "ยังไม่ถึงวัน" } as const;
  if (day.unchecked === 0) return { kind: "complete", label: "ครบแล้ว" } as const;
  return { kind: "review", label: `รอตรวจ ${denseNumber.format(day.unchecked)}` } as const;
}

function dateInMonth(month: string, currentDate: string): string {
  const day = Number(currentDate.slice(8, 10)) || 1;
  const [year, monthNumber] = month.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  return `${month}-${String(Math.min(day, lastDay)).padStart(2, "0")}`;
}

export default function AttendanceCalendar({
  mode,
  month,
  selectedDate,
  days,
  holidays = [],
  appointments,
}: AttendanceCalendarProps): React.ReactNode {
  const [yearText, monthText] = month.split("-");
  const year = Number(yearText);
  const monthIndex = Number(monthText) - 1;
  const firstDay = new Date(Date.UTC(year, monthIndex, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const prevDate = new Date(Date.UTC(year, monthIndex - 1, 1));
  const nextDate = new Date(Date.UTC(year, monthIndex + 1, 1));
  const prevMonth = prevDate.toISOString().slice(0, 7);
  const nextMonth = nextDate.toISOString().slice(0, 7);
  const dayByDate = new Map(days.map((day) => [day.date, day]));
  const holidaySet = new Set(holidays);
  const appointmentMode = mode === "appointments";
  const monthLabel = new Intl.DateTimeFormat("th-TH", { month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(Date.UTC(year, monthIndex, 1)),
  );

  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok" }).format(new Date());
  const unit = mode === "class" ? "รายการ" : "คน";
  const dayIconClass = "grid size-11 place-items-center rounded-lg text-brand-ink hover:bg-brand-soft";
  return (
    <section className="@container/calendar min-w-0 overflow-hidden rounded-2xl border border-school-panel-border bg-card" aria-label={appointmentMode ? "ปฏิทินนัดหมายและวันหยุด" : "ปฏิทินการเช็คชื่อ"}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3 py-3 sm:px-5">
        <div className="flex items-center gap-2.5">
          <span className="grid size-8 place-items-center rounded-lg bg-brand-soft text-brand-ink" aria-hidden="true">
            <CalendarDays className="size-4" />
          </span>
          <div>
            <h2 className="text-base font-bold text-ink-strong">{appointmentMode ? "ปฏิทินนัดหมายและวันหยุด" : "ปฏิทินเช็กชื่อ"}</h2>
            <p className="text-xs text-muted">{monthLabel}</p>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <Link prefetch={false} href={attendanceUrl(mode, dateInMonth(prevMonth, selectedDate), prevMonth)} aria-label="เดือนก่อนหน้า" className={dayIconClass}><ChevronLeft className="size-5" aria-hidden="true" /></Link>
          <Link prefetch={false} href={attendanceUrl(mode, today, today.slice(0, 7))} className="inline-flex min-h-11 items-center rounded-lg px-2 text-xs font-semibold text-brand-ink hover:bg-brand-soft">วันนี้</Link>
          <Link prefetch={false} href={attendanceUrl(mode, dateInMonth(nextMonth, selectedDate), nextMonth)} aria-label="เดือนถัดไป" className={dayIconClass}><ChevronRight className="size-5" aria-hidden="true" /></Link>
        </div>
      </div>

      <div className="grid grid-cols-7 border-b border-line bg-surface">
        {WEEKDAYS.map((weekday) => (
          <div key={weekday} className="px-0.5 py-2 text-center text-xs font-semibold text-muted">{weekday}</div>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {Array.from({ length: firstDay }, (_, index) => (
          <div key={index} className={`${dayCell} bg-surface/60`} aria-hidden="true" />
        ))}
        {Array.from({ length: daysInMonth }, (_, index) => {
          const number = index + 1;
          const iso = `${yearText}-${monthText}-${String(number).padStart(2, "0")}`;
          const day = dayByDate.get(iso);
          const selected = iso === selectedDate;
          const holiday = holidaySet.has(iso)
            || (appointmentMode && isNonInstructionDay(new Date(`${iso}T00:00:00Z`), []));
          const appointmentCount = appointments?.get(iso) ?? 0;
          const appointmentLabel = appointmentCount > 0 ? `${denseNumber.format(appointmentCount)} นัด` : "";
          const presentation = holiday
            ? { kind: "neutral" as const, label: "วันหยุด" }
            : dayPresentation(day, mode, iso > today);
          const isComplete = presentation.kind === "complete";
          const showCounts = !appointmentMode && day !== undefined && presentation.kind !== "neutral";
          const checkedLabel = mode === "school" ? "เข้าแล้ว" : "เช็กแล้ว";
          const description = appointmentMode
            ? [holiday ? "วันหยุด" : "", appointmentLabel].filter(Boolean).join(", ")
            : showCounts
            ? `${checkedLabel} ${day.checked} จาก ${day.total} ${unit}, ${isComplete ? "ครบแล้ว" : `${presentation.label} ${unit}`}`
            : presentation.label;
          const surface = appointmentMode
            ? holiday ? "bg-warning-soft/60" : appointmentCount ? "bg-brand-soft/60" : "bg-card"
            : isComplete ? "bg-success-soft/70" : showCounts ? "bg-warning-soft/65" : "bg-surface/60";

          return (
            <Link
              key={iso}
              href={attendanceUrl(mode, iso, month)}
              prefetch={false}
              scroll={false}
              aria-current={selected ? "date" : undefined}
              aria-label={`${number} ${monthLabel}${description ? `, ${description}` : ""}`}
              className={`${dayCell} group relative flex min-w-0 flex-col items-start gap-1 px-0.5 py-1.5 transition-colors hover:bg-brand-softer focus-visible:z-10 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand @lg/calendar:px-2 @lg/calendar:py-2 ${surface} ${selected ? "z-10 ring-2 ring-inset ring-brand" : ""}`}
            >
              <div className="flex w-full min-w-0 items-center justify-between gap-0.5">
                <span className={`grid size-5 shrink-0 place-items-center rounded-full text-xs font-bold tabular-nums @lg/calendar:size-6 @lg/calendar:text-sm ${selected ? "bg-brand text-white" : "text-ink-strong"}`}>{number}</span>
                {showCounts && (isComplete
                  ? <Check className="size-3 shrink-0 text-success @lg/calendar:size-4" aria-hidden="true" />
                  : <CircleAlert className="size-3 shrink-0 text-warning @lg/calendar:size-4" aria-hidden="true" />)}
              </div>
              {showCounts && (
                <div className="w-full wrap-anywhere px-0.5 text-xs leading-tight font-bold tabular-nums text-ink-strong @lg/calendar:text-lg">
                  {denseNumber.format(day.checked)}/<wbr />{denseNumber.format(day.total)}
                </div>
              )}
              {appointmentMode ? (
                <>
                  {holiday && <span className="w-full px-0.5 text-[10px] leading-tight font-semibold text-warning @lg/calendar:text-xs">วันหยุด</span>}
                  {appointmentLabel && <span className="w-full px-0.5 text-[10px] leading-tight font-semibold text-brand-ink @lg/calendar:text-xs">{appointmentLabel}</span>}
                </>
              ) : (
                <span className={`w-full wrap-anywhere px-0.5 text-[10px] leading-tight font-semibold @lg/calendar:text-xs ${isComplete ? "text-success" : showCounts ? "text-warning" : "text-muted"}`}>
                  {presentation.label}
                </span>
              )}
            </Link>
          );
        })}
      </div>

      <div className="flex flex-wrap gap-x-3 gap-y-1 border-t border-line bg-surface px-3 py-2.5 text-xs text-muted sm:px-5">
        {appointmentMode ? (
          <a href="#appointment-day" className="inline-flex min-h-9 items-center font-semibold text-brand-ink underline underline-offset-4">ดูและตั้งค่าวันที่เลือก</a>
        ) : (
          <>
            <span className="font-semibold text-ink">{mode === "school" ? "เข้าแล้ว / ทั้งหมด" : "เช็กแล้ว / ทั้งหมด"}</span>
            <span>{mode === "school" ? "รอตรวจ = ยังไม่มีบันทึกเข้า" : "รอตรวจ = ยังไม่ได้เช็กชื่อ"}</span>
          </>
        )}
      </div>
    </section>
  );
}
