import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import StatusDistribution from "./status-distribution";

export type StatTone = "default" | "brand" | "success" | "warning" | "danger";

export interface StatItem {
  label: string;
  value: string | number;
  /** Small caption under the value (e.g. a unit or context). */
  hint?: string;
  icon?: LucideIcon;
  tone?: StatTone;
}

const toneChip: Record<StatTone, string> = {
  default: "bg-surface-2 text-muted",
  brand: "bg-brand-soft text-brand-strong",
  success: "bg-success-soft text-[oklch(0.42_0.1_152)]",
  warning: "bg-warning-soft text-[oklch(0.5_0.13_60)]",
  danger: "bg-danger-soft text-danger",
};

const toneValue: Record<StatTone, string> = {
  default: "text-ink-strong",
  brand: "text-brand-ink",
  success: "text-ink-strong",
  warning: "text-[oklch(0.5_0.13_60)]",
  danger: "text-danger",
};

function formatValue(value: string | number): string {
  return typeof value === "number" ? value.toLocaleString("th-TH") : value;
}

/**
 * A compact status strip for the top of a list/management page: one card per
 * key figure, so staff read the state of the data at a glance. Shares the visual
 * language of the dashboard's SummaryFigures but lighter (no deltas). Renders
 * nothing when there are no items.
 */
export default function StatStrip({ items, className, distribution }: {
  items: StatItem[];
  className?: string;
  distribution?: { label: string; unit: string; skipTotal?: boolean };
}): React.ReactNode {
  if (items.length === 0) return null;
  // Opt in only for counts that describe disjoint parts of the same population.
  const segments = distribution && items.slice(distribution.skipTotal ? 1 : 0).flatMap((item) => (
    typeof item.value === "number" && Number.isFinite(item.value) && item.value >= 0
      ? [{ label: item.label, value: item.value, tone: !item.tone || item.tone === "default" ? "slate" as const : item.tone }]
      : []
  ));
  return (
    <section
      aria-label="สรุปสถานะข้อมูล"
      className={cn("mb-4 grid grid-cols-2 gap-3", items.length >= 4 ? "lg:grid-cols-4" : "sm:grid-cols-3", className)}
    >
      {items.map((item) => {
        const tone = item.tone ?? "default";
        const Icon = item.icon;
        return (
          <div key={item.label} className="relative flex min-w-0 flex-col gap-2 overflow-hidden rounded-2xl school-card p-3 sm:p-4">
            <div className="flex items-center gap-2">
              {Icon && (
                <span className={cn("grid size-8 shrink-0 place-items-center rounded-xl", toneChip[tone])} aria-hidden="true">
                  <Icon className="size-5" />
                </span>
              )}
              <p className="text-[12px] font-medium leading-snug text-muted">{item.label}</p>
            </div>
            <div className="flex flex-wrap items-baseline gap-1.5">
              <span className={cn("tabular max-w-full break-words text-[25px] font-bold sm:text-[28px] leading-none tracking-tight", toneValue[tone])}>{formatValue(item.value)}</span>
              {item.hint && <span className="text-[11.5px] font-medium text-faint">{item.hint}</span>}
            </div>
          </div>
        );
      })}
      {distribution && segments && segments.length > 1 && (
        <StatusDistribution label={distribution.label} unit={distribution.unit} items={segments} className="col-span-full rounded-xl border border-line bg-card px-4 py-3" />
      )}
    </section>
  );
}
