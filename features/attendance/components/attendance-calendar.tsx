import Link from "next/link";
import { CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, Circle, CircleAlert, Minus } from "lucide-react";
import type { AttendanceCalendarDay } from "@/features/attendance/types";
import { attendanceUrl } from "./attendance-room-cards";

export interface AttendanceCalendarProps {
  mode: "class" | "school" | "homeroom";
  month: string;
  selectedDate: string;
  days: AttendanceCalendarDay[];
}

const WEEKDAYS = ["อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."];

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
  const monthLabel = new Intl.DateTimeFormat("th-TH", { month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(Date.UTC(year, monthIndex, 1)),
  );

  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok" }).format(new Date());
  const unit = mode === "class" ? "รายการ" : "คน";
  const dayIconClass = "grid size-11 place-items-center rounded-lg text-brand-ink hover:bg-brand-soft";
  return (
    <section className="min-w-0 overflow-hidden rounded-2xl border border-school-panel-border bg-card" aria-label="ปฏิทินการเช็คชื่อ">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3 py-3 sm:px-5">
        <div className="flex items-center gap-2.5">
          <span className="grid size-8 place-items-center rounded-lg bg-brand-soft text-brand-ink" aria-hidden="true">
            <CalendarDays className="size-4" />
          </span>
          <div>
            <h2 className="text-base font-bold text-ink-strong">ปฏิทินเช็กชื่อ</h2>
            <p className="text-xs text-muted">{monthLabel}</p>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <Link prefetch={false} href={attendanceUrl(mode, dateInMonth(prevMonth, selectedDate), prevMonth)} aria-label="เดือนก่อนหน้า" className={dayIconClass}><ChevronLeft className="size-5" aria-hidden="true" /></Link>
          <Link prefetch={false} href={attendanceUrl(mode, today, today.slice(0, 7))} className="inline-flex min-h-11 items-center rounded-lg px-2 text-xs font-semibold text-brand-ink hover:bg-brand-soft">วันนี้</Link>
          <Link prefetch={false} href={attendanceUrl(mode, dateInMonth(nextMonth, selectedDate), nextMonth)} aria-label="เดือนถัดไป" className={dayIconClass}><ChevronRight className="size-5" aria-hidden="true" /></Link>
        </div>
      </div>

      <div>
        <div className="w-full">
          <div className="grid grid-cols-7 border-b border-line bg-surface">
            {WEEKDAYS.map((weekday) => (
              <div key={weekday} className="px-0.5 py-2 text-center text-[11px] font-semibold text-muted sm:text-xs">{weekday}</div>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {Array.from({ length: firstDay }, (_, i) => <div key={`blank-${i}`} className="min-h-17 border-b border-r border-line bg-surface/50" aria-hidden="true" />)}
            {Array.from({ length: daysInMonth }, (_, i) => {
              const number = i + 1;
              const iso = `${yearText}-${monthText}-${String(number).padStart(2, "0")}`;
              const day = dayByDate.get(iso);
              const selected = iso === selectedDate;
              const Icon = day?.state === "complete" ? CheckCircle2 : day?.state === "partial" ? CircleAlert : day?.state === "no-session" ? Minus : Circle;
              const statusColor = day?.state === "complete" ? "text-success" : day?.state === "partial" ? "text-warning" : "text-faint";
              return (
                <Link
                  key={iso}
                  href={attendanceUrl(mode, iso, month)}
                  prefetch={false}
                  scroll={false}
                  aria-current={selected ? "date" : undefined}
                  aria-label={`${number} ${monthLabel}${day?.state === "no-session" ? ", ไม่มีรอบเช็กชื่อ" : day ? `, บันทึกแล้ว ${day.checked} ${unit}, ยังไม่เช็ก ${day.unchecked} ${unit}, มาสาย ${day.late} ${unit}` : ", ยังไม่มีข้อมูล"}`}
                  className={`group min-w-0 min-h-17 border-b border-r border-line p-1 transition-colors hover:bg-brand-softer ${selected ? "bg-brand-soft ring-2 ring-inset ring-brand" : "bg-bg"}`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className={`grid size-5 place-items-center rounded-full text-xs font-semibold tabular ${selected ? "bg-brand text-white" : "text-ink-strong group-hover:bg-brand-soft"}`}>{number}</span>
                    {day && <Icon className={`size-3 ${statusColor}`} aria-hidden="true" />}
                  </div>
                  {day?.state === "no-session" ? (
                    <p className="mt-1 text-[9px] leading-tight text-faint sm:text-[10px]">{mode === "class" ? "ไม่มีคาบ" : day.total === 0 ? "ไม่มีรายชื่อ" : "วันหยุด"}</p>
                  ) : day ? (
                    <div className="mt-1 space-y-0.5 text-[9px] leading-tight tabular sm:text-[10px]">
                      <p className="text-success"><span aria-hidden="true">✓ </span>{day.checked}</p>
                      <p className="text-muted"><span aria-hidden="true">○ </span>{day.unchecked}</p>
                      <p className={day.late > 0 ? "font-semibold text-warning" : "text-faint"}><span aria-hidden="true">ส </span>{day.late}</p>
                    </div>
                  ) : null}
                </Link>
              );
            })}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap gap-x-3 gap-y-1 border-t border-line bg-surface px-3 py-2 text-[11px] text-muted sm:px-5">
        <span className="inline-flex items-center gap-1.5"><CheckCircle2 className="size-3.5 text-success" />ครบแล้ว</span>
        <span className="inline-flex items-center gap-1.5"><CircleAlert className="size-3.5 text-warning" />บันทึกบางส่วน</span>
        <span className="inline-flex items-center gap-1.5"><Circle className="size-3.5 text-faint" />ยังไม่เช็ค</span>
        {mode !== "school" && <span className="inline-flex items-center gap-1.5"><Minus className="size-3.5 text-faint" />{mode === "class" ? "ไม่มีคาบ" : "วันหยุด"}</span>}
        <span className="w-full text-faint">{mode === "school" ? "✓ เข้าแล้ว · ○ ยังไม่มีบันทึกเข้า · ส สาย" : "✓ เช็กแล้ว · ○ ยังไม่เช็ก · ส สาย"}</span>
      </div>
    </section>
  );
}
