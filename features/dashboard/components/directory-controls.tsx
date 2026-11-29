"use client";

import type { ReactNode } from "react";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import StatusDistribution, { type DistributionItem } from "@/components/ui/status-distribution";
import { cn } from "@/lib/utils";

type StatusOption<Filter extends string> = DistributionItem & { id: Filter };

const statusDots: Record<DistributionItem["tone"], string> = {
  brand: "bg-brand", success: "bg-chart-green", warning: "bg-chart-amber",
  danger: "bg-chart-rose", blue: "bg-chart-blue", violet: "bg-chart-violet", slate: "bg-chart-slate",
};

export function DirectoryOverview<Filter extends string>({ title, unit, statuses, selected, onSelect }: {
  title: string;
  unit: string;
  statuses: readonly StatusOption<Filter>[];
  selected: Filter | "all";
  onSelect: (status: Filter | "all") => void;
}): ReactNode {
  const total = statuses.reduce((sum, status) => sum + status.value, 0);
  return (
    <section aria-label={title} className="mb-5 grid gap-4 rounded-2xl border border-line bg-card p-4 sm:p-5 lg:grid-cols-[minmax(12rem,1fr)_minmax(0,2fr)] lg:items-center lg:gap-8">
      <div>
        <h2 className="text-sm font-semibold text-ink-strong">{title}</h2>
        <p className="mt-1 flex items-baseline gap-2 text-sm text-muted">
          <strong className="text-3xl font-bold tracking-tight text-brand-ink tabular-nums">{total.toLocaleString("th-TH")}</strong>
          {unit}
        </p>
      </div>
      <div className="min-w-0 space-y-3">
        <StatusDistribution label={title} items={[...statuses]} unit={unit} hideLegend />
        <div role="group" aria-label="กรองตามสถานะ" className="flex flex-wrap gap-2">
          {[{ id: "all" as const, label: "ทั้งหมด" }, ...statuses].map((status) => (
            <button key={status.id} type="button" aria-pressed={status.id === selected} onClick={() => onSelect(status.id)}
              className={cn("inline-flex min-h-11 items-center gap-2 rounded-xl border px-3 text-sm text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand",
                status.id === selected ? "border-brand bg-brand-soft font-semibold text-brand-ink" : "border-line bg-card hover:bg-surface")}>
              {"tone" in status && <span aria-hidden="true" className={cn("size-2 shrink-0 rounded-full", statusDots[status.tone])} />}
              {status.label}
              {"value" in status && <span className="font-semibold tabular-nums">{status.value.toLocaleString("th-TH")}</span>}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}

export function DirectoryToolbar({ title, count, unit, label, placeholder, value, onChange, filters, action }: {
  title: string;
  count: number;
  unit: string;
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
  filters?: ReactNode;
  action?: ReactNode;
}): ReactNode {
  return (
    <div className="space-y-3 border-b border-line px-4 py-4 sm:px-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-ink-strong">{title}</h2>
          <p role="status" className="text-sm text-muted">พบ {count.toLocaleString("th-TH")} {unit}</p>
        </div>
        {action}
      </div>
      <div className="grid gap-2 sm:flex sm:flex-wrap sm:items-center">
        <div className="relative min-w-0 sm:w-[min(100%,23rem)]">
          <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
          <Input type="search" aria-label={label} placeholder={placeholder} value={value} onChange={(event) => onChange(event.target.value)}
            className="h-11 rounded-xl border-line bg-surface pl-9" />
        </div>
        {filters}
      </div>
    </div>
  );
}
