import { CalendarCheck, ClipboardList, Clock3, UsersRound } from "lucide-react";
import StatusDistribution, { type DistributionItem } from "@/components/ui/status-distribution";
import AttendanceCalendar, { type AttendanceCalendarProps } from "./attendance-calendar";

export function attendanceDateLabel(date: string): string {
  return new Intl.DateTimeFormat("th-TH", { dateStyle: "full", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
}

/** Calendar and selected-day totals always share the same scope. */
export default function AttendanceDateOverview({ distribution, ...props }: AttendanceCalendarProps & {
  distribution?: DistributionItem[];
}): React.ReactNode {
  const day = props.days.find((item) => item.date === props.selectedDate);
  const school = props.mode === "school";
  const classMode = props.mode === "class";
  const unit = classMode ? "รายการ" : "คน";
  const checkedLabel = school ? "เข้าโรงเรียนแล้ว" : "บันทึกเช็กชื่อแล้ว";
  const uncheckedLabel = school ? "ยังไม่มีบันทึกเข้า" : "ยังไม่เช็กชื่อ";
  const progress = day?.total ? Math.round(day.checked / day.total * 100) : 0;
  const noSession = day?.state === "no-session";
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok" }).format(new Date());
  const future = props.selectedDate > today && !day?.checked;
  const unavailable = props.holidays?.includes(props.selectedDate) ? "วันหยุดโรงเรียน · ดูรายการนัดหมายได้จากแท็บนัดหมายและวันหยุด"
    : !day ? "ยังไม่มีข้อมูลเช็กชื่อในวันที่เลือก"
    : noSession ? classMode ? "ไม่มีคาบเรียนในวันที่เลือก" : "ไม่มีรอบเช็กชื่อในวันที่เลือก"
    : !day.total ? "ยังไม่มีรายชื่อสำหรับวันที่เลือก"
    : future ? "ยังไม่ถึงวันเช็กชื่อ" : null;
  const graph = distribution ?? [
    { label: checkedLabel, value: day?.checked ?? 0, tone: "brand" },
    { label: uncheckedLabel, value: day?.unchecked ?? 0, tone: "slate" },
  ];

  return (
    <section id="attendance-calendar" aria-label="ปฏิทินและสรุปวันที่เลือก" className="grid scroll-mt-20 items-start gap-4 xl:grid-cols-[minmax(0,1.25fr)_minmax(330px,0.75fr)]">
      <AttendanceCalendar {...props} />
      <aside aria-labelledby="attendance-day-title" className="min-w-0 overflow-hidden rounded-2xl border border-school-panel-border bg-card">
        <header className="border-b border-school-panel-border bg-school-panel-tint px-4 py-4 sm:px-5">
          <h2 id="attendance-day-title" className="text-sm font-semibold text-brand-ink">รายละเอียดวันที่เลือก</h2>
          <p className="mt-1 text-lg leading-snug font-bold text-ink-strong">{attendanceDateLabel(props.selectedDate)}</p>
        </header>
        {day && !unavailable ? (
          <div className="p-4 sm:p-5">
            <dl className="grid grid-cols-2 gap-2.5">
              {[
                { label: checkedLabel, count: day.checked, icon: CalendarCheck, tone: "bg-success-soft text-success" },
                { label: uncheckedLabel, count: day.unchecked, icon: ClipboardList, tone: day.unchecked > 0 ? "bg-warning-soft text-warning" : "bg-surface-2 text-ink" },
                { label: classMode ? "รายการทั้งหมดตามวิชา" : "นักเรียนทั้งหมด", count: day.total, icon: UsersRound, tone: "bg-brand-soft text-brand-ink" },
                { label: "มาสาย", count: day.late, icon: Clock3, tone: "bg-surface-2 text-ink" },
              ].map(({ label, count, icon: Icon, tone }) => (
                <div key={label} className={`min-w-0 rounded-xl px-3 py-2.5 ${tone}`}>
                  <dt className="flex min-h-9 items-start gap-1.5 text-xs font-medium leading-snug">
                    <Icon className="size-4 shrink-0" aria-hidden="true" />{label}
                  </dt>
                  <dd className="text-xl font-bold tabular-nums">{count.toLocaleString("th-TH")} <span className="text-xs font-medium">{unit}</span></dd>
                </div>
              ))}
            </dl>
            <div className="mt-5 border-t border-line pt-4">
              <div className="mb-2 flex items-baseline justify-between gap-2">
                <h3 className="text-sm font-semibold text-ink-strong">{school ? "สัดส่วนการเข้าโรงเรียน" : "ความคืบหน้าการเช็กชื่อ"}</h3>
                <strong className="tabular-nums text-brand-ink">{progress}%</strong>
              </div>
              <StatusDistribution label="สัดส่วนสถานะวันที่เลือก" items={graph} unit={unit} />
            </div>
            {classMode && day.total > 0 && <p className="mt-4 text-xs text-muted">นักเรียนคนเดียวกันนับแยกตามรายวิชา</p>}
          </div>
        ) : <p className="p-4 text-sm text-muted sm:p-5">{unavailable}</p>}
      </aside>
    </section>
  );
}
