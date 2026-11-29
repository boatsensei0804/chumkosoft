import Link from "next/link";
import { ArrowUpRight, UsersRound } from "lucide-react";
import StatusDistribution, { type DistributionItem } from "@/components/ui/status-distribution";
import MascotEmptyState from "@/components/ui/mascot-empty-state";

export function attendanceUrl(mode: "class" | "homeroom" | "school", date: string, month: string, selection?: Record<string, string>) {
  return `/dashboard/attendance?${new URLSearchParams({ mode, date, month, ...selection })}`;
}

export function rosterTriggerId(id: string): string {
  return `attendance-open-${id}`;
}

export function homeroomDistribution(counts: { present: number; late: number; absent: number; sickLeave: number; personalLeave: number; unchecked: number }): DistributionItem[] {
  return [
    { label: "ตรงเวลา", value: counts.present, tone: "success" },
    { label: "มาสาย", value: counts.late, tone: "warning" },
    { label: "ขาดเรียน", value: counts.absent, tone: "danger" },
    { label: "ลาป่วย", value: counts.sickLeave, tone: "blue" },
    { label: "ลากิจ", value: counts.personalLeave, tone: "violet" },
    { label: "ยังไม่เช็ก", value: counts.unchecked, tone: "slate" },
  ];
}

export function gateDistribution(counts: { present: number; late: number; total: number }): DistributionItem[] {
  return [
    { label: "ตรงเวลา", value: counts.present - counts.late, tone: "success" },
    { label: "มาสาย", value: counts.late, tone: "warning" },
    { label: "ยังไม่มีบันทึกเข้า", value: counts.total - counts.present, tone: "slate" },
  ];
}

export interface AttendanceRoomCard {
  id: string;
  title: string;
  subtitle?: string;
  total: number;
  items: DistributionItem[];
  href: string;
  note?: string;
}

export default function AttendanceRoomCards({ cards, title = "รายละเอียดแต่ละห้อง", emptyTitle = "ยังไม่มีห้องเรียนให้แสดง" }: {
  cards: AttendanceRoomCard[];
  title?: string;
  emptyTitle?: string;
}): React.ReactNode {
  return (
    <section aria-labelledby="attendance-rooms-title">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="attendance-rooms-title" tabIndex={-1} className="text-lg font-bold text-ink-strong">{title}</h2>
        {cards.length > 0 && <p className="text-sm text-muted">เลือกการ์ดเพื่อเปิดรายชื่อ</p>}
      </div>
      {cards.length ? (
        <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
          {cards.map((card) => (
            <article key={card.id} className="relative flex min-w-0 flex-col gap-3 rounded-2xl border border-school-panel-border bg-card p-4 transition-colors hover:border-brand sm:p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="font-bold text-ink-strong">{card.title}</h3>
                  {card.subtitle && <p className="mt-0.5 text-sm text-muted">{card.subtitle}</p>}
                </div>
                <span className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-brand-soft px-2 py-1 text-sm font-semibold text-brand-ink">
                  <UsersRound className="size-4" aria-hidden="true" />{card.total.toLocaleString("th-TH")} คน
                </span>
              </div>
              {card.items.length > 0 && <StatusDistribution label={`สถานะ ${card.title}`} items={card.items} unit="คน" />}
              {card.note && <p className="text-sm text-muted">{card.note}</p>}
              <Link id={rosterTriggerId(card.id)} href={card.href} scroll={false} prefetch={false}
                aria-haspopup="dialog" aria-label={`ดูรายชื่อ ${card.title}${card.subtitle ? ` ${card.subtitle}` : ""}`}
                className="mt-auto inline-flex min-h-11 w-fit items-center gap-1.5 text-sm font-semibold text-brand-ink after:absolute after:inset-0 after:rounded-2xl focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-brand">
                ดูรายชื่อ <ArrowUpRight className="size-4" aria-hidden="true" />
              </Link>
            </article>
          ))}
        </div>
      ) : <MascotEmptyState compact pose="schedule" title={emptyTitle} />}
    </section>
  );
}
