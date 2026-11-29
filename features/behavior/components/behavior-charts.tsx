import { ArrowDownRight, ArrowUpRight, GraduationCap, Scale } from "lucide-react";
import type { summarizeBehaviorTrend } from "@/features/behavior/behavior-trend";

const number = new Intl.NumberFormat("th-TH", { maximumFractionDigits: 1 });
const shortDate = new Intl.DateTimeFormat("th-TH", { day: "numeric", month: "short", timeZone: "UTC" });

function dateLabel(date: string): string {
  return shortDate.format(new Date(`${date}T00:00:00Z`));
}

export default function BehaviorCharts({ scores, trend }: {
  scores: number[];
  trend: ReturnType<typeof summarizeBehaviorTrend>;
}): React.ReactNode {
  const total = scores.reduce((sum, score) => sum + score, 0);
  const added = trend.reduce((sum, point) => sum + point.added, 0);
  const deducted = trend.reduce((sum, point) => sum + point.deducted, 0);
  const counts = [
    { label: "ต่ำกว่า 50", count: scores.filter((score) => score < 50).length, color: "bg-chart-rose" },
    { label: "50–79", count: scores.filter((score) => score >= 50 && score < 80).length, color: "bg-chart-amber" },
    { label: "80–99", count: scores.filter((score) => score >= 80 && score < 100).length, color: "bg-chart-blue" },
    { label: "100 ขึ้นไป", count: scores.filter((score) => score >= 100).length, color: "bg-chart-green" },
  ];
  const figures = [
    { label: "คะแนนรวมภาคเรียน", value: number.format(total), unit: "คะแนน", icon: GraduationCap, className: "bg-brand-soft text-brand-ink" },
    { label: "คะแนนเฉลี่ย", value: scores.length ? number.format(total / scores.length) : "—", unit: "ต่อคน", icon: Scale, className: "bg-brand-soft text-brand-ink" },
    { label: "คะแนนที่เพิ่ม", value: number.format(added), unit: "คะแนน", icon: ArrowUpRight, className: "bg-success-soft text-success" },
    { label: "คะแนนที่หัก", value: number.format(deducted), unit: "คะแนน", icon: ArrowDownRight, className: "bg-danger-soft text-danger" },
  ];
  const peak = Math.max(1, ...trend.flatMap((point) => [point.added, point.deducted]));

  return <>
    <dl aria-label="ภาพรวมคะแนน" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {figures.map(({ label, value, unit, icon: Icon, className }) => <div key={label} className="min-w-0 rounded-2xl border border-line bg-card p-3 shadow-school-panel sm:p-4">
        <dt className="flex items-center gap-2.5 text-sm font-medium text-muted">
          <span className={`grid size-9 shrink-0 place-items-center rounded-lg ${className}`}><Icon className="size-[18px]" aria-hidden="true" /></span>
          {label}
        </dt>
        <dd className="mt-3 flex flex-wrap items-baseline gap-x-2">
          <span className="font-bold tabular-nums text-ink-strong text-xl sm:text-2xl">{value}</span>
          <span className="text-xs text-muted">{unit}</span>
        </dd>
      </div>)}
    </dl>
    <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <figure className="min-w-0 rounded-2xl border border-line bg-card p-4 shadow-school-panel sm:p-5">
        <figcaption className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-bold text-ink-strong">คะแนนเพิ่มและหักที่มีผล</h2>
          <p className="flex gap-3 text-xs text-muted"><span><span className="mr-1 inline-block size-2 rounded-sm bg-chart-green" /> เพิ่ม</span><span><span className="mr-1 inline-block size-2 rounded-sm bg-chart-rose" /> หัก</span></p>
        </figcaption>
        {added || deducted ? <ol className="mt-4 space-y-3">
          {trend.map((point) => <li key={point.start} className="grid gap-1 rounded-lg bg-surface px-2.5 py-2 sm:grid-cols-[7.25rem_minmax(0,1fr)] sm:items-center">
            <span className="text-xs tabular-nums text-muted">{dateLabel(point.start)}{point.start !== point.end && ` – ${dateLabel(point.end)}`}</span>
            <div className="space-y-1">
              {([{ value: point.added, color: "bg-chart-green", title: "เพิ่ม" }, { value: point.deducted, color: "bg-chart-rose", title: "หัก" }]).map(({ value, color, title }) => <div key={title} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
                <div aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-surface-sunken"><div style={{ width: `${value / peak * 100}%` }} className={`h-full rounded-full ${color}`} /></div>
                <span className="min-w-6 text-end text-xs font-semibold tabular-nums text-ink"><span className="sr-only">{title} </span>{number.format(value)}</span>
              </div>)}
            </div>
          </li>)}
        </ol> : <p className="mt-4 rounded-lg bg-surface p-4 text-sm text-muted">ไม่มีรายการเพิ่มหรือหักคะแนนในช่วงเวลานี้</p>}
      </figure>
      <figure className="rounded-2xl border border-line bg-card p-4 shadow-school-panel sm:p-5">
        <figcaption>
          <h2 className="font-bold text-ink-strong">การกระจายคะแนนปัจจุบัน</h2>
          <p className="mt-1 text-xs text-muted">นักเรียนในภาคเรียน {number.format(scores.length)} คน</p>
        </figcaption>
        {scores.length ? <ul className="mt-4 space-y-4">
          {counts.map(({ label, count, color }) => <li key={label}>
            <div className="flex justify-between gap-3 text-sm"><span>{label} คะแนน</span><strong className="tabular-nums">{number.format(count)} คน</strong></div>
            <div aria-hidden="true" className="mt-1.5 h-2 overflow-hidden rounded-full bg-surface-sunken"><div style={{ width: `${count / scores.length * 100}%` }} className={`h-full rounded-full ${color}`} /></div>
          </li>)}
        </ul> : <p className="mt-4 rounded-lg bg-surface p-4 text-sm text-muted">ยังไม่มีรายชื่อนักเรียนในภาคเรียนนี้</p>}
      </figure>
    </div>
  </>;
}
